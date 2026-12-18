import React, { useContext, useEffect, memo } from 'react';
import { View, StyleSheet, Platform } from 'react-native';

import Text from '../../../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../../contexts/ReducedMotionContext';
import { getOfficialCourseSearchUrl, WHAT_2_REG } from '../../../../../../utils/pathMap';
import { logToFirebase } from '../../../../../../utils/firebaseAnalytics';
import { openLink } from '../../../../../../utils/browser';
import { trigger } from '../../../../../../utils/trigger';
import { navigateToCourseTab } from '../../../../../../utils/courseNavigation';
import { getCourseDisplayTitle } from '../utils/courseTitle';
import { splitCourseCode } from '../utils/courseCode';
import { getSearchMatchRanges } from '../utils/search';

import { scale } from 'react-native-size-matters';
import { NavigationContext } from '@react-navigation/native';
// 不可用 @expo/ui MenuView（SwiftUI Host matchContents 會在 Tab 切換／版面提交時
// 反寫 Fabric ShadowTree 並 abort）。改用 @react-native-menu/menu（原生 UIButton）。
import { MenuView } from '@react-native-menu/menu';
import Animated, {
    cancelAnimation,
    Easing,
    ReduceMotion,
    useAnimatedStyle,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import lodash from 'lodash';
import { t } from 'i18next';
import { PROGRAMME_LEVELS } from '../../../../../../utils/courseProgramme';
import { openLocalCourse } from '../../../utils/courseInfoMenu';
import { useLocalCourseInspector } from '../../../context/LocalCourseInspectorContext';

/** 與 TouchableScale 預設相近的彈簧參數 */
const COURSE_CARD_SPRING = {
    damping: 18,
    stiffness: 280,
    mass: 0.4,
};

/** 首字母導航落地回饋：短促水平抖動（約 200ms） */
const LETTER_SHAKE_EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const LETTER_SHAKE_EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
const LETTER_SHAKE_TIMING = { reduceMotion: ReduceMotion.System };

const styles = StyleSheet.create({
    menuView: {
        alignSelf: 'flex-start',
    },
});

const CourseCard = memo(
    ({ item, mode, prof_info, programmeLevel = PROGRAMME_LEVELS.undergraduate, courseMode = 'ad', historicalPeriod, cardWidth, cardHeight, onMeasureHeight, sectionInfo, facultyFilter, onResultClick, shakeNonce }) => {
        // const { item, mode, prof_info, courseMode = 'ad' } = props;
        const navigation = useContext(NavigationContext);
        const inspector = useLocalCourseInspector();
        const { theme } = useTheme();
        const { themeColor, black, secondThemeColor, white } = theme;
        const reducedMotion = useAppReducedMotion();
        const isPostgraduate = programmeLevel === PROGRAMME_LEVELS.postgraduate;
        const isPreEnroll = !isPostgraduate && courseMode === 'preEnroll';

        // 原生 UIButton 會吃掉子層 pressIn，故縮放回饋改由選單開合驅動
        const cardScale = useSharedValue(1);
        const shakeX = useSharedValue(0);
        const animatedStyle = useAnimatedStyle(() => ({
            transform: [{ translateX: shakeX.value }, { scale: cardScale.value }],
        }));

        // 右側首字母跳轉落地後短抖，讓使用者對上目標卡片
        useEffect(() => {
            if (!shakeNonce || reducedMotion) {
                return;
            }
            cancelAnimation(shakeX);
            shakeX.value = 0;
            shakeX.value = withSequence(
                withTiming(5, { duration: 45, easing: LETTER_SHAKE_EASE_OUT, ...LETTER_SHAKE_TIMING }),
                withTiming(-5, { duration: 55, easing: LETTER_SHAKE_EASE_IN_OUT, ...LETTER_SHAKE_TIMING }),
                withTiming(3, { duration: 50, easing: LETTER_SHAKE_EASE_IN_OUT, ...LETTER_SHAKE_TIMING }),
                withTiming(0, { duration: 45, easing: LETTER_SHAKE_EASE_OUT, ...LETTER_SHAKE_TIMING }),
            );
        }, [shakeNonce, reducedMotion, shakeX]);

        // 從 item 中提取課程資訊
        const courseCode =
            item[mode === 'what2Reg' ? 'New_code' : 'Course Code'];
        const title =
            item[mode === 'what2Reg' ? 'courseTitleEng' : 'Course Title'];
        const offerUnit =
            item[mode === 'what2Reg' ? 'Offering_Unit' : 'Offering Unit'];
        const offerDepa =
            item[
            mode === 'what2Reg'
                ? 'Offering_Department'
                : 'Offering Department'
            ];
        const credit = item[mode === 'what2Reg' ? 'Credits' : 'Credit Units'];
        const searchMatch = item.searchMatch;
        const sectionStatuses = sectionInfo?.statuses;
        const department = [
            offerUnit !== facultyFilter?.facultyName && offerUnit,
            offerDepa !== facultyFilter?.depaName && offerDepa,
        ].filter(Boolean).join(' - ');
        const units = isPreEnroll && typeof credit === 'string'
            ? credit.replace(/\.0+$/, '')
            : credit;
        const creditLabel = units != null && units !== ''
            ? t('{{units}} 學分', { ns: 'catalog', units })
            : '';
        let summary = creditLabel;
        if (sectionInfo?.planned) {
            summary = t('已排課', { ns: 'catalog' });
        } else if (sectionInfo?.total) {
            const { matches, total } = sectionInfo;
            const sections = `${total} ${total === 1 ? 'Section' : 'Sections'}`;
            if (matches === null) {
                summary = [creditLabel, sections].filter(Boolean).join(' · ');
            } else {
                summary = matches > 0 ? t('{{matches}} 可選', { ns: 'catalog', matches }) : '';
            }
        }

        const renderHighlightedText = (value, offset = 0, fullText = value) => {
            if (!searchMatch) {
                return value;
            }

            const text = String(value || '');
            const fragments = [];
            let position = 0;
            getSearchMatchRanges(fullText, searchMatch.query).forEach(range => {
                const start = Math.max(0, range.start - offset);
                const end = Math.min(text.length, range.end - offset);
                if (end <= start) {
                    return;
                }
                fragments.push(text.slice(position, start));
                fragments.push(
                    <Text key={start} style={{ color: themeColor, fontWeight: '800' }}>
                        {text.slice(start, end)}
                    </Text>,
                );
                position = end;
            });
            fragments.push(text.slice(position));
            return fragments;
        };

        // 渲染課程代號
        const renderCourseCode = code => {
            const { prefix, suffix } = splitCourseCode(code);
            const renderItm = prefix ? (
                <>
                    {renderHighlightedText(prefix, 0, code)}{' '}
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: searchMatch ? black.main : themeColor,
                            fontWeight: searchMatch ? '400' : '700',
                            fontSize: scale(16),
                        }}>
                        {renderHighlightedText(suffix, prefix.length, code)}
                    </Text>
                </>
            ) : renderHighlightedText(code);

            return (
                <Text
                    style={{
                        ...uiStyle.defaultText,
                        fontSize: scale(13),
                        fontWeight: searchMatch ? '400' : '600',
                        color: black.main,
                    }}>
                    {renderItm}
                </Text>
            );
        };

        // @react-native-menu/menu：iOS 用 SF Symbol；Android 用系統 drawable 名稱
        const courseActions = [
            {
                id: 'harbor-discuss',
                title: t('討論', { ns: 'catalog' }),
                image: Platform.select({
                    ios: 'bubble.left.and.bubble.right',
                    android: 'ic_btn_speak_now',
                }),
                imageColor: black.third,
                titleColor: black.third,
            },
            {
                id: 'what2reg',
                title: t('選咩課', { ns: 'catalog' }),
                image: Platform.select({
                    ios: 'star',
                    android: 'btn_star_big_on',
                }),
                imageColor: black.third,
                titleColor: black.third,
            },
            {
                id: 'official',
                title: t('官方', { ns: 'catalog' }),
                image: Platform.select({
                    ios: 'graduationcap',
                    android: 'ic_menu_info_details',
                }),
                imageColor: black.third,
                titleColor: black.third,
            },
            ...(!isPreEnroll
                ? [
                    {
                        id: 'coursesim',
                        title: t('模擬課表預覽', { ns: 'catalog' }),
                        image: Platform.select({
                            ios: 'calendar',
                            android: 'ic_menu_my_calendar',
                        }),
                        imageColor: black.third,
                        titleColor: black.third,
                    },
                    {
                        id: 'section',
                        title: 'Section',
                        image: Platform.select({
                            ios: 'list.bullet',
                            android: 'ic_menu_sort_by_size',
                        }),
                        imageColor: black.third,
                        titleColor: black.third,
                    },
                ]
                : []),
        ];

        const handleMenuAction = event => {
            trigger();
            switch (event.nativeEvent.event) {
                case 'harbor-discuss': {
                    logToFirebase('checkCourse', {
                        courseCode: courseCode,
                        action: 'harbor-discuss',
                    });
                    navigation.navigate('HarborSearch', {query: courseCode});
                    break;
                }
                case 'what2reg': {
                    if (prof_info) {
                        const URI =
                            WHAT_2_REG +
                            '/reviews/' +
                            encodeURIComponent(courseCode) +
                            '/' +
                            encodeURIComponent(lodash.deburr(prof_info.name));
                        logToFirebase('checkCourse', {
                            courseCode: courseCode,
                            teacher_lookup: 1,
                            action: 'what2reg',
                        });
                        openLink(URI);
                    } else {
                        const URI = `${WHAT_2_REG}/course/${encodeURIComponent(courseCode)}`;
                        logToFirebase('checkCourse', {
                            courseCode: courseCode,
                            action: 'what2reg',
                        });
                        openLink(URI);
                    }
                    break;
                }
                case 'official': {
                    const URI = getOfficialCourseSearchUrl(courseCode, isPostgraduate);
                    logToFirebase('checkCourse', {
                        courseCode: courseCode,
                        action: 'official',
                    });
                    openLink(URI);
                    break;
                }
                case 'coursesim': {
                    navigateToCourseTab(navigation, {
                        segment: 'timetable',
                        entrySource: 'course_search',
                        courseCode,
                    });
                    logToFirebase('checkCourse', {
                        courseCode: courseCode,
                        action: 'coursesim',
                    });
                    break;
                }
                case 'section': {
                    logToFirebase('checkCourse', {
                        courseCode: courseCode,
                        action: 'section',
                    });
                    openLocalCourse({
                        navigation,
                        inspector,
                        params: {
                            courseCode,
                            entrySource: 'course_search',
                            programmeLevel,
                            ...(historicalPeriod ? {historicalPeriod} : {}),
                            ...(sectionStatuses ? {sectionStatuses} : {}),
                        },
                    });
                    break;
                }
                default:
                    break;
            }
        };

        return (
            <MenuView
                actions={courseActions}
                onPressAction={handleMenuAction}
                shouldOpenOnLongPress={false}
                onOpenMenu={() => {
                    onResultClick?.(Boolean(searchMatch));
                    trigger('context');
                    cardScale.value = withSpring(0.96, COURSE_CARD_SPRING);
                }}
                onCloseMenu={() => {
                    cardScale.value = withSpring(1, COURSE_CARD_SPRING);
                }}
                style={[
                    styles.menuView,
                    cardWidth ? { width: cardWidth } : null,
                    cardHeight ? { height: cardHeight } : null,
                ]}>
                <Animated.View
                    style={[
                        {
                            backgroundColor: white,
                            borderRadius: scale(10),
                            padding: scale(10),
                            paddingVertical: scale(5),
                            width: cardWidth,
                            height: cardHeight,
                            justifyContent: 'space-between',
                        },
                        animatedStyle,
                    ]}
                    onLayout={cardHeight ? undefined : ({ nativeEvent }) => {
                        onMeasureHeight?.(nativeEvent.layout.height);
                    }}>
                    <View>
                        {/* 課程編號與開課標識 */}
                        <View
                            style={{
                                flexDirection: 'row',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                            }}>
                            {renderCourseCode(courseCode)}
                            {/* Pre Enroll標記 */}
                            {isPreEnroll ? (
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        fontSize: scale(10),
                                        fontWeight: 'bold',
                                        marginLeft: scale(5),
                                        color: secondThemeColor,
                                    }}>
                                    PreEnroll
                                </Text>
                            ) : null}
                        </View>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: scale(11),
                                color: black.second,
                            }}>
                            {renderHighlightedText(searchMatch?.title || getCourseDisplayTitle(courseCode, title))}
                        </Text>
                        {'courseTitleChi' in item &&
                            item.courseTitleChi.length > 0 ? (
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    fontSize: scale(11),
                                    color: black.second,
                                }}>
                                {renderHighlightedText(searchMatch?.titleChi || getCourseDisplayTitle(courseCode, item.courseTitleChi))}
                            </Text>
                        ) : null}
                        {('Course Title Chi' in item &&
                            item['Course Title Chi'].length > 0) || searchMatch?.titleChi ? (
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    fontSize: scale(11),
                                    color: black.second,
                                }}>
                                {renderHighlightedText(searchMatch?.titleChi || getCourseDisplayTitle(courseCode, item['Course Title Chi']))}
                            </Text>
                        ) : null}
                        {searchMatch?.teacher ? (
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    fontSize: scale(10),
                                    color: black.second,
                                }}>
                                {renderHighlightedText(searchMatch.teacher)}
                            </Text>
                        ) : null}
                    </View>
                    {summary || department ? (
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: scale(10),
                                color: black.third,
                            }}>
                            {[summary, department].filter(Boolean).join(' · ')}
                        </Text>
                    ) : null}
                </Animated.View>
            </MenuView>
        );
    },
    (prevProps, nextProps) => {
        // 比較props，避免不必要的重渲染
        return lodash.isEqual(prevProps, nextProps);
    },
);

export default CourseCard;
