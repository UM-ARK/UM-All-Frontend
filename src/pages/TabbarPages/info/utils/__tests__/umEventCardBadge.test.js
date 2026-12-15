import { getUMEventCardBadge } from '../umEventCardBadge';

const t = (key, options) => (
    options?.date ? key.replace('{{date}}', String(options.date)) : key
);

const NOW = '2026-12-14T12:00:00+08:00';

const badge = (startdatetime, enddatetime, umEvent) => (
    getUMEventCardBadge({ startdatetime, enddatetime, umEvent, now: NOW, t })
);

describe('getUMEventCardBadge', () => {
    it('未開始的單日活動：今天、明天、未來日期', () => {
        expect(badge('2026-12-14T18:00:00+08:00', '2026-12-14T20:00:00+08:00'))
            .toEqual({ state: 'upcoming', label: '今天' });
        expect(badge('2026-12-15T10:00:00+08:00', '2026-12-15T12:00:00+08:00'))
            .toEqual({ state: 'upcoming', label: '明天' });
        expect(badge('2026-12-20T10:00:00+08:00', '2026-12-20T12:00:00+08:00'))
            .toEqual({ state: 'upcoming', label: '12/20' });
    });

    it('未開始的跨日活動顯示起止日期', () => {
        expect(badge('2026-12-17T09:00:00+08:00', '2026-12-18T18:00:00+08:00'))
            .toEqual({ state: 'upcoming', label: '12/17–12/18' });
        expect(badge('2026-12-15T09:00:00+08:00', '2026-12-16T18:00:00+08:00'))
            .toEqual({ state: 'upcoming', label: '明天–12/16' });
    });

    it('進行中的單日活動只顯示進行中', () => {
        expect(badge('2026-12-14T09:00:00+08:00', '2026-12-14T18:00:00+08:00'))
            .toEqual({ state: 'ongoing', label: '進行中' });
    });

    it('進行中的跨日活動顯示結束日，避免倒掛感', () => {
        expect(badge('2026-12-13T09:00:00+08:00', '2026-12-16T18:00:00+08:00'))
            .toEqual({ state: 'ongoing', label: '進行中 · 至 12/16' });
    });

    it('跨年長期活動在進行中只顯示結束日', () => {
        expect(badge('2026-08-17T00:00:00+08:00', '2027-03-31T23:59:00+08:00'))
            .toEqual({ state: 'ongoing', label: '進行中 · 至 3/31' });
    });

    it('已結束的活動顯示已結束', () => {
        expect(badge('2026-12-10T09:00:00+08:00', '2026-12-13T18:00:00+08:00'))
            .toEqual({ state: 'ended', label: '已結束' });
    });

    it('全天活動以後端 dateTo 為準，不因隔日 00:00 結束時間多算一天', () => {
        const umEvent = {
            common: { dateFrom: '2026-12-14', dateTo: '2026-12-14' },
        };
        expect(badge('2026-12-14T00:00:00+08:00', '2026-12-15T00:00:00+08:00', umEvent))
            .toEqual({ state: 'ongoing', label: '進行中' });
    });

    it('未開始的全天活動同樣以 dateTo 為準顯示單日', () => {
        const umEvent = {
            common: { dateFrom: '2026-12-14', dateTo: '2026-12-14' },
        };
        expect(getUMEventCardBadge({
            startdatetime: '2026-12-14T00:00:00+08:00',
            enddatetime: '2026-12-15T00:00:00+08:00',
            umEvent,
            now: '2026-12-13T12:00:00+08:00',
            t,
        })).toEqual({ state: 'upcoming', label: '明天' });
    });
});
