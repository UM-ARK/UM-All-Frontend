import React, {
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import ActionSheet from '../../../../components/ControlledActionSheet';
import { scale, verticalScale } from 'react-native-size-matters';
import { t } from 'i18next';
import { ArrowsClockwise } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { ClipboardText } from 'phosphor-react-native/src/icons/ClipboardText';
import { Cloud } from 'phosphor-react-native/src/icons/Cloud';
import { DotsThree } from 'phosphor-react-native/src/icons/DotsThree';
import { Export } from 'phosphor-react-native/src/icons/Export';
import { Info } from 'phosphor-react-native/src/icons/Info';
import { Trash } from 'phosphor-react-native/src/icons/Trash';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { COURSE_STUDY_PLAN_SEGMENT, COURSE_SEARCH_SEGMENT, COURSE_TIMETABLE_SEGMENT } from '../../../../utils/courseNavigation';
import { getLocalStorage, setLocalStorageSilently } from '../../../../utils/storageKits';
import { trigger } from '../../../../utils/trigger';
import { useCourseChrome } from '../context/CourseChromeContext';
import { TimetableDifferences, TimetableReimport } from './TimetableImportReview';
import TimetableGuide from './TimetableGuide';
import TimetableShareSheet from './TimetableShareSheet';
import { PROGRAMME_LEVELS } from '../../../../utils/courseProgramme';

const TIMETABLE_GUIDE_SEEN_KEY = 'ARK_Course_TimetableGuideSeen';

/**
 * 選課頁次要操作選單（⋯）。
 *
 * 兩個段落共用同一個入口，且刻意不隨段落變化：合併前「搵課」右上是「更新」、
 * 「課表模擬」左上是垃圾桶右上是「＋」，切頁時按鈕會在兩種佈局間跳動。這裡把更新
 * 相關操作收進單一 ActionSheet；有模擬課表時亦在此提供清空操作。
 *
 * @param {object} catalogMetadata 兩份課程 catalog 的 metadata
 * @param {Function} onManualUpdate 手動檢查課表數據更新
 * @param {Function} onOpenSharePoint 開啟官方 SharePoint 課表 Excel
 * @param {boolean} canClear 是否已有模擬課表
 * @param {Function} onClearPress 清空模擬課表
 */
const CourseMoreMenu = forwardRef(({
    programmeLevel,
    catalogMetadata,
    onManualUpdate,
    onOpenSharePoint,
    canClear,
    onClearPress,
    segment,
    hideTrigger = false,
}, ref) => {
    const { theme } = useTheme();
    const {
        themeColor,
        black,
        bg_color,
        white,
        unread,
        featuresScreen,
    } = theme;

    const actionSheetRef = useRef(null);
    const { moreMenuRef } = useCourseChrome();
    const shareSheetRef = useRef(null);
    const isFocused = useIsFocused();
    const reducedMotion = useAppReducedMotion();
    const [sheetPage, setSheetPage] = useState(null);
    const guideSeen = useRef(false);
    // sheet 關閉動畫結束前不可再開 WebBrowser / 另一個 sheet，否則 iOS modal 競態會卡死
    const pendingActionRef = useRef(null);

    const styles = useMemo(
        () => ({
            moreButton: {
                // 頂欄高度用 moderateScale／verticalScale；此處勿用 scale()，
                // 否則 iPad 依寬度放大後會比 Tab 高、視覺上像沒對齊
                borderRadius: verticalScale(8),
                paddingHorizontal: verticalScale(8),
                paddingVertical: verticalScale(4),
                justifyContent: 'center',
                alignItems: 'center',
                marginRight: verticalScale(10),
            },
            sheetContainer: {
                borderTopLeftRadius: scale(24),
                borderTopRightRadius: scale(24),
                backgroundColor: bg_color,
            },
            sheetIndicator: {
                backgroundColor: black.third,
                width: scale(34),
                height: verticalScale(3.5),
                marginTop: verticalScale(8),
            },
            sheetContent: {
                paddingHorizontal: scale(14),
                paddingTop: verticalScale(6),
                paddingBottom: verticalScale(14),
            },
            groupCard: {
                backgroundColor: white,
                borderRadius: scale(14),
                overflow: 'hidden',
                marginBottom: verticalScale(10),
            },
            metaCardRow: {
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: white,
                borderRadius: scale(14),
                paddingHorizontal: scale(14),
                paddingVertical: verticalScale(10),
                marginBottom: verticalScale(10),
            },
            metaColumn: {
                flex: 1,
            },
            metaVerticalDivider: {
                width: StyleSheet.hairlineWidth,
                alignSelf: 'stretch',
                backgroundColor: featuresScreen.divider,
                marginHorizontal: scale(12),
            },
            metaLabel: {
                ...uiStyle.defaultText,
                fontSize: scale(11),
                color: black.third,
            },
            metaDate: {
                ...uiStyle.defaultText,
                fontSize: scale(12.5),
                fontWeight: '500',
                color: black.second,
                marginTop: verticalScale(2),
            },
            metaSingleRow: {
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: white,
                borderRadius: scale(14),
                paddingHorizontal: scale(14),
                paddingVertical: verticalScale(10),
                marginBottom: verticalScale(10),
            },
            rowItem: {
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: scale(14),
                paddingVertical: verticalScale(12),
            },
            rowLeft: {
                flexDirection: 'row',
                alignItems: 'center',
                flex: 1,
                columnGap: scale(12),
            },
            rowLabel: color => ({
                ...uiStyle.defaultText,
                color,
                fontWeight: '500',
                fontSize: scale(14),
                flexShrink: 1,
            }),
            rowDivider: {
                height: StyleSheet.hairlineWidth,
                backgroundColor: featuresScreen.divider,
                marginLeft: scale(44),
            },
            cancelButton: {
                backgroundColor: white,
                borderRadius: scale(14),
                paddingVertical: verticalScale(12),
                alignItems: 'center',
                justifyContent: 'center',
            },
            cancelText: {
                ...uiStyle.defaultText,
                color: black.third,
                fontWeight: '600',
                fontSize: scale(14),
            },
        }),
        [
            bg_color,
            black.second,
            black.third,
            featuresScreen.divider,
            white,
        ],
    );

    const versionItems = useMemo(() => {
        if (programmeLevel === PROGRAMME_LEVELS.postgraduate) {
            const postgraduate = catalogMetadata?.postgraduate;
            if (!postgraduate) {
                return [];
            }
            return [
                {
                    key: 'postgraduate',
                    label: `${t('研究生', { ns: 'catalog' })} · ${postgraduate.academicYear} S${postgraduate.sem}`,
                    date: postgraduate.updateTime,
                },
            ];
        }
        const adddrop = catalogMetadata?.adddrop;
        const pre = catalogMetadata?.pre;
        if (!adddrop || !pre) {
            return [];
        }
        return [
            {
                key: 'adddrop',
                label: `Add Drop · ${adddrop.academicYear} S${adddrop.sem}`,
                date: adddrop.updateTime,
            },
            {
                key: 'pre',
                label: `${t('預選', { ns: 'catalog' })} · ${pre.academicYear} S${pre.sem}`,
                date: pre.updateTime,
            },
        ];
    }, [catalogMetadata, programmeLevel]);

    const entrySource = segment === COURSE_STUDY_PLAN_SEGMENT ? 'study_plan'
        : segment === COURSE_SEARCH_SEGMENT ? 'course_search' : 'timetable';
    const openedFrom = useRef(entrySource);

    // 頂欄會預先掛載，等課表實際可見才顯示。讀取期間若已切頁或打開選單，保留用戶的操作。
    useEffect(() => {
        if (!isFocused || segment !== COURSE_TIMETABLE_SEGMENT || sheetPage || guideSeen.current) {
            return;
        }
        let cancelled = false;
        getLocalStorage(TIMETABLE_GUIDE_SEEN_KEY).then(seen => {
            if (cancelled) return;
            if (seen === true) {
                guideSeen.current = true;
            } else if (seen === undefined) {
                openedFrom.current = 'timetable';
                setSheetPage('guide');
            }
        });
        return () => {
            cancelled = true;
        };
    }, [isFocused, segment, sheetPage]);

    const handleGuideLayout = useCallback(() => {
        if (guideSeen.current) return;
        guideSeen.current = true;
        setLocalStorageSilently(TIMETABLE_GUIDE_SEEN_KEY, true);
    }, []);

    const handleOpenSheet = useCallback(() => {
        openedFrom.current = entrySource;
        logToFirebase('course_more_menu_open', { entry_source: entrySource });
        trigger('context');
        setSheetPage('menu');
    }, [entrySource]);

    useImperativeHandle(
        ref ?? moreMenuRef,
        () => ({
            open: handleOpenSheet,
            openDifferences: () => {
                trigger('context');
                openedFrom.current = 'timetable';
                setSheetPage('differences');
            },
        }),
        [handleOpenSheet],
    );

    // 先收起 sheet，等 onClose 再執行，避免與 WebBrowser PAGE_SHEET / 另一個 sheet 搶 present
    const runAction = useCallback((action, name) => {
        logToFirebase('course_more_menu_action', { entry_source: openedFrom.current, action: name });
        trigger();
        pendingActionRef.current = action ?? null;
        actionSheetRef.current?.hide();
    }, []);

    const handleSheetClose = useCallback(() => {
        setSheetPage(null);
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        if (!action) {
            return;
        }
        // onClose 與 Modal setVisible(false) 同期，稍候再開 WebBrowser，避免原生層尚未釋放
        setTimeout(action, 100);
    }, []);

    const updateActions = (
        <View style={styles.groupCard}>
            <ScalePressable
                style={styles.rowItem}
                onPress={() => runAction(onManualUpdate, 'update')}>
                <View style={styles.rowLeft}>
                    <ArrowsClockwise
                        size={scale(18)}
                        color={themeColor}
                        weight="duotone"
                    />
                    <Text style={styles.rowLabel(black.main)}>
                        {t('手動檢查課表數據更新', { ns: 'catalog' })}
                    </Text>
                </View>
            </ScalePressable>

            {programmeLevel === PROGRAMME_LEVELS.postgraduate ? null : (
                <>
                    <View style={styles.rowDivider} />
                    <ScalePressable
                        style={styles.rowItem}
                        onPress={() => runAction(onOpenSharePoint, 'sharepoint')}>
                        <View style={styles.rowLeft}>
                            <Cloud
                                size={scale(18)}
                                color={themeColor}
                                weight="duotone"
                            />
                            <Text style={styles.rowLabel(black.main)}>
                                {t('檢查官方SharePoint版本', { ns: 'catalog' })}
                            </Text>
                        </View>
                        <CaretRight
                            size={scale(14)}
                            color={black.third}
                            weight="bold"
                        />
                    </ScalePressable>
                </>
            )}
        </View>
    );

    const reimportButton = (
        <ScalePressable
            accessibilityRole="button"
            style={styles.rowItem}
            onPress={() => {
                trigger();
                logToFirebase('course_more_menu_action', { entry_source: openedFrom.current, action: 'reimport' });
                setSheetPage('reimport');
            }}>
            <View style={styles.rowLeft}>
                <ClipboardText size={scale(18)} color={themeColor} weight="duotone" />
                <Text style={styles.rowLabel(black.main)}>
                    {t('重新導入課表', { ns: 'timetable' })}
                </Text>
            </View>
            <CaretRight size={scale(14)} color={black.third} weight="regular" />
        </ScalePressable>
    );

    const guideButton = (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={t('模擬課表說明', { ns: 'timetable' })}
            hitSlop={scale(10)}
            style={{ marginLeft: scale(10) }}
            onPress={() => {
                trigger();
                logToFirebase('course_more_menu_action', { entry_source: openedFrom.current, action: 'guide' });
                setSheetPage('guide');
            }}>
            <Info size={scale(20)} color={themeColor} weight="duotone" />
        </ScalePressable>
    );

    return (
        <>
            {hideTrigger ? null : (
                <ScalePressable
                    style={styles.moreButton}
                    onPress={handleOpenSheet}
                    hitSlop={verticalScale(8)}>
                    <DotsThree
                        size={verticalScale(20)}
                        color={black.main}
                        weight="bold"
                    />
                </ScalePressable>
            )}

            <ActionSheet
                ref={actionSheetRef}
                visible={sheetPage !== null}
                animated={!reducedMotion}
                gestureEnabled={true}
                containerStyle={styles.sheetContainer}
                indicatorStyle={styles.sheetIndicator}
                onClose={handleSheetClose}>
                {sheetPage === 'guide' ? (
                    <TimetableGuide
                        programmeLevel={programmeLevel}
                        onLayout={handleGuideLayout}
                        onContinue={() => setSheetPage('menu')}
                    />
                ) : sheetPage === 'differences' ? (
                    <TimetableDifferences onClose={() => actionSheetRef.current?.hide()}>
                        <View style={styles.groupCard}>{reimportButton}</View>
                        {updateActions}
                    </TimetableDifferences>
                ) : sheetPage === 'reimport' ? (
                    <TimetableReimport
                        onClose={() => actionSheetRef.current?.hide()}
                        runAction={runAction}
                    />
                ) : <View style={styles.sheetContent}>
                    {versionItems.length === 1 ? (
                        <View style={styles.metaSingleRow}>
                            <Text style={[styles.metaLabel, styles.metaColumn]}>
                                {versionItems[0].label}
                            </Text>
                            <Text style={styles.metaDate}>
                                {versionItems[0].date}
                            </Text>
                            {guideButton}
                        </View>
                    ) : versionItems.length === 2 ? (
                        <View style={styles.metaCardRow}>
                            <View style={styles.metaColumn}>
                                <Text style={styles.metaLabel} numberOfLines={1}>
                                    {versionItems[0].label}
                                </Text>
                                <Text style={styles.metaDate} numberOfLines={1}>
                                    {versionItems[0].date}
                                </Text>
                            </View>
                            <View style={styles.metaVerticalDivider} />
                            <View style={styles.metaColumn}>
                                <Text style={styles.metaLabel} numberOfLines={1}>
                                    {versionItems[1].label}
                                </Text>
                                <Text style={styles.metaDate} numberOfLines={1}>
                                    {versionItems[1].date}
                                </Text>
                            </View>
                            {guideButton}
                        </View>
                    ) : (
                        <View style={styles.metaSingleRow}>
                            <Text style={styles.metaLabel}>
                                {t('模擬課表說明', { ns: 'timetable' })}
                            </Text>
                            {guideButton}
                        </View>
                    )}

                    {updateActions}

                    {canClear ? (
                        <View style={styles.groupCard}>
                            {reimportButton}
                            <View style={styles.rowDivider} />
                            <ScalePressable
                                style={styles.rowItem}
                                onPress={() =>
                                    runAction(() =>
                                        shareSheetRef.current?.show(), 'share',
                                    )
                                }>
                                <View style={styles.rowLeft}>
                                    <Export
                                        size={scale(18)}
                                        color={themeColor}
                                        weight="duotone"
                                    />
                                    <Text style={styles.rowLabel(black.main)}>
                                        {t('分享課表', { ns: 'timetable' })}
                                    </Text>
                                </View>
                                <CaretRight
                                    size={scale(14)}
                                    color={black.third}
                                    weight="bold"
                                />
                            </ScalePressable>
                            <View style={styles.rowDivider} />
                            <ScalePressable
                                style={styles.rowItem}
                                onPress={() => runAction(onClearPress, 'clear')}>
                                <View style={styles.rowLeft}>
                                    <Trash
                                        size={scale(18)}
                                        color={unread}
                                        weight="duotone"
                                    />
                                    <Text style={styles.rowLabel(unread)}>
                                        {t('清空模擬課表', { ns: 'timetable' })}
                                    </Text>
                                </View>
                            </ScalePressable>
                        </View>
                    ) : null}

                    <ScalePressable
                        style={styles.cancelButton}
                        onPress={() => {
                            trigger();
                            logToFirebase('course_more_menu_action', { entry_source: openedFrom.current, action: 'cancel' });
                            pendingActionRef.current = null;
                            actionSheetRef.current?.hide();
                        }}>
                        <Text style={styles.cancelText}>
                            {t('Cancel')}
                        </Text>
                    </ScalePressable>
                </View>}
            </ActionSheet>
            <TimetableShareSheet
                ref={shareSheetRef}
                catalogMetadata={catalogMetadata}
            />
        </>
    );
});

export default CourseMoreMenu;
