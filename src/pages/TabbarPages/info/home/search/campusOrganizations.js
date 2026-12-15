import axios from 'axios';

import { BASE_HOST, UM_EVENTS_API_BASE } from '../../../../../utils/pathMap';
import { clubTagMap } from '../../../../../utils/clubMap';
import { navigateAfterDismissingModals } from '../../../../../navigation/modalNavigation';

const SEARCH_LIMIT = 20;
const SEARCH_TIMEOUT_MS = 8000;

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

const transformOrganization = item => {
    const tag = item?.tag || '';
    const organizer = clubTagMap(tag) || '';
    const description = String(item?.description || '')
        .replace(/\s+/g, ' ')
        .trim();
    return {
        ...item,
        title: item?.title || item?.name || '',
        organizer,
        subtitle: [organizer, description].filter(Boolean).join(' · '),
        image: normalizeImage(item?.image),
    };
};

/**
 * 搜尋 ARK 組織：page 由 1 起，錯誤或取消直接拋出讓 hook 顯示重試。
 */
export async function searchCampusOrganizations({ query, page = 1, signal } = {}) {
    const response = await axios.get(`${UM_EVENTS_API_BASE}/search/organizations/`, {
        params: { q: query, page, limit: SEARCH_LIMIT },
        signal,
        timeout: SEARCH_TIMEOUT_MS,
    });
    const data = response?.data;
    if (!Array.isArray(data?.items) || typeof data?.has_more !== 'boolean') {
        throw new Error('Invalid campus organization search response');
    }
    return {
        items: data.items.map(transformOrganization),
        hasMore: data.has_more === true,
    };
}

/** 開啟 ARK 組織詳情。 */
export function openCampusOrganization(navigation, item) {
    if (!item || typeof item !== 'object') {
        return;
    }
    const clubNum = item.club_num ?? item.club?.club_num;
    if (clubNum == null || clubNum === '') {
        return;
    }
    const clubData = item.club || {
        club_num: clubNum,
        name: item.title || '',
        logo_url: item.image || '',
        tag: item.tag || '',
    };
    navigateAfterDismissingModals(navigation, 'ClubDetail', {
        clubNum,
        data: clubData,
    });
}
