import axios from 'axios';

import i18n from '../../../../../i18n/i18n';
import { BASE_HOST, UM_EVENTS_API_BASE } from '../../../../../utils/pathMap';
import { openLink } from '../../../../../utils/browser';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { navigateAfterDismissingModals } from '../../../../../navigation/modalNavigation';
import {
    formatAgendaDate,
    formatAgendaDateRange,
    readEventDetailText,
} from '../../utils/umEventAgenda';

const SEARCH_LIMIT = 20;
const SEARCH_TIMEOUT_MS = 8000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const readLanguage = () => i18n.resolvedLanguage || i18n.language;

const readDay = value => {
    const day = String(value || '').slice(0, 10);
    return DAY_RE.test(day) ? day : '';
};

const normalizeImage = value => {
    if (typeof value !== 'string' || value.length === 0) {
        return null;
    }
    const httpsValue = value.startsWith('http:') ? `https:${value.slice(5)}` : value;
    if (/^https?:\/\//i.test(httpsValue)) {
        return httpsValue;
    }
    return `${BASE_HOST}${httpsValue.startsWith('/') ? '' : '/'}${httpsValue}`;
};

const buildSubtitleDate = (item, language) => {
    const startDay = readDay(item?.startdatetime);
    const startText = startDay ? formatAgendaDate(startDay, language) : '';
    if (!startText) {
        return '';
    }
    const endDay = readDay(item?.enddatetime);
    const endText = endDay && endDay !== startDay
        ? formatAgendaDate(endDay, language)
        : '';
    if (endText) {
        const range = formatAgendaDateRange(startDay, endDay, language);
        return range || startText;
    }
    return startText;
};

const transformItem = (item, language) => {
    const details = item?.um_event?.details;
    const title = (
        (details ? readEventDetailText(details, language, 'title') : '') ||
        item?.title ||
        ''
    );
    const organizer = (
        (details
            ? readEventDetailText(details, language, 'organizedBys')
            : '') ||
        item?.organizer ||
        (!details ? item?.activity?.club_name : '') ||
        ''
    );
    const image = normalizeImage(item?.image);
    const dateText = buildSubtitleDate(item, language);
    const subtitle = [dateText, organizer].filter(Boolean).join(' · ');

    return {
        ...item,
        title,
        organizer,
        image,
        subtitle,
    };
};

/**
 * 校園搜尋的活動結果：同時涵蓋澳大活動與 ARK 活動，
 * page 由 1 起，錯誤或取消直接往上拋讓 hook 顯示來源失敗。
 */
export async function searchCampusEvents({ query, page = 1, signal } = {}) {
    const response = await axios.get(`${UM_EVENTS_API_BASE}/search/`, {
        params: { q: query, page, limit: SEARCH_LIMIT },
        signal,
        timeout: SEARCH_TIMEOUT_MS,
    });
    const data = response?.data;
    if (!Array.isArray(data?.items) || typeof data?.has_more !== 'boolean') {
        throw new Error('Invalid campus search response');
    }

    const language = readLanguage();
    return {
        items: data.items.map(item => transformItem(item, language)),
        hasMore: data.has_more === true,
    };
}

/** 開啟活動詳情：澳大活動走 UMEventDetail，ARK 活動走 EventDetail 或外部連結。 */
export function openCampusEvent(navigation, item) {
    if (!item || typeof item !== 'object') {
        return;
    }

    if (item.um_event) {
        navigateAfterDismissingModals(navigation, 'UMEventDetail', {
            data: item.um_event,
            ...(item.ark_event_id ? { arkEventId: item.ark_event_id } : null),
            ...(item.discussion ? { discussion: item.discussion } : null),
        });
        return;
    }

    const activity = item.activity || null;
    if (activity?.type === 'WEBSITE' && activity.link) {
        openLink(activity.link);
        logToFirebase('funcUse', { funcName: 'campus_search_ark_website' });
        return;
    }

    const eventId = activity?._id || item.activity_id || item.id;
    if (!activity && !eventId) {
        return;
    }

    navigateAfterDismissingModals(navigation, 'EventDetail', {
        eventId,
        ...(activity ? { data: activity } : null),
    });
}
