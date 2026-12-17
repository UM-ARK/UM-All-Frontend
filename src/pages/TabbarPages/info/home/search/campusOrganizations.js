import { loadClubDirectory } from '../../utils/clubDirectory';
import { loadDepartmentDirectory } from '../../utils/departmentDirectory';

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

function getDepartmentIndex(units) {
    if (!indexes.has(units)) {
        const rows = [];
        const seen = new Set();
        const add = (name, english, code, parent) => {
            const title = [name || english, code].filter(Boolean).join(' ');
            const id = `unit:${parent?.unitCode || ''}:${code || english || name}`;
            if (!title || seen.has(id)) { return; }
            seen.add(id);
            const names = [code, name, english].filter(Boolean).map(normalize);
            const parentNames = parent ? [parent.chinUnitName, parent.unitCode, parent.unitName] : [];
            rows.push({
                names,
                text: [...names, ...parentNames.map(normalize)].join(' '),
                item: {
                    id,
                    source: 'department',
                    title,
                    subtitle: parent ? [parent.chinUnitName || parent.unitName, parent.unitCode].filter(Boolean).join(' · ') : english,
                    searchName: english || name || code,
                },
            });
        };
        for (const unit of units) {
            if (!unit) { continue; }
            add(unit.chinUnitName, unit.unitName, unit.unitCode);
            for (const child of unit.subUnit || []) {
                if (!child || (child.subUnitCode && child.subUnitCode === unit.unitCode)) { continue; }
                add(child.chinSubUnitName, child.subUnitName, child.subUnitCode, unit);
            }
        }
        indexes.set(units, rows);
    }
    return indexes.get(units);
}

function scoreToken({ title, tag, names }, token) {
    if (names) {
        if (names.includes(token)) { return 0; }
        if (names.some(name => name.startsWith(token))) { return 10; }
        return names.some(name => name.includes(token)) ? 20 : 30;
    }
    if (title === token) { return 0; }
    if (title.startsWith(token)) { return 10; }
    if (title.includes(token)) { return 20; }
    return tag.includes(token) ? 30 : 40;
}

export async function searchCampusOrganizations({ query, page = 1, signal, onRefresh } = {}) {
    const keyword = normalize(query);
    const tokens = keyword.split(/\s+/).filter(Boolean);
    if (!tokens.length) { return { items: [], hasMore: false }; }

    let departments;
    let refreshedClubs;
    const search = clubs => {
        const matches = [];
        for (const row of [...getIndex(clubs), ...getDepartmentIndex(departments)]) {
            if (tokens.every(token => row.text.includes(token))) {
                const exact = row.names?.includes(keyword) || row.title === keyword;
                const score = exact ? -1 : tokens.reduce((sum, token) => sum + scoreToken(row, token), 0);
                matches.push({ club: row.club, item: row.item, score });
            }
        }
        matches.sort((a, b) => a.score - b.score || (a.club?.club_num ?? 0) - (b.club?.club_num ?? 0));
        const offset = (page - 1) * SEARCH_LIMIT;
        const items = matches.slice(offset, offset + SEARCH_LIMIT).map(({ club, item }) =>
            item || transformOrganization({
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
        return { items, hasMore: offset + items.length < matches.length, partial };
    };

    const [clubs, units] = await Promise.allSettled([
        loadClubDirectory({
            onRefresh: rows => {
                refreshedClubs = rows;
                if (departments && !signal?.aborted && onRefresh) { onRefresh(search(rows)); }
            },
        }),
        loadDepartmentDirectory(),
    ]);
    if (signal?.aborted) { return { items: [], hasMore: false }; }
    if (clubs.status === 'rejected' && units.status === 'rejected') { throw clubs.reason; }
    const partial = clubs.status === 'rejected' || units.status === 'rejected';
    departments = units.value || [];
    return search(refreshedClubs || clubs.value || []);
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
