import React, {
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import ActionSheet, { ScrollView } from '../../../../components/ControlledActionSheet';
import { scale, verticalScale } from 'react-native-size-matters';
import { t } from 'i18next';
import { ArrowsClockwise } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { ClipboardText } from 'phosphor-react-native/src/icons/ClipboardText';
import { Cloud } from 'phosphor-react-native/src/icons/Cloud';
import { DotsThree } from 'phosphor-react-native/src/icons/DotsThree';
import { Books } from 'phosphor-react-native/src/icons/Books';
import { CheckCircle } from 'phosphor-react-native/src/icons/CheckCircle';
import { PlusCircle } from 'phosphor-react-native/src/icons/PlusCircle';
import { X } from 'phosphor-react-native/src/icons/X';
import { Info } from 'phosphor-react-native/src/icons/Info';
import { Trash } from 'phosphor-react-native/src/icons/Trash';

import AnimatedActionIcon from '../../../../components/AnimatedActionIcon';
import IconMotion from '../../../../components/IconMotion';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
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

const rotateIn = {
    from: { transform: [{ rotate: '-90deg' }] },
    to: { transform: [{ rotate: '0deg' }] },
};

function CheckUpdateRow({ onUpdate, styles }) {
    const { theme } = useTheme();
    const [status, setStatus] = useState('idle');
    const checking = status === 'checking';
    const done = status === 'done';
    const check = async () => {
        if (checking) return;
        trigger();
        setStatus('checking');
        try {
            if (await onUpdate()) {
                setStatus('done');
                return;
            }
        } catch {
            // 下載或寫入失敗都保留原有課表，讓用戶在原位重試。
        }
        setStatus('idle');
        Alert.alert('', t('未能完成課表更新檢查，請稍後再試。', { ns: 'timetable' }));
    };

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityState={{ busy: checking, disabled: checking }}
            disabled={checking}
            style={styles.rowItem}
            onPress={check}>
            <View style={styles.rowLeft}>
                {checking ? (
                    <ActivityIndicator style={{ width: scale(18) }} color={theme.themeColor} />
                ) : done ? (
                    <IconMotion delay={0}>
                        <CheckCircle size={scale(18)} color={theme.success} weight="duotone" />
                    </IconMotion>
                ) : (
                    <IconMotion frames={rotateIn} delay={180}>
                        <ArrowsClockwise size={scale(18)} color={theme.themeColor} weight="duotone" />
                    </IconMotion>
                )}
                <Text accessibilityLiveRegion="polite" style={styles.rowLabel(theme.black.main)}>
                    {checking ? t('正在檢查更新…', { ns: 'timetable' })
                        : done ? t('已檢查課表更新', { ns: 'timetable' })
                            : t('手動檢查課表數據更新', { ns: 'catalog' })}
                </Text>
            </View>
        </ScalePressable>
    );
}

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
    isSplitPane = false,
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
    const { moreMenuRef, addCourseRef } = useCourseChrome();
    const { height } = useWindowSizeClass();
    const tint = theme.isLight ? theme.sheetAction : themeColor;
    const [useSIWeb, setUseSIWeb] = useState(true);
    const shareSheetRef = useRef(null);
    const isFocused = useIsFocused();
    const reducedMotion = useAppReducedMotion();
    const [sheetPage, setSheetPage] = useState(null);
    const [importDraft, setImportDraft] = useState('');
    const importSession = useRef(0);
    // 離開選課頁、切換段落或開啟另一個面板後，不再還原舊的匯入流程。
    useEffect(() => () => { importSession.current += 1; }, [isFocused, segment]);
    useEffect(() => {
        if (sheetPage) importSession.current += 1;
    }, [sheetPage]);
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
                paddingVertical: verticalScale(12),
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
                paddingVertical: verticalScale(12),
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
            header: {
                alignItems: 'center',
                paddingHorizontal: scale(36),
                paddingVertical: verticalScale(8),
            },
            title: {
                ...uiStyle.defaultText,
                color: black.main,
                fontSize: scale(17),
                fontWeight: '700',
                textAlign: 'center',
            },
            close: {
                position: 'absolute',
                top: verticalScale(4),
                right: 0,
                width: scale(28),
                height: scale(28),
                borderRadius: scale(14),
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.pressOverlay,
            },
            shortcuts: {
                flexDirection: 'row',
                columnGap: scale(8),
                marginVertical: verticalScale(10),
            },
            shortcut: {
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: white,
                borderRadius: scale(15),
                rowGap: verticalScale(5),
                paddingHorizontal: scale(4),
                paddingVertical: verticalScale(13),
            },
            shortcutText: {
                ...uiStyle.defaultText,
                color: tint,
                textAlign: 'center',
                fontWeight: '600',
                fontSize: scale(12),
            },
            caption: {
                ...uiStyle.defaultText,
                fontSize: scale(12),
                color: black.third,
                marginLeft: scale(14),
                marginTop: verticalScale(9),
                marginBottom: verticalScale(6),
            },
        }),
        [
            bg_color,
            black.main,
            theme.pressOverlay,
            tint,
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
                    label: t('研究生', { ns: 'catalog' }),
                    date: postgraduate.updateTime,
                    academicYear: postgraduate.academicYear, sem: postgraduate.sem,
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
                label: 'Add Drop',
                date: adddrop.updateTime,
                academicYear: adddrop.academicYear, sem: adddrop.sem,
            },
            {
                key: 'pre',
                label: t('預選', { ns: 'catalog' }),
                date: pre.updateTime,
                academicYear: pre.academicYear, sem: pre.sem,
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
            openImport: () => {
                openedFrom.current = 'timetable';
                setSheetPage('import');
            },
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
        if (name) logToFirebase('course_more_menu_action', { entry_source: openedFrom.current, action: name });
        trigger();
        pendingActionRef.current = action ?? null;
        actionSheetRef.current?.hide();
    }, []);

    const handleSheetClose = useCallback(() => {
        setSheetPage(null);
        setImportDraft('');
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        if (!action) {
            return;
        }
        // onClose 與 Modal setVisible(false) 同期，稍候再開 WebBrowser，避免原生層尚未釋放
        setTimeout(action, 100);
    }, []);

    const updateActions = (
        <>
            <CheckUpdateRow
                styles={styles}
                onUpdate={() => {
                    logToFirebase('course_more_menu_action', { entry_source: openedFrom.current, action: 'update' });
                    return onManualUpdate();
                }}
            />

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
        </>
    );

    const openImport = () => {
        trigger();
        logToFirebase('course_more_menu_action', {
            entry_source: openedFrom.current, action: canClear ? 'reimport' : 'import',
        });
        setSheetPage(canClear ? 'reimport' : 'import');
    };

    const reimportButton = (
        <ScalePressable
            accessibilityRole="button"
            style={styles.rowItem}
            onPress={openImport}>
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

    const shortcut = (label, icon, onPress) => (
        <ScalePressable accessibilityRole="button" style={styles.shortcut} onPress={onPress}>
            {icon}
            <Text style={styles.shortcutText}>{label}</Text>
        </ScalePressable>
    );
    const timetable = segment === COURSE_TIMETABLE_SEGMENT;
    const active = catalogMetadata?.active;
    const versionLabel = item => item.academicYear === active?.academicYear && item.sem === active?.sem
        ? item.label
        : `${item.label} · ${item.academicYear} S${item.sem}`;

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
                        <View style={styles.groupCard}>{updateActions}</View>
                    </TimetableDifferences>
                ) : sheetPage === 'reimport' || sheetPage === 'import' ? (
                    <TimetableReimport
                        initialImport={sheetPage === 'import'}
                        initialText={importDraft}
                        useSIWeb={useSIWeb}
                        setUseSIWeb={setUseSIWeb}
                        onOpenISW={(login, text) => {
                            const session = importSession.current;
                            runAction(async () => {
                                await login();
                                if (session !== importSession.current) return;
                                setImportDraft(text);
                                setSheetPage(sheetPage);
                            }, sheetPage === 'reimport' ? 'isw' : null);
                        }}
                        onClose={() => actionSheetRef.current?.hide()}
                    />
                ) : <ScrollView style={{ maxHeight: height * 0.82 }} contentContainerStyle={styles.sheetContent} bounces={false}>
                    <View style={styles.header}>
                        <Text accessibilityRole="header" style={styles.title}>
                            {t('模擬課表', { ns: 'catalog' })}
                        </Text>
                        {active?.academicYear && active.sem ? (
                            <Text style={[styles.metaLabel, { marginTop: verticalScale(4) }]}>
                                {t('{{academicYear}} 第{{sem}}學期', {
                                    ns: 'catalog', academicYear: active.academicYear, sem: active.sem,
                                })}
                            </Text>
                        ) : null}
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('關閉', { ns: 'timetable' })}
                            style={styles.close}
                            hitSlop={scale(8)}
                            onPress={() => runAction(null, 'cancel')}>
                            <X size={scale(15)} color={black.third} />
                        </ScalePressable>
                    </View>
                    {timetable || canClear ? (
                        <View style={styles.shortcuts}>
                            {timetable && shortcut(
                                t('加課', { ns: 'timetable' }),
                                <IconMotion delay={90} frames={rotateIn}>
                                    <PlusCircle size={scale(25)} color={tint} weight="duotone" />
                                </IconMotion>,
                                () => runAction(() => addCourseRef.current?.add(), 'add'),
                            )}
                            {shortcut(
                                canClear ? t('重新匯入', { ns: 'timetable' }) : t('匯入課表', { ns: 'timetable' }),
                                <IconMotion delay={140}>
                                    <ClipboardText size={scale(25)} color={tint} weight="duotone" />
                                </IconMotion>,
                                openImport,
                            )}
                            {canClear ? shortcut(
                                t('分享', { ns: 'timetable' }),
                                <AnimatedActionIcon name="share" size={scale(24)} color={tint} delay={200} />,
                                () => runAction(() => shareSheetRef.current?.show(), 'share'),
                            ) : timetable && !isSplitPane ? shortcut(
                                t('搵課'),
                                <IconMotion delay={190}>
                                    <Books size={scale(25)} color={tint} weight="duotone" />
                                </IconMotion>,
                                () => runAction(() => addCourseRef.current?.search?.(), 'search'),
                            ) : null}
                        </View>
                    ) : null}
                    <Text style={styles.caption}>{t('課表資料', { ns: 'timetable' })}</Text>
                    <View style={styles.groupCard}>
                        {versionItems.length === 1 ? (
                            <View style={styles.metaSingleRow}>
                                <Text style={[styles.metaLabel, styles.metaColumn]}>
                                    {versionLabel(versionItems[0])}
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
                                        {versionLabel(versionItems[0])}
                                    </Text>
                                    <Text style={styles.metaDate} numberOfLines={1}>
                                        {versionItems[0].date}
                                    </Text>
                                </View>
                                <View style={styles.metaVerticalDivider} />
                                <View style={styles.metaColumn}>
                                    <Text style={styles.metaLabel} numberOfLines={1}>
                                        {versionLabel(versionItems[1])}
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

                        <View style={[styles.rowDivider, { marginLeft: scale(14) }]} />
                        {updateActions}
                    </View>

                    {canClear ? (
                        <View style={styles.groupCard}>
                            <ScalePressable
                                accessibilityRole="button"
                                style={[styles.rowItem, { justifyContent: 'center', columnGap: scale(8) }]}
                                onPress={() => runAction(onClearPress, 'clear')}>
                                <Trash size={scale(18)} color={unread} weight="duotone" />
                                <Text style={styles.rowLabel(unread)}>
                                    {t('清空模擬課表', { ns: 'timetable' })}
                                </Text>
                            </ScalePressable>
                        </View>
                    ) : null}
                </ScrollView>}
            </ActionSheet>
            <TimetableShareSheet
                ref={shareSheetRef}
                catalogMetadata={catalogMetadata}
            />
        </>
    );
});

export default CourseMoreMenu;
