import {dirname} from 'node:path';
import React, {act} from 'react';

const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));
jest.mock('axios', () => ({get: jest.fn()}));
jest.mock('react-i18next', () => ({useTranslation: () => ({t: key => key})}));
jest.mock('../../../../utils/pathMap', () => ({
    BASE_URI: '/api/', GET: {EVENT_INFO_ALL: 'get_activity/all', EVENT_PREVIEW: 'activity-preview/'},
}));
jest.mock('../utils/clubSearchFilter', () => ({
    filterArkEventsBySearchQuery: (items, query) => items.filter(item => item.title.includes(query)),
}));

const start = '2026-12-19T10:00:00Z';
const rows = Array.from({length: 8}, (_, i) => ({
    _id: String(i), title: '活動' + i, startdatetime: start, enddatetime: '2026-12-19T15:00:00Z',
}));
const full = {data: {content: rows}};
const preview = {
    data: {content: rows.slice(0, 6), ongoing_count: 8, total: 8, next_change_at: '2026-12-19T15:00:00.001Z'},
    headers: {etag: '"eight"'},
};

describe('組織頁 ARK 活動', () => {
    const previous = global.IS_REACT_ACT_ENVIRONMENT;
    let root, state, get, useArkEvents;
    function Probe({compact, query, active}) {
        state = useArkEvents(compact, active, query);
        return null;
    }
    const render = (compact = true, query = '', active = true) =>
        act(async () => {root.render(<Probe compact={compact} query={query} active={active} />);});

    beforeEach(() => {
        jest.resetModules();
        jest.doMock('react', () => React);
        global.IS_REACT_ACT_ENVIRONMENT = true;
        jest.useFakeTimers({now: Date.parse('2026-12-19T14:59:58Z')});
        get = require('axios').get;
        useArkEvents = require('../useArkEvents').useArkEvents;
        root = createRoot();
    });
    afterEach(async () => {
        await act(async () => root.unmount());
        global.IS_REACT_ACT_ENVIRONMENT = previous;
        jest.useRealTimers();
    });

    it('六張預覽保留真實總數，搜尋及完整列表能取得未展示的活動', async () => {
        get.mockResolvedValueOnce(preview).mockResolvedValueOnce({status: 304}).mockResolvedValueOnce(full);
        await render();
        expect(state.events).toHaveLength(6);
        expect(state.ongoingCount).toBe(8);
        expect(state.total).toBe(8);
        expect(get.mock.calls[0][0]).toBe('/api/activity-preview/');
        await act(async () => {await state.refresh();});
        expect(get.mock.calls[1][1].headers['If-None-Match']).toBe('"eight"');
        expect(state.ongoingCount).toBe(8);
        await render(true, '活動7');
        expect(state.events.map(row => row._id)).toEqual(['7']);
        expect(get.mock.calls[2][0]).toBe('/api/get_activity/all/');
        await render(false);
        expect(state.groups.ongoing).toHaveLength(8);
        expect(get).toHaveBeenCalledTimes(3);
    });

    it('搜尋先完成時，不被遲到的預覽覆蓋', async () => {
        let resolve;
        get.mockReturnValueOnce(new Promise(done => {resolve = done;})).mockResolvedValueOnce(full);
        await render();
        await render(true, '活動7');
        await act(async () => resolve(preview));
        expect(state.events[0]._id).toBe('7');
        expect(state.loading).toBe(false);
    });

    it('舊版 404 自動回退，短期內不重複請求預覽', async () => {
        get.mockRejectedValueOnce({ response: { status: 404 } }).mockResolvedValue(full);
        await render();
        expect(state.ongoingCount).toBe(8);
        await act(async () => {await state.refresh();});
        expect(get.mock.calls.map(([url]) => url)).toEqual([
            '/api/activity-preview/', '/api/get_activity/all/', '/api/get_activity/all/',
        ]);
    });

    it('斷線後回到組織頁會重試，已成功載入則沿用快取', async () => {
        get.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(preview);
        await render();
        expect(state.error).toBe(true);
        await render(true, '', false);
        await render();
        expect(state.error).toBe(false);
        expect(state.ongoingCount).toBe(8);
        await render(true, '', false);
        await render();
        expect(get).toHaveBeenCalledTimes(3);
        expect(get.mock.calls[2][0]).toBe('/api/activity-preview/');
    });

    it('活動結束才重新取得預覽，背景停用計時器', async () => {
        get.mockResolvedValueOnce(preview).mockResolvedValueOnce({
            data: {content: rows.slice(0, 3), total: 8, ongoing_count: 0, next_change_at: null},
        });
        await render();
        await render(true, '', false);
        await act(async () => jest.advanceTimersByTimeAsync(3000));
        expect(get).toHaveBeenCalledTimes(1);
        await render();
        await act(async () => jest.advanceTimersByTimeAsync(1000));
        expect(get).toHaveBeenCalledTimes(2);
        expect(state.ongoingCount).toBe(0);
        expect(state.events[0].phase).toBe('ended');
    });
});
