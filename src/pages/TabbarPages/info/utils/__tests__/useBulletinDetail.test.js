import { fetchBulletinDetail } from '../useBulletinDetail';
import { parseBulletinDetail } from '../parseBulletinDetail';

jest.mock('../parseBulletinDetail', () => ({ parseBulletinDetail: jest.fn() }));

const url = 'https://e-bulletin.um.edu.mo/notice/566637/';
const originalFetch = global.fetch;

beforeEach(() => {
    global.fetch = jest.fn();
    parseBulletinDetail.mockReset();
});

afterEach(() => {
    global.fetch = originalFetch;
});

test('校方要求登入時只提示使用者查看原文', async () => {
    global.fetch.mockResolvedValue({ ok: true, text: async () =>
        'Please <a>login</a> with your UMPASS to view the complete content.' });
    const controller = new AbortController();
    await expect(fetchBulletinDetail(url, controller.signal)).resolves.toMatchObject({ restricted: true });
    expect(global.fetch).toHaveBeenCalledWith(url, { signal: controller.signal, credentials: 'omit' });
    expect(parseBulletinDetail).not.toHaveBeenCalled();
});

test('下載中途離開時略過解析', async () => {
    const controller = new AbortController();
    global.fetch.mockResolvedValue({ ok: true, text: async () => {
        controller.abort();
        return '<p>公告</p>';
    } });
    await expect(fetchBulletinDetail(url, controller.signal)).resolves.toBeNull();
    expect(parseBulletinDetail).not.toHaveBeenCalled();
});

test('載入失敗或無內容時回報錯誤，只有附件時仍可閱讀', async () => {
    const { signal } = new AbortController();
    global.fetch.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true, text: async () => '' });
    parseBulletinDetail.mockReturnValueOnce({ sections: [], attachments: [] })
        .mockReturnValueOnce({ sections: [], attachments: [{ title: '報告', url: url + 'report.pdf' }] });
    await expect(fetchBulletinDetail(url, signal)).rejects.toThrow();
    await expect(fetchBulletinDetail(url, signal)).rejects.toThrow();
    await expect(fetchBulletinDetail(url, signal)).resolves.toMatchObject({ attachments: [{ title: '報告' }] });
});
