import React, { useContext, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { FlashList } from '@shopify/flash-list';
import { BookmarkSimple } from 'phosphor-react-native/src/icons/BookmarkSimple';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../components/AppText';
import PageState from '../../../components/PageState';
import ScalePressable from '../../../components/ScalePressable';
import SegmentedTabControl from '../../../components/SegmentedTabControl';
import { uiStyle, useTheme } from '../../../components/ThemeContext';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../utils/windowSizeClass';
import PhosphorFeatureIcon from './home/search/components/PhosphorFeatureIcon';
import { campusFavoriteTitle, useCampusFavoriteActions } from './utils/campusFavoriteActions';
import { useCampusFavorites, useCampusNow } from './utils/campusFavorites';
import { nextEventDay, readEventClock, readEventDetailText } from './utils/umEventAgenda';

const scopes = ['all', 'event', 'bulletin', 'news'];
const headings = { pinned: '已置頂', upcoming: '即將舉行', other: '其他收藏', past: '已結束的活動' };

function favoriteRows(favorites, scope, now, expanded) {
    const sections = { pinned: [], upcoming: [], other: [], past: [] };
    for (const record of favorites) {
        if (scope !== 'all' && scope !== record.kind) {continue;}
        const { item, kind } = record;
        const event = kind === 'event';
        const day = event ? nextEventDay(item, now) : '';
        const date = event ? day || (item.common.dateTo || item.common.dateFrom)?.slice(0, 10)
            : kind === 'bulletin' ? item.date : item.common.publishDate?.slice(0, 10);
        const time = event && day ? readEventClock(item.common.timeFrom) : '';
        const section = record.pinnedAt && (!event || day) ? 'pinned' : !event ? 'other' : day ? 'upcoming' : 'past';
        sections[section].push({ key: record.key, record, date, time });
    }
    sections.pinned.sort((a, b) => b.record.pinnedAt - a.record.pinnedAt);
    sections.upcoming.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
    sections.past.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const rows = [];
    for (const [section, items] of Object.entries(sections)) {
        if (!items.length) {continue;}
        if (section !== 'other' || rows.length) {
            rows.push({ key: section, section, count: items.length });
        }
        if (section !== 'past' || expanded) {rows.push(...items);}
    }
    return rows;
}

export default function CampusFavorites() {
    const { theme } = useTheme();
    const { t, i18n } = useTranslation('common');
    const language = i18n.resolvedLanguage || i18n.language;
    const headerHeight = useHeaderHeight();
    const tabBarHeight = useContext(BottomTabBarHeightContext) || 0;
    const insets = useSafeAreaInsets();
    const { favorites, loading, error, retry } = useCampusFavorites();
    const { openFavorite, showMenu, menu } = useCampusFavoriteActions();
    const now = useCampusNow();
    const [scope, setScope] = useState('all');
    const [expanded, setExpanded] = useState(false);
    const options = [
        { key: 'all', label: t('全部', { ns: 'home' }) },
        { key: 'event', label: t('活動') },
        { key: 'bulletin', label: t('公告') },
        { key: 'news', label: t('新聞') },
    ];
    const rows = useMemo(() => favoriteRows(favorites, scope, now, expanded), [favorites, scope, now, expanded]);
    const renderHeading = ({ section, count }) => {
        const past = section === 'past';
        const content = (
            <>
                {section === 'pinned' && <PhosphorFeatureIcon name="push-pin" weight="fill" size={scale(16)} color={theme.accentForeground} />}
                <Text style={[styles.heading, { color: theme.black.main }]}>{t(headings[section])}</Text>
                <Text style={[styles.meta, { color: theme.black.third }]}>{count}</Text>
                {past && <PhosphorFeatureIcon name={expanded ? 'caret-up' : 'caret-down'} weight="regular" size={scale(16)} color={theme.black.second} />}
            </>
        );
        return past ? (
            <ScalePressable accessibilityRole="button" accessibilityState={{ expanded }}
                style={styles.section} onPress={() => setExpanded(value => !value)}>
                {content}
            </ScalePressable>
        ) : <View accessibilityRole="header" style={styles.section}>{content}</View>;
    };
    const renderItem = ({ item: row }) => {
        if (row.section) {return renderHeading(row);}
        const { record, date, time } = row;
        const { kind, item } = record;
        const title = campusFavoriteTitle(record, language);
        const detail = kind === 'event' ? readEventDetailText(item.details, language, 'venues')
            : kind === 'bulletin' ? item.department : '';
        const meta = [options[scopes.indexOf(kind)].label, [date, time].filter(Boolean).join(' '), detail].filter(Boolean).join(' · ');
        return (
            <View style={styles.row}>
                <ScalePressable accessibilityRole="button" accessibilityHint={t('長按顯示更多操作')}
                    style={styles.content} onPress={() => openFavorite(record)} onLongPress={() => showMenu(record)}>
                    <Text numberOfLines={2} style={[styles.title, { color: theme.black.main }]}>{title}</Text>
                    <Text numberOfLines={1} style={[styles.meta, { color: theme.black.second }]}>{meta}</Text>
                </ScalePressable>
                <ScalePressable accessibilityRole="button" accessibilityLabel={t('更多操作') + ' ' + title}
                    style={styles.more} onPress={() => showMenu(record, false)}>
                    <PhosphorFeatureIcon name="dots-three" weight="bold" size={scale(22)} color={theme.black.second} />
                </ScalePressable>
            </View>
        );
    };
    return (
        <View style={[styles.page, { backgroundColor: theme.bg_color, paddingTop: isLiquidGlassSupported ? headerHeight : 0 }]}>
            <View style={styles.filters}>
                <SegmentedTabControl small fullWidth options={options} selectedIndex={scopes.indexOf(scope)}
                    onChange={index => setScope(scopes[index])} />
            </View>
            <FlashList key={scope} data={rows} renderItem={renderItem} keyExtractor={row => row.key}
                getItemType={row => row.section || 'favorite'} contentInsetAdjustmentBehavior="never"
                contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, tabBarHeight) + verticalScale(28) }}
                ListEmptyComponent={loading ? <PageState loading /> : error ? (
                    <PageState icon={BookmarkSimple} title={t('未能讀取校園收藏')} actionLabel={t('重試')} onAction={retry} />
                ) : (
                    <PageState icon={BookmarkSimple} title={t('暫無收藏')}
                        description={t('長按校園資訊，或在詳情頁點按書籤。')} />
                )}
                ListFooterComponent={!error && !loading ? (
                    <Text style={[styles.footer, { color: theme.black.third }]}>{t('收藏只儲存在此裝置')}</Text>
                ) : null}
            />
            {menu}
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH },
    filters: { marginHorizontal: scale(16), marginVertical: verticalScale(8) },
    section: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: scale(6), paddingHorizontal: scale(16), marginTop: verticalScale(6) },
    heading: { ...uiStyle.defaultText, fontSize: scale(17), fontWeight: '700', flex: 1 },
    row: { flexDirection: 'row', alignItems: 'center', paddingLeft: scale(16), paddingRight: scale(6) },
    content: { flex: 1, paddingVertical: verticalScale(10), gap: scale(4) },
    title: { ...uiStyle.defaultText, fontSize: scale(15), fontWeight: '600', lineHeight: scale(21) },
    meta: { ...uiStyle.defaultText, fontSize: scale(12), lineHeight: scale(17) },
    more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    footer: { ...uiStyle.defaultText, fontSize: scale(12), textAlign: 'center', marginTop: verticalScale(18) },
});
