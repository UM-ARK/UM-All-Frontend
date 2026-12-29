import React, {useRef} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {ArrowsDownUp} from 'phosphor-react-native/src/icons/ArrowsDownUp';
import {CornersOut} from 'phosphor-react-native/src/icons/CornersOut';
import {useTranslation} from 'react-i18next';
import Animated, {
    Easing, FadeIn, FadeOut, Keyframe, LayoutAnimationConfig, ReduceMotion,
    useAnimatedStyle, useSharedValue, withTiming,
} from 'react-native-reanimated';
import {scale} from 'react-native-size-matters';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import SheetActionButton from '../../../components/SheetActionButton';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../contexts/ReducedMotionContext';
import Icon from '../../TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import {formatDistance, OriginSuggestions} from './PlaceList';
import {getPlaceName} from './places';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const cardEnter = new Keyframe({
    0: {opacity: 0, transform: [{translateY: 6}, {scale: 0.98}]},
    100: {opacity: 1, transform: [{translateY: 0}, {scale: 1}], easing: EASE_OUT},
}).duration(180);
const fadeEnter = FadeIn.duration(150).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const fadeExit = FadeOut.duration(110).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

function routeMessage({origin, position, busy, offCampus, campusDistance}, t) {
    if (origin === 'gps' && !position) {
        return t(busy ? '正在取得你的位置…' : '未能取得位置，請選擇校內起點。');
    }
    if ((!origin || origin === 'gps') && offCampus) {
        return t('目前位於校外（距澳大約 {{distance}}），校內步行路線僅涵蓋校園範圍。', {
            distance: formatDistance(campusDistance, t),
        });
    }
    if (!origin) return t('請選擇校內起點，或使用目前位置規劃步行路線。');
    if (origin === 'gps' && position.accuracy > 80) {
        return t('定位範圍太大，請移到空曠地方或手動選擇起點。');
    }
    return t('未能連接步道，請換個起點或查看官方地圖。');
}

export default function RoutePlanner({
    origin, destination, position, onCampus, offCampus = !!position && onCampus === false,
    campusDistance, busy, english, walking, suggestedOrigins,
    onPickOrigin, onPickDestination, onSelectOrigin, onSwap,
    onShowRoute, onExternalNav, onOpenOfficial, onClose,
}) {
    const {theme} = useTheme();
    const {t} = useTranslation('features');
    const reduced = useAppReducedMotion();
    const swapSpin = useSharedValue(0);
    const swapTarget = useRef(0);
    const swapStyle = useAnimatedStyle(() => ({
        transform: [{rotate: reduced ? '0deg' : `${swapSpin.get()}deg`}],
    }));
    const canSwap = Boolean(origin && origin !== 'gps' && destination);
    const handleSwap = () => {
        if (!canSwap) return;
        if (!reduced) {
            // 連按時沿用上次目標，避免從半途角度累加而停歪。
            swapTarget.current += 180;
            swapSpin.set(withTiming(swapTarget.current, {duration: 220, easing: EASE_OUT}));
        }
        onSwap();
    };
    const originKey = !origin ? 'none' : origin === 'gps' ? 'gps' : origin.id;
    const destKey = destination?.id || 'dest';
    const start = !origin ? t('選擇校內起點') : origin === 'gps' ? t('我的位置') : getPlaceName(origin, english);
    const end = getPlaceName(destination, english);
    const duration = walking && t('步行約 {{minutes}} 分鐘 · {{distance}}', {
        minutes: walking.minutes, distance: formatDistance(walking.distance, t),
    });
    const routeNote = t('路線至附近入口或步道，不包括室內路段。');

    return (
        <>
            <View style={styles.row}>
                <Text accessibilityRole="header" style={[styles.title, styles.flex, {color: theme.black.main}]}>
                    {t('步行路線')}
                </Text>
                <ScalePressable accessibilityRole="button" accessibilityLabel={t('結束路線')}
                    style={styles.tool} onPress={onClose}>
                    <Icon name="x" weight="regular" size={scale(20)} color={theme.black.second} />
                </ScalePressable>
            </View>
            <LayoutAnimationConfig skipEntering skipExiting>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
                    <View style={[styles.row, styles.endpoints, {backgroundColor: theme.pressOverlay}]}>
                        <View style={styles.rail}>
                            <View style={[styles.connector, {backgroundColor: theme.black.third}]} />
                            <View style={styles.marker}>
                                <View style={[styles.dot, {backgroundColor: origin ? theme.accentForeground : theme.black.third}]} />
                            </View>
                            <View style={styles.marker}>
                                <View style={[styles.dot, {backgroundColor: theme.featureIconTones.pink.foreground}]} />
                            </View>
                        </View>
                        <View style={styles.flex}>
                            <ScalePressable accessibilityRole="button" accessibilityLabel={t('更改起點')}
                                accessibilityValue={{text: start}} style={styles.field} onPress={onPickOrigin}>
                                <Text style={[styles.label, {color: theme.black.second}]}>{t('起點')}</Text>
                                <Animated.View key={originKey} entering={fadeEnter} exiting={fadeExit}>
                                    <Text numberOfLines={1} style={[styles.value, {color: origin ? theme.black.main : theme.accentForeground}]}>
                                        {start}
                                    </Text>
                                </Animated.View>
                            </ScalePressable>
                            <View style={[styles.divider, {backgroundColor: theme.featuresScreen.divider}]} />
                            <ScalePressable accessibilityRole="button" accessibilityLabel={t('更改終點')}
                                accessibilityValue={{text: end}} style={styles.field} onPress={onPickDestination}>
                                <Text style={[styles.label, {color: theme.black.second}]}>{t('終點')}</Text>
                                <Animated.View key={destKey} entering={fadeEnter} exiting={fadeExit}>
                                    <Text numberOfLines={1} style={[styles.value, {color: theme.black.main}]}>{end}</Text>
                                </Animated.View>
                            </ScalePressable>
                        </View>
                        <ScalePressable accessibilityRole="button" accessibilityLabel={t('對調起點與終點')}
                            accessibilityState={{disabled: !canSwap}} disabled={!canSwap} onPress={handleSwap}
                            style={[styles.tool, !canSwap && styles.disabled]}>
                            <Animated.View style={swapStyle}>
                                <ArrowsDownUp weight="regular" size={scale(18)}
                                    color={canSwap ? theme.accentForeground : theme.black.third} />
                            </Animated.View>
                        </ScalePressable>
                    </View>
                    <Animated.View key={walking ? 'route' : 'guide'} entering={reduced ? fadeEnter : cardEnter}
                        exiting={fadeExit} style={styles.result}>
                        {walking ? (
                            <ScalePressable accessibilityRole="button" accessibilityLabel={t('顯示整條路線')}
                                accessibilityValue={{text: duration + ' · ' + routeNote}}
                                onPress={onShowRoute} style={[styles.card, {backgroundColor: theme.tonal.primary08}]}>
                                <View style={styles.row}>
                                    <Text style={[styles.duration, styles.flex, {color: theme.accentForeground}]}>
                                        {duration}
                                    </Text>
                                    <CornersOut weight="regular" size={scale(18)} color={theme.accentForeground} />
                                </View>
                                <Text style={[styles.note, {color: theme.black.second}]}>{routeNote}</Text>
                            </ScalePressable>
                        ) : (
                            <View style={[styles.card, {backgroundColor: theme.pressOverlay}]}>
                                <Text accessibilityLiveRegion="polite" style={[styles.note, {color: theme.black.second}]}>
                                    {routeMessage({origin, position, busy, offCampus, campusDistance}, t)}
                                </Text>
                            </View>
                        )}
                        {!walking && (!origin || offCampus || origin === 'gps') && (
                            <OriginSuggestions {...{suggestedOrigins, english, busy}} onSelect={onSelectOrigin}
                                showGps={!offCampus && origin !== 'gps'} />
                        )}
                        <View style={styles.actions}>
                            {!walking && (
                                <SheetActionButton compact style={styles.flex} variant="primary"
                                    label={t('選擇校內起點')} onPress={onPickOrigin} />
                            )}
                            <SheetActionButton compact style={styles.flex} variant="tonal"
                                label={t('外部地圖導航')} onPress={onExternalNav} />
                            {walking && (
                                <SheetActionButton compact style={styles.flex} variant="secondary"
                                    label={t('官方地圖')} onPress={onOpenOfficial} />
                            )}
                        </View>
                    </Animated.View>
                </ScrollView>
            </LayoutAnimationConfig>
        </>
    );
}

const styles = StyleSheet.create({
    flex: {flex: 1, minWidth: 0},
    row: {flexDirection: 'row', alignItems: 'center'},
    title: {...uiStyle.defaultText, fontSize: scale(17), fontWeight: '700'},
    tool: {minWidth: 38, minHeight: 42, alignItems: 'center', justifyContent: 'center'},
    disabled: {opacity: 0.4},
    content: {paddingBottom: scale(10)},
    endpoints: {borderRadius: scale(14), paddingVertical: scale(4), paddingHorizontal: scale(10)},
    rail: {alignSelf: 'stretch', alignItems: 'center', width: scale(18), marginRight: scale(8)},
    connector: {position: 'absolute', width: 1, top: '25%', bottom: '25%', opacity: 0.4},
    marker: {flex: 1, justifyContent: 'center'},
    dot: {width: scale(9), height: scale(9), borderRadius: scale(5)},
    field: {minHeight: 42, justifyContent: 'center', paddingVertical: scale(3)},
    label: {...uiStyle.defaultText, fontSize: scale(11)},
    value: {...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600'},
    divider: {height: StyleSheet.hairlineWidth},
    result: {marginTop: scale(10)},
    card: {padding: scale(12), borderRadius: scale(14), gap: scale(4)},
    duration: {...uiStyle.defaultText, fontSize: scale(16), fontWeight: '700'},
    note: {...uiStyle.defaultText, fontSize: scale(12)},
    actions: {flexDirection: 'row', gap: scale(8), marginTop: scale(10)},
});
