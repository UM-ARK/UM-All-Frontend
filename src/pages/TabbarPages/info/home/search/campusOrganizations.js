import { loadClubDirectory } from '../../utils/clubDirectory';

import { BASE_HOST } from '../../../../../utils/pathMap';
import { normalizeSearchText } from '../../../../../utils/featureSearch';
import { clubTagMap } from '../../../../../utils/clubMap';
import { navigateAfterDismissingModals } from '../../../../../navigation/modalNavigation';

const SEARCH_LIMIT = 20;
const indexes = new WeakMap();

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

const normalize = value => normalizeSearchText(String(value || '').normalize('NFKC'));

function getIndex(clubs) {
    if (!indexes.has(clubs)) {
        const rows = clubs.filter(club => club?.club_num != null && club.name).map(club => {
            const title = normalize(club.name);
            const tag = normalize(clubTagMap(club.tag));
            const text = [title, tag, normalize(club.tag), normalize(club.intro)].join(' ');
            return { club, title, tag, text };
        });
        indexes.set(clubs, rows);
    }
    return indexes.get(clubs);
}

function scoreToken({ title, tag }, token) {
    if (title === token) { return 0; }
    if (title.startsWith(token)) { return 10; }
    if (title.includes(token)) { return 20; }
    return tag.includes(token) ? 30 : 40;
}

export async function searchCampusOrganizations({ query, page = 1, signal, onRefresh } = {}) {
    const tokens = normalize(query).split(/\s+/).filter(Boolean).slice(0, 5);
    if (!tokens.length) { return { items: [], hasMore: false }; }

    const search = clubs => {
        const matches = [];
        for (const row of getIndex(clubs)) {
            if (tokens.every(token => row.text.includes(token))) {
                const score = tokens.reduce((sum, token) => sum + scoreToken(row, token), 0);
                matches.push({ club: row.club, score });
            }
        }
        matches.sort((a, b) => a.score - b.score || a.club.club_num - b.club.club_num);
        const offset = (page - 1) * SEARCH_LIMIT;
        const items = matches.slice(offset, offset + SEARCH_LIMIT).map(({ club }) =>
            transformOrganization({
                id: `club:${club.club_num}`,
                source: 'club',
                title: club.name,
                tag: club.tag,
                description: (club.intro || '').replace(/\s+/g, ' ').trim().slice(0, 240),
                image: club.logo_url,
                club_num: club.club_num,
                club: { ...club, logo_url: normalizeImage(club.logo_url) },
            }),
        );
        return { items, hasMore: offset + items.length < matches.length };
    };

    const clubs = await loadClubDirectory({
        onRefresh: rows => {
            if (!signal?.aborted && onRefresh) { onRefresh(search(rows)); }
        },
    });
    return signal?.aborted ? { items: [], hasMore: false } : search(clubs);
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
