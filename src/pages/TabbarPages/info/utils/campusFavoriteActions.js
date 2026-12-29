import React, { useCallback, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-simple-toast';

import { useAppShare } from '../../../../contexts/AppShareContext';
import { navigateAfterDismissingModals } from '../../../../navigation/modalNavigation';
import { ARK_UM_BULLETIN_SHARE_URL, ARK_UM_EVENT_SHARE_URL, ARK_UM_NEWS_SHARE_URL } from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';
import { extractArkEventId } from '../../../../utils/umEventDiscussion';
import CampusFavoriteMenu from '../components/CampusFavoriteMenu';
import { bulletinTitle, isBulletinUrl, openBulletin } from './bulletinDisplay';
import { getCampusFavorite, setCampusFavorite } from './campusFavorites';
import { readEventDetailText } from './umEventAgenda';
import { getUmOriginalUrl } from './umOriginalUrl';

export function campusFavoriteTitle({ kind, item }, language) {
    return kind === 'bulletin' ? bulletinTitle(item, language) : readEventDetailText(item.details, language, 'title');
}

function sharePayload(record, language) {
    const { kind, item } = record;
    const title = campusFavoriteTitle(record, language);
    if (kind === 'bulletin') {
        return {
            title, summary: [item.department, item.date].filter(Boolean).join(' · '),
            url: ARK_UM_BULLETIN_SHARE_URL(item.id), originalUrl: item.url,
        };
    }
    const originalUrl = getUmOriginalUrl(item, language === 'en' ? 'en' : 'cn');
    const eventId = extractArkEventId(item, record);
    const url = kind === 'event' && eventId ? ARK_UM_EVENT_SHARE_URL(eventId)
        : kind === 'news' && /^[a-f\d]{24}$/i.test(item._id) ? ARK_UM_NEWS_SHARE_URL(item._id) : originalUrl;
    const summary = kind === 'news' ? item.common.publishDate?.slice(0, 10)
        : [item.common.dateFrom?.slice(0, 10), readEventDetailText(item.details, language, 'venues')].filter(Boolean).join(' · ');
    return { title, summary, url, originalUrl, message: url ? undefined : [title, summary].filter(Boolean).join('\n') };
}

export function useCampusFavoriteActions() {
    const navigation = useNavigation();
    const { openShare } = useAppShare();
    const { t, i18n } = useTranslation('common');
    const [selected, setSelected] = useState(null);
    const busy = useRef(false);

    const change = useCallback(async (record, action) => {
        if (busy.current) {return;}
        busy.current = true;
        try {
            if (!action) {
                const saved = await getCampusFavorite(record.kind, record.item);
                action = saved ? 'remove' : 'save';
            }
            await setCampusFavorite(record, action);
            Toast.show({
                save: t('已收藏'), remove: t('已取消收藏'),
                pin: t('已置頂至校園頁'), unpin: t('已取消置頂，仍保留在收藏中'),
            }[action]);
        } catch (error) {
            Toast.show(error.code === 'PIN_LIMIT' ? t('最多可置頂 3 項，請先取消其他置頂')
                : error.code === 'EVENT_ENDED' ? t('活動已結束，無法置頂') : t('未能更新校園收藏，請再試一次'));
        } finally {
            busy.current = false;
        }
    }, [t]);

    const toggleFavorite = useCallback(record => change(record), [change]);
    const showMenu = useCallback(async (record, longPress = true) => {
        if (longPress) {trigger('longPress');}
        try {
            const saved = await getCampusFavorite(record.kind, record.item);
            if (navigation.isFocused()) {setSelected({ record, saved });}
        } catch {
            Toast.show(t('未能讀取校園收藏'));
        }
    }, [navigation, t]);

    const openFavorite = useCallback(({ kind, item, arkEventId }) => {
        if (kind === 'bulletin') {
            if (!isBulletinUrl(item.url)) {
                Toast.show(t('未能開啟公告原文'));
                return;
            }
            openBulletin(navigation, item, 'campus_favorites');
        } else {
            navigateAfterDismissingModals(navigation, kind === 'event' ? 'UMEventDetail' : 'NewsDetail', {
                data: item, arkEventId, fromCampusFavorites: true,
            });
        }
    }, [navigation, t]);

    const menu = selected ? (
        <CampusFavoriteMenu
            title={campusFavoriteTitle(selected.record, i18n.resolvedLanguage || i18n.language)}
            {...selected}
            onClose={action => {
                setSelected(null);
                if (action === 'share') {
                    openShare(sharePayload(selected.record, i18n.resolvedLanguage || i18n.language));
                } else if (action) {
                    change(selected.record, action);
                }
            }}
        />
    ) : null;
    return { showMenu, toggleFavorite, openFavorite, menu };
}
