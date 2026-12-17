jest.mock('../../../utils/clubDirectory', () => ({
    loadClubDirectory: jest.fn(),
}));
jest.mock('../../../utils/departmentDirectory', () => ({
    loadDepartmentDirectory: jest.fn(() => Promise.resolve([])),
}));
jest.mock('../../../../../../utils/pathMap', () => ({
    BASE_HOST: 'https://umall.one',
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

import { loadClubDirectory } from '../../../utils/clubDirectory';
import { loadDepartmentDirectory } from '../../../utils/departmentDirectory';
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

    it('本地比對簡繁、標籤及簡介，名稱命中優先', async () => {
        loadClubDirectory.mockResolvedValueOnce([
            { club_num: 26, name: '攝影學會', tag: 'CLUB', intro: '茶文化攝影' },
            { club_num: 44, name: '茶文化學會', tag: 'CLUB', intro: '推廣茶文化',
                logo_url: '/static/images/club/a/logo.png' },
            { club_num: 45, name: '茶文化研究小組', tag: 'SOCIETY' },
        ]);

        const result = await searchCampusOrganizations({ query: '茶文化 学会' });

        expect(result.items.map(item => item.club_num)).toEqual([44, 26]);
        expect(result.hasMore).toBe(false);
        expect(result.items[0]).toMatchObject({
            id: 'club:44',
            title: '茶文化學會',
            organizer: '學會',
            subtitle: '學會 · 推廣茶文化',
            image: 'https://umall.one/static/images/club/a/logo.png',
            club_num: 44,
        });
    });

    it('按社團編號穩定分頁', async () => {
        const clubs = Array.from({ length: 21 }, (_, i) => ({
            club_num: 21 - i, name: '攝影小組', tag: 'SOCIETY',
        }));
        loadClubDirectory.mockResolvedValueOnce(clubs).mockResolvedValueOnce(clubs);
        const first = await searchCampusOrganizations({ query: '摄影 社团' });
        const last = await searchCampusOrganizations({ query: '摄影 社团', page: 2 });
        expect(first.items).toHaveLength(20);
        expect(first.hasMore).toBe(true);
        expect(last.items.map(item => item.club_num)).toEqual([21]);
        expect(last.hasMore).toBe(false);
    });

    it('兩份清單均載入失敗時向上拋出錯誤', async () => {
        const error = new Error('network');
        loadClubDirectory.mockRejectedValueOnce(error);
        loadDepartmentDirectory.mockRejectedValueOnce(error);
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
