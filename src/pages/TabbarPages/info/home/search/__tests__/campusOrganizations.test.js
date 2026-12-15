jest.mock('axios', () => ({
    get: jest.fn(),
}));
jest.mock('../../../../../../utils/pathMap', () => ({
    BASE_HOST: 'https://umall.one',
    UM_EVENTS_API_BASE: 'https://events.test/api/v2/um-events',
}));
jest.mock('../../../../../../utils/clubMap', () => ({
    clubTagMap: tag => ({
        CLUB: '學會',
        SOCIETY: '社團',
    }[tag] || tag),
}));
jest.mock('../../../../../../navigation/modalNavigation', () => ({
    navigateAfterDismissingModals: jest.fn(),
}));

import axios from 'axios';
import { navigateAfterDismissingModals } from '../../../../../../navigation/modalNavigation';
import {
    openCampusOrganization,
    searchCampusOrganizations,
} from '../campusOrganizations';

const makeOrg = (overrides = {}) => ({
    id: 'club:44',
    source: 'club',
    title: '茶文化學會',
    organizer: '學會',
    image: '/static/images/club/a/logo.png',
    tag: 'CLUB',
    description: '推廣茶文化',
    club_num: 44,
    club: { club_num: 44, name: '茶文化學會', tag: 'CLUB' },
    ...overrides,
});

describe('campusOrganizations 校園組織搜尋', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('呼叫組織搜索接口並轉換顯示欄位', async () => {
        const signal = new AbortController().signal;
        axios.get.mockResolvedValueOnce({
            data: { items: [makeOrg()], has_more: true, total: 2 },
        });

        const result = await searchCampusOrganizations({ query: '茶文化', page: 1, signal });

        expect(axios.get).toHaveBeenCalledWith(
            'https://events.test/api/v2/um-events/search/organizations/',
            {
                params: { q: '茶文化', page: 1, limit: 20 },
                signal,
                timeout: 8000,
            },
        );
        expect(result.hasMore).toBe(true);
        expect(result.items[0]).toMatchObject({
            id: 'club:44',
            title: '茶文化學會',
            organizer: '學會',
            subtitle: '學會 · 推廣茶文化',
            image: 'https://umall.one/static/images/club/a/logo.png',
            club_num: 44,
        });
    });

    it('回應格式錯誤時拋出錯誤，網路錯誤直接往上拋', async () => {
        axios.get.mockResolvedValueOnce({ data: { items: {}, has_more: false } });
        await expect(searchCampusOrganizations({ query: '茶' })).rejects.toThrow(
            'Invalid campus organization search response',
        );
        const error = new Error('network');
        axios.get.mockRejectedValueOnce(error);
        await expect(searchCampusOrganizations({ query: '茶' })).rejects.toBe(error);
    });

    it('點擊組織結果導向 ClubDetail 並帶上 clubNum 與 data', () => {
        const navigation = {};
        const item = makeOrg();
        openCampusOrganization(navigation, item);
        expect(navigateAfterDismissingModals).toHaveBeenCalledWith(
            navigation,
            'ClubDetail',
            { clubNum: 44, data: item.club },
        );
        openCampusOrganization(navigation, null);
        openCampusOrganization(navigation, { title: '無編號' });
        expect(navigateAfterDismissingModals).toHaveBeenCalledTimes(1);
    });
});
