import React, {useMemo} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {LinearGradient} from 'expo-linear-gradient';
import {MagnifyingGlass} from 'phosphor-react-native/src/icons/MagnifyingGlass';
import {Storefront} from 'phosphor-react-native/src/icons/Storefront';
import {WifiHigh} from 'phosphor-react-native/src/icons/WifiHigh';
import {useTranslation} from 'react-i18next';
import {KeyboardAwareScrollView} from 'react-native-keyboard-controller';
import {scale} from 'react-native-size-matters';

import Text from '../../../components/AppText';
import TextInput from '../../../components/AppTextInput';
import ScalePressable from '../../../components/ScalePressable';
import searchFieldStyles from '../../../components/searchFieldStyles';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import Icon from '../../TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import {getHoursToday} from './hours';
import {PANEL_INSET} from './MapPanel';
import {getPlaceName} from './places';
import {distanceMeters} from './walking';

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

export default function PlaceList({
    query, category, onQuery, onCategory, results, onSelect, onFocus, visible,
    position, now, english, picking, onCancel, locate, busy, openOnly, onOpenOnly,
}) {
    const {theme} = useTheme();
    const {t} = useTranslation('features');
    const chips = useMemo(() => [
        'saved', 'food', 'shop', 'building', 'bus', 'print', 'parking',
        'college', 'sport', 'office', 'wifi', 'dorm', 'other',
    ], []);
    return (
        <>
            <View style={styles.searchRow}>
                <View style={[searchFieldStyles.field, styles.flex, {backgroundColor: theme.pressOverlay}]}>
                    <MagnifyingGlass size={18} color={theme.black.second} />
                    <TextInput
                        style={[searchFieldStyles.text, searchFieldStyles.input, {color: theme.black.main}]}
                        placeholder={t(picking ? '搜尋步行起點' : '搜尋樓號、課室或地點')}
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
                    {picking && (
                        <ScalePressable accessibilityRole="button" disabled={busy} onPress={locate}
                            style={[styles.chip, {backgroundColor: theme.tonal.primary15}]}>
                            <Icon name="compass" size={18} color={theme.accentForeground} />
                            <Text style={[styles.label, {color: theme.accentForeground}]}>
                                {t(busy ? '定位中…' : '我的位置')}
                            </Text>
                        </ScalePressable>
                    )}
                    {(category === 'food' || category === 'shop') && (
                        <ScalePressable accessibilityRole="checkbox" accessibilityState={{checked: openOnly}}
                            onPress={onOpenOnly}
                            style={[styles.chip, {backgroundColor: openOnly ? theme.tonal.success30 : theme.tonal.success15}]}>
                            <Icon name={openOnly ? 'check-circle' : 'clock'} size={18} color={theme.successForeground} />
                            <Text style={[styles.label, {color: theme.successForeground}]}>{t('預計營業中')}</Text>
                        </ScalePressable>
                    )}
                    {chips.map(key => {
                        const selected = category === key;
                        return (
                            <ScalePressable key={key} accessibilityRole="button"
                                accessibilityState={{selected}} onPress={() => onCategory(selected ? null : key)}
                                style={[styles.chip, {backgroundColor: selected ? theme.tonal.primary30 : theme.pressOverlay}]}>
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
                <FlashList
                    key={JSON.stringify([category, query, openOnly])}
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
    chip: {flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingHorizontal: scale(11), gap: scale(5), borderRadius: 18},
    label: {...uiStyle.defaultText, fontSize: scale(12), fontWeight: '600'},
    row: {flexDirection: 'row', alignItems: 'center', gap: scale(9), paddingVertical: scale(10)},
    symbol: {width: scale(38), height: scale(38), alignItems: 'center', justifyContent: 'center', borderRadius: scale(12)},
    name: {...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600'},
    meta: {...uiStyle.defaultText, fontSize: scale(12), marginTop: 3},
    distance: {...uiStyle.defaultText, fontSize: scale(11), fontVariant: ['tabular-nums']},
    empty: {...uiStyle.defaultText, fontSize: scale(14), textAlign: 'center', marginTop: scale(22)},
});
