import { buildCampusTimeline, buildCampusTimelineRows, buildCampusTimelineWithOngoing, selectCampusHero } from '../campusTimeline';

const TODAY = '2026-12-03';

const umEvent = (id, common, titles = {}) => ({
    _id: id,
    common,
    details: Object.entries(titles).map(([locale, title]) => ({ locale, title })),
});

const umNews = (id, publishDate, titles = {}) => ({
    _id: id,
    common: { publishDate },
    details: Object.entries(titles).map(([locale, title]) => ({ locale, title })),
});

const bulletin = (id, date, titleZh = '', titleEn = '') => ({
    id,
    date,
    titleZh,
    titleEn,
    department: '',
    category: '',
    url: `https://e-bulletin.um.edu.mo/notice/${id}/`,
});

const flatItems = timeline => timeline.flatMap(group => group.items);

it('澳大焦點選最新有圖新聞，純文字新聞仍在當日列表', () => {
    const text = umNews('text', TODAY, { zh_TW: '校園消息' });
    const photo = umNews('photo', '2026-12-02', { zh_TW: '校園開放日' });
    photo.common.imageUrls = ['data:image/png;base64,example'];
    const older = { ...photo, common: { ...photo.common, publishDate: '2026-12-01' } };
    expect(selectCampusHero([text, older, photo])).toBe(photo);
    expect(selectCampusHero([text, { ...photo, _id: null }])).toBeNull();
    expect(buildCampusTimeline({ news: [text], today: TODAY })[0].items[0].item).toBe(text);
});

describe('buildCampusTimeline', () => {
    it('無搜尋時保留今天，分組按日期升序，同日先活動再公告後新聞', () => {
        const event = umEvent('e1', {
            dateFrom: '2026-12-03T00:00:00+08:00',
            dateTo: '2026-12-03T00:00:00+08:00',
            timeFrom: '1970-01-01T19:30:00+08:00',
            timeTo: '1970-01-01T21:00:00+08:00',
        }, { zh_TW: '講座' });
        const timeline = buildCampusTimeline({
            events: [event],
            news: [umNews('n1', '2026-12-01T09:00:00+08:00', { zh_TW: '舊聞' })],
            bulletins: [bulletin(1, '2026-12-03', '今日公告')],
            today: TODAY,
        });

        expect(timeline.map(group => group.date)).toEqual(['2026-12-01', '2026-12-03']);
        expect(timeline[1].items.map(item => item.kind)).toEqual(['event', 'bulletin']);
        expect(timeline[1].items[0].item).toBe(event);
        expect(buildCampusTimeline({ today: TODAY })).toEqual([{ date: TODAY, items: [] }]);
        expect(buildCampusTimeline({ today: TODAY, query: '搵唔到' })).toEqual([]);
    });

    it('多日活動沿用日程展開並提供 agenda 行，已結束活動落在結束日', () => {
        const forum = umEvent('forum', {
            dateFrom: '2026-12-02T00:00:00+08:00',
            dateTo: '2026-12-05T00:00:00+08:00',
            timeFrom: '1970-01-01T09:00:00+08:00',
            timeTo: '1970-01-01T18:00:00+08:00',
        }, { zh_TW: '論壇' });
        const past = umEvent('past', {
            dateFrom: '2026-12-01T00:00:00+08:00',
            dateTo: '2026-12-02T00:00:00+08:00',
        }, { zh_TW: '已結束活動' });
        const timeline = buildCampusTimeline({ events: [forum, past], today: TODAY });
        const forumItems = flatItems(timeline).filter(item => item.item === forum);

        expect(forumItems.map(item => item.agenda.day)).toEqual([
            '2026-12-03', '2026-12-04', '2026-12-05',
        ]);
        expect(forumItems[0].agenda).toMatchObject({
            type: 'event',
            day: '2026-12-03',
            dateFrom: '2026-12-02',
            dateTo: '2026-12-05',
            timeStart: '09:00',
            timeEnd: '18:00',
        });
        expect(forumItems[0].agenda.event).toBe(forum);
        expect(new Set(forumItems.map(item => item.key)).size).toBe(forumItems.length);
        const pastGroup = timeline.find(group => group.date === '2026-12-02');
        expect(pastGroup.items.map(item => item.item)).toEqual([past]);
        expect(pastGroup.items[0].agenda.dimmed).toBe(true);
    });

    it('收起的展覽仍合併同名宣傳，並於首次開展日保留在歷史時間軸', () => {
        const show = umEvent('show', { dateFrom: '2026-11-01', dateTo: '2027-03-31' }, { zh_TW: '藝術聯展' });
        const past = umEvent('past', { dateFrom: '2026-11-01', dateTo: '2026-12-01' });
        const future = umEvent('future', { dateFrom: '2026-12-05', dateTo: '2027-04-01' });
        const outside = umNews('outside', '2026-09-01', { zh_TW: '藝術聯展' });
        const { groups, ongoing } = buildCampusTimelineWithOngoing({
            events: [show, show, past, future], today: TODAY,
            news: [outside, umNews('promo', '2026-11-20', { zh_TW: '藝術聯展' })],
            bulletins: [bulletin(2, TODAY, '新聞快訊：藝術聯展')],
        });
        expect(ongoing.map(row => row.item)).toEqual([show]);
        expect(groups.map(group => group.date)).toEqual(['2026-09-01', '2026-11-01', '2026-12-01', TODAY, '2026-12-05']);
        expect(flatItems(groups).map(row => row.item)).toEqual([outside, show, past, future]);
        const launch = groups.find(group => group.date === '2026-11-01').items[0];
        expect(launch.agenda).toMatchObject({ day: '2026-11-01', longRunning: true, ongoing: false, dimmed: false });
    });

    it.each(['all', 'event'])('%s 搜尋只在今天列出一次命中的長期活動', scope => {
        const show = umEvent('show', { dateFrom: '2026-11-01', dateTo: '2027-03-31' }, { zh_TW: '藝術聯展' });
        const options = {
            events: [show], news: [umNews('promo', TODAY, { zh_TW: '藝術聯展' })],
            today: TODAY, query: '藝術', scope,
        };
        const groups = buildCampusTimeline(options);
        expect(groups.map(group => group.date)).toEqual([TODAY]);
        expect(flatItems(groups).map(row => row.item)).toEqual([show]);
        expect(groups[0].items[0].agenda.ongoing).toBe(true);
        expect(buildCampusTimelineWithOngoing(options).ongoing).toEqual([]);
        expect(buildCampusTimeline({ ...options, query: '講座' })).toEqual([]);
    });

    it('長期活動開始日留在今天列表，翌日才移入進行中收合入口並保留開展日記錄', () => {
        const events = [umEvent('long', { dateFrom: '2026-12-04', dateTo: '2027-03-31' })];
        const options = { pinned: [], expanded: false, bulletinsLoading: false };
        const before = buildCampusTimelineWithOngoing({ events, now: '2026-12-03T15:59:59Z' });
        const onStart = buildCampusTimelineWithOngoing({ events, now: '2026-12-03T16:00:00Z' });
        const dayTwo = buildCampusTimelineWithOngoing({ events, now: '2026-12-04T16:00:00Z' });
        const initial = buildCampusTimelineRows({ ...options, ...before, today: TODAY });
        const launch = buildCampusTimelineRows({ ...options, ...onStart, today: '2026-12-04' });
        const ongoingRows = buildCampusTimelineRows({ ...options, ...dayTwo, today: '2026-12-05' });
        expect(initial.map(row => row.kind)).toEqual(['focus', 'day', 'day', 'event']);
        expect(launch.map(row => row.kind)).toEqual(['focus', 'day', 'event']);
        expect(launch[1].previousIndex).toBe(-1);
        expect(ongoingRows.map(row => row.kind)).toEqual(['day', 'event', 'focus', 'ongoingHeader', 'day']);
        expect(ongoingRows[4].previousIndex).toBe(0);
    });

    it.each([false, true])('展開狀態 %s 時封面、較早資訊和載入提示仍對齊', expanded => {
        const data = buildCampusTimelineWithOngoing({
            today: TODAY, news: [umNews('older', '2026-12-02')],
            events: [
                umEvent('long', { dateFrom: '2026-11-01', dateTo: '2027-03-31' }),
                umEvent('today', { dateFrom: TODAY }),
            ],
        });
        const rows = buildCampusTimelineRows({
            ...data, today: TODAY, pinned: [{ key: 'pin:1', kind: 'pin' }], expanded, bulletinsLoading: true,
        });
        expect(rows.map(row => row.kind)).toEqual([
            'day', 'event', 'day', 'news', 'focus', 'pin', 'ongoingHeader', ...(expanded ? ['ongoingEvent'] : []),
            'day', 'event', 'bulletinsLoading',
        ]);
        const header = rows.find(row => row.date === TODAY);
        expect(rows[header.previousIndex].date).toBe('2026-12-02');
        expect(new Set(rows.map(row => row.key)).size).toBe(rows.length);
    });

    it.each(['all', 'bulletin'])('%s 搜尋簡體「圣诞」可命中繁體公告並排除過期資料', scope => {
        const card = bulletin(565930, '2026-12-15', '澳大2026電子聖誕卡可供使用!');
        const groups = buildCampusTimeline({
            today: '2026-12-17', query: '圣诞', scope,
            bulletins: [card, bulletin(1, '2025-12-15', '聖誕卡')],
        });
        expect(flatItems(groups).map(row => row.item)).toEqual([card]);
    });

    it('活動、新聞、公告各自按現有搜尋過濾', () => {
        const timeline = buildCampusTimeline({
            events: [umEvent('e1', {
                dateFrom: '2026-12-04T00:00:00+08:00',
                dateTo: '2026-12-04T00:00:00+08:00',
            }, { zh_TW: '書法班' })],
            news: [umNews('n1', '2026-12-04T09:00:00+08:00', { en_US: 'Calligraphy class' })],
            bulletins: [
                bulletin(1, '2026-12-04', '繳費通知'),
                bulletin(2, '2026-12-04', '停課安排', '', 'Tuition notice'),
            ],
            query: 'calligraphy',
            today: TODAY,
        });

        expect(flatItems(timeline).map(item => item.kind)).toEqual(['news']);
    });

    it('單分類只保留該來源完整內容，不跨來源去重', () => {
        const newsItem = umNews('n1', '2026-12-03T09:00:00+08:00', { zh_TW: '同名標題' });
        const bulletinItem = bulletin(9, '2026-12-03', '新聞快訊：同名標題');
        const all = buildCampusTimeline({
            news: [newsItem],
            bulletins: [bulletinItem],
            today: TODAY,
        });
        const onlyNews = buildCampusTimeline({
            news: [newsItem],
            bulletins: [bulletinItem],
            scope: 'news',
            today: TODAY,
        });
        const onlyBulletin = buildCampusTimeline({
            news: [newsItem],
            bulletins: [bulletinItem],
            scope: 'bulletin',
            today: TODAY,
        });

        expect(flatItems(all).map(item => item.kind)).toEqual(['news']);
        expect(flatItems(onlyNews).map(item => item.item)).toEqual([newsItem]);
        expect(flatItems(onlyBulletin).map(item => item.item)).toEqual([bulletinItem]);
    });

    it('高度可信同名活動宣傳合併入活動，近似或取消改期版本保留', () => {
        const event = umEvent('e1', {
            dateFrom: '2026-12-05T00:00:00+08:00',
            dateTo: '2026-12-05T00:00:00+08:00',
        }, { zh_TW: '冬季音樂會', en_US: 'Winter Concert' });
        const promo = umNews('n1', '2026-12-05T09:00:00+08:00', { en_US: 'Winter Concert' });
        const similar = umNews('n2', '2026-12-05T10:00:00+08:00', { zh_TW: '冬季音樂會加場' });
        const cancelledPromo = bulletin(3, '2026-12-05', '冬季音樂會取消');
        const timeline = buildCampusTimeline({
            events: [event],
            news: [promo, similar],
            bulletins: [cancelledPromo],
            today: '2026-12-05',
        });
        const dayItems = timeline.find(group => group.date === '2026-12-05').items;

        expect(dayItems.map(item => item.kind)).toEqual(['event', 'bulletin', 'news']);
        expect(dayItems.map(item => item.item)).toEqual([event, cancelledPromo, similar]);
    });

    it('缺少或無效日期的項目略過，key 穩定唯一', () => {
        const timeline = buildCampusTimeline({
            news: [
                umNews('n1', 'not-a-date', { zh_TW: '無日期' }),
                umNews('n1', '2026-12-03T09:00:00+08:00', { zh_TW: '有效' }),
            ],
            bulletins: [bulletin(5, '2026-13-40', '壞日期')],
            today: TODAY,
        });

        expect(flatItems(timeline)).toHaveLength(1);
        expect(flatItems(timeline)[0].key).toBe('news:n1');
        expect(flatItems(timeline)[0]).not.toHaveProperty('agenda');
    });
});
