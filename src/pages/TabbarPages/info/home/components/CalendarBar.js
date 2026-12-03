import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { StyleSheet, View, VirtualizedList } from 'react-native';
import Animated, { Easing, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import moment from 'moment';
import { moderateScale, scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';
import { SailboatIcon } from 'phosphor-react-native/src/icons/Sailboat';

import Text from '../../../../../components/AppText';
import ScalePressable from '../../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../contexts/ReducedMotionContext';
import { getWeek } from '../../../../../static/UMCalendar/CalendarConst';
import { UMCalendar } from '../../../../../static/UMCalendar/UMCalendar';
import { trigger } from '../../../../../utils/trigger';
import { buildCalendarSegments, getCurrentSelection, getDisplayDateRange } from './calendarSegments';
import { COAST_WAVE_EDGE, COAST_WAVE_VIEW_BOX } from './coastWave';

const AnimatedCalendarList = Animated.createAnimatedComponent(VirtualizedList);
const CALENDAR_INSET = scale(12);
const BOAT_SIZE = scale(19);
const WAKE_WIDTH = scale(84);
const MAX_WAKE_STEP = scale(44);
const WATER_DRIFT = scale(21);
const WATER_HEIGHT = BOAT_SIZE + verticalScale(8);
const DATE_TOP_GAP = verticalScale(8);
const WATER_OVERLAP = verticalScale(4);
const WATER_TOUCH_HEIGHT = WATER_HEIGHT - WATER_OVERLAP;
const SHALLOW_WAVE = `${COAST_WAVE_EDGE} V38 H0 Z`;
const SAIL_EASING = Easing.inOut(Easing.sin);
const SUMMARY_EASING = Easing.bezier(0.23, 1, 0.32, 1);

const calendarTextProps = {
    adjustsFontSizeToFit: true,
    maxFontSizeMultiplier: 1.2,
    minimumFontScale: 0.75,
    numberOfLines: 1,
};

const getItem = (data, index) => data[index];
const getItemCount = data => data.length;
// 依日期與星期字數估算每格寬度，讓短日期（1/4）與長區間（12/14–17）之間保持均勻間距。
const getCalItemWidth = item => {
    const { isRange, label } = getDisplayDateRange(item);
    const digits = (label.match(/\d/g) || []).length;
    const symbols = label.length - digits;
    const dateWidth = moderateScale(digits * 8.2 + symbols * 5.5);
    const minContentWidth = isRange ? moderateScale(44) : 0;
    return Math.max(48, Math.ceil(Math.max(dateWidth, minContentWidth) + scale(24)));
};
const getCalItemCenter = layout => layout ? CALENDAR_INSET + layout.offset + layout.length / 2 : 0;
const getEventName = (event, isTc) => isTc ? event.summary_cn || event.summary : event.summary;
const spansBeyondSegment = (event, segment) => moment.parseZone(event.startDate).isBefore(segment.startDate)
    || moment.parseZone(event.endDate).isAfter(segment.endDate);

// 依滾動位移找最近的日期格，讓小船停在可見焦點上。
const findNearestCalIndex = (offset, offsets) => {
    'worklet';
    if (!offsets.length) {return 0;}
    let best = 0;
    let bestDist = Math.abs(offsets[0] - offset);
    for (let i = 1; i < offsets.length; i++) {
        const dist = Math.abs(offsets[i] - offset);
        if (dist < bestDist) {
            bestDist = dist;
            best = i;
        }
    }
    return best;
};

const CalendarBar = ({ topInset, onDeepSeaLayout, refreshTrigger = 0, tide, onDateTouchChange }) => {
    const { theme } = useTheme();
    const { black, accentForeground, themeColor, themeColorLight, trueWhite, warning, sand, homeCoast } = theme;
    const { t, i18n } = useTranslation('features');
    const reducedMotion = useAppReducedMotion();
    const calScrollRef = useRef(null);
    const programmaticScrollTimer = useRef(null);
    const segments = useMemo(() => buildCalendarSegments(UMCalendar), []);
    const calItemLayouts = useMemo(() => {
        let offset = 0;

        return segments.map((item, index) => {
            const length = getCalItemWidth(item);
            const layout = { length, offset, index };

            offset += length;
            return layout;
        });
    }, [segments]);

    const [selectDay, setSelectDay] = useState(() => getCurrentSelection(segments));
    const [listWidth, setListWidth] = useState(0);
    const initialIndex = useRef(selectDay).current;
    const lastRefresh = useRef(refreshTrigger);
    const boatCenter = useSharedValue(getCalItemCenter(calItemLayouts[initialIndex]));
    const scrollX = useSharedValue(calItemLayouts[initialIndex]?.offset ?? 0);
    const selectDaySV = useSharedValue(initialIndex);
    const scrollSelectEnabled = useSharedValue(true);
    const itemOffsetsSV = useSharedValue(calItemLayouts.map(layout => layout.offset));
    const itemCentersSV = useSharedValue(calItemLayouts.map(layout => getCalItemCenter(layout)));
    const summaryProgress = useSharedValue(1);
    const wakeStrength = useSharedValue(0);
    const wakeDirection = useSharedValue(1);
    const isTc = i18n.language === 'tc';
    const monthFormatter = useMemo(() => new Intl.DateTimeFormat(isTc ? 'zh-HK' : 'en', {
        timeZone: 'Asia/Macau',
        year: 'numeric',
        month: 'short',
    }), [isTc]);
    const snapOffsets = useMemo(() => calItemLayouts.map(layout => layout.offset), [calItemLayouts]);
    const dateListContentStyle = useMemo(() => {
        const lastLayout = calItemLayouts[calItemLayouts.length - 1];
        // 右側留白讓最後幾個日期也能滾到左焦點，滑停即可選中。
        const paddingRight = listWidth > 0 && lastLayout
            ? Math.max(CALENDAR_INSET, listWidth - CALENDAR_INSET - lastLayout.length)
            : CALENDAR_INSET;

        return [styles.dateListContent, { paddingRight }];
    }, [calItemLayouts, listWidth]);

    useEffect(() => {
        itemOffsetsSV.set(calItemLayouts.map(layout => layout.offset));
        itemCentersSV.set(calItemLayouts.map(layout => getCalItemCenter(layout)));
    }, [calItemLayouts, itemCentersSV, itemOffsetsSV]);

    const selectDayRef = useRef(selectDay);
    selectDayRef.current = selectDay;

    const applySelection = useCallback((index, { animateBoat = false, haptic = true } = {}) => {
        const layout = calItemLayouts[index];
        if (!layout) {return;}

        const center = getCalItemCenter(layout);
        selectDaySV.set(index);
        boatCenter.set(animateBoat && !reducedMotion ? withTiming(center, { duration: 290, easing: SAIL_EASING }) : center);

        if (selectDayRef.current === index) {return;}
        selectDayRef.current = index;
        if (haptic) {trigger('selection');}
        setSelectDay(index);
        if (!reducedMotion) {
            summaryProgress.set(0.45);
            summaryProgress.set(withTiming(1, { duration: 150, easing: SUMMARY_EASING }));
        }
    }, [boatCenter, calItemLayouts, reducedMotion, selectDaySV, summaryProgress]);

    const commitScrollSelection = useCallback(index => {
        applySelection(index, { animateBoat: false, haptic: true });
    }, [applySelection]);

    const handleDateScroll = useAnimatedScrollHandler({
        onScroll: event => {
            const offset = event.contentOffset.x;
            scrollX.set(offset);
            if (!scrollSelectEnabled.get()) {return;}

            const offsets = itemOffsetsSV.get();
            if (!offsets.length) {return;}

            const index = findNearestCalIndex(offset, offsets);
            if (index === selectDaySV.get()) {return;}

            selectDaySV.set(index);
            boatCenter.set(itemCentersSV.get()[index] ?? 0);
            scheduleOnRN(commitScrollSelection, index);
        },
    });
    useAnimatedReaction(
        () => boatCenter.get() - scrollX.get(),
        (position, previous) => {
            if (reducedMotion || previous === null) {return;}
            const distance = position - previous;
            // 刷新或初始定位可跳過多個日期，水痕只回應連續位移。
            if (Math.abs(distance) < 0.4 || Math.abs(distance) > MAX_WAKE_STEP) {return;}
            wakeDirection.set(distance > 0 ? 1 : -1);
            wakeStrength.set(Math.max(wakeStrength.get(), Math.min(1, 0.52 + Math.abs(distance) / 16)));
            wakeStrength.set(withTiming(0, { duration: 540 }));
        },
    );
    const waterStyle = useAnimatedStyle(() => ({
        transform: [
            { translateX: tide.get() * WATER_DRIFT },
            { translateY: tide.get() * 2.2 },
        ],
    }));
    const boatStyle = useAnimatedStyle(() => ({
        transform: [
            { translateX: boatCenter.get() - scrollX.get() - WAKE_WIDTH / 2 },
            { translateY: tide.get() * 2 },
        ],
    }));
    const sailStyle = useAnimatedStyle(() => ({
        transform: [{ rotate: `${tide.get() * 5}deg` }],
    }));
    const wakeStyle = useAnimatedStyle(() => ({
        opacity: reducedMotion ? 0 : wakeStrength.get(),
        transform: [{ scaleX: wakeDirection.get() }],
    }));
    const summaryStyle = useAnimatedStyle(() => ({
        opacity: reducedMotion ? 1 : summaryProgress.get(),
        transform: [{ translateY: reducedMotion ? 0 : (1 - summaryProgress.get()) * 4 }],
    }));

    useEffect(() => {
        if (lastRefresh.current === refreshTrigger) {return;}
        lastRefresh.current = refreshTrigger;
        const index = getCurrentSelection(segments);
        const layout = calItemLayouts[index];
        if (!layout) {return;}

        // 下拉刷新一律回到當前／下一個日程，即使用戶先前橫滑到其他日子。
        scrollSelectEnabled.set(false);
        applySelection(index, { animateBoat: false, haptic: false });
        summaryProgress.set(1);
        scrollX.set(layout.offset);
        calScrollRef.current?.scrollToOffset({ offset: layout.offset, animated: false });
        scrollSelectEnabled.set(true);
    }, [applySelection, calItemLayouts, refreshTrigger, scrollSelectEnabled, scrollX, segments, summaryProgress]);

    useEffect(() => {
        if (reducedMotion) {boatCenter.set(getCalItemCenter(calItemLayouts[selectDay]));}
    }, [boatCenter, calItemLayouts, reducedMotion, selectDay]);

    const handleDateTouchStart = useCallback(() => onDateTouchChange?.(true), [onDateTouchChange]);
    const handleDateTouchEnd = useCallback(() => onDateTouchChange?.(false), [onDateTouchChange]);
    useEffect(() => handleDateTouchEnd, [handleDateTouchEnd]);

    const finishProgrammaticScroll = useCallback(() => {
        if (programmaticScrollTimer.current) {
            clearTimeout(programmaticScrollTimer.current);
            programmaticScrollTimer.current = null;
        }
        scrollSelectEnabled.set(true);
        const index = findNearestCalIndex(scrollX.get(), itemOffsetsSV.get());
        applySelection(index, { animateBoat: false, haptic: false });
    }, [applySelection, itemOffsetsSV, scrollSelectEnabled, scrollX]);

    useEffect(() => () => {
        if (programmaticScrollTimer.current) {
            clearTimeout(programmaticScrollTimer.current);
        }
    }, []);

    const selectDate = index => {
        const layout = calItemLayouts[index];
        if (!layout) {return;}

        scrollSelectEnabled.set(false);
        if (index !== selectDay) {
            applySelection(index, { animateBoat: true, haptic: true });
        }
        calScrollRef.current?.scrollToOffset({
            offset: layout.offset,
            animated: !reducedMotion,
        });
        if (reducedMotion) {
            finishProgrammaticScroll();
            return;
        }
        // 部分平台 scrollToOffset 未必觸發 momentum end，超時後恢復滾動選中。
        if (programmaticScrollTimer.current) {
            clearTimeout(programmaticScrollTimer.current);
        }
        programmaticScrollTimer.current = setTimeout(finishProgrammaticScroll, 360);
    };

    const handleScrollBeginDrag = useCallback(() => {
        scrollSelectEnabled.set(true);
    }, [scrollSelectEnabled]);

    const handleScrollEnd = useCallback(() => {
        finishProgrammaticScroll();
    }, [finishProgrammaticScroll]);

    const handleListLayout = useCallback(event => {
        const width = event.nativeEvent.layout.width;
        setListWidth(prev => (Math.abs(prev - width) < 0.5 ? prev : width));
    }, []);

    const renderCal = (item, index) => {
        const { start: startDate, last: lastDate, isRange: isDateRange, label: displayDate } = getDisplayDateRange(item);
        const displayWeek = isDateRange ? `${getWeek(startDate)}–${getWeek(lastDate)}` : getWeek(startDate);
        const isThisDateSelected = selectDay === index;
        const { isImportant } = item;
        const accessibleDate = isDateRange ? `${startDate.format('YYYY-MM-DD')} – ${lastDate.format('YYYY-MM-DD')}` : startDate.format('YYYY-MM-DD');
        const eventNames = item.events.map(event => getEventName(event, isTc));
        const textColor = isThisDateSelected ? accentForeground : black.second;

        return (
            <ScalePressable
                style={[styles.dateButton, { width: getCalItemWidth(item) }]}
                accessibilityRole="button"
                accessibilityState={{ selected: isThisDateSelected }}
                accessibilityLabel={[accessibleDate, ...eventNames, isImportant ? t('重要日期') : null].filter(Boolean).join(' · ')}
                onPress={() => selectDate(index)}>
                <View style={styles.dateContent}>
                    <View style={styles.dateLabelWrap}>
                        <Text {...calendarTextProps} style={[styles.date, isThisDateSelected && styles.selectedDate, { color: textColor }]}>
                            {displayDate}
                        </Text>
                        {isImportant ? (
                            <View style={[styles.importantDot, { backgroundColor: warning }]} />
                        ) : null}
                    </View>
                    <Text {...calendarTextProps} style={[styles.week, { color: textColor }]}>
                        {displayWeek}
                    </Text>
                </View>
            </ScalePressable>
        );
    };

    const selected = segments[selectDay];
    if (!selected) {return null;}
    const { primaryEvent, secondaryEvents } = selected;
    const title = getEventName(primaryEvent, isTc);
    const translation = isTc ? primaryEvent.summary : primaryEvent.summary_cn;
    const month = monthFormatter.format(new Date(selected.startDate));
    const fullRange = secondaryEvents.length === 0 && spansBeyondSegment(primaryEvent, selected)
        ? getDisplayDateRange(primaryEvent).label
        : null;
    const concurrentEvents = secondaryEvents.map(event => {
        const name = getEventName(event, isTc);
        if (!spansBeyondSegment(event, selected)) {return name;}
        const { label } = getDisplayDateRange(event);
        return isTc ? `${name}（${label}）` : `${name} (${label})`;
    });

    return [
        <View key="dates" onLayout={onDeepSeaLayout} style={{ paddingTop: topInset }}>
            <View
                style={styles.dateTrack}
                onTouchStart={handleDateTouchStart}
                onTouchEnd={handleDateTouchEnd}
                onTouchCancel={handleDateTouchEnd}>
                <AnimatedCalendarList
                    data={segments}
                    ref={calScrollRef}
                    style={styles.dateList}
                    contentContainerStyle={dateListContentStyle}
                    initialNumToRender={12}
                    windowSize={4}
                    initialScrollIndex={initialIndex}
                    getItemLayout={(_, index) => calItemLayouts[index]}
                    renderItem={({ item, index }) => renderCal(item, index)}
                    horizontal
                    nestedScrollEnabled
                    directionalLockEnabled
                    showsHorizontalScrollIndicator={false}
                    snapToOffsets={snapOffsets}
                    decelerationRate="normal"
                    onLayout={handleListLayout}
                    onScroll={handleDateScroll}
                    onScrollBeginDrag={handleScrollBeginDrag}
                    onScrollEndDrag={handleScrollEnd}
                    onMomentumScrollEnd={handleScrollEnd}
                    scrollEventThrottle={16}
                    getItem={getItem}
                    getItemCount={getItemCount}
                    keyExtractor={(item, index) => item.startDate + index}
                />
                <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.water}>
                    <Animated.View style={[styles.swell, waterStyle]}>
                        <Svg width="100%" height="100%" viewBox={COAST_WAVE_VIEW_BOX} preserveAspectRatio="none">
                            <Defs>
                                <LinearGradient id="calendar-swell" x1="0%" y1="0%" x2="0%" y2="100%">
                                    <Stop offset="0%" stopColor={themeColor} stopOpacity={0.14} />
                                    <Stop offset="42%" stopColor={themeColor} stopOpacity={0} />
                                </LinearGradient>
                            </Defs>
                            <Path d={SHALLOW_WAVE} fill={homeCoast.shallow} />
                            <Path d={SHALLOW_WAVE} fill="url(#calendar-swell)" />
                            <Path d={COAST_WAVE_EDGE} fill="none" stroke={theme.isLight ? trueWhite : themeColorLight} strokeOpacity={0.68} strokeWidth={1.15} />
                        </Svg>
                    </Animated.View>
                    <Animated.View style={[styles.boat, boatStyle]}>
                        <Animated.View style={[styles.wake, wakeStyle]}>
                            <Svg width={WAKE_WIDTH} height={verticalScale(10)} viewBox="0 0 84 12" preserveAspectRatio="none">
                                <Path d="M6 5 C16 9 25 2 33 3 Q40 3 44 5 M17 9 C26 12 31 7 36 8 Q41 8 45 7" fill="none" stroke={trueWhite} strokeOpacity={0.9} strokeLinecap="round" strokeWidth={1.5} />
                                <Path d="M3 8 Q8 11 13 9 M24 5 Q28 4 32 5" fill="none" stroke={accentForeground} strokeOpacity={0.48} strokeLinecap="round" strokeWidth={1} />
                            </Svg>
                        </Animated.View>
                        <View style={styles.ripple}>
                            <Svg width={scale(42)} height={verticalScale(7)} viewBox="0 0 42 9" preserveAspectRatio="none">
                                <Path d="M4 5 C10 7 16 2 23 3 S33 5 38 3 M12 8 Q19 5 29 7" fill="none" stroke={trueWhite} strokeOpacity={0.8} strokeLinecap="round" strokeWidth={1.4} />
                            </Svg>
                        </View>
                        <Animated.View style={[styles.sail, sailStyle]}>
                            <SailboatIcon size={BOAT_SIZE} weight="fill" color={sand} />
                            <SailboatIcon size={BOAT_SIZE} weight="regular" color={accentForeground} style={StyleSheet.absoluteFill} />
                        </Animated.View>
                    </Animated.View>
                </View>
            </View>
        </View>,
        <View key="summary" style={[styles.summaryBand, { backgroundColor: homeCoast.shallow }]}>
            <Animated.View style={[styles.summary, summaryStyle]}>
                <View style={styles.summaryRow}>
                    <Text selectable style={[styles.summaryTitle, { color: black.main }]}>{title}</Text>
                    <Text style={[styles.month, { color: black.second }]}>{fullRange ? `${month} · ${fullRange}` : month}</Text>
                </View>
                {translation && translation !== title ? (
                    <Text selectable style={[styles.summaryTranslation, { color: black.second }]}>{translation}</Text>
                ) : null}
                {concurrentEvents.length ? (
                    <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.summaryTranslation, { color: black.second }]}>
                        {t('同時：{{events}}', { defaultValue: '同時：{{events}}', events: concurrentEvents.join(isTc ? '、' : ', ') })}
                    </Text>
                ) : null}
            </Animated.View>
        </View>,
    ];
};

const styles = StyleSheet.create({
    dateTrack: { position: 'relative' },
    dateList: { flexGrow: 0 },
    dateListContent: { paddingHorizontal: CALENDAR_INSET },
    dateButton: { paddingTop: DATE_TOP_GAP, paddingBottom: WATER_TOUCH_HEIGHT, paddingHorizontal: scale(4), alignItems: 'center' },
    dateContent: { width: '100%', minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    dateLabelWrap: { position: 'relative', maxWidth: '100%' },
    date: { ...uiStyle.defaultText, fontSize: moderateScale(13), fontVariant: ['tabular-nums'], fontWeight: '500' },
    selectedDate: { fontWeight: '700' },
    week: { ...uiStyle.defaultText, fontSize: moderateScale(9), marginTop: verticalScale(1) },
    importantDot: { position: 'absolute', top: -scale(1), right: -scale(6), width: scale(4), height: scale(4), borderRadius: scale(2) },
    water: { position: 'absolute', left: 0, right: 0, bottom: 0, height: WATER_HEIGHT, overflow: 'hidden' },
    swell: { position: 'absolute', left: -WATER_DRIFT, right: -WATER_DRIFT, top: 0, bottom: -verticalScale(4) },
    boat: { position: 'absolute', left: 0, top: verticalScale(2.5), width: WAKE_WIDTH },
    wake: { position: 'absolute', top: BOAT_SIZE - verticalScale(4) },
    ripple: { position: 'absolute', left: (WAKE_WIDTH - scale(42)) / 2, top: BOAT_SIZE - verticalScale(3) },
    sail: { alignSelf: 'center' },
    summaryBand: { paddingBottom: verticalScale(3) },
    summary: { marginHorizontal: CALENDAR_INSET, marginTop: verticalScale(1), gap: verticalScale(1) },
    summaryRow: { flexDirection: 'row', alignItems: 'baseline', gap: scale(8) },
    summaryTitle: { ...uiStyle.defaultText, fontSize: moderateScale(14), fontWeight: '600', flex: 1 },
    month: { ...uiStyle.defaultText, fontSize: moderateScale(10), textAlign: 'right' },
    summaryTranslation: { ...uiStyle.defaultText, fontSize: moderateScale(11) },
});

export default CalendarBar;
