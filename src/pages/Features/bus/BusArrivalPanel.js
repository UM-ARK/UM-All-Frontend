import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Platform, ScrollView, StyleSheet, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
    Extrapolation,
    interpolate,
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {verticalScale} from 'react-native-size-matters';
import PhosphorFeatureIcon from '../../TabbarPages/info/home/search/components/PhosphorFeatureIcon';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import {uiStyle} from '../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../contexts/ReducedMotionContext';
import {trigger} from '../../../utils/trigger';
import {logToFirebase} from '../../../utils/firebaseAnalytics';
import {
    BUS_STOPS,
    getBusStop,
    getEtaDisplay,
    getOfficialNextDeparturePresentation,
    getPositionLabel,
    getVehicleDestinationEta,
    sortVehiclesByDestinationEta,
} from './busModel';

// 面板高度（不含底部安全區；收合態依實際顯示行數貼合底部）
const BUS_PANEL_COLLAPSED = 116;
const BUS_PANEL_DESTINATION_HEIGHT = 20;
const BUS_PANEL_SECONDARY_ETA_HEIGHT = 22;
const BUS_PANEL_HANDLE_HEIGHT = 15;
// 展開態需容納站點 chips + 統計列 + 至少一張完整車輛卡（Android 字高通常比 iOS 高）
const BUS_PANEL_EXPANDED = 520;
// 底部內容內距；高度與 paddingBottom 必須用同一值，否則車輛卡會被裁切
const BUS_PANEL_BOTTOM_PAD = 10;
// Android 部分機型 insets.bottom 為 0 但仍有手勢條，需保底
const BUS_PANEL_ANDROID_MIN_SAFE_BOTTOM = 24;
// iOS 主頁鍵機型 insets.bottom 為 0，需提供最低安全內距
const BUS_PANEL_MIN_SAFE_BOTTOM = 16;

const getBusPanelBottomInset = (safeBottom = 0) => (
    BUS_PANEL_BOTTOM_PAD + Math.max(
        safeBottom || 0,
        Platform.OS === 'android'
            ? verticalScale(BUS_PANEL_ANDROID_MIN_SAFE_BOTTOM)
            : verticalScale(BUS_PANEL_MIN_SAFE_BOTTOM),
    )
);

// 載入、未選站和已選站但未有車時共用同一高度。
export const getBusPanelBaseHeight = (safeBottom, maxHeight) => {
    const bottomInset = getBusPanelBottomInset(safeBottom);
    return Math.min(BUS_PANEL_COLLAPSED + bottomInset, maxHeight * 0.8);
};

const PANEL_SPRING = {
    damping: 28,
    stiffness: 280,
    mass: 0.8,
    overshootClamping: true,
};

const etaText = (display, translate) => {
    if (display.kind === 'arrived' || display.kind === 'soon') {
        return translate('即將');
    }
    if (display.kind === 'minutes') {
        if (display.minimumMinutes === display.maximumMinutes) {
            return translate('約 {{minutes}} 分鐘', {minutes: display.minimumMinutes});
        }
        return translate('約 {{minimum}}–{{maximum}} 分鐘', {
            minimum: display.minimumMinutes,
            maximum: display.maximumMinutes,
        });
    }
    return null;
};

const departureText = (display, translate) => {
    if (display.kind === 'arrived' || display.kind === 'soon') {
        return translate('即將開出');
    }
    if (display.kind === 'minutes') {
        if (display.minimumMinutes === display.maximumMinutes) {
            return translate('約 {{minutes}} 分鐘後開出', {minutes: display.minimumMinutes});
        }
        return translate('約 {{minimum}}–{{maximum}} 分鐘後開出', {
            minimum: display.minimumMinutes,
            maximum: display.maximumMinutes,
        });
    }
    return null;
};

const BusArrivalPanel = ({
    active,
    expanded,
    extraPanelHeight,
    getStatusPresentation,
    maxHeight,
    onOpenMap,
    onOpenStats,
    onRefresh,
    onSelectStop,
    onSelectVehicle,
    onToggleExpanded,
    onViewStop,
    refreshing,
    selectedStop,
    selectedVehiclePlate,
    snapshot,
    theme,
    translate,
}) => {
    const insets = useSafeAreaInsets();
    const reducedMotion = useAppReducedMotion();
    const [headerHeight, setHeaderHeight] = useState(BUS_PANEL_HANDLE_HEIGHT);
    const [summaryHeight, setSummaryHeight] = useState(0);
    const [hintHeight, setHintHeight] = useState(0);
    const scrollRef = useRef(null);
    const {
        black,
        featureIconTones,
        featuresScreen,
        pressOverlay,
        secondThemeColor,
        successForeground,
        warning,
        white,
        floatingShadow,
    } = theme;
    const hasVehicles = (snapshot?.vehicles || []).length > 0;
    const [, tick] = useState(0);
    useEffect(() => {
        if (!active || !hasVehicles) {
            return undefined;
        }
        const timer = setInterval(() => tick(value => value + 1), 1000);
        return () => clearInterval(timer);
    }, [active, hasVehicles]);
    const now = Date.now();
    const statusPresentation = getStatusPresentation(now);
    const selectedStopInfo = getBusStop(selectedStop);
    const vehicles = useMemo(
        () => sortVehiclesByDestinationEta(snapshot?.vehicles || [], selectedStop),
        [selectedStop, snapshot?.vehicles],
    );
    const headingVehicle = vehicles.find(
        vehicle => vehicle.vehiclePlateNumber === selectedVehiclePlate,
    ) || vehicles[0];
    const bottomInset = getBusPanelBottomInset(insets.bottom);
    const expandedHeight = Math.min(BUS_PANEL_EXPANDED + bottomInset, maxHeight);

    const styles = useMemo(() => StyleSheet.create({
        container: {
            backgroundColor: white,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            paddingHorizontal: 16,
            paddingBottom: bottomInset,
            overflow: 'hidden',
            ...floatingShadow,
        },
        handleHit: {
            height: BUS_PANEL_HANDLE_HEIGHT,
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingBottom: 4,
        },
        handle: {
            width: 38,
            height: 4,
            borderRadius: 2,
            backgroundColor: black.third,
        },
        headingButton: {
            minHeight: 45,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },
        headingContent: {
            flex: 1,
            minHeight: 45,
            justifyContent: 'center',
        },
        headingActions: {
            flexDirection: 'row',
            alignItems: 'center',
        },
        headingAction: {
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
        },
        statusRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            marginBottom: 2,
        },
        statusText: {
            ...uiStyle.defaultText,
            flex: 1,
            fontSize: 10,
            fontWeight: '600',
        },
        heading: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: 18,
            fontWeight: '700',
        },
        departureRow: {
            minHeight: 20,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            marginBottom: 2,
        },
        departureText: {
            ...uiStyle.defaultText,
            color: black.second,
            fontSize: 12,
            fontWeight: '700',
        },
        destinationText: {
            ...uiStyle.defaultText,
            flex: 1,
            color: successForeground,
            fontSize: 12,
            lineHeight: 15,
            fontWeight: '600',
        },
        departureSecondaryText: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: 12,
            fontWeight: '400',
        },
        hint: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: 12,
            marginTop: 4,
            marginBottom: 8,
        },
        hiddenHint: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
        },
        scroll: {
            flex: 1,
        },
        stopGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 7,
            paddingVertical: 6,
        },
        stopChip: {
            minHeight: 34,
            maxWidth: '100%',
            paddingHorizontal: 10,
            borderRadius: 17,
            borderWidth: 1,
            borderColor: pressOverlay,
            flexDirection: 'row',
            alignItems: 'center',
        },
        selectedStopChip: {
            borderColor: featureIconTones.green.foreground,
            borderWidth: 1.5,
        },
        stopChipText: {
            ...uiStyle.defaultText,
            color: black.second,
            flexShrink: 1,
            fontSize: 12,
        },
        selectedStopChipText: {
            color: successForeground,
            fontWeight: '700',
        },
        statsButton: {
            minHeight: 46,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: featuresScreen.divider,
            paddingHorizontal: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 9,
            marginTop: 3,
        },
        statsButtonContent: {
            flex: 1,
        },
        statsButtonTitle: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: 12,
            fontWeight: '700',
        },
        statsButtonText: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: 10,
            marginTop: 1,
        },
        list: {
            marginTop: 3,
            paddingBottom: 8,
        },
        vehicleRow: {
            minHeight: 70,
            borderRadius: 14,
            paddingHorizontal: 8,
            paddingVertical: 9,
            marginBottom: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
        },
        vehicleIcon: {
            width: 24,
            alignItems: 'center',
            justifyContent: 'center',
        },
        vehicleContent: {
            flex: 1,
        },
        vehicleTitle: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: 14,
            fontWeight: '700',
        },
        vehiclePosition: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: 11,
            marginTop: 2,
        },
        eta: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: 13,
            fontWeight: '700',
            marginTop: 3,
        },
        etaSecondary: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: 10,
            fontWeight: '600',
            marginTop: 2,
        },
        warning: {
            ...uiStyle.defaultText,
            color: warning,
            fontSize: 10,
            marginTop: 2,
        },
        empty: {
            minHeight: 42,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 18,
            marginBottom: 6,
        },
        emptyText: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: 12,
            textAlign: 'center',
        },
    }), [black.main, black.second, black.third, bottomInset, featureIconTones.green.foreground, featuresScreen.divider, floatingShadow, pressOverlay, successForeground, warning, white]);

    const officialNextDeparture = getOfficialNextDeparturePresentation(
        snapshot?.officialNextDeparture,
    );
    const officialNextDepartureText = (() => {
        if (officialNextDeparture.kind === 'serviceWindow') {
            return translate('官方班次 {{start}}–{{end}} 循環行駛', {
                start: officialNextDeparture.startTime,
                end: officialNextDeparture.endTime,
            });
        }
        if (officialNextDeparture.kind === 'loopService') {
            return translate('官方班次循環行駛');
        }
        if (officialNextDeparture.kind === 'departure') {
            return translate('官方下一班預計 {{time}} 開出', {
                time: officialNextDeparture.time,
            });
        }
        return translate('官方下一班時間待公布');
    })();

    const renderVehicleEta = vehicle => {
        const eta = getVehicleDestinationEta(vehicle, selectedStop);
        const display = getEtaDisplay(eta, snapshot?.observedAt, now);
        const value = etaText(display, translate);
        const etaLowConfidence = eta?.confidence === 'low';
        const pghDeparture = vehicle.positionCode === 'PGH'
            ? departureText(
                getEtaDisplay(vehicle.departureEta, snapshot?.observedAt, now),
                translate,
            )
            : null;
        if (selectedStop && vehicle.positionCode === selectedStop) {
            const departure = departureText(
                getEtaDisplay(vehicle.departureEta, snapshot?.observedAt, now),
                translate,
            );
            const nextStop = etaText(
                getEtaDisplay(vehicle.nextStopEta, snapshot?.observedAt, now),
                translate,
            );
            const primary = value
                ? translate('下一圈 {{eta}}到達 {{station}}', {
                    eta: value,
                    station: selectedStop,
                })
                : snapshot?.deliverySource === 'fallback'
                    ? translate('下一圈預計時間暫時無法使用')
                    : translate('下一圈預計時間仍在累積');
            if (departure && nextStop && vehicle.nextStop) {
                return {
                    primary,
                    secondary: translate('{{departure}} · {{eta}}到達下一站 {{station}}', {
                        departure,
                        eta: nextStop,
                        station: vehicle.nextStop,
                    }),
                    lowConfidence: etaLowConfidence
                        || vehicle.departureEta?.confidence === 'low'
                        || vehicle.nextStopEta?.confidence === 'low',
                };
            }
            if (departure) {
                return {
                    primary,
                    secondary: departure,
                    lowConfidence: etaLowConfidence
                        || vehicle.departureEta?.confidence === 'low',
                };
            }
            if (nextStop && vehicle.nextStop) {
                return {
                    primary,
                    secondary: translate('{{eta}}到達下一站 {{station}}', {
                        eta: nextStop,
                        station: vehicle.nextStop,
                    }),
                    lowConfidence: etaLowConfidence
                        || vehicle.nextStopEta?.confidence === 'low',
                };
            }
            return {primary, secondary: null, lowConfidence: etaLowConfidence};
        }
        if (value) {
            const primary = selectedStop
                ? translate('{{eta}}到達 {{station}}', {
                    eta: value,
                    station: selectedStop,
                })
                : translate('{{eta}}到達下一站 {{station}}', {
                    eta: value,
                    station: vehicle.nextStop || '—',
                });
            return {
                primary,
                secondary: pghDeparture,
                lowConfidence: etaLowConfidence
                    || Boolean(
                        pghDeparture && vehicle.departureEta?.confidence === 'low',
                    ),
            };
        }
        if (selectedStop && vehicle.nextStopEta && vehicle.nextStop) {
            const nextStopDisplay = getEtaDisplay(
                vehicle.nextStopEta,
                snapshot?.observedAt,
                now,
            );
            const nextStopValue = etaText(nextStopDisplay, translate);
            if (nextStopValue) {
                return {
                    primary: translate('所選站暫無預計時間'),
                    secondary: translate('{{eta}}到達下一站 {{station}}', {
                        eta: nextStopValue,
                        station: vehicle.nextStop,
                    }),
                    lowConfidence: vehicle.nextStopEta?.confidence === 'low',
                };
            }
        }
        return {
            primary: snapshot?.deliverySource === 'fallback'
                ? translate('預計時間暫時無法使用')
                : translate('正在累積行車數據'),
            secondary: null,
            lowConfidence: false,
        };
    };

    const summaryEtaPresentation = selectedStop && headingVehicle
        ? renderVehicleEta(headingVehicle)
        : null;
    const defaultCollapsedHeight = BUS_PANEL_COLLAPSED
        + (hasVehicles && selectedStopInfo ? BUS_PANEL_DESTINATION_HEIGHT : 0)
        + (summaryEtaPresentation?.secondary ? BUS_PANEL_SECONDARY_ETA_HEIGHT : 0);
    const collapsedContentHeight = headerHeight + summaryHeight + (selectedStopInfo ? 0 : hintHeight);
    const collapsedHeight = Math.min(
        Math.max(defaultCollapsedHeight, collapsedContentHeight) + bottomInset,
        expandedHeight * 0.8,
    );
    const panelHeight = useSharedValue(expanded ? expandedHeight : collapsedHeight);
    const dragStartHeight = useSharedValue(0);
    const extraHeight = collapsedHeight - getBusPanelBaseHeight(insets.bottom, maxHeight);

    useLayoutEffect(() => {
        extraPanelHeight.value = reducedMotion ? extraHeight : withSpring(extraHeight, PANEL_SPRING);
    }, [extraHeight, extraPanelHeight, reducedMotion]);

    useLayoutEffect(() => {
        const target = expanded ? expandedHeight : collapsedHeight;
        panelHeight.value = reducedMotion ? target : withSpring(target, PANEL_SPRING);
    }, [collapsedHeight, expanded, expandedHeight, panelHeight, reducedMotion]);

    useEffect(() => {
        if (!expanded) {
            scrollRef.current?.scrollTo({y: 0, animated: false});
        }
    }, [expanded]);

    const commitExpanded = useCallback(nextExpanded => {
        if (nextExpanded === expanded) {
            const target = nextExpanded ? expandedHeight : collapsedHeight;
            panelHeight.value = reducedMotion ? target : withSpring(target, PANEL_SPRING);
            return;
        }
        trigger();
        onToggleExpanded();
    }, [collapsedHeight, expanded, expandedHeight, onToggleExpanded, panelHeight, reducedMotion]);

    const toggleFromHeader = useCallback(() => {
        trigger();
        onToggleExpanded();
    }, [expanded, onToggleExpanded]);

    const panGesture = useMemo(() => Gesture.Pan()
        .activeOffsetY([-8, 8])
        .failOffsetX([-24, 24])
        .onStart(() => {
            dragStartHeight.value = panelHeight.value;
        })
        .onUpdate(event => {
            const next = dragStartHeight.value - event.translationY;
            panelHeight.value = Math.min(
                expandedHeight,
                Math.max(collapsedHeight, next),
            );
        })
        .onEnd(event => {
            const mid = (collapsedHeight + expandedHeight) / 2;
            const shouldExpand = event.velocityY < -500
                || (event.velocityY <= 500 && panelHeight.value > mid);
            runOnJS(commitExpanded)(shouldExpand);
        }), [
        collapsedHeight,
        commitExpanded,
        dragStartHeight,
        expandedHeight,
        panelHeight,
    ]);

    const animatedContainerStyle = useAnimatedStyle(() => ({
        height: panelHeight.value,
    }));

    const animatedExpandableStyle = useAnimatedStyle(() => {
        const progress = interpolate(
            panelHeight.value,
            [collapsedHeight, expandedHeight],
            [0, 1],
            Extrapolation.CLAMP,
        );
        return {
            display: progress > 0 ? 'flex' : 'none',
            opacity: interpolate(progress, [0.04, 0.45], [0, 1], Extrapolation.CLAMP),
            transform: [
                {
                    translateY: interpolate(progress, [0, 0.45], [10, 0], Extrapolation.CLAMP),
                },
            ],
        };
    }, [collapsedHeight, expandedHeight]);

    const animatedHintStyle = useAnimatedStyle(() => {
        const progress = interpolate(
            panelHeight.value,
            [collapsedHeight, expandedHeight],
            [0, 1],
            Extrapolation.CLAMP,
        );
        return {
            opacity: expanded ? 0 : interpolate(progress, [0, 0.14], [1, 0], Extrapolation.CLAMP),
        };
    }, [collapsedHeight, expanded, expandedHeight]);

    return (
        <Animated.View style={[styles.container, animatedContainerStyle]}>
            <GestureDetector gesture={panGesture}>
                <Animated.View onLayout={event => setHeaderHeight(event.nativeEvent.layout.height)}>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={expanded ? translate('收起到站資訊') : translate('展開到站資訊')}
                        accessibilityState={{expanded}}
                        hitSlop={8}
                        unstable_pressDelay={100}
                        onPress={toggleFromHeader}
                        style={styles.handleHit}>
                        <View style={styles.handle} />
                    </ScalePressable>
                    <View style={styles.headingButton}>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={expanded ? translate('收起到站資訊') : translate('展開到站資訊')}
                            accessibilityState={{expanded}}
                            unstable_pressDelay={100}
                            onPress={toggleFromHeader}
                            style={styles.headingContent}>
                            <View style={styles.statusRow}>
                                <PhosphorFeatureIcon
                                    name={statusPresentation.icon}
                                    color={statusPresentation.color}
                                    size={13}
                                />
                                <Text
                                    numberOfLines={1}
                                    style={[styles.statusText, {color: statusPresentation.color}]}>
                                    {statusPresentation.text}
                                </Text>
                            </View>
                            <Text style={styles.heading} numberOfLines={1}>
                                {headingVehicle
                                    ? getPositionLabel(headingVehicle.positionCode, translate)
                                    : snapshot
                                        ? snapshot.serviceStatus === 'running'
                                            ? translate('服務時段內，暫未有巴士出現')
                                            : translate('暫時沒有巴士位置')
                                        : translate('正在載入巴士資料')}
                            </Text>
                        </ScalePressable>
                        <View style={styles.headingActions}>
                            {selectedStopInfo ? (
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={translate('查看車站圖片')}
                                    unstable_pressDelay={100}
                                    onPress={() => {
                                        trigger();
                                        onViewStop();
                                    }}
                                    style={styles.headingAction}>
                                    <PhosphorFeatureIcon
                                        name="image"
                                        color={featureIconTones.orange.foreground}
                                        size={20}
                                    />
                                </ScalePressable>
                            ) : null}
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={translate('校園地圖')}
                                unstable_pressDelay={100}
                                onPress={() => {
                                    trigger();
                                    logToFirebase('bus_interaction', {action: 'open_map'});
                                    onOpenMap();
                                }}
                                style={styles.headingAction}>
                                <PhosphorFeatureIcon
                                    name="map"
                                    color={featureIconTones.green.foreground}
                                    size={20}
                                />
                            </ScalePressable>
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={translate('更新巴士資料')}
                                disabled={refreshing}
                                unstable_pressDelay={100}
                                onPress={() => {
                                    trigger();
                                    onRefresh();
                                }}
                                style={styles.headingAction}>
                                <PhosphorFeatureIcon
                                    name={refreshing ? 'hourglass-medium' : 'arrow-clockwise'}
                                    color={featureIconTones.blue.foreground}
                                    size={20}
                                />
                            </ScalePressable>
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={expanded ? translate('收起到站資訊') : translate('展開到站資訊')}
                                accessibilityState={{expanded}}
                                unstable_pressDelay={100}
                                onPress={toggleFromHeader}
                                style={styles.headingAction}>
                                <PhosphorFeatureIcon
                                    name={expanded ? 'caret-down' : 'caret-up'}
                                    color={black.second}
                                    size={20}
                                    weight="regular"
                                />
                            </ScalePressable>
                        </View>
                    </View>
                </Animated.View>
            </GestureDetector>

            <ScrollView
                ref={scrollRef}
                style={styles.scroll}
                automaticallyAdjustContentInsets={false}
                contentInsetAdjustmentBehavior="never"
                bounces={false}
                showsVerticalScrollIndicator={false}>
                <View
                    onLayout={event => setSummaryHeight(event.nativeEvent.layout.height)}
                    style={selectedStop === undefined && {opacity: 0}}>
                    {selectedStopInfo ? (
                        <View style={styles.departureRow}>
                            <PhosphorFeatureIcon name="map-pin" color={successForeground} size={14} />
                            <Text style={styles.destinationText} numberOfLines={2}>
                                {translate('目的站 {{station}}', {
                                    station: `${selectedStopInfo.code} ${translate(selectedStopInfo.name)}${selectedStopInfo.terminalLabel ? ` (${translate(selectedStopInfo.terminalLabel)})` : ''}`,
                                })}
                            </Text>
                        </View>
                    ) : null}
                    {summaryEtaPresentation ? (
                        <View style={styles.departureRow}>
                            <PhosphorFeatureIcon
                                name="path"
                                color={featureIconTones.green.foreground}
                                size={14}
                            />
                            <Text style={styles.departureText} numberOfLines={1}>
                                {summaryEtaPresentation.primary}
                            </Text>
                        </View>
                    ) : null}
                    {summaryEtaPresentation?.secondary ? (
                        <View style={styles.departureRow}>
                            <PhosphorFeatureIcon
                                name="bus"
                                color={featureIconTones.orange.foreground}
                                size={14}
                            />
                            <Text style={styles.departureSecondaryText} numberOfLines={1}>
                                {summaryEtaPresentation.secondary}
                            </Text>
                        </View>
                    ) : null}
                    <View style={styles.departureRow}>
                        <PhosphorFeatureIcon
                            name="clock"
                            color={featureIconTones.blue.foreground}
                            size={14}
                        />
                        <Text style={styles.departureSecondaryText} numberOfLines={1}>
                            {officialNextDepartureText}
                        </Text>
                    </View>
                </View>
                {selectedStop !== undefined && !selectedStopInfo ? (
                    <Animated.View
                        pointerEvents="none"
                        accessibilityElementsHidden={expanded}
                        importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'}
                        onLayout={event => setHintHeight(event.nativeEvent.layout.height)}
                        style={[expanded && styles.hiddenHint, animatedHintStyle]}>
                        <Text style={styles.hint}>{translate('點選路線上的車站查看預計到站時間')}</Text>
                    </Animated.View>
                ) : null}

                <Animated.View
                    pointerEvents={expanded ? 'auto' : 'none'}
                    accessibilityElementsHidden={!expanded}
                    importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
                    style={animatedExpandableStyle}>
                    <View style={styles.stopGrid}>
                        {BUS_STOPS.map(stop => {
                            const selected = selectedStop === stop.code;
                            return (
                                <ScalePressable
                                    key={stop.code}
                                    accessibilityRole="button"
                                    accessibilityState={{selected}}
                                    onPressIn={() => {
                                        trigger();
                                    }}
                                    onPress={() => {
                                        onSelectStop(stop.code);
                                    }}
                                    style={[
                                        styles.stopChip,
                                        selected && styles.selectedStopChip,
                                    ]}>
                                    <Text style={[
                                        styles.stopChipText,
                                        selected && styles.selectedStopChipText,
                                    ]}>
                                        {stop.code} {translate(stop.shortName)}
                                    </Text>
                                </ScalePressable>
                            );
                        })}
                    </View>

                    {selectedStopInfo ? (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={translate('查看到站時間統計')}
                            onPressIn={() => {
                                trigger();
                            }}
                            onPress={() => {
                                logToFirebase('bus_interaction', {action: 'stats_open'});
                                onOpenStats();
                            }}
                            style={styles.statsButton}>
                            <PhosphorFeatureIcon name="chart-line-up" color={featureIconTones.blue.foreground} size={20} />
                            <View style={styles.statsButtonContent}>
                                <Text style={styles.statsButtonTitle}>{translate('到站時間統計')}</Text>
                                <Text style={styles.statsButtonText}>{translate('查看近1天、7天及30天行車參考')}</Text>
                            </View>
                            <PhosphorFeatureIcon name="caret-right" color={black.third} size={18} weight="regular" />
                        </ScalePressable>
                    ) : null}

                    <View style={styles.list}>
                        {vehicles.length > 0 ? vehicles.map(vehicle => {
                            const selected = selectedVehiclePlate === vehicle.vehiclePlateNumber;
                            const etaPresentation = renderVehicleEta(vehicle);
                            return (
                                <ScalePressable
                                    key={vehicle.vehiclePlateNumber}
                                    accessibilityRole="button"
                                    accessibilityState={{selected}}
                                    onPressIn={() => {
                                        trigger();
                                    }}
                                    onPress={() => {
                                        onSelectVehicle(vehicle.vehiclePlateNumber);
                                    }}
                                    style={[styles.vehicleRow, selected && {backgroundColor: featuresScreen.divider}]}>
                                    <View style={styles.vehicleIcon}>
                                        <PhosphorFeatureIcon name="bus" color={secondThemeColor} size={22} />
                                    </View>
                                    <View style={styles.vehicleContent}>
                                        <Text style={styles.vehicleTitle}>{vehicle.vehiclePlateNumber}</Text>
                                        <Text style={styles.vehiclePosition}>
                                            {getPositionLabel(vehicle.positionCode, translate)}
                                        </Text>
                                        <Text style={styles.eta}>{etaPresentation.primary}</Text>
                                        {etaPresentation.secondary ? (
                                            <Text style={styles.etaSecondary}>
                                                {etaPresentation.secondary}
                                            </Text>
                                        ) : null}
                                        {etaPresentation.lowConfidence
                                        || vehicle.stateConfidence === 'low'
                                        || vehicle.positionOverdue ? (
                                            <Text style={styles.warning}>{translate('預測信心較低')}</Text>
                                        ) : null}
                                    </View>
                                </ScalePressable>
                            );
                        }) : (
                            <View style={styles.empty}>
                                <Text style={styles.emptyText}>
                                    {snapshot?.serviceStatus === 'stopped'
                                        ? translate('目前沒有巴士服務')
                                        : snapshot?.serviceStatus === 'running'
                                            ? translate('服務時段內，暫未有巴士出現')
                                            : translate('暫未偵測到行駛中的巴士')}
                                </Text>
                            </View>
                        )}
                    </View>
                </Animated.View>
            </ScrollView>
        </Animated.View>
    );
};

export default BusArrivalPanel;
