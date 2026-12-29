import React, { forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';
import moment from 'moment-timezone';

import Text from '../../../components/AppText';
import { FileText } from 'phosphor-react-native/src/icons/FileText';
import { CloudSlash } from 'phosphor-react-native/src/icons/CloudSlash';
import PageState from '../../../components/PageState';
import { TideFlashList } from '../../../components/TideRefresh';
import ScalePressable from '../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../contexts/ReducedMotionContext';
import { useCampusCardRead } from '../../../utils/campusSubscription';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../utils/windowSizeClass';
import { filterBulletins, filterBulletinsByAudience, loadBulletins, readCachedBulletins } from './utils/umBulletins';
import { usePageBulletinAudience } from './utils/bulletinAudience';
import { bulletinTitle, isBulletinUrl, openBulletin } from './utils/bulletinDisplay';
import { bulletinPrefetch } from './utils/useBulletinDetail';

const AUDIENCE_FILTERS = [
    { value: 'all', label: '全部' },
    { value: 'student', label: '學生' },
    { value: 'staff', label: '教職員' },
];

export function BulletinAudienceFilter({ audience, setAudience }) {
    const { t } = useTranslation('common');
    const { theme } = useTheme();
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: scale(8) }}>
            <Text style={[uiStyle.defaultText, { color: theme.black.third }]}>{t('公告')}</Text>
            {AUDIENCE_FILTERS.map(({ value, label }) => {
                const selected = audience === value;
                return (
                    <ScalePressable
                        key={value}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => {
                            if (selected) {return;}
                            setAudience(value);
                        }}
                        style={{
                            backgroundColor: selected ? theme.themeColor : theme.tonal.primary15,
                            paddingHorizontal: scale(14), paddingVertical: scale(8), borderRadius: scale(16),
                        }}>
                        <Text style={[uiStyle.defaultText, {
                            color: selected ? theme.trueWhite : theme.themeColor,
                        }]}>
                            {value === 'all' ? t('全部', { ns: 'home' }) : t(label)}
                        </Text>
                    </ScalePressable>
                );
            })}
        </View>
    );
}

function publishedLabel(date, t) {
    const day = moment(date, 'YYYY-MM-DD', true).utcOffset(8, true);
    if (!day.isValid()) {return date;}
    const today = moment().utcOffset(8);
    if (day.isSame(today, 'day')) {return t('今天');}
    if (day.isSame(today.clone().subtract(1, 'day'), 'day')) {return t('昨天');}
    return day.format(day.year() === today.year() ? 'M/D' : 'YYYY/M/D');
}

export function BulletinCard({ item, cardWidth, openDetail, onCardClick }) {
    const navigation = useNavigation();
    const isRead = useCampusCardRead({ _id: `um_bulletin:${item.id}`, bulletin: item });
    const { theme } = useTheme();
    const { t, i18n } = useTranslation('common');
    const language = i18n.resolvedLanguage || i18n.language;
    const categories = item.category.split(' / ');
    const category = language?.startsWith('en') ? categories[0] : categories[categories.length - 1];
    return (
        <ScalePressable
            accessibilityRole="link"
            {...bulletinPrefetch.handlers(cardWidth && isBulletinUrl(item.url) ? item.url : null, () => {
                if (isBulletinUrl(item.url)) {onCardClick?.();}
                openBulletin(navigation, item, cardWidth ? 'info_feed' : 'bulletin_list', openDetail);
            })}
            style={{
                width: cardWidth || '100%', backgroundColor: theme.white,
                padding: scale(cardWidth ? 8 : 13), gap: scale(cardWidth ? 5 : 6),
                borderRadius: scale(cardWidth ? 8 : 14),
            }}>
            {!cardWidth ? (
                <Text style={[uiStyle.defaultText, { color: theme.themeColor, fontSize: scale(12) }]}>
                    {[category, item.department].filter(Boolean).join(' · ')}
                </Text>
            ) : null}
            <Text numberOfLines={3} style={[uiStyle.defaultText, {
                color: isRead ? theme.black.third : theme.black.main, fontSize: cardWidth ? verticalScale(10) : scale(15),
                fontWeight: cardWidth ? '500' : '600',
            }]}>
                {bulletinTitle(item, language)}
            </Text>
            {cardWidth ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scale(3) }}>
                    {item.date ? (
                        <View style={{
                            borderColor: theme.themeColor, borderWidth: scale(1), borderRadius: scale(20),
                            paddingHorizontal: scale(2), paddingVertical: scale(1),
                        }}>
                            <Text numberOfLines={1} style={[uiStyle.defaultText, {
                                color: theme.accentForeground, fontSize: verticalScale(7),
                            }]}>
                                {publishedLabel(item.date, t)}
                            </Text>
                        </View>
                    ) : null}
                    <Text numberOfLines={1} style={[uiStyle.defaultText, {
                        flex: 1, color: theme.black.third, fontSize: verticalScale(9),
                    }]}>
                        {[item.department, t('公告')].filter(Boolean).join(' · ')}
                    </Text>
                </View>
            ) : (
                <Text style={[uiStyle.defaultText, { color: theme.black.third, fontSize: scale(12) }]}>
                    {item.date}
                </Text>
            )}
        </ScalePressable>
    );
}

const BulletinSeparator = () => <View style={{ height: scale(8) }} />;

export default forwardRef(function BulletinPage({ topHeaderHeight, searchQuery, active }, ref) {
    const { t } = useTranslation('common');
    const { theme } = useTheme();
    const bottom = useContext(BottomTabBarHeightContext) || 0;
    const reducedMotion = useAppReducedMotion();
    const list = useRef(null);
    const generation = useRef(0);
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [audience, setAudience] = usePageBulletinAudience(active);
    const results = useMemo(
        () => filterBulletins(filterBulletinsByAudience(items, audience || 'all'), searchQuery),
        [items, audience, searchQuery],
    );
    const refresh = useCallback(async force => {
        const key = ++generation.current;
        setLoading(true);
        setFailed(false);
        try {
            if (!force) {
                const cached = await readCachedBulletins({ audience: 'all' });
                if (generation.current !== key) {return;}
                if (cached?.length) {setItems(cached);}
            }
            const next = await loadBulletins({ force, audience: 'all' });
            if (generation.current !== key) {return;}
            setItems(next);
            return true;
        } catch {
            if (generation.current === key) {setFailed(true);}
            return false;
        } finally {
            if (generation.current === key) {setLoading(false);}
        }
    }, []);
    useEffect(() => {
        if (active) {refresh(false);}
        return () => {generation.current++;};
    }, [active, refresh]);
    useImperativeHandle(ref, () => ({
        scrollToTop: () => list.current?.scrollToOffset({ offset: 0, animated: !reducedMotion }),
    }), [reducedMotion]);
    useEffect(() => {
        list.current?.scrollToOffset({ offset: 0, animated: false });
    }, [audience, searchQuery]);

    return (
        <TideFlashList
            ref={list}
            data={results}
            maintainVisibleContentPosition={{ disabled: true }}
            keyExtractor={item => String(item.id)}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{
                paddingTop: topHeaderHeight + scale(8), paddingBottom: bottom + scale(24),
                paddingHorizontal: scale(14), width: '100%',
                maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center',
            }}
            refreshing={loading && !!items.length}
            progressViewOffset={topHeaderHeight}
            onRefresh={() => refresh(true)}
            renderItem={({ item }) => <BulletinCard item={item} />}
            ItemSeparatorComponent={BulletinSeparator}
            ListHeaderComponentStyle={{ paddingBottom: scale(8) }}
            ListHeaderComponent={
                <View>
                    {audience !== 'none' && <BulletinAudienceFilter audience={audience} setAudience={setAudience} />}
                    {failed && results.length > 0 ? (
                        <ScalePressable accessibilityRole="button" onPress={() => {refresh(true);}}>
                            <Text style={[uiStyle.defaultText, { color: theme.themeColor, padding: scale(12) }]}>
                                {t('公告更新失敗，點按重試')}
                            </Text>
                        </ScalePressable>
                    ) : null}
                </View>
            }
            ListEmptyComponent={failed ? (
                <PageState
                    tone="pink"
                    icon={CloudSlash}
                    title={t('公告載入失敗')}
                    description={t('請檢查網絡後再試')}
                    actionLabel={t('重試')}
                    onAction={() => refresh(true)}
                />
            ) : !loading && !searchQuery && !items.length ? (
                <PageState tone="pink" icon={FileText} title={t('沒有相關公告')} />
            ) : (
                <View style={{ padding: scale(20), alignItems: 'center' }}>
                    {loading ? <ActivityIndicator color={theme.themeColor} /> : (
                        <Text style={[uiStyle.defaultText, { color: theme.black.third }]}>{t('沒有相關公告')}</Text>
                    )}
                </View>
            )}
        />
    );
});
