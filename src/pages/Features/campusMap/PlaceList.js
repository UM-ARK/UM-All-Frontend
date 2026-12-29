import React, {useEffect, useMemo, useRef} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {LinearGradient} from 'expo-linear-gradient';
import {MagnifyingGlass} from 'phosphor-react-native/src/icons/MagnifyingGlass';
import {Storefront} from 'phosphor-react-native/src/icons/Storefront';
import {WifiHigh} from 'phosphor-react-native/src/icons/WifiHigh';
import {useTranslation} from 'react-i18next';
import {KeyboardAwareScrollView} from 'react-native-keyboard-controller';
import Animated, {Easing, FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition} from 'react-native-reanimated';
import {scale} from 'react-native-size-matters';

import Text from '../../../components/AppText';
import TextInput from '../../../components/AppTextInput';
import ScalePressable from '../../../components/ScalePressable';
import searchFieldStyles from '../../../components/searchFieldStyles';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../contexts/ReducedMotionContext';
import Icon from '../../TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import {getHoursToday} from './hours';
import {PANEL_INSET} from './MapPanel';
import {getPlaceName} from './places';
import {distanceMeters} from './walking';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const resizeList = LinearTransition.duration(180).easing(EASE_OUT);
const showFilters = FadeIn.duration(160);
const hideFilters = FadeOut.duration(120);

const categories = {
    food: ['餐廳', 'utensils', 'orange'],
    shop: ['商舖', 'storefront', 'orange'],
    building: ['樓宇', 'building', 'blue'],
    bus: ['巴士站', 'bus', 'green'],
    print: ['打印', 'printer', 'blue'],
    parking: ['停車場', 'parking', 'green'],
    college: ['書院', 'graduation-cap', 'pink'],
    sport: ['運動場地', 'basketball', 'green'],
    office: ['辦公室', 'building-office', 'blue'],
    wifi: ['Wi-Fi', 'wifi', 'green'],
    dorm: ['宿舍', 'home', 'pink'],
    other: ['其他設施', 'grid', 'blue'],
    saved: ['已收藏地點', 'bookmark', 'pink'],
};

export function PlaceIcon({category, small, selected}) {
    const {theme} = useTheme();
    const [, icon, tone] = categories[category] || categories.other;
    const {foreground, background} = theme.featureIconTones[tone];
    const Glyph = icon === 'storefront' ? Storefront : icon === 'wifi' ? WifiHigh : Icon;
    const symbol = <Glyph name={icon} color={selected ? theme.accentForeground : foreground}
        weight="duotone" size={scale(small ? 17 : 21)} />;
    return small ? symbol : <View style={[styles.symbol, {backgroundColor: background}]}>{symbol}</View>;
}

export function formatDistance(metres, t) {
    return metres < 1000
        ? t('{{count}} 米', {count: Math.round(metres)})
        : t('{{km}} 公里', {km: (metres / 1000).toFixed(1)});
}

export function placeInfo(place, english, t) {
    const description = (english ? place.descriptionEn : place.description) || place.description;
    return description?.replace(/^(?:所在位置|位置|Location)\s*[:：]\s*/i, '') ||
        [place.isBuilding ? '' : place.code, t((categories[place.category] || categories.other)[0])]
            .filter(Boolean).join(' · ');
}

export function PlaceRow({item, onSelect, position, now, english}) {
    const {t} = useTranslation('features');
    const {theme} = useTheme();
    const hours = getHoursToday(item.hours, now);
    return (
        <ScalePressable accessibilityRole="button" onPress={() => onSelect(item)} style={styles.row}>
            <PlaceIcon category={item.category} />
            <View style={styles.flex}>
                <Text style={[styles.name, {color: theme.black.main}]} numberOfLines={2}>
                    {getPlaceName(item, english)}
                </Text>
                <Text style={[styles.meta, {color: theme.black.second}]} numberOfLines={2}>
                    {hours && (
                        <Text style={{color: hours.open ? theme.successForeground : theme.black.third}}>
                            {t(hours.open ? '預計營業中' : '預計休息中')}{' · '}
                        </Text>
                    )}
                    {!hours && (item.category === 'food' || item.category === 'shop') && t('營業時間未明') + ' · '}
                    {placeInfo(item, english, t)}
                </Text>
            </View>
            {position && (
                <Text style={[styles.distance, {color: theme.black.second}]}>
                    {formatDistance(distanceMeters(position, item), t)}
                </Text>
            )}
            <Icon name="caret-right" weight="regular" size={scale(15)} color={theme.black.third} />
        </ScalePressable>
    );
}

function LocationButton({offCampus, busy, onPress, inline}) {
    const {theme} = useTheme();
    const {t} = useTranslation('features');
    const color = offCampus ? theme.black.third : theme.accentForeground;
    const label = t(offCampus ? '我的位置（目前在校外）' : busy ? '定位中…' : '我的位置');
    return (
        <ScalePressable accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{busy: !offCampus && busy, disabled: offCampus || busy}}
            disabled={offCampus || busy} onPress={onPress} hitSlop={{top: 6, bottom: 6}}
            style={[inline ? [styles.chip, styles.suggestion] : styles.action,
                {backgroundColor: offCampus ? theme.pressOverlay : theme.tonal.primary15}]}>
            <Icon name="compass" size={scale(inline ? 17 : 16)} color={color} />
            <Text numberOfLines={inline ? 1 : undefined} style={[styles.label, styles.actionText, {color}]}>
                {label}
            </Text>
        </ScalePressable>
    );
}

export function OriginSuggestions({suggestedOrigins, english, onSelect, showGps, busy, offCampus}) {
    const {theme} = useTheme();
    const items = suggestedOrigins || [];
    if (!showGps && !items.length) return null;

    return (
        <View style={styles.suggestions}>
            <View style={styles.suggestionTrack}>
                <FlashList
                    horizontal
                    renderScrollComponent={ScrollView}
                    keyboardShouldPersistTaps="handled"
                    showsHorizontalScrollIndicator={false}
                    maintainVisibleContentPosition={{disabled: true}}
                    contentContainerStyle={styles.suggestionChips}
                    data={showGps ? ['gps', ...items] : items}
                    keyExtractor={item => item === 'gps' ? item : item.id}
                    renderItem={({item}) => {
                        if (item === 'gps') {
                            return <LocationButton inline {...{offCampus, busy}} onPress={() => onSelect(item)} />;
                        }
                        const label = getPlaceName(item, english);
                        return (
                            <ScalePressable accessibilityRole="button" accessibilityLabel={label}
                                onPress={() => onSelect(item)}
                                style={[styles.chip, styles.suggestion, {backgroundColor: theme.pressOverlay}]}>
                                <PlaceIcon category={item.category} small />
                                <Text numberOfLines={1} style={[styles.label, styles.actionText, {color: theme.black.main}]}>
                                    {label}
                                </Text>
                            </ScalePressable>
                        );
                    }}
                />
                <LinearGradient pointerEvents="none" style={[styles.fade, styles.fadeLeft]}
                    colors={[theme.white, theme.white + '00']} start={{x: 0, y: 0}} end={{x: 1, y: 0}} />
                <LinearGradient pointerEvents="none" style={[styles.fade, styles.fadeRight]}
                    colors={[theme.white, theme.white + '00']} start={{x: 1, y: 0}} end={{x: 0, y: 0}} />
            </View>
        </View>
    );
}

export default function PlaceList({
    wide, query, category, onQuery, onCategory, results, onSelect, onFocus, visible,
    position, now, english, pickingField, offCampus, suggestedOrigins, onCancel, locate, busy, openOnly, onOpenOnly,
}) {
    const {theme} = useTheme();
    const {t} = useTranslation('features');
    const reduced = useAppReducedMotion();
    const listRef = useRef(null);
    const picking = Boolean(pickingField);
    const pickingOrigin = pickingField === 'origin';
    const showOrigins = pickingOrigin && !query && !category;
    const hasHours = category === 'food' || category === 'shop';
    const toggleColor = openOnly ? theme.successForeground : theme.black.second;
    const chips = useMemo(() => [
        'saved', 'food', 'shop', 'building', 'bus', 'print', 'parking',
        'college', 'sport', 'office', 'wifi', 'dorm', 'other',
    ], []);
    useEffect(() => {
        listRef.current?.scrollToOffset({offset: 0, animated: false});
    }, [category, query, openOnly, pickingField]);

    return (
        <>
            <View style={styles.searchRow}>
                <View style={[searchFieldStyles.field, styles.flex, {backgroundColor: theme.pressOverlay}]}>
                    <MagnifyingGlass size={18} color={theme.black.second} />
                    <TextInput
                        style={[searchFieldStyles.text, searchFieldStyles.input, {color: theme.black.main}]}
                        placeholder={t(pickingOrigin ? '搜尋校內起點' :
                            pickingField === 'destination' ? '搜尋目的地' : '搜尋樓號、課室或地點')}
                        placeholderTextColor={theme.black.third}
                        autoCorrect={false}
                        returnKeyType="search"
                        value={query}
                        onFocus={onFocus}
                        onChangeText={onQuery}
                        onSubmitEditing={() => {
                            if (results.length === 1) onSelect(results[0]);
                        }}
                    />
                    {!!(query || category) && (
                        <ScalePressable accessibilityRole="button" style={searchFieldStyles.clearButton}
                            accessibilityLabel={t('清除搜尋及篩選')} onPress={() => onCategory(null)}>
                            <Icon name="x-circle" color={theme.black.third} weight="fill" size={18} />
                        </ScalePressable>
                    )}
                </View>
                {picking && (
                    <ScalePressable accessibilityRole="button" onPress={onCancel} hitSlop={6}>
                        <Text style={[styles.name, {color: theme.accentForeground}]}>{t('取消選擇')}</Text>
                    </ScalePressable>
                )}
            </View>
            <View style={styles.filters}>
                <ScrollView horizontal keyboardShouldPersistTaps="handled"
                    showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {chips.map(key => {
                        const selected = category === key;
                        return (
                            <ScalePressable key={key} accessibilityRole="button" hitSlop={{top: 4, bottom: 4}}
                                accessibilityState={{selected}} onPress={() => onCategory(selected ? null : key)}
                                style={[styles.chip, !wide && styles.sheetChip, {backgroundColor: selected ? theme.tonal.primary30 : theme.pressOverlay}]}>
                                <PlaceIcon category={key} small selected={selected} />
                                <Text style={[styles.label, {color: selected ? theme.accentForeground : theme.black.main}]}>
                                    {t(categories[key][0])}
                                </Text>
                            </ScalePressable>
                        );
                    })}
                </ScrollView>
                <LinearGradient pointerEvents="none" style={[styles.fade, {left: 0}]}
                    colors={[theme.white, theme.white + '00']} start={{x: 0, y: 0}} end={{x: 1, y: 0}} />
                <LinearGradient pointerEvents="none" style={[styles.fade, {right: 0}]}
                    colors={[theme.white, theme.white + '00']} start={{x: 1, y: 0}} end={{x: 0, y: 0}} />
            </View>
            {visible && (
                <LayoutAnimationConfig skipEntering skipExiting>
                    {(hasHours || (pickingOrigin && !showOrigins)) && (
                        <Animated.View style={styles.subFilters}
                            entering={reduced ? undefined : showFilters} exiting={reduced ? undefined : hideFilters}>
                            {hasHours && (
                                <Text style={[styles.count, {color: theme.black.second}]}>
                                    {t('共 {{count}} 個地點', {count: results.length})}
                                </Text>
                            )}
                            {pickingOrigin && (
                                <LocationButton {...{offCampus, busy}} onPress={locate} />
                            )}
                            {hasHours && (
                                <ScalePressable accessibilityRole="checkbox" accessibilityState={{checked: openOnly}}
                                    onPress={onOpenOnly} hitSlop={{top: 6, bottom: 6}}
                                    style={[styles.action, {backgroundColor: openOnly ? theme.tonal.success30 : theme.pressOverlay}]}>
                                    <Icon name={openOnly ? 'check-circle' : 'clock'} size={16}
                                        weight={openOnly ? 'fill' : 'duotone'} color={toggleColor} />
                                    <Text style={[styles.label, styles.actionText, {color: toggleColor}]}>
                                        {t('營業中')}
                                    </Text>
                                </ScalePressable>
                            )}
                        </Animated.View>
                    )}
                    {showOrigins && (
                        <Animated.View entering={reduced ? undefined : showFilters} exiting={reduced ? undefined : hideFilters}>
                            <OriginSuggestions showGps {...{suggestedOrigins, english, onSelect, offCampus, busy}} />
                        </Animated.View>
                    )}
                    <Animated.View style={styles.flex} layout={reduced ? undefined : resizeList}>
                        <FlashList
                            ref={listRef}
                            data={results}
                            keyExtractor={item => item.id}
                            renderScrollComponent={KeyboardAwareScrollView}
                            keyboardShouldPersistTaps="handled"
                            keyboardDismissMode="on-drag"
                            maintainVisibleContentPosition={{disabled: true}}
                            extraData={{position, now, english}}
                            renderItem={({item}) => <PlaceRow {...{item, onSelect, position, now, english}} />}
                            ListEmptyComponent={
                                <Text style={[styles.empty, {color: theme.black.second}]}>
                                    {t(category === 'saved' && !query ? '還沒有收藏地點' :
                                        openOnly ? '沒有已知在營業的地點' : '找不到地點，試試樓號或其他名稱')}
                                </Text>
                            }
                        />
                    </Animated.View>
                </LayoutAnimationConfig>
            )}
        </>
    );
}

const styles = StyleSheet.create({
    flex: {flex: 1, minWidth: 0},
    searchRow: {flexDirection: 'row', alignItems: 'center', gap: scale(10)},
    filters: {height: 54, marginHorizontal: -PANEL_INSET},
    chips: {alignItems: 'center', gap: scale(7), paddingHorizontal: PANEL_INSET},
    fade: {position: 'absolute', top: 0, bottom: 0, width: PANEL_INSET},
    fadeLeft: {left: 0},
    fadeRight: {right: 0},
    chip: {flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingHorizontal: scale(11), gap: scale(5), borderRadius: 18},
    // 底部面板預留半個「樓宇」按鈕，提示分類列可橫滑。
    sheetChip: {paddingHorizontal: scale(16)},
    label: {...uiStyle.defaultText, fontSize: scale(12), fontWeight: '600'},
    subFilters: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: scale(6), rowGap: 12, paddingVertical: 6},
    count: {...uiStyle.defaultText, fontSize: scale(12), fontVariant: ['tabular-nums'], marginRight: 'auto'},
    action: {flexDirection: 'row', alignItems: 'center', maxWidth: '100%', minHeight: 32, paddingHorizontal: scale(10), gap: scale(5), borderRadius: 16},
    actionText: {flexShrink: 1},
    suggestions: {paddingVertical: scale(5)},
    suggestionTrack: {height: 40, marginHorizontal: -PANEL_INSET},
    suggestionChips: {paddingHorizontal: PANEL_INSET, alignItems: 'center'},
    suggestion: {maxWidth: scale(220), marginRight: scale(7)},
    row: {flexDirection: 'row', alignItems: 'center', gap: scale(9), paddingVertical: scale(10)},
    symbol: {width: scale(38), height: scale(38), alignItems: 'center', justifyContent: 'center', borderRadius: scale(12)},
    name: {...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600'},
    meta: {...uiStyle.defaultText, fontSize: scale(12), marginTop: 3},
    distance: {...uiStyle.defaultText, fontSize: scale(11), fontVariant: ['tabular-nums']},
    empty: {...uiStyle.defaultText, fontSize: scale(14), textAlign: 'center', marginTop: scale(22)},
});
