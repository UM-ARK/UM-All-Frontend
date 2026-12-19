jest.mock('axios');
jest.mock('../scheduling/schedulingAuthStorage', () => ({getSchedulingDeviceId: async () => 'test-install'}));
jest.mock('../scheduling/schedulingApi', () => ({requestSchedulingWithAuth: jest.fn()}));
jest.mock('../pathMap', () => ({
    CAMPUS_SANDBOX: true,
    SANDBOX_BASE: 'http://127.0.0.1:8019/api/v2',
}));

const axios = require('axios');
const { requestSchedulingWithAuth } = require('../scheduling/schedulingApi');
const pathMap = require('../pathMap');
const {
    getNotificationPreferences,
    preferenceTitle,
    setNotificationPreference,
} = require('../notificationPreferences');

const SANDBOX_URL = 'http://127.0.0.1:8019/api/v2/push/preferences';
const OPTIONS = { timeout: 5000, withCredentials: false };

function sampleData(overrides = {}) {
    return {
        groups: [
            {
                id: 'campus',
                title: {'zh-HK': '校園通知', en: 'Campus notifications'},
                items: [
                    {
                        id: 'campus_events',
                        title: {'zh-HK': '校園活動', en: 'Campus events'},
                        enabled: true,
                        requiresLogin: false,
                    },
                ],
            },
        ],
        current: true,
        ...overrides,
    };
}

describe('notificationPreferences', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        pathMap.CAMPUS_SANDBOX = true;
    });

    afterEach(() => {
        pathMap.CAMPUS_SANDBOX = true;
    });

    it('GET 沙盒偏好並回傳未知新分組與項目', async () => {
        const data = sampleData({
            groups: [
                ...sampleData().groups,
                {
                    id: 'brand_new_source',
                    title: {'zh-HK': '全新來源', en: 'Brand new source'},
                    items: [
                        {
                            id: 'brand_new_item',
                            title: {'zh-HK': '全新項目', en: 'Brand new item'},
                            enabled: false,
                            requiresLogin: true,
                        },
                    ],
                },
            ],
        });
        axios.get.mockResolvedValue({ data });

        await expect(getNotificationPreferences()).resolves.toEqual(data);
        expect(axios.get).toHaveBeenCalledWith(SANDBOX_URL, OPTIONS);
        expect(axios.get.mock.calls[0][0]).not.toContain('umall.one');
    });

    it('PATCH 只以項目編號更新開關並回傳新狀態', async () => {
        const data = sampleData();
        data.groups[0].items[0].enabled = false;
        axios.patch.mockResolvedValue({ data });

        await expect(setNotificationPreference('campus_events', false)).resolves.toEqual(data);
        expect(axios.patch).toHaveBeenCalledWith(
            SANDBOX_URL,
            { campus_events: false },
            OPTIONS,
        );
    });

    it('正式偏好使用已登入帳號及本機安裝識別碼', async () => {
        pathMap.CAMPUS_SANDBOX = false;
        requestSchedulingWithAuth.mockResolvedValue(sampleData());
        await getNotificationPreferences();
        await setNotificationPreference('bulletin_student', false);
        expect(requestSchedulingWithAuth.mock.calls).toEqual([
            [{method: 'get', url: '/push/preferences', params: {installationId: 'test-install'}}],
            [{method: 'patch', url: '/push/preferences', data: {installationId: 'test-install', bulletin_student: false}}],
        ]);
        expect(axios.get).not.toHaveBeenCalled();
        expect(axios.patch).not.toHaveBeenCalled();
    });

    it('請求失敗時拋出錯誤', async () => {
        axios.get.mockRejectedValue(new Error('network failed'));
        axios.patch.mockRejectedValue(new Error('network failed'));

        await expect(getNotificationPreferences()).rejects.toThrow('network failed');
        await expect(setNotificationPreference('campus_events', true)).rejects.toThrow('network failed');
    });

    it('資料結構不正確或編號重複時拋出錯誤', async () => {
        const duplicatedItem = sampleData();
        duplicatedItem.groups[0].items.push({...duplicatedItem.groups[0].items[0]});
        axios.get.mockResolvedValue({ data: duplicatedItem });
        await expect(getNotificationPreferences()).rejects.toThrow('重複');

        const duplicatedGroup = sampleData();
        duplicatedGroup.groups.push({...duplicatedGroup.groups[0], items: []});
        axios.get.mockResolvedValue({ data: duplicatedGroup });
        await expect(getNotificationPreferences()).rejects.toThrow('重複');

        axios.get.mockResolvedValue({ data: sampleData({ current: 'yes' }) });
        await expect(getNotificationPreferences()).rejects.toThrow('格式不正確');

        const missingTitle = sampleData();
        delete missingTitle.groups[0].items[0].title.en;
        axios.get.mockResolvedValue({ data: missingTitle });
        await expect(getNotificationPreferences()).rejects.toThrow('標題格式不正確');
    });

    it('更新參數不正確時不發請求', async () => {
        await expect(setNotificationPreference('', true)).rejects.toThrow('編號不正確');
        await expect(setNotificationPreference('campus_events', 'true')).rejects.toThrow('狀態不正確');
        expect(axios.patch).not.toHaveBeenCalled();
    });

    it('preferenceTitle 按語言回退', () => {
        const title = {'zh-HK': '校園活動', en: 'Campus events'};
        expect(preferenceTitle(title, 'en')).toBe('Campus events');
        expect(preferenceTitle(title, 'en-US')).toBe('Campus events');
        expect(preferenceTitle(title, 'zh-HK')).toBe('校園活動');
        expect(preferenceTitle(title, 'fr')).toBe('校園活動');
        expect(preferenceTitle({en: 'Campus events'}, undefined)).toBe('Campus events');
        expect(preferenceTitle(null, 'en')).toBe('');
    });
});
