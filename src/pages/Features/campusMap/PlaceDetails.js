import React, {useMemo} from 'react';
import {StyleSheet, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {useTranslation} from 'react-i18next';
import {scale} from 'react-native-size-matters';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import SheetActionButton from '../../../components/SheetActionButton';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {useAppShare} from '../../../contexts/AppShareContext';
import {
    UM_CLASSROOM_MAP, UM_COMPUTER_ROOM, UM_MAP_DIRECTIONS,
    UM_PRINT_BALANCE, UM_RC_MENU, UM_SPORT_BOOKING,
} from '../../../utils/pathMap';
import Icon from '../../TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import {getHoursToday} from './hours';
import {PanelDragArea} from './MapPanel';
import {getPlaceName} from './places';
import {formatDistance, placeInfo, PlaceRow} from './PlaceList';
import PlaceService from './PlaceService';
import OutletNotice from './OutletNotice';
import {distanceMeters} from './walking';

function Tool({name, label, onPress, marked, disabled}) {
    const {theme} = useTheme();
    return (
        <ScalePressable style={styles.tool} disabled={disabled} accessibilityRole="button"
            accessibilityLabel={label} onPress={onPress}>
            <Icon name={name} size={scale(20)} color={marked ? theme.accentForeground : theme.black.second}
                weight={marked ? 'fill' : 'regular'} />
        </ScalePressable>
    );
}

function Link({label, icon, onPress}) {
    const {theme} = useTheme();
    return (
        <ScalePressable accessibilityRole="button" style={styles.link} onPress={onPress}>
            <Icon name={icon} size={scale(17)} color={theme.accentForeground} />
            <Text style={[styles.linkLabel, {color: theme.accentForeground}]}>{label}</Text>
        </ScalePressable>
    );
}

export default function PlaceDetails({
    place, places, active, navigation, position, onCampus, offCampus, english, now, saved, canSave, onSave,
    onSelect, onClose, onWalk, onExternalNav, openWeb,
}) {
    const {theme} = useTheme();
    const {t} = useTranslation('features');
    const {openShare} = useAppShare();
    const title = getPlaceName(place, english);
    const description = placeInfo(place, english, t);
    const hours = getHoursToday(place.hours, now);
    const isOutlet = place.category === 'food' || place.category === 'shop';
    const mapUrl = UM_MAP_DIRECTIONS + encodeURIComponent([place.lng, place.lat].join(','));
    const isPin = place.id === 'harbor-point';
    const nearby = useMemo(() => {
        if (!place.code) return [];
        return places.filter(item => item.id !== place.id && item.code === place.code &&
            (place.isBuilding ? !item.isBuilding : item.isBuilding));
    }, [place, places]);
    const website = /^https:\/\/(?:[\w-]+\.)*um\.edu\.mo(?:\/|$)/i.test(place.website || '') ? place.website : '';
    const summary = position && (onCampus || offCampus)
        ? [description, t(onCampus ? '直線距離 {{distance}}' : '距你約 {{distance}}（校外）', {
            distance: formatDistance(distanceMeters(position, place), t),
        })].filter(Boolean).join(' · ')
        : description;
    const header = (
        <>
            <View style={styles.actions}>
                <SheetActionButton compact style={styles.flex} variant="primary" label={t('步行路線')} onPress={onWalk} />
                <SheetActionButton compact style={styles.flex} variant="tonal" label={t('官方地圖')}
                    onPress={() => openWeb(mapUrl, 'campus_map_official_place')} />
            </View>
            {hours && (
                <Text style={[styles.note, {color: theme.black.second}]}>
                    <Text style={{color: hours.open ? theme.successForeground : theme.black.second}}>
                        {t(hours.open ? '預計營業中' : '預計休息中')}
                    </Text>
                    {!!hours.text && ' · ' + hours.text}
                    {' · '}{t('只供參考')}
                </Text>
            )}
            {isOutlet && !hours && (
                <Text style={[styles.note, {color: theme.black.second}]}>{t('營業時間未明')}</Text>
            )}
            <PlaceService place={place} active={active} navigation={navigation} />
            {isOutlet && (
                <OutletNotice place={place} active={active} navigation={navigation} />
            )}
            <View style={styles.links}>
                <Link icon="compass" label={t('外部地圖導航')} onPress={onExternalNav} />
                {!isPin && (
                    <Link icon="book-open" label={t('搜尋相關百科')} onPress={() =>
                        navigation.push('HarborSearch', {query: place.isBuilding ? place.code || place.name : place.name, resultTab: 'wiki'})
                    } />
                )}
                {!!website && <Link icon="arrow-square-out" label={t('官方網站')}
                    onPress={() => openWeb(website, 'campus_map_website')} />}
                {place.isBuilding && /^E\d/.test(place.code) && (
                    <Link icon="projector-screen" label={t('課室佔用')}
                        onPress={() => openWeb(UM_CLASSROOM_MAP, 'campus_map_classrooms')} />
                )}
                {place.isBuilding && place.code === 'E6' && (
                    <Link icon="desktop" label={t('E6電腦')}
                        onPress={() => openWeb(UM_COMPUTER_ROOM, 'campus_map_computers')} />
                )}
                {place.category === 'print' && <Link icon="printer" label={t('打印餘額')}
                    onPress={() => openWeb(UM_PRINT_BALANCE, 'campus_map_print')} />}
                {place.category === 'sport' && <Link icon="basketball" label={t('場地預約')}
                    onPress={() => openWeb(UM_SPORT_BOOKING, 'campus_map_sport')} />}
                {place.category === 'college' && <Link icon="utensils" label={t('書院餐單')}
                    onPress={() => openWeb(UM_RC_MENU, 'campus_map_menu')} />}
            </View>
            {nearby.length > 0 && (
                <Text style={[styles.subheading, {color: theme.black.main}]}>
                    {t(place.isBuilding ? '樓內地點' : '所在樓宇')}
                </Text>
            )}
        </>
    );
    return (
        <>
            <View style={styles.heading}>
                <PanelDragArea>
                    <View collapsable={false} style={styles.headingText}>
                        <Text style={[styles.title, {color: theme.black.main}]} numberOfLines={2}>{title}</Text>
                        <Text style={[styles.note, {color: theme.black.second}]} numberOfLines={2}>{summary}</Text>
                    </View>
                </PanelDragArea>
                {!isPin && (
                    <Tool name="bookmark" marked={saved} disabled={!canSave}
                        label={t(saved ? '取消收藏地點' : '收藏地點')} onPress={onSave} />
                )}
                <Tool name="share-network" label={t('分享地點')} onPress={() =>
                    openShare({title, summary: description, url: mapUrl, contentType: 'campus_place'})} />
                <Tool name="x" label={t('關閉')} onPress={onClose} />
            </View>
            <FlashList
                data={nearby}
                ListHeaderComponent={header}
                renderItem={({item}) => <PlaceRow {...{item, onSelect, now, english}} position={onCampus ? position : null} />}
                keyExtractor={item => item.id}
                maintainVisibleContentPosition={{disabled: true}}
            />
        </>
    );
}

const styles = StyleSheet.create({
    flex: {flex: 1, minWidth: 0},
    heading: {flexDirection: 'row', alignItems: 'center', paddingBottom: scale(8)},
    headingText: {flex: 1, minWidth: 0, alignSelf: 'stretch', justifyContent: 'center'},
    title: {...uiStyle.defaultText, fontSize: scale(17), fontWeight: '700'},
    tool: {width: scale(36), minHeight: 42, alignItems: 'center', justifyContent: 'center'},
    note: {...uiStyle.defaultText, fontSize: scale(12), marginTop: scale(4)},
    actions: {flexDirection: 'row', gap: scale(8), paddingVertical: scale(6)},
    links: {flexDirection: 'row', flexWrap: 'wrap', columnGap: scale(15)},
    link: {flexDirection: 'row', alignItems: 'center', gap: scale(4), minHeight: 40, maxWidth: '100%'},
    linkLabel: {...uiStyle.defaultText, fontSize: scale(12), fontWeight: '600', flexShrink: 1},
    subheading: {...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600', marginTop: scale(8)},
});
