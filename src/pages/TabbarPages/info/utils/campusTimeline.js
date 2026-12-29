import moment from 'moment-timezone';

import { buildEventAgenda } from './umEventAgenda';
import { recentBulletins } from './bulletinWindow';
import { filterBulletins, filterUMOpenDataItemsBySearchQuery } from './umOpenDataSearch';

const DAY_PATTERN = /^(\d{4}-\d{2}-\d{2})/;
const CANCEL_OR_RESCHEDULE_PATTERN = /取消|改期|延期|更改日期|cancel|postpon|reschedul/i;
const EVENT_PROMO_LOOKBACK_DAYS = 31;

export const selectCampusHero = news => news.reduce((latest, item) => {
    const image = item?.common?.imageUrls?.[0];
    if (!item?._id || typeof image !== 'string' || !image.trim() || !item.common.publishDate) {
        return latest;
    }
    return !latest || item.common.publishDate > latest.common.publishDate ? item : latest;
}, null);

const isValidDay = day => (
    typeof day === 'string'
    && DAY_PATTERN.test(day)
    && moment(day, 'YYYY-MM-DD', true).isValid()
);

const readDay = value => {
    if (typeof value !== 'string') {
        return null;
    }
    const match = value.trim().match(DAY_PATTERN);
    if (match && isValidDay(match[1])) {
        return match[1];
    }
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) {
        return null;
    }
    const parsed = moment(timestamp);
    const day = parsed.utcOffset(8).format('YYYY-MM-DD');
    return isValidDay(day) ? day : null;
};

const resolveToday = (today, now) => {
    if (isValidDay(today)) {
        return today;
    }
    return moment(now).utcOffset(8).format('YYYY-MM-DD');
};

const addDays = (day, amount) => (
    moment(day, 'YYYY-MM-DD').add(amount, 'days').format('YYYY-MM-DD')
);

const decodeHtmlEntities = value => String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        try {
            return String.fromCodePoint(parseInt(hex, 16));
        } catch {
            return '';
        }
    })
    .replace(/&#(\d+);/g, (_, code) => {
        try {
            return String.fromCodePoint(Number(code));
        } catch {
            return '';
        }
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');

const normalizeTitle = value => decodeHtmlEntities(value)
    .trim()
    .toLowerCase()
    .replace(/^(?:新聞快訊|news express)\s*[:：]\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s。．.、,，;；:：]+$/g, '')
    .trim();

const titleSetOfDetails = details => new Set(
    (Array.isArray(details) ? details : [])
        .map(detail => normalizeTitle(detail?.title))
        .filter(title => title.length >= 2),
);

const titleSetOfBulletin = item => new Set(
    [item?.titleZh, item?.titleEn]
        .map(normalizeTitle)
        .filter(title => title.length >= 2),
);

const sharesTitle = (aTitles, bTitles) => {
    if (!aTitles.size || !bTitles.size) {
        return false;
    }
    return [...aTitles].some(title => bTitles.has(title));
};

const allTitlesText = searchTexts => searchTexts
    .map(value => normalizeTitle(value))
    .filter(Boolean)
    .join(' ');

const detailsTitlesText = details => allTitlesText(
    (Array.isArray(details) ? details : []).map(detail => detail?.title),
);

const eventTitlesText = event => detailsTitlesText(event?.details);

const eventIdOf = (item, index) => {
    const id = item?._id || item?.itemId || item?.common?.itemId || item?.id;
    return id === undefined || id === null || id === '' ? `index-${index}` : String(id);
};

/**
 * 把澳大活動、新聞與電子公告合併成按日升序的時間軸。
 * 瀏覽時另列進行中的長期活動，搜尋時將命中的活動放在今天。
 * 新聞按 common.publishDate、公告按 date 分日。同日先活動、再公告、後新聞。
 * scope 為單一分類時只保留該來源，不做跨來源去重。無搜尋時保留今天一組（即使無內容）。
 */
export function buildCampusTimelineWithOngoing({
    events = [],
    news = [],
    bulletins = [],
    query = '',
    scope = 'all',
    today,
    now = Date.now(),
} = {}) {
    const todayDay = resolveToday(today, now);
    const trimmedQuery = String(query ?? '').trim();
    const includeEvents = scope === 'all' || scope === 'event';
    const includeBulletins = scope === 'all' || scope === 'bulletin';
    const includeNews = scope === 'all' || scope === 'news';

    const groups = new Map();
    const ongoing = [];
    const groupOf = date => {
        let group = groups.get(date);
        if (!group) {
            group = { date, events: [], bulletins: [], news: [] };
            groups.set(date, group);
        }
        return group;
    };

    const usedKeys = new Set();
    const uniqueKey = baseKey => {
        let key = baseKey;
        let suffix = 2;
        while (usedKeys.has(key)) {
            key = `${baseKey}-${suffix}`;
            suffix += 1;
        }
        usedKeys.add(key);
        return key;
    };

    // 活動：沿用 UMEventPage 的搜尋與 buildEventAgenda 多日展開。
    const clock = moment(now).utcOffset(8).format('HH:mm:ss');
    const eventsByTitle = new Map();
    if (includeEvents) {
        const filteredEvents = filterUMOpenDataItemsBySearchQuery(events, trimmedQuery);
        const agendaRows = buildEventAgenda(filteredEvents, `${todayDay}T${clock}+08:00`);
        const seenAgendaKeys = new Set();
        agendaRows
            .filter(row => row.type === 'event')
            .forEach(row => {
                if (seenAgendaKeys.has(row.key)) {
                    return;
                }
                seenAgendaKeys.add(row.key);
                const entry = {
                    key: uniqueKey(`event:${row.key}`),
                    kind: 'event',
                    item: row.event,
                    agenda: row,
                    date: row.day,
                    titleSet: titleSetOfDetails(row.event?.details),
                    markerText: eventTitlesText(row.event),
                };
                entry.titleSet.forEach(title => {
                    if (!eventsByTitle.has(title)) {eventsByTitle.set(title, new Map());}
                    eventsByTitle.get(title).set(row.event, entry);
                });
                // 收合的活動仍要參與同名宣傳去重，並於首次開展日保留在歷史時間軸。
                if (row.ongoing && !trimmedQuery) {
                    ongoing.push({ key: entry.key, kind: 'ongoingEvent', item: row.event, agenda: row });
                    if (row.dateFrom < todayDay) {
                        const launchAgenda = { ...row, key: `${row.key}-start`, day: row.dateFrom, ongoing: false, dimmed: false };
                        groupOf(row.dateFrom).events.push({
                            ...entry,
                            key: uniqueKey(`event:${launchAgenda.key}`),
                            agenda: launchAgenda,
                            date: row.dateFrom,
                        });
                    }
                } else {
                    groupOf(row.day).events.push(entry);
                }
            });
    }

    const isEventPromoOf = (promoTitles, promoMarkerText, promoDate) => {
        if (scope !== 'all') {
            return false;
        }
        const promoHasMarker = CANCEL_OR_RESCHEDULE_PATTERN.test(promoMarkerText);
        if (promoHasMarker) {return false;}
        const candidates = [...promoTitles].flatMap(title => [...(eventsByTitle.get(title)?.values() || [])]);
        return candidates.some(entry => {
            const eventHasMarker = CANCEL_OR_RESCHEDULE_PATTERN.test(entry.markerText);
            if (promoHasMarker !== eventHasMarker) {
                return false;
            }
            const { dateFrom, dateTo } = entry.agenda;
            return promoDate >= addDays(dateFrom, -EVENT_PROMO_LOOKBACK_DAYS)
                && promoDate <= dateTo;
        });
    };

    if (includeBulletins) {
        const seenByDayAndId = new Set();
        filterBulletins(recentBulletins(bulletins, todayDay), trimmedQuery).forEach((item, index) => {
            const date = readDay(item?.date);
            if (!date) {
                return;
            }
            const id = eventIdOf(item, index);
            const dedupeKey = `${date}:${id}`;
            if (seenByDayAndId.has(dedupeKey)) {
                return;
            }
            seenByDayAndId.add(dedupeKey);
            const titleSet = titleSetOfBulletin(item);
            const markerText = allTitlesText([item?.titleZh, item?.titleEn]);
            if (isEventPromoOf(titleSet, markerText, date)) {
                return;
            }
            const entry = {
                key: uniqueKey(`bulletin:${id}`),
                kind: 'bulletin',
                item,
                date,
                titleSet,
                markerText,
            };
            groupOf(date).bulletins.push(entry);
        });
    }

    if (includeNews) {
        const seenByDayAndId = new Set();
        filterUMOpenDataItemsBySearchQuery(news, trimmedQuery).forEach((item, index) => {
            const date = readDay(item?.common?.publishDate);
            if (!date) {
                return;
            }
            const id = eventIdOf(item, index);
            const dedupeKey = `${date}:${id}`;
            if (seenByDayAndId.has(dedupeKey)) {
                return;
            }
            seenByDayAndId.add(dedupeKey);
            const titleSet = titleSetOfDetails(item?.details);
            const markerText = detailsTitlesText(item?.details);
            if (isEventPromoOf(titleSet, markerText, date)) {
                return;
            }
            // 新聞快訊與同日新聞只展示完整新聞，取消及改期通知獨立保留。
            if (scope === 'all' && !CANCEL_OR_RESCHEDULE_PATTERN.test(markerText)) {
                const group = groupOf(date);
                group.bulletins = group.bulletins.filter(entry =>
                    CANCEL_OR_RESCHEDULE_PATTERN.test(entry.markerText) || !sharesTitle(titleSet, entry.titleSet),
                );
            }
            const entry = {
                key: uniqueKey(`news:${id}`),
                kind: 'news',
                item,
                date,
                titleSet,
                markerText,
            };
            groupOf(date).news.push(entry);
        });
    }

    if (!trimmedQuery) {
        groupOf(todayDay);
    }

    const dated = [...groups.values()]
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
        .map(group => ({
            date: group.date,
            items: [...group.events, ...group.bulletins, ...group.news].map(entry => {
                const timelineItem = {
                    key: entry.key,
                    kind: entry.kind,
                    item: entry.item,
                };
                if (entry.kind === 'event') {
                    timelineItem.agenda = entry.agenda;
                }
                return timelineItem;
            }),
        }));
    return { groups: dated, ongoing };
}

export function buildCampusTimeline(options) {
    return buildCampusTimelineWithOngoing(options).groups;
}

/** 封面和收合區插在今天之前，較早資訊的索引只指向上一個日期標題。 */
export function buildCampusTimelineRows({ groups, today, pinned, ongoing, expanded, bulletinsLoading }) {
    const rows = [];
    let previousIndex = -1;
    for (const { date, items } of groups) {
        const header = { key: 'day:' + date, kind: 'day', date };
        if (date === today) {
            header.previousIndex = previousIndex;
            rows.push({ key: 'focus', kind: 'focus' }, ...pinned);
            if (ongoing.length) {
                rows.push({ key: 'ongoingHeader', kind: 'ongoingHeader' });
                if (expanded) {rows.push(...ongoing);}
            }
        }
        previousIndex = rows.length;
        rows.push(header, ...items);
        if (date === today && bulletinsLoading) {
            let position = previousIndex + 1;
            while (rows[position]?.kind === 'event') {position += 1;}
            rows.splice(position, 0, { key: 'bulletinsLoading', kind: 'bulletinsLoading' });
        }
    }
    return rows;
}
