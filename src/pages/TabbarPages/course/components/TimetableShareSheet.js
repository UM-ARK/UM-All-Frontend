import React, {
    forwardRef,
    useCallback,
    useContext,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    StyleSheet,
    View,
    useWindowDimensions,
} from 'react-native';

import ActionSheet, {
    ScrollView,
    SheetGestureBlocker,
} from '../../../../components/ControlledActionSheet';
import { DownloadSimple } from 'phosphor-react-native/src/icons/DownloadSimple';
import { Export } from 'phosphor-react-native/src/icons/Export';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import * as Clipboard from 'expo-clipboard';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';
import lodash from 'lodash';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import {
    Asset,
    requestPermissionsAsync,
} from 'expo-media-library';
import Toast from 'react-native-simple-toast';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import SegmentedTabControl from '../../../../components/SegmentedTabControl';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { trigger } from '../../../../utils/trigger';
import { useCoursePlan } from '../context/CoursePlanContext';
import { getSlotKey } from '../hooks/useConflict';
import { buildImportText } from '../utils/parseImportData';
import {
    computeOverviewCourseFrames,
    resolveOverviewCanvasSize,
} from '../pages/courseSim/utils/overviewLayout';
import {
    OVERVIEW_ALIGNMENT_MINUTES,
    OVERVIEW_COURSE_H_GAP,
    OVERVIEW_COURSE_H_PADDING,
    OVERVIEW_COURSE_V_GAP,
    OVERVIEW_HOUR_HEIGHT,
    OVERVIEW_MAX_COURSE_HEIGHT,
    OVERVIEW_MIN_COURSE_HEIGHT,
    OVERVIEW_RESERVED_HEIGHT,
} from '../pages/courseSim/utils/overviewConfig';
import OverviewCourseCardContent from '../pages/courseSim/components/OverviewCourseCardContent';
import { getTimetableSectionLabel } from '../pages/courseSim/utils/timetableLabels';

const DETAIL_DAY_COLUMN_WIDTH = scale(135);
const DETAIL_COURSE_CARD_MARGIN = scale(5);
const DETAIL_COURSE_CARD_WIDTH =
    DETAIL_DAY_COLUMN_WIDTH - DETAIL_COURSE_CARD_MARGIN * 2;
const dayList = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const daySorter = {
    MON: 1,
    TUE: 2,
    WED: 3,
    THU: 4,
    FRI: 5,
    SAT: 6,
    SUN: 7,
};

/** 將 HH:mm 轉成當日分鐘數。 */
function toMinutes(time) {
    const [hours, minutes] = String(time || '')
        .split(':')
        .map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
        return 0;
    }
    return hours * 60 + minutes;
}

/** 建立概覽中的水平時間參考線。 */
function buildOverviewRows(planSlots) {
    const rows = [];

    lodash
        .sortBy(planSlots, course => toMinutes(course['Time From']))
        .forEach(course => {
            const start = toMinutes(course['Time From']);
            const currentRow = rows[rows.length - 1];

            if (
                currentRow === undefined ||
                start - currentRow > OVERVIEW_ALIGNMENT_MINUTES
            ) {
                rows.push(start);
            }
        });

    return rows;
}

/**
 * 可截圖的純課表內容。
 *
 * @param {Object} props
 * @param {Array<Object>} props.planSlots 完整課節列表
 * @param {Array<string>} props.planCourseCodes 已排課程代碼
 * @param {Set<string>} props.conflictSlotKeys 衝突課節 key
 * @param {Object} props.catalogMetadata 兩份課程 catalog 的 metadata
 * @param {number} props.width 輸出寬度
 * @param {number} props.height 輸出最小高度
 * @param {number} props.overviewMaxHeight 畫面概覽可用高度
 * @param {'detail'|'overview'} props.mode 分享課表模式
 * @param {Object} props.captureTargetRef 截圖內容 ref
 * @param {boolean} props.isHistoricalPeriod 是否正在檢視歷史課表
 * @param {Object|null} props.activeCoursePeriod 當前學期（歷史課表時用於底部提示）
 */
const TimetableSharePreview = ({
    planSlots,
    planCourseCodes,
    conflictSlotKeys,
    catalogMetadata,
    width,
    height,
    overviewMaxHeight,
    mode,
    captureTargetRef,
    isHistoricalPeriod,
    activeCoursePeriod,
}) => {
    const { t } = useTranslation(['timetable', 'catalog']);
    const { theme } = useTheme();
    const {
        bg_color,
        black,
        featuresScreen,
        themeColor,
        unread,
        warning,
        TIME_TABLE_COLOR,
    } = theme;

    const overviewDays = useMemo(() => {
        const lastCourseDayIndex = lodash.max(
            planSlots.map(course => daySorter[course.Day] - 1),
        );
        return dayList.slice(0, Math.max(lastCourseDayIndex ?? 4, 4) + 1);
    }, [planSlots]);
    const overviewRows = useMemo(
        () => buildOverviewRows(planSlots),
        [planSlots],
    );
    const overviewStart = overviewRows[0] ?? 0;
    const overviewEnd =
        lodash.max(planSlots.map(course => toMinutes(course['Time To']))) ??
        overviewStart;
    const overviewDuration = Math.max(overviewEnd - overviewStart, 60);
    const { overviewHourHeight, overviewHeight } = resolveOverviewCanvasSize({
        courses: planSlots,
        overviewStart,
        overviewEnd,
        overviewDuration,
        overviewMaxHeight,
        hourHeightCap: OVERVIEW_HOUR_HEIGHT,
        vGap: OVERVIEW_COURSE_V_GAP,
        maxCourseHeight: OVERVIEW_MAX_COURSE_HEIGHT,
        minCourseHeight: OVERVIEW_MIN_COURSE_HEIGHT,
    });
    const dayColumnWidth = width / overviewDays.length;
    const slotsByDay = useMemo(
        () => lodash.groupBy(planSlots, 'Day'),
        [planSlots],
    );
    const detailDays = useMemo(
        () => dayList.filter(day => (slotsByDay[day] || []).length > 0),
        [slotsByDay],
    );
    const previewWidth =
        mode === 'detail'
            ? Math.max(width, detailDays.length * DETAIL_DAY_COLUMN_WIDTH)
            : width;
    const framesByDay = useMemo(() => {
        const result = {};
        overviewDays.forEach(day => {
            result[day] = computeOverviewCourseFrames({
                courses: slotsByDay[day] || [],
                overviewStart,
                hourHeight: overviewHourHeight,
                dayWidth: dayColumnWidth,
                hPadding: OVERVIEW_COURSE_H_PADDING,
                hGap: OVERVIEW_COURSE_H_GAP,
                vGap: OVERVIEW_COURSE_V_GAP,
                maxHeight: OVERVIEW_MAX_COURSE_HEIGHT,
                minHeight: OVERVIEW_MIN_COURSE_HEIGHT,
                canvasBottom: overviewHeight,
            });
        });
        return result;
    }, [
        dayColumnWidth,
        overviewDays,
        overviewHeight,
        overviewHourHeight,
        overviewStart,
        slotsByDay,
    ]);

    const styles = useMemo(
        () =>
            StyleSheet.create({
                preview: {
                    width: previewWidth,
                    minHeight: height,
                    justifyContent: 'center',
                    backgroundColor: bg_color,
                },
                header: {
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingTop: verticalScale(10),
                    paddingBottom: verticalScale(8),
                    paddingHorizontal: scale(12),
                },
                logo: {
                    width: scale(22),
                    height: scale(22),
                    borderRadius: scale(5),
                },
                headerTitle: {
                    ...uiStyle.defaultText,
                    color: themeColor,
                    fontSize: scale(15),
                    fontWeight: 'bold',
                    marginLeft: scale(6),
                },
                dayRow: {
                    flexDirection: 'row',
                },
                dayText: {
                    ...uiStyle.defaultText,
                    width: dayColumnWidth,
                    paddingVertical: verticalScale(5),
                    color: black.third,
                    fontSize: scale(10),
                    fontWeight: 'bold',
                    textAlign: 'center',
                },
                timetableRow: {
                    flexDirection: 'row',
                },
                dayColumn: {
                    width: dayColumnWidth,
                    height: overviewHeight,
                },
                dayColumnDivider: {
                    borderLeftWidth: StyleSheet.hairlineWidth,
                    borderColor: featuresScreen.divider,
                },
                gridLine: {
                    position: 'absolute',
                    width: '100%',
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderColor: featuresScreen.divider,
                },
                courseCard: {
                    position: 'absolute',
                    overflow: 'hidden',
                    alignItems: 'center',
                    justifyContent: 'center',
                },
                detailRow: {
                    flexDirection: 'row',
                    justifyContent: 'center',
                },
                detailDayColumn: {
                    width: DETAIL_DAY_COLUMN_WIDTH,
                },
                detailDayTitle: {
                    ...uiStyle.defaultText,
                    color: black.third,
                    fontSize: scale(14),
                    fontWeight: 'bold',
                    textAlign: 'center',
                    marginBottom: verticalScale(2),
                },
                detailReminderRow: {
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginTop: verticalScale(4),
                    marginBottom: verticalScale(2),
                },
                detailReminderIcon: {
                    marginRight: scale(3),
                },
                detailReminder: {
                    ...uiStyle.defaultText,
                    color: black.third,
                    fontSize: scale(11),
                    fontWeight: '600',
                    textAlign: 'center',
                    marginVertical: verticalScale(2),
                },
                detailCourseCard: {
                    width: DETAIL_COURSE_CARD_WIDTH,
                    margin: DETAIL_COURSE_CARD_MARGIN,
                    borderRadius: scale(12),
                    paddingHorizontal: scale(8),
                    paddingVertical: verticalScale(7),
                    alignItems: 'center',
                    justifyContent: 'center',
                },
                detailCourseCode: {
                    ...uiStyle.defaultText,
                    color: black.main,
                    fontSize: scale(18),
                    lineHeight: scale(20),
                    textAlign: 'center',
                    fontWeight: '700',
                },
                detailCourseCodeSuffix: {
                    fontWeight: 'bold',
                },
                detailSection: {
                    ...uiStyle.defaultText,
                    color: black.third,
                    fontSize: scale(11),
                    fontWeight: '600',
                    marginTop: verticalScale(1),
                },
                detailTeacher: {
                    ...uiStyle.defaultText,
                    color: black.third,
                    textAlign: 'center',
                    alignSelf: 'stretch',
                    fontSize: scale(10),
                    marginTop: verticalScale(2),
                },
                detailCourseTitle: {
                    ...uiStyle.defaultText,
                    color: black.second,
                    textAlign: 'center',
                    fontSize: scale(11.5),
                    lineHeight: scale(15),
                    marginVertical: verticalScale(2),
                },
                detailClassroom: {
                    ...uiStyle.defaultText,
                    color: black.main,
                    fontSize: scale(11),
                    fontWeight: 'bold',
                },
                detailTimeRow: {
                    flexDirection: 'row',
                    justifyContent: 'center',
                    alignItems: 'center',
                    marginTop: verticalScale(2),
                },
                detailTime: {
                    ...uiStyle.defaultText,
                    color: black.second,
                    fontSize: scale(11),
                    fontWeight: '600',
                },
                detailTimeDash: {
                    ...uiStyle.defaultText,
                    color: black.third,
                    fontSize: scale(11),
                    marginHorizontal: scale(3),
                },
                footer: {
                    paddingTop: verticalScale(8),
                    paddingBottom: verticalScale(12),
                    alignItems: 'center',
                },
                historyBadge: {
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: warning,
                    borderRadius: scale(999),
                    backgroundColor: `${warning}15`,
                    paddingHorizontal: scale(8),
                    paddingVertical: verticalScale(3),
                    marginBottom: verticalScale(3),
                },
                historyBadgeIcon: {
                    marginRight: scale(4),
                },
                historyBadgeText: {
                    ...uiStyle.defaultText,
                    fontSize: verticalScale(10),
                    color: warning,
                    fontWeight: '900',
                },
                footerText: {
                    ...uiStyle.defaultText,
                    color: black.third,
                    fontSize: scale(9),
                    textAlign: 'center',
                },
            }),
        [
            bg_color,
            black.main,
            black.second,
            black.third,
            dayColumnWidth,
            featuresScreen.divider,
            height,
            overviewHeight,
            previewWidth,
            themeColor,
            warning,
        ],
    );

    const renderOverviewCourse = (course, frame) => {
        if (!frame || frame.height <= 0 || frame.width <= 0) {
            return null;
        }

        const compact =
            frame.laneCount > 1 ||
            frame.width < scale(48) ||
            frame.height < verticalScale(52);
        const backgroundColor = conflictSlotKeys.has(getSlotKey(course))
            ? unread
            : TIME_TABLE_COLOR[
                  lodash.indexOf(
                      planCourseCodes,
                      course['Course Code'],
                  ) % TIME_TABLE_COLOR.length
              ];

        return (
            <View
                key={getSlotKey(course)}
                style={[
                    styles.courseCard,
                    {
                        top: frame.top,
                        left: frame.left,
                        width: frame.width,
                        height: frame.height,
                        backgroundColor,
                        borderRadius: scale(8),
                        paddingHorizontal: scale(compact ? 2 : 3),
                        paddingVertical: verticalScale(compact ? 1 : 3),
                    },
                ]}>
                <OverviewCourseCardContent course={course} frame={frame} />
            </View>
        );
    };

    const renderDetailCourse = (course, dayCourses, index) => {
        const hasConflict = conflictSlotKeys.has(getSlotKey(course));
        const currentHour = Math.floor(
            toMinutes(course['Time From']) / 60,
        );
        const previousHour =
            index > 0
                ? Math.floor(
                      toMinutes(dayCourses[index - 1]['Time From']) / 60,
                  )
                : null;
        const periodInfo =
            currentHour > 12 &&
            (index === 0 ||
                (previousHour <= 12 ||
                    (previousHour < 18 && currentHour >= 18)))
                ? currentHour >= 18
                    ? { icon: 'moon', label: t('晚上') }
                    : { icon: 'sun', label: t('下午') }
                : null;
        let gapLabel = null;

        if (hasConflict) {
            gapLabel = t('課程衝突');
        } else if (index > 0) {
            const minuteGap =
                toMinutes(course['Time From']) -
                toMinutes(dayCourses[index - 1]['Time To']);
            const hourGap = (minuteGap / 60).toFixed(2);
            gapLabel = `${t('休息')}${minuteGap >= 60 ? hourGap : minuteGap}${
                minuteGap >= 60 ? t('小時後') : t('分鐘後')
            }`;
        }

        const backgroundColor = hasConflict
            ? unread
            : TIME_TABLE_COLOR[
                  lodash.indexOf(
                      planCourseCodes,
                      course['Course Code'],
                  ) % TIME_TABLE_COLOR.length
              ];

        return (
            <View key={getSlotKey(course)}>
                {periodInfo ? (
                    <View style={styles.detailReminderRow}>
                        <PhosphorFeatureIcon
                            name={periodInfo.icon}
                            weight="regular"
                            size={scale(12)}
                            color={black.third}
                            style={styles.detailReminderIcon}
                        />
                        <Text style={styles.detailReminder}>
                            {periodInfo.label}
                        </Text>
                    </View>
                ) : null}
                {gapLabel ? (
                    hasConflict ? (
                        <View style={styles.detailReminderRow}>
                            <PhosphorFeatureIcon
                                name="warning-circle"
                                weight="fill"
                                size={scale(12)}
                                color={unread}
                                style={styles.detailReminderIcon}
                            />
                            <Text
                                style={[
                                    styles.detailReminder,
                                    { color: unread, fontWeight: 'bold' },
                                ]}>
                                {gapLabel}
                            </Text>
                        </View>
                    ) : (
                        <Text style={styles.detailReminder}>{gapLabel}</Text>
                    )
                ) : null}
                <View
                    style={[
                        styles.detailCourseCard,
                        { backgroundColor },
                    ]}>
                    <Text style={styles.detailCourseCode}>
                        {course['Course Code'].substring(0, 4) + '\n'}
                        <Text style={styles.detailCourseCodeSuffix}>
                            {course['Course Code'].substring(4, 8)}
                        </Text>
                    </Text>
                    <Text style={styles.detailSection}>{getTimetableSectionLabel(course)}</Text>
                    {course['Teacher Information']?.trim?.() ? (
                        <Text style={styles.detailTeacher}>
                            {course['Teacher Information']}
                        </Text>
                    ) : null}
                    <Text
                        style={styles.detailCourseTitle}
                        numberOfLines={4}>
                        {course['Course Title']}
                    </Text>
                    <Text style={styles.detailClassroom}>
                        {course.Classroom}
                    </Text>
                    <View style={styles.detailTimeRow}>
                        <Text style={styles.detailTime}>
                            {course['Time From']}
                        </Text>
                        <Text style={styles.detailTimeDash}>{'–'}</Text>
                        <Text style={styles.detailTime}>
                            {course['Time To']}
                        </Text>
                    </View>
                </View>
            </View>
        );
    };

    const renderDetail = () => (
        <View style={styles.detailRow}>
            {detailDays.map(day => {
                const dayCourses = lodash.sortBy(
                    slotsByDay[day] || [],
                    course => toMinutes(course['Time From']),
                );

                return (
                    <View key={day} style={styles.detailDayColumn}>
                        <Text style={styles.detailDayTitle}>{day}</Text>
                        {dayCourses.map((course, index) =>
                            renderDetailCourse(course, dayCourses, index),
                        )}
                    </View>
                );
            })}
        </View>
    );

    const renderOverview = () => (
        <>
            <View style={styles.dayRow}>
                {overviewDays.map(day => (
                    <Text key={day} style={styles.dayText}>
                        {day}
                    </Text>
                ))}
            </View>
            <View style={styles.timetableRow}>
                {overviewDays.map((day, dayIndex) => (
                    <View
                        key={day}
                        style={[
                            styles.dayColumn,
                            dayIndex > 0 ? styles.dayColumnDivider : null,
                        ]}>
                        {overviewRows.map(rowStart => (
                            <View
                                key={rowStart}
                                style={[
                                    styles.gridLine,
                                    {
                                        top:
                                            ((rowStart - overviewStart) / 60) *
                                            overviewHourHeight,
                                    },
                                ]}
                            />
                        ))}
                        {(slotsByDay[day] || []).map(course =>
                            renderOverviewCourse(
                                course,
                                framesByDay[day]?.get(getSlotKey(course)),
                            ),
                        )}
                    </View>
                ))}
            </View>
        </>
    );

    return (
        <View
            ref={captureTargetRef}
            style={styles.preview}
            collapsable={false}>
            <View style={styles.header}>
                <Image
                    source={require('../../../../static/img/logo.png')}
                    style={styles.logo}
                />
                <Text style={styles.headerTitle}>
                    {t('模擬課表', { ns: 'catalog' })}
                </Text>
            </View>
            {mode === 'detail' ? renderDetail() : renderOverview()}
            <View style={styles.footer}>
                {isHistoricalPeriod && activeCoursePeriod ? (
                    <View style={styles.historyBadge}>
                        <PhosphorFeatureIcon
                            name="clock"
                            size={scale(13)}
                            color={warning}
                            style={styles.historyBadgeIcon}
                        />
                        <Text style={styles.historyBadgeText}>
                            {`${t('{{academicYear}} 第{{sem}}學期', {
                                ns: 'catalog',
                                academicYear: activeCoursePeriod.academicYear,
                                sem: activeCoursePeriod.sem,
                            })} · ${t('歷史課表', { ns: 'catalog' })}`}
                        </Text>
                    </View>
                ) : null}
                {catalogMetadata?.active?.updateTime ? (
                    <Text style={styles.footerText}>
                        {isHistoricalPeriod
                            ? t('本機緩存日期：{{date}}', {
                                  ns: 'catalog',
                                  date: catalogMetadata.active.updateTime,
                              })
                            : `Timetable Version: ${catalogMetadata.active.updateTime}`}
                    </Text>
                ) : null}
                <Text style={styles.footerText}>{t('僅作模擬!')}</Text>
            </View>
        </View>
    );
};

/**
 * 課表分享預覽、PNG 輸出與純文字導出。
 *
 * 由外層透過 ref.show() 開啟；截圖範圍只包含上方純課表內容，
 * 分享／儲存／純文字按鈕位於截圖範圍之外。
 * 純文字格式對齊 parseImportData，對方可貼上導入。
 */
const TimetableShareSheet = forwardRef(({ catalogMetadata }, ref) => {
    const { t } = useTranslation(['common', 'timetable']);
    const { theme } = useTheme();
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const tabBarHeight =
        useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    const {
        planList,
        planSlots,
        planCourseCodes,
        conflictSlotKeys,
        isHistoricalPeriod,
        activeCoursePeriod,
    } = useCoursePlan();
    const {
        themeColor,
        tonal,
        black,
        bg_color,
        success,
    } = theme;

    const actionSheetRef = useRef(null);
    const previewCaptureRef = useRef(null);
    const pendingActionRef = useRef(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [shareMode, setShareMode] = useState('overview');
    const [topChromeHeight, setTopChromeHeight] = useState(0);
    const [bottomChromeHeight, setBottomChromeHeight] = useState(0);
    const shareModeOptions = useMemo(
        () => [
            { key: 'detail', label: t('具體', { ns: 'timetable' }) },
            { key: 'overview', label: t('概覽', { ns: 'timetable' }) },
        ],
        [t],
    );
    const overviewMaxHeight = Math.max(
        OVERVIEW_HOUR_HEIGHT,
        windowHeight -
            insets.top -
            tabBarHeight -
            OVERVIEW_RESERVED_HEIGHT,
    );
    /**
     * Sheet 內容可用高度 = 視窗高度扣去頂部安全區、底部安全區（函式庫的
     * useBottomSafeAreaPadding）、容器上下 padding 與抓手高度；預覽區再扣去
     * 上下固定內容的實測高度，避免底部按鈕被擠出畫面。
     */
    const previewMaxHeight = Math.max(
        verticalScale(160),
        Math.min(
            windowHeight * 0.58,
            windowHeight -
                insets.top -
                insets.bottom -
                scale(12) * 2 -
                // 抓手上邊距、高度與函式庫預設下邊距
                (verticalScale(8) + verticalScale(3.5) + 6) -
                topChromeHeight -
                bottomChromeHeight,
        ),
    );
    const handleTopChromeLayout = useCallback(event => {
        setTopChromeHeight(event.nativeEvent.layout.height);
    }, []);
    const handleBottomChromeLayout = useCallback(event => {
        setBottomChromeHeight(event.nativeEvent.layout.height);
    }, []);

    const styles = useMemo(
        () =>
            StyleSheet.create({
                sheetContainer: {
                    borderRadius: scale(12),
                    paddingVertical: scale(12),
                    backgroundColor: bg_color,
                },
                // 與其他 BottomSheet（CourseMoreMenu 等）一致的抓手樣式
                sheetIndicator: {
                    backgroundColor: black.third,
                    width: scale(34),
                    height: verticalScale(3.5),
                    marginTop: verticalScale(8),
                },
                heading: {
                    ...uiStyle.defaultText,
                    color: black.main,
                    fontSize: scale(17),
                    fontWeight: 'bold',
                    textAlign: 'center',
                    marginBottom: verticalScale(10),
                    marginHorizontal: scale(12),
                },
                modeSwitcher: {
                    alignSelf: 'center',
                    marginBottom: verticalScale(10),
                },
                previewScroll: {
                    borderRadius: scale(10),
                    backgroundColor: bg_color,
                },
                actions: {
                    flexDirection: 'row',
                    gap: scale(10),
                    marginTop: verticalScale(12),
                    marginHorizontal: scale(12),
                },
                actionButton: {
                    flex: 1,
                    minHeight: verticalScale(42),
                    borderRadius: scale(9),
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'row',
                    gap: scale(6),
                },
                actionText: {
                    ...uiStyle.defaultText,
                    fontSize: scale(14),
                    fontWeight: 'bold',
                },
                textExportButton: {
                    marginTop: verticalScale(10),
                    minHeight: verticalScale(40),
                    borderRadius: scale(9),
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'row',
                    gap: scale(6),
                    backgroundColor: tonal.primary15,
                    marginHorizontal: scale(12),
                },
                cancelButton: {
                    marginTop: verticalScale(10),
                    minHeight: verticalScale(40),
                    borderRadius: scale(9),
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: tonal.primary08,
                    marginHorizontal: scale(12),
                },
                cancelText: {
                    ...uiStyle.defaultText,
                    color: black.third,
                    fontSize: scale(14),
                    fontWeight: 'bold',
                },
            }),
        [
            bg_color,
            black.main,
            black.third,
            tonal.primary08,
            tonal.primary15,
            windowHeight,
        ],
    );

    useImperativeHandle(
        ref,
        () => ({
            show: () => {
                logToFirebase('course_timetable_share_open', {
                    course_count: planList.length,
                });
                actionSheetRef.current?.show();
            },
        }),
        [planList.length],
    );

    const captureTimetable = useCallback(
        () =>
            captureRef(previewCaptureRef, {
                format: 'png',
                quality: 1,
                result: 'tmpfile',
            }),
        [],
    );

    const shareImage = useCallback(
        async uri => {
            try {
                const available = await Sharing.isAvailableAsync();
                if (!available) {
                    throw new Error('Sharing is unavailable');
                }
                await Sharing.shareAsync(uri, {
                    mimeType: 'image/png',
                    UTI: 'public.png',
                    dialogTitle: t('分享課表', { ns: 'timetable' }),
                });
                logToFirebase('course_timetable_export', {
                    method: 'share_image',
                    mode: shareMode,
                    course_count: planList.length,
                });
            } catch (error) {
                Alert.alert(
                    t('分享失敗，請稍後再試', { ns: 'timetable' }),
                    String(error?.message || error),
                );
            } finally {
                releaseCapture(uri);
                setIsGenerating(false);
            }
        },
        [planList.length, shareMode, t],
    );

    const saveImage = useCallback(
        async uri => {
            try {
                const permission = await requestPermissionsAsync(true, [
                    'photo',
                ]);
                if (permission.status !== 'granted') {
                    throw new Error('Media library permission denied');
                }
                await Asset.create(uri);
                logToFirebase('course_timetable_export', {
                    method: 'save_image',
                    mode: shareMode,
                    course_count: planList.length,
                });
                Toast.show(t('課表圖片已儲存', { ns: 'timetable' }));
            } catch (error) {
                Alert.alert(
                    t('儲存圖片失敗', { ns: 'timetable' }),
                    t('請檢查相簿權限後再試', { ns: 'timetable' }),
                );
            } finally {
                releaseCapture(uri);
                setIsGenerating(false);
            }
        },
        [planList.length, shareMode, t],
    );

    const handleSheetClose = useCallback(() => {
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        if (!action) {
            return;
        }
        setTimeout(action, 100);
    }, []);

    const handleOutput = useCallback(
        async output => {
            if (isGenerating) {
                return;
            }
            trigger();
            setIsGenerating(true);

            try {
                const uri = await captureTimetable();
                pendingActionRef.current = () =>
                    output === 'share' ? shareImage(uri) : saveImage(uri);
                actionSheetRef.current?.hide();
            } catch (error) {
                setIsGenerating(false);
                Alert.alert(
                    t('產生課表圖片失敗', { ns: 'timetable' }),
                    String(error?.message || error),
                );
            }
        },
        [captureTimetable, isGenerating, saveImage, shareImage, t],
    );

    const handleCancel = useCallback(() => {
        trigger();
        pendingActionRef.current = null;
        actionSheetRef.current?.hide();
    }, []);

    /** 複製可導入的純文字課表（Course Code + Section）。 */
    const handleCopyText = useCallback(() => {
        if (isGenerating) {
            return;
        }
        trigger();
        const text = buildImportText(planList);
        if (!text) {
            Alert.alert(
                t('無法導出純文字課表', { ns: 'timetable' }),
                t('目前沒有可導出的課程', { ns: 'timetable' }),
            );
            return;
        }
        Clipboard.setStringAsync(text);
        logToFirebase('course_timetable_export', {
            method: 'copy_text',
            mode: shareMode,
            course_count: planList.length,
        });
        Toast.show(t('已複製純文字課表', { ns: 'timetable' }));
        pendingActionRef.current = null;
        actionSheetRef.current?.hide();
    }, [isGenerating, planList, shareMode, t]);

    return (
        <ActionSheet
            ref={actionSheetRef}
            containerStyle={styles.sheetContainer}
            indicatorStyle={styles.sheetIndicator}
            onClose={handleSheetClose}
            enableGesturesInScrollView={false}
            gestureEnabled={!isGenerating}>
            <View onLayout={handleTopChromeLayout}>
                <Text style={styles.heading}>
                    {t('課表分享預覽', { ns: 'timetable' })}
                </Text>
                <View style={styles.modeSwitcher}>
                    <SegmentedTabControl
                        options={shareModeOptions}
                        selectedIndex={shareMode === 'overview' ? 1 : 0}
                        onChange={index => {
                            const nextMode =
                                index === 0 ? 'detail' : 'overview';
                            trigger(
                                shareMode === nextMode
                                    ? 'tap'
                                    : 'selection',
                            );
                            setShareMode(nextMode);
                        }}
                        raisedTrack
                    />
                </View>
            </View>
            {/* 預覽區的拖曳完全交給內層捲動，避免 Sheet 的 pan 手勢搶走捲動 */}
            <SheetGestureBlocker>
                <ScrollView
                    style={[
                        styles.previewScroll,
                        { maxHeight: previewMaxHeight },
                    ]}
                    showsVerticalScrollIndicator={false}
                    nestedScrollEnabled
                    collapsable={false}>
                    <ScrollView
                        key={shareMode}
                        horizontal
                        nestedScrollEnabled
                        showsHorizontalScrollIndicator={false}>
                        <TimetableSharePreview
                            planSlots={planSlots}
                            planCourseCodes={planCourseCodes}
                            conflictSlotKeys={conflictSlotKeys}
                            catalogMetadata={catalogMetadata}
                            width={windowWidth}
                            height={windowHeight}
                            overviewMaxHeight={overviewMaxHeight}
                            mode={shareMode}
                            captureTargetRef={previewCaptureRef}
                            isHistoricalPeriod={isHistoricalPeriod}
                            activeCoursePeriod={activeCoursePeriod}
                        />
                    </ScrollView>
                </ScrollView>
            </SheetGestureBlocker>
            <View onLayout={handleBottomChromeLayout}>
                <View style={styles.actions}>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('分享圖片', { ns: 'timetable' })}
                        disabled={isGenerating}
                        onPress={() => handleOutput('share')}
                        style={[
                            styles.actionButton,
                            { backgroundColor: tonal.primary30 },
                        ]}>
                        {isGenerating ? (
                            <ActivityIndicator color={themeColor} />
                        ) : (
                            <>
                                <Export
                                    weight="duotone"
                                    size={scale(18)}
                                    color={themeColor}
                                />
                                <Text
                                    style={[
                                        styles.actionText,
                                        { color: themeColor },
                                    ]}>
                                    {t('分享', { ns: 'timetable' })}
                                </Text>
                            </>
                        )}
                    </ScalePressable>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('儲存圖片', { ns: 'timetable' })}
                        disabled={isGenerating}
                        onPress={() => handleOutput('save')}
                        style={[
                            styles.actionButton,
                            { backgroundColor: tonal.success15 },
                        ]}>
                        <DownloadSimple
                            weight="duotone"
                            size={scale(18)}
                            color={success}
                        />
                        <Text
                            style={[styles.actionText, { color: success }]}>
                            {t('儲存圖片', { ns: 'timetable' })}
                        </Text>
                    </ScalePressable>
                </View>
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('複製純文字課表', { ns: 'timetable' })}
                    disabled={isGenerating}
                    onPress={handleCopyText}
                    style={styles.textExportButton}>
                    <PhosphorFeatureIcon
                        name="file-text"
                        size={scale(18)}
                        color={themeColor}
                    />
                    <Text
                        style={[styles.actionText, { color: themeColor }]}>
                        {t('複製純文字課表', { ns: 'timetable' })}
                    </Text>
                </ScalePressable>
                <ScalePressable
                    accessibilityRole="button"
                    disabled={isGenerating}
                    onPress={handleCancel}
                    style={styles.cancelButton}>
                    <Text style={styles.cancelText}>
                        {t('取消', { ns: 'timetable' })}
                    </Text>
                </ScalePressable>
            </View>
        </ActionSheet>
    );
});

TimetableShareSheet.displayName = 'TimetableShareSheet';

export default TimetableShareSheet;
