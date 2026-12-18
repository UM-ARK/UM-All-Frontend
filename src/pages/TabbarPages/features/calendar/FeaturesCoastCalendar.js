import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useForeground } from '../../../../utils/useForeground';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    Easing,
    cancelAnimation,
    cubicBezier,
    interpolate,
    useAnimatedReaction,
    useAnimatedStyle,
    useDerivedValue,
    useSharedValue,
    withRepeat,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import moment from 'moment';
import { moderateScale, scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';
import { SailboatIcon } from 'phosphor-react-native/src/icons/Sailboat';
import { CaretDown } from 'phosphor-react-native/src/icons/CaretDown';
import { CaretLeft } from 'phosphor-react-native/src/icons/CaretLeft';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { themes, uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { getWeekLiteral } from '../../../../static/UMCalendar/CalendarConst';
import { trigger } from '../../../../utils/trigger';
import { COAST_WAVE_EDGE, COAST_WAVE_VIEW_BOX } from '../../info/home/components/coastWave';
import {
    buildMonthGrid,
    addDaysKey,
    formatEventDateRange,
    getCalendarMonthBounds,
    getEventsForDate,
    getInitialCalendarDate,
    getWeekDayColumn,
    listYearMonths,
    shiftYearMonth,
} from './nauticalCalendar';
import { LighthouseBeaconIcon } from './NauticalSymbols';
import CoastSky, { SKY_GAP } from './CoastSky';

const WATER_DRIFT = scale(21);
const BOAT_SIZE = scale(19);
const WAKE_WIDTH = scale(84);
const WATER_HEIGHT = BOAT_SIZE + verticalScale(8);
const SAIL_EASING = Easing.inOut(Easing.sin);
const SHALLOW_WAVE = `${COAST_WAVE_EDGE} V38 H0 Z`;
const TIDE_HEIGHT = verticalScale(15);
const TIDE_REACH = verticalScale(7);
const WATER_FILL = `${COAST_WAVE_EDGE} V0 H0 Z`;
const SPAN_PILL_HEIGHT = verticalScale(13.5);
const LANE_HEIGHT = verticalScale(16.5);
const WEEK_ROW_HEIGHT = verticalScale(5) * 2 + scale(26) + LANE_HEIGHT;
const WEEK_HEAD_HEIGHT = moderateScale(12) + verticalScale(2);
const PAGER_COMMIT_RATIO = 0.22;
const PAGER_SPRING = {
    duration: 340,
    dampingRatio: 0.9,
    overshootClamping: true,
};
const PAGER_HEIGHT_TRANSITION = {
    transitionProperty: 'height',
    transitionDuration: 340,
    transitionTimingFunction: cubicBezier(0.32, 0.72, 0, 1),
};

/** Apple UIScrollView 慣性投影：短距快甩也能切月。 */
function project(velocity, decelerationRate = 0.997) {
    'worklet';
    return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberband(overshoot, dimension, constant = 0.55) {
    'worklet';
    if (dimension <= 0) {
        return 0;
    }
    return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

function clampPagerX(x, width, count) {
    'worklet';
    const minX = -Math.max(0, count - 1) * width;
    const maxX = 0;
    if (width <= 0) {
        return x;
    }
    if (x > maxX) {
        return maxX + rubberband(x - maxX, width);
    }
    if (x < minX) {
        return minX - rubberband(minX - x, width);
    }
    return x;
}

function formatMonthTitle(ym, isTc) {
    if (isTc) {
        return `${ym.slice(0, 4)}年${parseInt(ym.slice(5, 7), 10)}月`;
    }
    return new Intl.DateTimeFormat('en', { timeZone: 'Asia/Macau', year: 'numeric', month: 'long' }).format(new Date(`${ym}-01T00:00:00+08:00`));
}

function settlePagerIndex(startIndex, translationX, velocityX, width, count) {
    'worklet';
    if (width <= 0 || count <= 1) {
        return startIndex;
    }
    const projected = translationX + project(velocityX);
    const fingerRatio = -translationX / width;
    const projectedRatio = -projected / width;
    let shift = Math.round(projectedRatio);
    if (shift === 0 && Math.abs(fingerRatio) >= PAGER_COMMIT_RATIO) {
        shift = fingerRatio > 0 ? 1 : -1;
    }
    shift = Math.max(-1, Math.min(1, shift));
    return Math.max(0, Math.min(count - 1, startIndex + shift));
}

const TidalShoreline = ({ phase, shallow, beach, wetSand, foam }) => {
    const water = useAnimatedStyle(() => {
        const reach = (1 - Math.cos(phase.get() * Math.PI * 2)) / 2;
        return { transform: [{ translateY: reach * TIDE_REACH }] };
    });
    const wet = useAnimatedStyle(() => {
        const progress = phase.get();
        // 退潮時先移走水面，讓沙灘保留一段較深的濕痕。
        const reach = interpolate(progress, [0, 0.5, 0.77, 0.98, 1], [0, 1, 1, 0, 0]);
        const opacity = interpolate(progress, [0, 0.16, 0.44, 0.74, 0.98, 1], [0, 0.2, 1, 1, 0, 0]);
        return { opacity, transform: [{ translateY: reach * TIDE_REACH + 2 }] };
    });

    return (
        <View style={[styles.tidalShoreline, { backgroundColor: beach }]}>
            <Animated.View pointerEvents="none" style={[styles.tideStrip, wet]}>
                <Svg width="100%" height="100%" viewBox={COAST_WAVE_VIEW_BOX} preserveAspectRatio="none">
                    <Path d={WATER_FILL} fill={wetSand} />
                </Svg>
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.tideStrip, water]}>
                <Svg width="100%" height="100%" viewBox={COAST_WAVE_VIEW_BOX} preserveAspectRatio="none">
                    <Path d={WATER_FILL} fill={shallow} />
                    <Path d={COAST_WAVE_EDGE} fill="none" stroke={foam} strokeOpacity={0.64} strokeWidth={1.1} />
                </Svg>
            </Animated.View>
        </View>
    );
};

const MonthWeeks = React.memo(function MonthWeeks({
    rows,
    isTc,
    containerWidth,
    spanTokens,
    selectedBg,
    selectedText,
    trueWhite,
    black,
    coastCalendar,
    onSelectDate,
    onHeight,
}) {
    return (
        <View
            onLayout={event => {
                const height = event.nativeEvent.layout.height;
                if (height > 0) {
                    onHeight?.(height);
                }
            }}>
            {rows.map(row => (
                <View key={row.weekIndex} style={styles.weekRow}>
                    <View style={styles.dayColumns}>
                        {row.days.map(day => {
                            const names = day.events.map(ev => (isTc ? ev.shortCn : ev.shortEn)).filter(Boolean).join(isTc ? '、' : ', ');
                            return (
                                <ScalePressable
                                    key={day.dateKey}
                                    style={styles.dayColumn}
                                    delayPressIn={80}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: day.isSelected }}
                                    accessibilityLabel={names ? `${day.dateKey} ${names}` : day.dateKey}
                                    onPress={() => onSelectDate(day.dateKey)}>
                                    <View style={styles.dayTop}>
                                        <View
                                            style={[
                                                styles.dayBadge,
                                                day.isSelected ? { backgroundColor: selectedBg } : null,
                                                day.isToday && !day.isSelected ? { borderColor: selectedBg } : null,
                                            ]}>
                                            <Text
                                                style={[
                                                    styles.dayNumber,
                                                    { color: day.isSelected ? selectedText : black.main },
                                                    !day.isCurrentMonth && !day.isSelected ? { opacity: coastCalendar.adjacentDayOpacity } : null,
                                                ]}>
                                                {day.dayNumber}
                                            </Text>
                                        </View>
                                        {day.topMark === 'beacon' ? (
                                            <View style={styles.markIcon}>
                                                <LighthouseBeaconIcon size={scale(9)} color={coastCalendar.beacon} coreColor={trueWhite} />
                                            </View>
                                        ) : null}
                                    </View>
                                    <View style={{ height: LANE_HEIGHT }} />
                                </ScalePressable>
                            );
                        })}
                    </View>
                    <View pointerEvents="none" style={styles.spanOverlay}>
                        {containerWidth > 0 ? row.spans.map(span => {
                            const tokens = spanTokens[span.kind] || spanTokens.day;
                            const continued = span.contLeft || span.contRight;
                            const colWidth = containerWidth / 7;
                            return (
                                <View
                                    key={`${row.weekIndex}-${span.id}-${span.startCol}`}
                                    style={[
                                        styles.spanSlot,
                                        {
                                            left: span.startCol * colWidth,
                                            width: span.spanLen * colWidth,
                                        },
                                    ]}>
                                    <View
                                        style={[
                                            styles.spanPill,
                                            {
                                                backgroundColor: tokens.bg,
                                                borderColor: tokens.border,
                                                borderWidth: span.isActive ? 1.5 : 1,
                                                borderStyle: continued ? 'dashed' : 'solid',
                                                borderTopLeftRadius: span.contLeft ? 0 : scale(6),
                                                borderBottomLeftRadius: span.contLeft ? 0 : scale(6),
                                                borderTopRightRadius: span.contRight ? 0 : scale(6),
                                                borderBottomRightRadius: span.contRight ? 0 : scale(6),
                                            },
                                        ]}>
                                        <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.spanLabel, { color: tokens.text }]}>
                                            {`${span.contLeft ? '◀ ' : ''}${span.label}${span.contRight ? ' ▶' : ''}`}
                                        </Text>
                                    </View>
                                </View>
                            );
                        }) : null}
                    </View>
                </View>
            ))}
        </View>
    );
});

const FeaturesCoastCalendar = forwardRef(function FeaturesCoastCalendar({ coast, progress, events, onOpenDates, onExpandedChange, scrollGesture, deepExtraHeightSV }, ref) {
    const { theme: appTheme } = useTheme();
    // 夜晚的深藍海面沿用深色校曆文字及標記，服務卡片仍跟隨 App 主題。
    const theme = coast.moon ? themes.dark : appTheme;
    const { coastCalendar, black, accentForeground, themeColor, themeColorLight, trueWhite, sand, disabled } = theme;
    const { t, i18n } = useTranslation('features');
    const active = useForeground(useIsFocused());
    const reducedMotion = useAppReducedMotion();
    const isTc = i18n.language === 'tc';

    const bounds = useMemo(() => getCalendarMonthBounds(events), [events]);
    const todayKey = useMemo(() => moment().format('YYYY-MM-DD'), []);
    const minYM = bounds.minYM || todayKey.slice(0, 7);
    const maxYM = bounds.maxYM || todayKey.slice(0, 7);
    const initialDate = useMemo(() => getInitialCalendarDate(events, todayKey), [events, todayKey]);

    const [viewYM, setViewYM] = useState(() => initialDate.slice(0, 7));
    const [selectedDate, setSelectedDate] = useState(() => initialDate);
    const [containerWidth, setContainerWidth] = useState(0);
    const [expanded, setExpanded] = useState(false);

    const selectedDateRef = useRef(selectedDate);
    const reducedMotionRef = useRef(reducedMotion);
    reducedMotionRef.current = reducedMotion;
    const prevColRef = useRef(null);

    const expandProgress = useSharedValue(0);
    const measuredCalendarHeight = useSharedValue(0);
    const dragStartProgress = useSharedValue(0);
    const phase = useSharedValue(0);
    const tide = useDerivedValue(() => Math.sin(phase.get() * Math.PI * 4));
    const boatX = useSharedValue(0);
    const wakeStrength = useSharedValue(0);
    const wakeDirection = useSharedValue(1);
    const reducedMotionSV = useSharedValue(reducedMotion);

    useEffect(() => {
        reducedMotionSV.set(reducedMotion);
    }, [reducedMotion, reducedMotionSV]);

    useEffect(() => {
        phase.set(0);
        if (active && !reducedMotion) {
            phase.set(withRepeat(withTiming(1, { duration: 8000, easing: Easing.linear }), -1));
        }
        return () => cancelAnimation(phase);
    }, [active, phase, reducedMotion]);

    const pageMonths = useMemo(() => listYearMonths(minYM, maxYM), [minYM, maxYM]);
    const pageIndex = Math.max(0, pageMonths.indexOf(viewYM));
    const nearbyMonths = useMemo(() => {
        const months = [];
        [pageIndex - 2, pageIndex - 1, pageIndex, pageIndex + 1, pageIndex + 2].forEach(index => {
            const ym = pageMonths[index];
            if (ym) {
                months.push(ym);
            }
        });
        return months;
    }, [pageIndex, pageMonths]);
    const gridsByMonth = useMemo(() => {
        const map = {};
        nearbyMonths.forEach(ym => {
            map[ym] = buildMonthGrid({ yearMonth: ym, events, selectedDate, todayKey, isTc });
        });
        return map;
    }, [nearbyMonths, events, selectedDate, todayKey, isTc]);
    const dayEvents = useMemo(() => getEventsForDate(selectedDate, events), [selectedDate, events]);
    const primaryEvent = dayEvents.find(event => event.clock) || dayEvents[0] || null;
    const upcoming = useMemo(() => {
        if (selectedDate !== todayKey || primaryEvent) {
            return null;
        }
        const limit = addDaysKey(todayKey, 7);
        return events.find(event => event.registry && event.startKey > todayKey && event.startKey <= limit);
    }, [events, primaryEvent, selectedDate, todayKey]);

    const title = primaryEvent?.boundary
        ? primaryEvent.heading[isTc ? 'zh' : 'en']
        : primaryEvent
        ? (isTc ? primaryEvent.summary_cn || primaryEvent.summary : primaryEvent.summary)
        : t('日常教學／校園日');
    const translation = primaryEvent
        ? (isTc ? primaryEvent.summary : primaryEvent.summary_cn)
        : null;
    const monthLabel = useMemo(
        () => new Intl.DateTimeFormat(isTc ? 'zh-HK' : 'en', { timeZone: 'Asia/Macau', year: 'numeric', month: 'short' }).format(new Date(`${selectedDate}T00:00:00+08:00`)),
        [isTc, selectedDate],
    );
    const rangeLabel = primaryEvent
        ? formatEventDateRange(primaryEvent.startKey, primaryEvent.endKey, isTc)
        : `${parseInt(selectedDate.slice(5, 7), 10)}/${parseInt(selectedDate.slice(8, 10), 10)}`;
    const registryDetail = primaryEvent?.period?.map(value => {
        const pattern = (isTc ? 'M月D日' : 'D MMM') + (value.includes('T') ? ' HH:mm' : '');
        return moment.parseZone(value).locale('en').format(pattern);
    }).join(isTc ? ' 至 ' : ' – ');
    const spanTokens = {
        exam: { bg: coastCalendar.examBg, border: coastCalendar.examBorder, text: coastCalendar.examText },
        study: { bg: coastCalendar.studyBg, border: coastCalendar.studyBorder, text: coastCalendar.studyText },
        rec: { bg: coastCalendar.recessBg, border: coastCalendar.recessBorder, text: coastCalendar.recessText },
        day: { bg: coastCalendar.dayBg, border: coastCalendar.dayBorder, text: coastCalendar.dayText },
    };

    const panRef = useRef(null);
    const viewYMRef = useRef(viewYM);
    viewYMRef.current = viewYM;
    const pageMonthsRef = useRef(pageMonths);
    pageMonthsRef.current = pageMonths;

    const pagerX = useSharedValue(0);
    const pagerStartX = useSharedValue(0);
    const pagerWidthSV = useSharedValue(0);
    const pagerIndexSV = useSharedValue(pageIndex);
    const pagerCountSV = useSharedValue(pageMonths.length);

    const [monthHeights, setMonthHeights] = useState({});
    const recordMonthHeight = useCallback((ym, height) => {
        setMonthHeights(prev => (
            Math.abs((prev[ym] || 0) - height) < 0.5 ? prev : { ...prev, [ym]: height }
        ));
    }, []);
    const pagerHeight = useMemo(() => {
        const current = monthHeights[viewYM];
        if (current > 0) {
            return current;
        }
        const weekCount = (gridsByMonth[viewYM] || []).length || 5;
        return weekCount * WEEK_ROW_HEIGHT + WEEK_HEAD_HEIGHT;
    }, [gridsByMonth, monthHeights, viewYM]);
    const pagerHeightRef = useRef(pagerHeight);
    pagerHeightRef.current = pagerHeight;
    const chromeTopRef = useRef(0);
    const chromeBottomRef = useRef(0);

    const publishMeasuredHeight = useCallback(animated => {
        const total = chromeTopRef.current + chromeBottomRef.current + pagerHeightRef.current;
        if (total <= 0) {
            return;
        }
        const current = measuredCalendarHeight.get();
        if (Math.abs(current - total) < 0.5) {
            return;
        }
        if (!animated || reducedMotionRef.current || current < 1) {
            measuredCalendarHeight.set(total);
            return;
        }
        measuredCalendarHeight.set(withSpring(total, PAGER_SPRING));
    }, [measuredCalendarHeight]);

    const recordChromeHeight = useCallback((slot, height) => {
        if (height <= 0) {
            return;
        }
        const prev = slot === 'top' ? chromeTopRef.current : chromeBottomRef.current;
        if (Math.abs(prev - height) < 0.5) {
            return;
        }
        if (slot === 'top') {
            chromeTopRef.current = height;
        } else {
            chromeBottomRef.current = height;
        }
        publishMeasuredHeight(true);
    }, [publishMeasuredHeight]);

    useLayoutEffect(() => {
        pagerHeightRef.current = pagerHeight;
        publishMeasuredHeight(true);
    }, [pagerHeight, publishMeasuredHeight]);

    useEffect(() => {
        pagerCountSV.set(pageMonths.length);
    }, [pageMonths.length, pagerCountSV]);

    useLayoutEffect(() => {
        if (containerWidth <= 0) {
            return;
        }
        pagerWidthSV.set(containerWidth);
        pagerX.set(-pagerIndexSV.get() * containerWidth);
    }, [containerWidth, pagerIndexSV, pagerWidthSV, pagerX]);

    const movePagerToYM = useCallback((targetYM, animated) => {
        const page = pageMonthsRef.current.indexOf(targetYM);
        if (page < 0) {
            return;
        }
        pagerIndexSV.set(page);
        const width = pagerWidthSV.get();
        if (width <= 0) {
            return;
        }
        const targetX = -page * width;
        if (!animated || reducedMotionRef.current) {
            cancelAnimation(pagerX);
            pagerX.set(targetX);
            return;
        }
        pagerX.set(withSpring(targetX, PAGER_SPRING));
    }, [pagerIndexSV, pagerWidthSV, pagerX]);

    const animateToMonth = useCallback(targetYM => {
        if (!targetYM || targetYM === viewYMRef.current) {
            return;
        }
        movePagerToYM(targetYM, true);
        setViewYM(targetYM);
    }, [movePagerToYM]);

    const commitPagerIndexJS = useCallback(index => {
        const ym = pageMonthsRef.current[index];
        if (!ym || ym === viewYMRef.current) {
            return;
        }
        trigger('selection');
        setViewYM(ym);
    }, []);

    const selectDate = useCallback(dateKey => {
        if (!dateKey) {
            return;
        }
        const dateYM = dateKey.slice(0, 7);
        if (dateYM !== viewYMRef.current && dateYM >= minYM && dateYM <= maxYM) {
            animateToMonth(dateYM);
        }
        if (selectedDateRef.current === dateKey) {
            return;
        }
        selectedDateRef.current = dateKey;
        trigger('selection');
        setSelectedDate(dateKey);
    }, [animateToMonth, maxYM, minYM]);

    const canPrev = viewYM > minYM;
    const canNext = viewYM < maxYM;
    const goMonth = useCallback(delta => {
        const next = shiftYearMonth(viewYMRef.current, delta);
        const clamped = next < minYM ? minYM : next > maxYM ? maxYM : next;
        if (clamped === viewYMRef.current) {
            return;
        }
        trigger('tap');
        animateToMonth(clamped);
    }, [animateToMonth, maxYM, minYM]);
    const goToday = useCallback(() => {
        const target = getInitialCalendarDate(events, todayKey);
        const ym = target.slice(0, 7);
        movePagerToYM(ym, false);
        setViewYM(ym);
        selectedDateRef.current = target;
        setSelectedDate(target);
        trigger('tap');
    }, [events, movePagerToYM, todayKey]);
    const showTodayPill = viewYM !== todayKey.slice(0, 7) || selectedDate !== todayKey;
    const springConfig = useCallback(velocity => ({
        damping: 26,
        stiffness: 280,
        mass: 0.85,
        velocity,
    }), []);

    const expand = useCallback(() => {
        if (expandProgress.get() > 0.5) {
            return;
        }
        setExpanded(true);
        onExpandedChange?.(true);
        if (reducedMotionRef.current) {
            expandProgress.set(1);
        } else {
            expandProgress.set(withSpring(1, springConfig(0)));
        }
        trigger('selection');
    }, [expandProgress, onExpandedChange, springConfig]);

    const collapse = useCallback(() => {
        if (expandProgress.get() < 0.05) {
            return;
        }
        setExpanded(false);
        onExpandedChange?.(false);
        if (reducedMotionRef.current) {
            expandProgress.set(0);
        } else {
            expandProgress.set(withSpring(0, springConfig(0)));
        }
    }, [expandProgress, onExpandedChange, springConfig]);

    useImperativeHandle(ref, () => ({
        jumpToDate(dateKey) {
            const ym = String(dateKey).slice(0, 7);
            const clampedYM = ym < minYM ? minYM : ym > maxYM ? maxYM : ym;
            movePagerToYM(clampedYM, false);
            setViewYM(clampedYM);
            selectedDateRef.current = dateKey;
            setSelectedDate(dateKey);
            setExpanded(true);
            onExpandedChange?.(true);
            if (reducedMotionRef.current) {
                expandProgress.set(1);
            } else {
                expandProgress.set(withSpring(1, springConfig(0)));
            }
            trigger('selection');
        },
        expand,
        collapse,
        isExpanded() {
            return expandProgress.get() > 0.5;
        },
    }), [collapse, expand, expandProgress, minYM, maxYM, movePagerToYM, onExpandedChange, springConfig]);

    useEffect(() => {
        if (containerWidth <= 0) {
            return;
        }
        const col = getWeekDayColumn(selectedDate);
        const target = ((col + 0.5) * containerWidth) / 7;
        if (prevColRef.current === null) {
            boatX.set(target);
            prevColRef.current = col;
            return;
        }
        if (prevColRef.current !== col) {
            const dir = col > prevColRef.current ? 1 : -1;
            prevColRef.current = col;
            if (!reducedMotion) {
                wakeDirection.set(dir);
                wakeStrength.set(1);
                wakeStrength.set(withTiming(0, { duration: 540 }));
            }
        }
        boatX.set(reducedMotion ? target : withTiming(target, { duration: 290, easing: SAIL_EASING }));
    }, [boatX, containerWidth, reducedMotion, selectedDate, wakeDirection, wakeStrength]);

    const handleSnapJS = useCallback(open => {
        setExpanded(open);
        onExpandedChange?.(open);
        trigger('selection');
    }, [onExpandedChange]);
    const handleToggleJS = useCallback(open => {
        setExpanded(open);
        onExpandedChange?.(open);
        trigger('tap');
    }, [onExpandedChange]);

    const panGesture = useMemo(() => {
        let pan = Gesture.Pan()
            .withRef(panRef)
            .maxPointers(1)
            .activeOffsetY(expanded ? [-10, 10] : [-9999, 5])
            .failOffsetY(expanded ? [-9999, 9999] : [-6, 9999])
            .failOffsetX(expanded ? [-12, 12] : [-18, 18])
            .onBegin(() => {
                'worklet';
                dragStartProgress.set(expandProgress.get());
            })
            .onUpdate(event => {
                'worklet';
                const height = Math.max(1, measuredCalendarHeight.get());
                const raw = dragStartProgress.get() + event.translationY / height;
                let next = raw;
                if (raw < 0) {
                    next = raw * 0.14;
                } else if (raw > 1) {
                    next = 1 + (raw - 1) * 0.14;
                }
                expandProgress.set(next);
            })
            .onEnd(event => {
                'worklet';
                const height = Math.max(1, measuredCalendarHeight.get());
                const progress = expandProgress.get();
                const velocity = event.velocityY || 0;
                const startOpen = dragStartProgress.get() > 0.5;
                let open = startOpen ? progress > 0.65 : progress > 0.28;
                if (velocity > 280) {
                    open = true;
                } else if (velocity < -280) {
                    open = false;
                }
                const normVel = Math.max(-4, Math.min(4, velocity / height));
                if (reducedMotionSV.get()) {
                    expandProgress.set(open ? 1 : 0);
                } else {
                    expandProgress.set(withSpring(open ? 1 : 0, {
                        damping: 26,
                        stiffness: 280,
                        mass: 0.85,
                        velocity: normVel,
                    }));
                }
                scheduleOnRN(handleSnapJS, open);
            });
        if (scrollGesture) {
            pan = pan.blocksExternalGesture(scrollGesture);
        }
        return pan;
    }, [dragStartProgress, expandProgress, expanded, handleSnapJS, measuredCalendarHeight, reducedMotionSV, scrollGesture]);

    const pagerPanGesture = useMemo(() => {
        let pan = Gesture.Pan()
            .enabled(expanded && pageMonths.length > 1)
            .maxPointers(1)
            .activeOffsetX([-6, 6])
            .failOffsetY([-14, 14])
            .onBegin(() => {
                'worklet';
                cancelAnimation(pagerX);
                pagerStartX.set(pagerX.get());
            })
            .onUpdate(event => {
                'worklet';
                pagerX.set(clampPagerX(
                    pagerStartX.get() + event.translationX,
                    pagerWidthSV.get(),
                    pagerCountSV.get(),
                ));
            })
            .onEnd(event => {
                'worklet';
                const width = pagerWidthSV.get();
                const startIndex = pagerIndexSV.get();
                const target = settlePagerIndex(
                    startIndex,
                    event.translationX,
                    event.velocityX || 0,
                    width,
                    pagerCountSV.get(),
                );
                const targetX = -target * width;
                if (reducedMotionSV.get() || width <= 0) {
                    pagerX.set(targetX);
                } else {
                    pagerX.set(withSpring(targetX, {
                        duration: 340,
                        dampingRatio: 0.9,
                        overshootClamping: true,
                        velocity: event.velocityX || 0,
                    }));
                }
                if (target !== startIndex) {
                    pagerIndexSV.set(target);
                    scheduleOnRN(commitPagerIndexJS, target);
                }
            })
            .onFinalize((_event, success) => {
                'worklet';
                if (success) {
                    return;
                }
                const width = pagerWidthSV.get();
                const homeX = -pagerIndexSV.get() * width;
                pagerX.set(reducedMotionSV.get() || width <= 0
                    ? homeX
                    : withSpring(homeX, {
                        duration: 340,
                        dampingRatio: 0.9,
                        overshootClamping: true,
                    }));
            });
        if (scrollGesture) {
            pan = pan.blocksExternalGesture(scrollGesture);
        }
        return pan;
    }, [commitPagerIndexJS, expanded, pageMonths.length, pagerCountSV, pagerIndexSV, pagerStartX, pagerWidthSV, pagerX, reducedMotionSV, scrollGesture]);

    const handleTapGesture = useMemo(() => (
        Gesture.Tap()
            .maxDistance(8)
            .requireExternalGestureToFail(panRef)
            .onEnd(() => {
                'worklet';
                const open = expandProgress.get() < 0.5;
                if (reducedMotionSV.get()) {
                    expandProgress.set(open ? 1 : 0);
                } else {
                    expandProgress.set(withSpring(open ? 1 : 0, {
                        damping: 26,
                        stiffness: 280,
                        mass: 0.85,
                    }));
                }
                scheduleOnRN(handleToggleJS, open);
            })
    ), [expandProgress, handleToggleJS, reducedMotionSV]);

    useAnimatedReaction(
        () => Math.max(0, expandProgress.get() * measuredCalendarHeight.get()),
        extra => {
            deepExtraHeightSV?.set(extra);
        },
        [deepExtraHeightSV],
    );

    const gridContainerStyle = useAnimatedStyle(() => ({
        height: Math.max(0, expandProgress.get() * measuredCalendarHeight.get()),
    }));
    const pagerStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: pagerX.get() }],
    }));
    const gridInnerStyle = useAnimatedStyle(() => {
        if (reducedMotionSV.get()) {
            return { opacity: 1 };
        }
        const p = Math.min(1, Math.max(0, expandProgress.get()));
        return {
            opacity: p,
            transform: [{ translateY: (1 - p) * -8 }],
        };
    });
    const caretStyle = useAnimatedStyle(() => ({
        transform: [{ rotate: `${Math.min(1, Math.max(0, expandProgress.get())) * 180}deg` }],
    }));
    const waterStyle = useAnimatedStyle(() => ({
        transform: [
            { translateX: tide.get() * WATER_DRIFT },
            { translateY: tide.get() * 2.2 },
        ],
    }));
    const boatStyle = useAnimatedStyle(() => ({
        transform: [
            { translateX: boatX.get() - WAKE_WIDTH / 2 },
            { translateY: tide.get() * 2 },
        ],
    }));
    const sailStyle = useAnimatedStyle(() => ({
        transform: [{ rotate: `${tide.get() * 5}deg` }],
    }));
    const wakeStyle = useAnimatedStyle(() => ({
        opacity: reducedMotionSV.get() ? 0 : wakeStrength.get(),
        transform: [{ scaleX: wakeDirection.get() }],
    }));

    return (
        <GestureDetector gesture={panGesture}>
        <View
            style={styles.coast}
            onLayout={event => {
                const width = event.nativeEvent.layout.width;
                setContainerWidth(prev => (Math.abs(prev - width) < 0.5 ? prev : width));
            }}>
            <Animated.View
                pointerEvents={expanded ? 'auto' : 'none'}
                accessibilityElementsHidden={!expanded}
                importantForAccessibility={expanded ? 'yes' : 'no-hide-descendants'}
                style={[styles.gridWrap, { backgroundColor: coast.sky }, gridContainerStyle]}>
                <Animated.View style={[styles.gridInnerAbs, gridInnerStyle]}>
                    <View>
                        <View
                            style={styles.monthHeader}
                            onLayout={event => recordChromeHeight('top', event.nativeEvent.layout.height)}>
                            <View style={styles.monthTitleClip}>
                                {containerWidth > 0 ? (
                                    <Animated.View
                                        style={[
                                            styles.monthTitleStrip,
                                            { width: containerWidth * pageMonths.length },
                                            pagerStyle,
                                        ]}>
                                        {pageMonths.map(ym => (
                                            <View key={`title-${ym}`} style={{ width: containerWidth, justifyContent: 'center' }}>
                                                <Text numberOfLines={1} style={[styles.monthTitle, { color: black.main }]}>
                                                    {formatMonthTitle(ym, isTc)}
                                                </Text>
                                            </View>
                                        ))}
                                    </Animated.View>
                                ) : (
                                    <Text numberOfLines={1} style={[styles.monthTitle, { color: black.main }]}>
                                        {formatMonthTitle(viewYM, isTc)}
                                    </Text>
                                )}
                            </View>
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={t('重要日期')}
                                hitSlop={{ top: scale(10), bottom: scale(10) }}
                                style={[styles.datesButton, { backgroundColor: coastCalendar.pillBg }]}
                                onPress={onOpenDates}>
                                <Text style={[styles.todayLabel, { color: accentForeground }]}>{isTc ? t('重要日期') : t('日期總覽')}</Text>
                            </ScalePressable>
                            {showTodayPill ? (
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t('今天')}
                                    style={[styles.todayPill, { backgroundColor: coastCalendar.pillBg, borderColor: coastCalendar.pillBorder }]}
                                    onPress={goToday}>
                                    <Text style={[styles.todayLabel, { color: accentForeground }]}>{t('今天')}</Text>
                                </ScalePressable>
                            ) : null}
                            <View style={styles.monthNav}>
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t('上個月')}
                                    disabled={!canPrev}
                                    style={[styles.navButton, !canPrev && styles.navDisabled]}
                                    onPress={() => goMonth(-1)}>
                                    <CaretLeft size={scale(16)} weight="regular" color={canPrev ? black.main : disabled} />
                                </ScalePressable>
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t('下個月')}
                                    disabled={!canNext}
                                    style={[styles.navButton, !canNext && styles.navDisabled]}
                                    onPress={() => goMonth(1)}>
                                    <CaretRight size={scale(16)} weight="regular" color={canNext ? black.main : disabled} />
                                </ScalePressable>
                            </View>
                        </View>
                        <GestureDetector gesture={pagerPanGesture}>
                            <Animated.View
                                style={[
                                    styles.monthPager,
                                    { height: pagerHeight },
                                    reducedMotion ? null : PAGER_HEIGHT_TRANSITION,
                                ]}>
                                {containerWidth > 0 ? (
                                    <Animated.View
                                        style={[
                                            styles.monthStrip,
                                            { width: containerWidth * pageMonths.length },
                                            pagerStyle,
                                        ]}>
                                        {pageMonths.map(ym => (
                                            <View
                                                key={ym}
                                                collapsable={false}
                                                style={{ width: containerWidth }}
                                                accessibilityElementsHidden={ym !== viewYM}
                                                importantForAccessibility={ym === viewYM ? 'yes' : 'no-hide-descendants'}
                                                onLayout={event => {
                                                    const height = event.nativeEvent.layout.height;
                                                    if (height > 0 && gridsByMonth[ym]) {
                                                        recordMonthHeight(ym, height);
                                                    }
                                                }}>
                                                <View style={styles.weekHead}>
                                                    {[0, 1, 2, 3, 4, 5, 6].map(i => (
                                                        <Text key={i} style={[styles.weekHeadLabel, { color: black.second }]}>
                                                            {getWeekLiteral(i)}
                                                        </Text>
                                                    ))}
                                                </View>
                                                {gridsByMonth[ym] ? (
                                                    <MonthWeeks
                                                        rows={gridsByMonth[ym]}
                                                        isTc={isTc}
                                                        containerWidth={containerWidth}
                                                        spanTokens={spanTokens}
                                                        selectedBg={accentForeground}
                                                        selectedText={theme.white}
                                                        trueWhite={trueWhite}
                                                        black={black}
                                                        coastCalendar={coastCalendar}
                                                        onSelectDate={selectDate}
                                                    />
                                                ) : null}
                                            </View>
                                        ))}
                                    </Animated.View>
                                ) : null}
                            </Animated.View>
                        </GestureDetector>
                        <View
                            style={styles.legend}
                            onLayout={event => recordChromeHeight('bottom', event.nativeEvent.layout.height)}>
                            <View style={styles.legendItem}>
                                <View style={[styles.legendSwatch, { backgroundColor: coastCalendar.examBg, borderColor: coastCalendar.examBorder }]} />
                                <Text style={[styles.legendLabel, { color: black.second }]}>{t('期末考')}</Text>
                            </View>
                            <View style={styles.legendItem}>
                                <View style={[styles.legendSwatch, { backgroundColor: coastCalendar.studyBg, borderColor: coastCalendar.studyBorder }]} />
                                <Text style={[styles.legendLabel, { color: black.second }]}>{t('學習期')}</Text>
                            </View>
                            <View style={styles.legendItem}>
                                <View style={[styles.legendSwatch, { backgroundColor: coastCalendar.recessBg, borderColor: coastCalendar.recessBorder }]} />
                                <Text style={[styles.legendLabel, { color: black.second }]}>{t('假期')}</Text>
                            </View>
                            <View style={styles.legendItem}>
                                <LighthouseBeaconIcon size={scale(9)} color={coastCalendar.beacon} coreColor={trueWhite} />
                                <Text style={[styles.legendLabel, { color: black.second }]}>{t('重要日期')}</Text>
                            </View>
                        </View>
                    </View>
                </Animated.View>
            </Animated.View>
            <GestureDetector gesture={handleTapGesture}>
                <View>
                    <View style={[styles.waveCrest, { backgroundColor: coast.sky }]}>
                        <CoastSky coast={coast} progress={progress} width={containerWidth} waveHeight={WATER_HEIGHT} />
                        <Animated.View style={[styles.swell, waterStyle]}>
                            <Svg width="100%" height="100%" viewBox={COAST_WAVE_VIEW_BOX} preserveAspectRatio="none">
                                <Defs>
                                    <LinearGradient id="features-coast-swell" x1="0%" y1="0%" x2="0%" y2="100%">
                                        <Stop offset="0%" stopColor={themeColor} stopOpacity={0.14} />
                                        <Stop offset="42%" stopColor={themeColor} stopOpacity={0} />
                                    </LinearGradient>
                                </Defs>
                                <Path d={SHALLOW_WAVE} fill={coast.shallow} />
                                <Path d={SHALLOW_WAVE} fill="url(#features-coast-swell)" />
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
                    <View style={[styles.summaryBand, { backgroundColor: coast.shallow }]}>
                        <View style={styles.summaryRow}>
                            {primaryEvent && primaryEvent.mark === 'beacon' ? (
                                <LighthouseBeaconIcon size={scale(16)} color={coastCalendar.beacon} coreColor={trueWhite} />
                            ) : null}
                            <Text style={[styles.summaryTitle, { color: black.main }]}>{title}</Text>
                            {!primaryEvent?.registry || (!expanded && !registryDetail) ? (
                                <View style={[styles.dateBadge, { backgroundColor: coastCalendar.dateBadgeBg }]}>
                                    <Text style={[styles.dateBadgeText, { color: accentForeground }]}>{`${monthLabel} · ${rangeLabel}`}</Text>
                                </View>
                            ) : null}
                            <Animated.View style={caretStyle}>
                                <CaretDown size={scale(14)} weight="regular" color={black.second} />
                            </Animated.View>
                        </View>
                        {registryDetail ? (
                            <Text style={[styles.summaryAlt, { color: accentForeground }]}>{registryDetail}</Text>
                        ) : !primaryEvent?.registry && translation && translation !== title && dayEvents.length === 1 ? (
                            <Text style={[styles.summaryAlt, { color: black.second }]}>{translation}</Text>
                        ) : null}
                        {upcoming ? (
                            <Text style={[styles.summaryAlt, { color: accentForeground }]}>
                                {t('即將到來：{{date}} {{event}}', {
                                    date: formatEventDateRange(upcoming.startKey, upcoming.endKey),
                                    event: isTc ? upcoming.summary_cn : upcoming.summary,
                                })}
                            </Text>
                        ) : null}
                        {dayEvents.filter(event => event !== primaryEvent).map(event => (
                            <View key={event.id} style={styles.alsoRow}>
                                <View style={[styles.alsoDot, { backgroundColor: event.registry ? coastCalendar.beacon : accentForeground }]} />
                                <Text style={[styles.alsoText, { color: black.second }]}>
                                    {isTc ? event.summary_cn || event.summary : event.summary}{event.clock ? ' · ' + event.clock : ''}
                                </Text>
                            </View>
                        ))}
                    </View>
                    <TidalShoreline
                        phase={phase}
                        shallow={coast.shallow}
                        beach={coast.beach}
                        wetSand={coast.wetSand}
                        foam={theme.isLight ? trueWhite : themeColorLight}
                    />
                    <View style={[styles.grabberWrap, { backgroundColor: coast.beach }]}>
                        <View style={[styles.grabber, {
                            backgroundColor: coastCalendar.grabber,
                            borderTopColor: coastCalendar.grabberShade,
                            borderBottomColor: coastCalendar.grabberRim,
                        }]} />
                    </View>
                </View>
            </GestureDetector>
        </View>
        </GestureDetector>
    );
});

const styles = StyleSheet.create({
    coast: { alignSelf: 'stretch' },
    gridWrap: { overflow: 'hidden', position: 'relative' },
    gridInnerAbs: { position: 'absolute', top: 0, left: 0, right: 0 },
    monthHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(12),
        paddingTop: verticalScale(8),
        paddingBottom: verticalScale(4),
        gap: scale(8),
    },
    monthTitleClip: { flex: 1, overflow: 'hidden' },
    monthTitleStrip: { flexDirection: 'row' },
    monthTitle: { ...uiStyle.defaultText, fontSize: moderateScale(14), fontWeight: '700' },
    datesButton: { paddingHorizontal: scale(10), paddingVertical: verticalScale(5), borderRadius: scale(14) },
    todayPill: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: scale(12),
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(3),
    },
    todayLabel: { ...uiStyle.defaultText, fontSize: moderateScale(11), fontWeight: '600' },
    monthNav: { flexDirection: 'row', alignItems: 'center', gap: scale(2) },
    navButton: { padding: scale(6), borderRadius: scale(8) },
    navDisabled: { opacity: 0.35 },
    weekHead: { flexDirection: 'row', paddingBottom: verticalScale(2) },
    weekHeadLabel: { ...uiStyle.defaultText, flex: 1, textAlign: 'center', fontSize: moderateScale(10) },
    monthPager: { width: '100%', overflow: 'hidden' },
    monthStrip: { flexDirection: 'row', alignItems: 'flex-start' },
    weekRow: { position: 'relative' },
    dayColumns: { flexDirection: 'row' },
    dayColumn: { flex: 1, alignItems: 'stretch' },
    dayTop: { alignItems: 'center', justifyContent: 'center', paddingVertical: verticalScale(5) },
    dayBadge: {
        width: scale(26),
        height: scale(26),
        borderRadius: scale(13),
        borderWidth: scale(1.5),
        borderColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
    },
    dayNumber: { ...uiStyle.defaultText, fontSize: moderateScale(12), fontWeight: '600', fontVariant: ['tabular-nums'] },
    markIcon: { position: 'absolute', top: verticalScale(2), right: scale(3) },
    spanOverlay: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: verticalScale(2),
        height: SPAN_PILL_HEIGHT,
    },
    spanSlot: {
        position: 'absolute',
        top: 0,
        height: SPAN_PILL_HEIGHT,
        paddingHorizontal: scale(1),
    },
    spanPill: {
        width: '100%',
        height: SPAN_PILL_HEIGHT,
        paddingHorizontal: scale(4),
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    spanLabel: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(8.5),
        lineHeight: moderateScale(11),
        fontWeight: '600',
        flexShrink: 1,
        textAlign: 'center',
    },
    legend: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        paddingHorizontal: scale(12),
        paddingTop: verticalScale(6),
        paddingBottom: verticalScale(8),
        gap: scale(10),
    },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: scale(4) },
    legendSwatch: { width: scale(18), height: verticalScale(9), borderRadius: scale(4), borderWidth: 1 },
    legendLabel: { ...uiStyle.defaultText, fontSize: moderateScale(10) },
    waveCrest: { height: SKY_GAP + WATER_HEIGHT, overflow: 'hidden', position: 'relative' },
    swell: { position: 'absolute', left: -WATER_DRIFT, right: -WATER_DRIFT, top: SKY_GAP, bottom: -verticalScale(4) },
    boat: { position: 'absolute', left: 0, top: SKY_GAP + verticalScale(2.5), width: WAKE_WIDTH },
    wake: { position: 'absolute', top: BOAT_SIZE - verticalScale(4) },
    ripple: { position: 'absolute', left: (WAKE_WIDTH - scale(42)) / 2, top: BOAT_SIZE - verticalScale(3) },
    sail: { alignSelf: 'center' },
    summaryBand: { paddingBottom: verticalScale(6) },
    summaryRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: scale(12), paddingTop: verticalScale(4), gap: scale(6) },
    summaryTitle: { ...uiStyle.defaultText, fontSize: moderateScale(14), fontWeight: '600', flex: 1 },
    dateBadge: { borderRadius: scale(10), paddingHorizontal: scale(8), paddingVertical: verticalScale(2) },
    dateBadgeText: { ...uiStyle.defaultText, fontSize: moderateScale(10), fontWeight: '600', fontVariant: ['tabular-nums'] },
    alsoRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: scale(14), marginTop: verticalScale(4), gap: scale(7) },
    alsoDot: { width: scale(4), height: scale(4), borderRadius: scale(2) },
    alsoText: { ...uiStyle.defaultText, flex: 1, fontSize: moderateScale(12) },
    summaryAlt: { ...uiStyle.defaultText, fontSize: moderateScale(11), paddingHorizontal: scale(12), marginTop: verticalScale(1) },
    grabberWrap: { alignItems: 'center', paddingTop: verticalScale(2), paddingBottom: verticalScale(5) },
    grabber: { width: scale(36), height: verticalScale(4), borderRadius: verticalScale(2), borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: 1 },
    tidalShoreline: { height: TIDE_HEIGHT, overflow: 'hidden' },
    tideStrip: { position: 'absolute', top: -verticalScale(11), height: verticalScale(26), left: 0, right: 0 },
});

export default FeaturesCoastCalendar;
