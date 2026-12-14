import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useForeground } from '../../../../utils/useForeground';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import PagerView from 'react-native-pager-view';
import Animated, {
    Easing,
    cancelAnimation,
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
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { getWeekLiteral } from '../../../../static/UMCalendar/CalendarConst';
import { UMCalendar } from '../../../../static/UMCalendar/UMCalendar';
import { trigger } from '../../../../utils/trigger';
import { COAST_WAVE_EDGE, COAST_WAVE_VIEW_BOX } from '../../info/home/components/coastWave';
import {
    buildMonthGrid,
    dedupeUMCalendarEvents,
    formatEventDateRange,
    getCalendarMonthBounds,
    getEventsForDate,
    getInitialCalendarDate,
    getWeekDayColumn,
    listYearMonths,
    shiftYearMonth,
} from './nauticalCalendar';
import { LighthouseBeaconIcon } from './NauticalSymbols';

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
    themeColor,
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
                    onHeight(height);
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
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: day.isSelected }}
                                    accessibilityLabel={names ? `${day.dateKey} ${names}` : day.dateKey}
                                    onPress={() => onSelectDate(day.dateKey)}>
                                    <View style={styles.dayTop}>
                                        <View
                                            style={[
                                                styles.dayBadge,
                                                day.isSelected ? { backgroundColor: themeColor } : null,
                                                day.isToday && !day.isSelected ? { borderColor: themeColor } : null,
                                            ]}>
                                            <Text
                                                style={[
                                                    styles.dayNumber,
                                                    { color: day.isSelected ? trueWhite : black.main },
                                                    !day.isCurrentMonth ? { opacity: 0.35 } : null,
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

const FeaturesCoastCalendar = forwardRef(function FeaturesCoastCalendar({ onExpandedChange, scrollGesture, deepExtraHeightSV }, ref) {
    const { theme } = useTheme();
    const { homeCoast, coastCalendar, black, accentForeground, themeColor, themeColorLight, trueWhite, sand, disabled } = theme;
    const { t, i18n } = useTranslation('features');
    const active = useForeground(useIsFocused());
    const reducedMotion = useAppReducedMotion();
    const isTc = i18n.language === 'tc';

    const events = useMemo(() => dedupeUMCalendarEvents(UMCalendar), []);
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
        [pageIndex - 1, pageIndex, pageIndex + 1].forEach(index => {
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
    const primaryEvent = dayEvents[0] || null;

    const title = primaryEvent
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
    const concurrentNames = dayEvents.slice(1).map(ev => (isTc ? ev.summary_cn || ev.summary : ev.summary));
    const headerTitle = useMemo(() => {
        if (isTc) {
            return `${viewYM.slice(0, 4)}年${parseInt(viewYM.slice(5, 7), 10)}月`;
        }
        return new Intl.DateTimeFormat('en', { timeZone: 'Asia/Macau', year: 'numeric', month: 'long' }).format(new Date(`${viewYM}-01T00:00:00+08:00`));
    }, [isTc, viewYM]);

    const spanTokens = {
        exam: { bg: coastCalendar.examBg, border: coastCalendar.examBorder, text: coastCalendar.examText },
        study: { bg: coastCalendar.studyBg, border: coastCalendar.studyBorder, text: coastCalendar.studyText },
        rec: { bg: coastCalendar.recessBg, border: coastCalendar.recessBorder, text: coastCalendar.recessText },
        day: { bg: coastCalendar.dayBg, border: coastCalendar.dayBorder, text: coastCalendar.dayText },
    };

    const pagerRef = useRef(null);
    const panRef = useRef(null);
    const viewYMRef = useRef(viewYM);
    viewYMRef.current = viewYM;
    const pageMonthsRef = useRef(pageMonths);
    pageMonthsRef.current = pageMonths;
    const fromPagerControlRef = useRef(false);
    const suppressPageSelectedRef = useRef(false);
    const pagerPageRef = useRef(pageIndex);

    const [monthHeights, setMonthHeights] = useState({});
    const recordMonthHeight = useCallback((ym, height) => {
        setMonthHeights(prev => (
            Math.abs((prev[ym] || 0) - height) < 0.5 ? prev : { ...prev, [ym]: height }
        ));
    }, []);
    const [paging, setPaging] = useState(false);
    const pagerHeight = useMemo(() => {
        if (paging) {
            const measured = nearbyMonths.map(ym => monthHeights[ym]).filter(height => height > 0);
            if (measured.length > 0) {
                return Math.max(...measured);
            }
        }
        const current = monthHeights[viewYM];
        if (current > 0) {
            return current;
        }
        const weekCount = (gridsByMonth[viewYM] || []).length || 5;
        return weekCount * WEEK_ROW_HEIGHT;
    }, [gridsByMonth, monthHeights, nearbyMonths, paging, viewYM]);

    useLayoutEffect(() => {
        if (pagerPageRef.current === pageIndex) {
            return;
        }
        suppressPageSelectedRef.current = true;
        pagerPageRef.current = pageIndex;
        pagerRef.current?.setPageWithoutAnimation(pageIndex);
    }, [pageIndex]);

    const animateToMonth = useCallback(targetYM => {
        if (!targetYM || targetYM === viewYMRef.current) {
            return;
        }
        const page = pageMonthsRef.current.indexOf(targetYM);
        if (page >= 0 && !reducedMotionRef.current) {
            fromPagerControlRef.current = true;
            pagerRef.current?.setPage(page);
            return;
        }
        setViewYM(targetYM);
    }, []);

    const handlePageSelected = useCallback(event => {
        const position = event.nativeEvent.position;
        pagerPageRef.current = position;
        if (suppressPageSelectedRef.current) {
            suppressPageSelectedRef.current = false;
            return;
        }
        const ym = pageMonthsRef.current[position];
        if (!ym || ym === viewYMRef.current) {
            fromPagerControlRef.current = false;
            return;
        }
        if (!fromPagerControlRef.current) {
            trigger('selection');
        }
        fromPagerControlRef.current = false;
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
        setViewYM(target.slice(0, 7));
        selectedDateRef.current = target;
        setSelectedDate(target);
        trigger('tap');
    }, [events, todayKey]);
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
    }), [collapse, expand, expandProgress, minYM, maxYM, onExpandedChange, springConfig]);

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
            .activeOffsetY(expanded ? [-5, 5] : [-9999, 5])
            .failOffsetY(expanded ? [-9999, 9999] : [-6, 9999])
            .failOffsetX([-18, 18])
            .onBegin(() => {
                dragStartProgress.set(expandProgress.get());
            })
            .onUpdate(event => {
                const height = Math.max(1, measuredCalendarHeight.get());
                const raw = dragStartProgress.get() + event.translationY / height;
                // 超出 0..1 施加柔和橡皮筋阻力，保持跟手
                let next = raw;
                if (raw < 0) {
                    next = raw * 0.14;
                } else if (raw > 1) {
                    next = 1 + (raw - 1) * 0.14;
                }
                expandProgress.set(next);
            })
            .onEnd(event => {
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

    const pagerNativeGesture = useMemo(
        () => Gesture.Native().requireExternalGestureToFail(panRef),
        [],
    );

    const handleTapGesture = useMemo(() => (
        Gesture.Tap()
            .maxDistance(8)
            .requireExternalGestureToFail(panRef)
            .onEnd(() => {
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
                style={[styles.gridWrap, { backgroundColor: homeCoast.deep }, gridContainerStyle]}>
                <Animated.View style={[styles.gridInnerAbs, gridInnerStyle]}>
                    <View
                        onLayout={event => {
                            const h = event.nativeEvent.layout.height;
                            if (h > 0) {
                                measuredCalendarHeight.set(h);
                            }
                        }}>
                        <View style={styles.monthHeader}>
                            <Text style={[styles.monthTitle, { color: black.main }]}>{headerTitle}</Text>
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
                        <View style={styles.weekHead}>
                            {[0, 1, 2, 3, 4, 5, 6].map(i => (
                                <Text key={i} style={[styles.weekHeadLabel, { color: black.second }]}>
                                    {getWeekLiteral(i)}
                                </Text>
                            ))}
                        </View>
                        <GestureDetector gesture={pagerNativeGesture}>
                            <PagerView
                                ref={pagerRef}
                                style={[styles.monthPager, { height: pagerHeight }]}
                                    initialPage={pageIndex}
                                scrollEnabled={expanded && pageMonths.length > 1}
                                overdrag
                                offscreenPageLimit={1}
                                onPageScrollStateChanged={event => {
                                    setPaging(event.nativeEvent.pageScrollState !== 'idle');
                                }}
                                onPageSelected={handlePageSelected}>
                                {pageMonths.map(ym => (
                                    <View
                                        key={ym}
                                        collapsable={false}
                                        accessibilityElementsHidden={ym !== viewYM}
                                        importantForAccessibility={ym === viewYM ? 'yes' : 'no-hide-descendants'}>
                                        {gridsByMonth[ym] ? (
                                            <MonthWeeks
                                                rows={gridsByMonth[ym]}
                                                isTc={isTc}
                                                containerWidth={containerWidth}
                                                spanTokens={spanTokens}
                                                themeColor={themeColor}
                                                trueWhite={trueWhite}
                                                black={black}
                                                coastCalendar={coastCalendar}
                                                onSelectDate={selectDate}
                                                onHeight={height => recordMonthHeight(ym, height)}
                                            />
                                        ) : null}
                                    </View>
                                ))}
                            </PagerView>
                        </GestureDetector>
                        <View style={styles.legend}>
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
                    <View style={[styles.waveCrest, { backgroundColor: homeCoast.deep }]}>
                        <Animated.View style={[styles.swell, waterStyle]}>
                            <Svg width="100%" height="100%" viewBox={COAST_WAVE_VIEW_BOX} preserveAspectRatio="none">
                                <Defs>
                                    <LinearGradient id="features-coast-swell" x1="0%" y1="0%" x2="0%" y2="100%">
                                        <Stop offset="0%" stopColor={themeColor} stopOpacity={0.14} />
                                        <Stop offset="42%" stopColor={themeColor} stopOpacity={0} />
                                    </LinearGradient>
                                </Defs>
                                <Path d={SHALLOW_WAVE} fill={homeCoast.shallow} />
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
                    <View style={[styles.summaryBand, { backgroundColor: homeCoast.shallow }]}>
                        <View style={styles.summaryRow}>
                            {primaryEvent && primaryEvent.mark === 'beacon' ? (
                                <LighthouseBeaconIcon size={scale(16)} color={coastCalendar.beacon} coreColor={trueWhite} />
                            ) : null}
                            <Text style={[styles.summaryTitle, { color: black.main }]}>{title}</Text>
                            <View style={[styles.dateBadge, { backgroundColor: coastCalendar.dateBadgeBg }]}>
                                <Text style={[styles.dateBadgeText, { color: accentForeground }]}>{`${monthLabel} · ${rangeLabel}`}</Text>
                            </View>
                            <Animated.View style={caretStyle}>
                                <CaretDown size={scale(14)} weight="regular" color={black.second} />
                            </Animated.View>
                        </View>
                        {translation && translation !== title ? (
                            <Text style={[styles.summaryAlt, { color: black.second }]}>{translation}</Text>
                        ) : null}
                        {concurrentNames.length > 0 ? (
                            <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.summaryAlt, { color: black.second }]}>
                                {t('同時航行：{{events}}', { events: concurrentNames.join(isTc ? '、' : ', ') })}
                            </Text>
                        ) : null}
                        <View style={styles.grabberWrap}>
                            <View style={[styles.grabber, { backgroundColor: coastCalendar.grabber }]} />
                        </View>
                    </View>
                    <TidalShoreline
                        phase={phase}
                        shallow={homeCoast.shallow}
                        beach={homeCoast.beach}
                        wetSand={homeCoast.wetSand}
                        foam={theme.isLight ? trueWhite : themeColorLight}
                    />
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
    monthTitle: { ...uiStyle.defaultText, fontSize: moderateScale(14), fontWeight: '700', flex: 1 },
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
    monthPager: { width: '100%' },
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
    waveCrest: { height: WATER_HEIGHT, overflow: 'hidden', position: 'relative' },
    swell: { position: 'absolute', left: -WATER_DRIFT, right: -WATER_DRIFT, top: 0, bottom: -verticalScale(4) },
    boat: { position: 'absolute', left: 0, top: verticalScale(2.5), width: WAKE_WIDTH },
    wake: { position: 'absolute', top: BOAT_SIZE - verticalScale(4) },
    ripple: { position: 'absolute', left: (WAKE_WIDTH - scale(42)) / 2, top: BOAT_SIZE - verticalScale(3) },
    sail: { alignSelf: 'center' },
    summaryBand: { paddingBottom: verticalScale(3) },
    summaryRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: scale(12), paddingTop: verticalScale(4), gap: scale(6) },
    summaryTitle: { ...uiStyle.defaultText, fontSize: moderateScale(14), fontWeight: '600', flex: 1 },
    dateBadge: { borderRadius: scale(10), paddingHorizontal: scale(8), paddingVertical: verticalScale(2) },
    dateBadgeText: { ...uiStyle.defaultText, fontSize: moderateScale(10), fontWeight: '600', fontVariant: ['tabular-nums'] },
    summaryAlt: { ...uiStyle.defaultText, fontSize: moderateScale(11), paddingHorizontal: scale(12), marginTop: verticalScale(1) },
    grabberWrap: { alignItems: 'center', paddingTop: verticalScale(6), paddingBottom: verticalScale(4) },
    grabber: { width: scale(36), height: verticalScale(4), borderRadius: verticalScale(2) },
    tidalShoreline: { height: TIDE_HEIGHT, overflow: 'hidden' },
    tideStrip: { position: 'absolute', top: -verticalScale(11), height: verticalScale(26), left: 0, right: 0 },
});

export default FeaturesCoastCalendar;
