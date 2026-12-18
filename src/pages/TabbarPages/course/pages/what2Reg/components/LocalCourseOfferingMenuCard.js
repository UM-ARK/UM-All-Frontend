import React from 'react';
import { View, Platform, useWindowDimensions } from 'react-native';
// 不可用 @expo/ui MenuView（SwiftUI Host matchContents 會在 Tab 切換／版面提交時
// 反寫 Fabric ShadowTree 並 abort）。改用 @react-native-menu/menu（原生 UIButton）。
// Teacher 分類橫滑靠固定 cardWidth；時段每行最多兩天，避免多天撐破寬度。
import { MenuView } from '@react-native-menu/menu';
import PhosphorFeatureIcon from '../../../../info/home/search/components/PhosphorFeatureIcon';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';
import { scale } from 'react-native-size-matters';
import lodash from 'lodash';
import { t } from 'i18next';

import Text from '../../../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../../../components/ThemeContext';
import { trigger } from '../../../../../../utils/trigger';
import { WHAT_2_REG } from '../../../../../../utils/pathMap';
import { openLink } from '../../../../../../utils/browser';
import { logToFirebase } from '../../../../../../utils/firebaseAnalytics';
import { navigateToCourseTab } from '../../../../../../utils/courseNavigation';
import { getCourseSectionDisplayTitle } from '../utils/courseTitle';
import { getSectionClassFor } from '../utils/classFor';
import { canSearchTeacher, getTeacherNames, openTeacherSearch } from '../utils/teacherSearch';

/** 與 LocalCourse 列表左右內距一致 */
const TEACHER_LIST_SIDE_INSET = scale(10);
/** MenuView / 卡片外圍 margin（左右各一份） */
const TEACHER_CARD_MARGIN = scale(5);
/** 橫滑時露出下一張卡的寬度，提示還有更多班別 */
const TEACHER_NEXT_CARD_PEEK = scale(120);
/** 避免窄螢幕把兩欄時段再次擠在一起 */
const TEACHER_CARD_MIN_WIDTH = scale(220);

/** 與 TouchableScale 預設相近的彈簧參數 */
const COURSE_CARD_SPRING = {
    damping: 18,
    stiffness: 280,
    mass: 0.4,
};

// 單一 offering（section）卡片與長按選單：Section／Teacher 分組共用。
const LocalCourseOfferingMenuCard = ({
    navigation,
    slots,
    variant,
    teacherName,
    highlightStatus,
    isSelected = false,
    studyPlan,
    onMenuOpen,
    paneWidth,
    stayInPlace = false,
    entrySource,
    referenceOnly = false,
}) => {
    const { width: windowWidth } = useWindowDimensions();
    // 嵌入懸浮窗時用父層寬度；全頁時退回視窗寬，保持原卡片尺寸
    const layoutWidth = paneWidth > 0 ? paneWidth : windowWidth;
    // Section 單卡置中：用可用寬扣除左右邊距
    // Teacher 橫滑：保留下一張卡的露出空間，同時確保時段不會互相擠壓
    const teacherCardWidth =
        (layoutWidth -
            TEACHER_LIST_SIDE_INSET * 2 -
            TEACHER_NEXT_CARD_PEEK) -
        TEACHER_CARD_MARGIN * 2;
    const cardWidth =
        variant === 'section'
            ? Math.max(scale(160), layoutWidth - scale(40))
            : Math.max(TEACHER_CARD_MIN_WIDTH, teacherCardWidth);
    const { theme } = useTheme();
    const { themeColor, black, white, tonal, warning } = theme;
    const isHighlighted = Boolean(highlightStatus);
    const isConflict = highlightStatus === 'conflict';
    const highlightColor = isConflict ? warning : themeColor;
    const highlightLabel = isConflict
        ? t('有衝突', { ns: 'catalog' })
        : highlightStatus === 'time'
            ? t('符合時段', { ns: 'catalog' })
            : highlightStatus === 'mentioned'
                ? t('貼文提及', { ns: 'catalog' })
                : t('不衝突', { ns: 'catalog' });

    // 原生 UIButton 會吃掉子層 pressIn，故縮放回饋改由選單開合驅動
    // hook 必須在 courseRow 提前 return 之前呼叫
    const cardScale = useSharedValue(1);
    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: cardScale.value }],
    }));

    const courseRow = slots?.[0];
    if (!courseRow) {
        return null;
    }

    const isPE =
        courseRow['Course Code'] === 'CPED1001' ||
        courseRow['Course Code'] === 'CPED1002';
    const teachers = variant === 'section' ? getTeacherNames(slots) : [];
    const searchableTeachers = teachers.filter(canSearchTeacher);

    const keyPrefix = variant;
    const classFor = getSectionClassFor(slots, studyPlan);
    const classForLabel = classFor.blocked
        ? (classFor.tentative ? '可能不適用於你的專業' : '不適用於你的專業')
        : (classFor.tentative ? '可能符合你的專業' : '符合你的專業');
    const searchId = `${keyPrefix}-search-teacher`;
    const reviewId = `${keyPrefix}-what2reg`;
    const reviewTitle = t('選咩課', { ns: 'catalog' });
    const reviewActions = searchableTeachers.map((name, index) => ({
        id: `${reviewId}-${index}`,
        title: Platform.OS === 'web' ? `${reviewTitle} · ${name}` : name,
    }));
    const teacherActions = searchableTeachers.map((name, index) => ({
        id: `${searchId}-${index}`,
        title: Platform.OS === 'web'
            ? t('在澳大網頁搜索「{{name}}」', { ns: 'catalog', name })
            : name,
    }));
    // @react-native-menu/menu：iOS 用 SF Symbol；Android 用系統 drawable 名稱
    const offeringActions = [
        {
            id: `${keyPrefix}-harbor-discuss`,
            title: t('討論', { ns: 'catalog' }),
            image: Platform.select({
                ios: 'bubble.left.and.bubble.right',
                android: 'ic_btn_speak_now',
            }),
            imageColor: black.third,
            titleColor: black.third,
        },
        {
            id: reviewId,
            title: reviewTitle,
            ...(reviewActions.length > 1 ? { subactions: reviewActions } : {}),
            image: Platform.select({
                ios: 'star',
                android: 'btn_star_big_on',
            }),
            imageColor: black.third,
            titleColor: black.third,
        },
        ...(teacherActions.length ? [{
            id: searchId,
            title: teacherActions.length === 1
                ? t('在澳大網頁搜索「{{name}}」', { ns: 'catalog', name: searchableTeachers[0] })
                : t('搜索教師', { ns: 'catalog' }),
            image: Platform.select({ ios: 'magnifyingglass', android: 'ic_menu_search' }),
            imageColor: black.third,
            titleColor: black.third,
            ...(teacherActions.length > 1 ? { subactions: teacherActions } : {}),
        }] : []),
        ...(referenceOnly ? [] : [{
            id: `${keyPrefix}-coursesim`,
            title: t('模擬課表預覽', { ns: 'catalog' }),
            image: Platform.select({
                ios: 'calendar',
                android: 'ic_menu_my_calendar',
            }),
            imageColor: black.third,
            titleColor: black.third,
        },
        {
            id: `${keyPrefix}-add-coursesim`,
            title: t('添加至模擬課表', { ns: 'catalog' }),
            image: Platform.select({
                ios: 'plus.circle',
                android: 'ic_menu_add',
            }),
            imageColor: black.third,
            titleColor: black.third,
        }]),
    ];

    const handleMenuAction = event => {
        trigger();
        const actionId = event.nativeEvent.event;
        const teacherIndex = actionId === searchId && searchableTeachers.length === 1
            ? 0
            : teacherActions.findIndex(action => action.id === actionId);
        if (teacherIndex >= 0) {
            openTeacherSearch(searchableTeachers[teacherIndex]);
            return;
        }
        const reviewIndex = reviewActions.findIndex(action => action.id === actionId);
        switch (reviewIndex >= 0 ? reviewId : actionId) {
            case `${keyPrefix}-harbor-discuss`: {
                const cc = courseRow['Course Code'];
                logToFirebase('checkCourse', {
                    courseCode: cc,
                    action: 'harbor-discuss',
                });
                navigation.navigate('HarborSearch', {query: cc});
                break;
            }
            case reviewId: {
                const courseCode_ = courseRow['Course Code'];
                const profName = variant === 'teacher'
                    ? teacherName
                    : searchableTeachers[searchableTeachers.length === 1 ? 0 : reviewIndex];
                if (canSearchTeacher(profName)) {
                    const URI =
                        WHAT_2_REG +
                        '/reviews/' +
                        encodeURIComponent(courseCode_) +
                        '/' +
                        encodeURIComponent(lodash.deburr(profName));
                    logToFirebase('checkCourse', {
                        courseCode: courseCode_,
                        teacher_lookup: 1,
                        action: 'what2reg',
                    });
                    openLink(URI);
                } else {
                    const URI = `${WHAT_2_REG}/course/${encodeURIComponent(courseCode_)}`;
                    logToFirebase('checkCourse', {
                        courseCode: courseCode_,
                        action: 'what2reg',
                    });
                    openLink(URI);
                }
                break;
            }
            case `${keyPrefix}-coursesim`: {
                if (referenceOnly) return;
                logToFirebase('checkCourse', {
                    courseCode: courseRow['Course Code'],
                    action: 'coursesim',
                });
                if (!stayInPlace && navigation.canGoBack()) {
                    navigation.goBack();
                }
                navigateToCourseTab(navigation, {
                    segment: 'timetable',
                    entrySource,
                    courseCode: courseRow['Course Code'],
                });
                break;
            }
            case `${keyPrefix}-add-coursesim`: {
                if (referenceOnly) return;
                // 加課後直接落在課表段落即為可見回饋，故不再多一層 Alert 確認
                if (!stayInPlace && navigation.canGoBack()) {
                    navigation.goBack();
                }
                navigateToCourseTab(navigation, {
                    segment: 'timetable',
                    entrySource,
                    add: courseRow,
                });
                break;
            }
            default:
                break;
        }
    };

    return (
        <MenuView
            actions={offeringActions}
            onPressAction={handleMenuAction}
            shouldOpenOnLongPress={false}
            onOpenMenu={() => {
                trigger('context');
                cardScale.value = withSpring(0.96, COURSE_CARD_SPRING);
                onMenuOpen?.();
            }}
            onCloseMenu={() => {
                cardScale.value = withSpring(1, COURSE_CARD_SPRING);
            }}
            style={{
                width: cardWidth,
                margin: scale(5),
                alignSelf: variant === 'section' ? 'center' : 'flex-start',
            }}>
            <Animated.View
                style={[
                    {
                        width: cardWidth,
                        backgroundColor: isHighlighted && !isConflict
                            ? tonal.primary08
                            : white,
                        borderRadius: scale(16),
                        borderWidth: scale(1),
                        borderColor: isHighlighted
                            ? `${highlightColor}55`
                            : tonal.primary15,
                        paddingVertical: scale(6),
                        paddingHorizontal: scale(8),
                        alignItems: 'center',
                    },
                    animatedStyle,
                ]}>
                {variant === 'section' && (
                    <View
                        style={{
                            width: '100%',
                            flexDirection: 'row',
                            alignItems: 'flex-start',
                            marginBottom: scale(2),
                        }}>
                        <View
                            style={{
                                width: scale(3),
                                height: scale(14),
                                borderRadius: scale(2),
                                backgroundColor: highlightColor,
                                marginRight: scale(8),
                                marginTop: scale(2),
                            }}
                        />
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                flexShrink: 0,
                                fontSize: scale(13),
                                fontWeight: '700',
                                color: black.second,
                            }}
                            numberOfLines={1}>
                            Section {courseRow.Section}
                        </Text>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                flex: 1,
                                marginLeft: scale(8),
                                fontSize: scale(11),
                                color: black.third,
                                textAlign: 'right',
                            }}>
                            {courseRow['Medium of Instruction']}
                        </Text>
                        {isHighlighted ? (
                            <View
                                style={{
                                    marginLeft: scale(8),
                                    flexShrink: 0,
                                    borderRadius: scale(999),
                                    backgroundColor: `${highlightColor}15`,
                                    paddingHorizontal: scale(7),
                                    paddingVertical: scale(2),
                                }}>
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        fontSize: scale(10),
                                        fontWeight: '700',
                                        color: highlightColor,
                                    }}
                                    numberOfLines={1}>
                                    {highlightLabel}
                                </Text>
                            </View>
                        ) : null}
                    </View>
                )}
                {variant !== 'section' && (
                    <View
                        style={{
                            width: '100%',
                            flexDirection: 'row',
                            alignItems: 'flex-start',
                            marginBottom: scale(2),
                        }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                flexShrink: 0,
                                fontSize: scale(13),
                                fontWeight: '700',
                                color: black.second,
                            }}
                            numberOfLines={1}>
                            {courseRow.Section}
                        </Text>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                flex: 1,
                                marginLeft: scale(8),
                                fontSize: scale(11),
                                color: black.third,
                                textAlign: 'right',
                            }}>
                            {courseRow['Medium of Instruction']}
                        </Text>
                        {isHighlighted ? (
                            <View
                                style={{
                                    marginLeft: scale(8),
                                    flexShrink: 0,
                                    borderRadius: scale(999),
                                    backgroundColor: `${highlightColor}15`,
                                    paddingHorizontal: scale(7),
                                    paddingVertical: scale(2),
                                }}>
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        fontSize: scale(10),
                                        color: highlightColor,
                                        fontWeight: '700',
                                    }}
                                    numberOfLines={1}>
                                    {highlightLabel}
                                </Text>
                            </View>
                        ) : null}
                    </View>
                )}
                {isPE && (
                    <View
                        style={{
                            alignItems: 'center',
                            flexDirection:
                                variant === 'section' ? 'row' : 'column',
                        }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: scale(13),
                                color: black.third,
                            }}>
                            {getCourseSectionDisplayTitle(
                                courseRow['Course Code'],
                                courseRow['Course Title'],
                            )}
                        </Text>
                        {variant === 'section' ? (
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    fontSize: scale(13),
                                    color: black.third,
                                }}>
                                {' · '}
                            </Text>
                        ) : null}
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: scale(13),
                                color: black.third,
                            }}>
                            {getCourseSectionDisplayTitle(
                                courseRow['Course Code'],
                                courseRow['Course Title Chi'],
                            )}
                        </Text>
                    </View>
                )}
                {teachers.length > 0 && (
                    <View
                        style={{ alignItems: 'center', flexDirection: 'row' }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: scale(13),
                                color: themeColor,
                            }}>
                            {teachers.join(' / ')}
                        </Text>
                    </View>
                )}
                {slots.length >= 1 &&
                    slots.every(
                        item => 'Time From' in item && item['Time From'],
                    ) && (
                        <View
                            style={{
                                flexDirection: 'row',
                                flexWrap: 'wrap',
                                justifyContent: 'center',
                                width: '100%',
                            }}>
                            {slots.map((sameSection, idx) => (
                                <View
                                    key={
                                        variant === 'teacher'
                                            ? sameSection.Day +
                                              sameSection.Classroom +
                                              idx
                                            : sameSection.Day +
                                              sameSection.Classroom
                                    }
                                    style={{
                                        width:
                                            variant === 'section'
                                                ? '100%'
                                                : '50%',
                                        paddingVertical:
                                            variant === 'section'
                                                ? scale(2)
                                                : scale(3),
                                        paddingHorizontal:
                                            variant === 'section'
                                                ? 0
                                                : scale(3),
                                        alignItems: 'center',
                                    }}>
                                    {variant === 'section' ? (
                                        <Text
                                            style={{
                                                ...uiStyle.defaultText,
                                                fontSize: scale(10),
                                                color: black.third,
                                            }}
                                            numberOfLines={1}
                                            adjustsFontSizeToFit>
                                            {sameSection.Day}
                                            {sameSection.Classroom
                                                ? ` · ${sameSection.Classroom}`
                                                : ''}
                                            {sameSection['Time From']
                                                ? ` · ${sameSection['Time From']} ~ ${sameSection['Time To']}`
                                                : ''}
                                        </Text>
                                    ) : (
                                        <>
                                            <Text
                                                style={{
                                                    ...uiStyle.defaultText,
                                                    fontSize: scale(10),
                                                    color: black.third,
                                                }}>
                                                {sameSection.Day}
                                            </Text>
                                            {'Classroom' in sameSection &&
                                            sameSection.Classroom ? (
                                                <Text
                                                    style={{
                                                        ...uiStyle.defaultText,
                                                        fontSize: scale(10),
                                                        color: black.third,
                                                    }}>
                                                    {sameSection.Classroom}
                                                </Text>
                                            ) : null}
                                            {'Time From' in sameSection &&
                                            sameSection['Time From'] ? (
                                                <Text
                                                    style={{
                                                        ...uiStyle.defaultText,
                                                        fontSize: scale(10),
                                                        color: black.third,
                                                    }}
                                                    numberOfLines={1}
                                                    adjustsFontSizeToFit>
                                                    {sameSection['Time From']} ~{' '}
                                                    {sameSection['Time To']}
                                                </Text>
                                            ) : null}
                                        </>
                                    )}
                                </View>
                            ))}
                        </View>
                    )}
                {classFor.text ? (
                    <View style={{
                        alignSelf: 'stretch',
                        marginTop: scale(5),
                        paddingHorizontal: scale(8),
                        paddingVertical: scale(5),
                        borderRadius: scale(9),
                        backgroundColor: classFor.blocked ? tonal.unread15 : classFor.matches ? tonal.primary15 : tonal.primary08,
                    }}>
                        {classFor.blocked || classFor.matches ? (
                            <Text style={{ ...uiStyle.defaultText, fontSize: scale(11), fontWeight: '700', color: classFor.blocked ? theme.unreadForeground : themeColor, marginBottom: scale(2) }}>
                                {t(classForLabel, { ns: 'catalog' })}
                            </Text>
                        ) : null}
                        <Text style={{ ...uiStyle.defaultText, fontSize: scale(10), color: black.main }}>
                            {classFor.fragments.map((part, index) => typeof part === 'string' ? part : (
                                <React.Fragment key={index}>
                                    <Text style={{ fontWeight: '800', color: part.excluded ? theme.unreadForeground : theme.accentForeground }}>
                                        {part.code}
                                    </Text>
                                    {part.suffix}
                                </React.Fragment>
                            ))}
                        </Text>
                    </View>
                ) : null}
                {isSelected ? (
                    <View
                        style={{
                            width: '100%',
                            flexDirection: 'row',
                            justifyContent: 'flex-end',
                            marginTop: scale(2),
                        }}>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                borderRadius: scale(999),
                                backgroundColor: tonal.primary15,
                                paddingHorizontal: scale(7),
                                paddingVertical: scale(2),
                            }}>
                            <PhosphorFeatureIcon
                                name="check-circle"
                                weight="fill"
                                color={themeColor}
                                size={scale(12)}
                            />
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    marginLeft: scale(3),
                                    fontSize: scale(10),
                                    fontWeight: '700',
                                    color: themeColor,
                                }}
                                numberOfLines={1}>
                                {t('當前選中', { ns: 'catalog' })}
                            </Text>
                        </View>
                    </View>
                ) : null}
            </Animated.View>
        </MenuView>
    );
};

export default LocalCourseOfferingMenuCard;
