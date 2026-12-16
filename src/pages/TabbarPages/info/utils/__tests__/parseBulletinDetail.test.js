import { parseBulletinDetail } from '../parseBulletinDetail';

const BASE_URL = 'https://e-bulletin.um.edu.mo/notice/566247/';

test('移除頁眉、日期、作者、頁腳及危險內容，保留內文順序', () => {
    const html = `<!DOCTYPE html>
        <html>
            <head><title>頁面標題</title><style>.hidden { display: none; }</style></head>
            <body>
                <header><h1>網站頁眉</h1></header>
                <div class="post-content">
                    <h1>English Bulletin Title</h1>
                    <h1>中文公告標題</h1>
                    <div class="um-single-post-meta">
                        <a href="/notice/date/2026/12/16">2026-12-16</a>
                        <a href="/notice/department/hseo">HSEO</a>
                    </div>
                    <script>alert('danger')</script>
                    <style>.post { color: red; }</style>
                    <p onclick="evil()">第一段 <a href="/files/report.pdf" onmouseover="evil()">中文附件</a> <a href="javascript:alert(1)">危險連結</a> <a href="https://um.edu.mo">校方網站</a></p>
                    <table style="width: 900px" border="1"><tbody><tr><td colspan="2" style="text-align: center">表格內容</td></tr></tbody></table>
                    <p><img data-src="/uploads/notice.jpg" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" onerror="evil()" width="500"><noscript><img src="/uploads/notice.jpg"></noscript></p>
                    <p><iframe src="https://example.org"></iframe><form><input value="x"><button>送出</button></form></p>
                </div>
                <footer>網站頁腳</footer>
                <span class="rich-snippet-hidden">作者資料</span>
            </body>
        </html>`;

    const result = parseBulletinDetail(html, BASE_URL);

    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].lang).toBe('all');
    const content = result.sections[0].html;
    expect(content).not.toContain('English Bulletin Title');
    expect(content).not.toContain('中文公告標題');
    expect(content).not.toContain('2026-12-16');
    expect(content).not.toContain('HSEO');
    expect(content).not.toContain('網站頁眉');
    expect(content).not.toContain('網站頁腳');
    expect(content).not.toContain('作者資料');
    expect(content).not.toContain('danger');
    expect(content).not.toContain('color: red');
    expect(content).not.toContain('onclick');
    expect(content).not.toContain('onerror');
    expect(content).not.toContain('javascript:');
    expect(content).not.toContain('iframe');
    expect(content).not.toContain('<form');
    expect(content).not.toContain('<button');
    expect(content).not.toContain('data:image');
    expect(content).not.toContain('width="500"');
    expect(content).not.toContain('<noscript');
    expect(content).toContain('<a href="https://e-bulletin.um.edu.mo/files/report.pdf">中文附件</a>');
    expect(content).toContain('危險連結');
    expect(content).toContain('<a href="https://um.edu.mo/">校方網站</a>');
    expect(content).toContain('<td colspan="2">表格內容</td>');
    expect(content).toContain('<img src="https://e-bulletin.um.edu.mo/uploads/notice.jpg">');
    expect(content.match(/<img\b/g)).toHaveLength(1);
    expect(content.indexOf('第一段')).toBeLessThan(content.indexOf('<table'));
    expect(content.indexOf('表格內容')).toBeLessThan(content.indexOf('<img'));
    expect(result.attachments).toEqual([{
        url: 'https://e-bulletin.um.edu.mo/files/report.pdf',
        title: '中文附件',
    }]);
});

test('Avada 語言分頁依原文順序分成英文及繁體中文內容', () => {
    const html = `<div class="post-content">
        <h1>Title</h1>
        <h1>標題</h1>
        <div class="um-single-post-meta"><a href="/notice/date/2026">2026</a></div>
        <div class="fusion-tabs">
            <style>.fusion-tabs { color: red; }</style>
            <div class="nav"><ul class="nav-tabs">
                <li><a class="tab-link" id="fusion-tab-english" aria-controls="tab-en" href="#tab-en" role="tab"><h4 class="fusion-tab-heading">English</h4></a></li>
                <li><a class="tab-link" id="fusion-tab-中文" aria-controls="tab-tc" href="#tab-tc" role="tab"><h4 class="fusion-tab-heading">中文</h4></a></li>
            </ul></div>
            <div class="tab-content">
                <div class="nav fusion-mobile-tab-nav"><a class="tab-link" href="#tab-en">English</a></div>
                <div class="tab-pane" id="tab-en" aria-labelledby="fusion-tab-english" role="tabpanel">
                    <p>English body</p>
                    <p><a href="files/report-en.pdf">English Attachment</a></p>
                </div>
                <div class="nav fusion-mobile-tab-nav"><a class="tab-link" href="#tab-tc">中文</a></div>
                <div class="tab-pane" id="tab-tc" aria-labelledby="fusion-tab-中文" role="tabpanel">
                    <p>中文內文</p>
                    <p><a href="/files/report-tc.pdf">中文附件</a></p>
                </div>
            </div>
        </div>
    </div>`;

    const result = parseBulletinDetail(html, BASE_URL);

    expect(result.sections.map(section => section.lang)).toEqual(['en', 'tc']);
    expect(result.sections[0].html).toContain('<p>English body</p>');
    expect(result.sections[0].html).not.toContain('>English</h4>');
    expect(result.sections[1].html).toContain('<p>中文內文</p>');
    expect(result.sections[1].html).not.toContain('>中文</h4>');
    expect(result.attachments).toEqual([
        {
            url: 'https://e-bulletin.um.edu.mo/notice/566247/files/report-en.pdf',
            title: 'English Attachment',
        },
        {
            url: 'https://e-bulletin.um.edu.mo/files/report-tc.pdf',
            title: '中文附件',
        },
    ]);
});

test('非語言 Avada 分頁合併成共用內容並保留順序', () => {
    const html = `<div class="post-content">
        <div class="fusion-tabs">
            <div class="nav"><ul class="nav-tabs">
                <li><a class="tab-link" id="fusion-tab-poster" aria-controls="tab-poster" href="#tab-poster" role="tab">Poster</a></li>
                <li><a class="tab-link" id="fusion-tab-details" aria-controls="tab-details" href="#tab-details" role="tab">Details</a></li>
            </ul></div>
            <div class="tab-content">
                <div class="tab-pane" id="tab-poster" aria-labelledby="fusion-tab-poster" role="tabpanel">
                    <p><img data-src="/uploads/poster.jpg" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></p>
                    <noscript><img src="/uploads/poster.jpg"></noscript>
                </div>
                <div class="tab-pane" id="tab-details" aria-labelledby="fusion-tab-details" role="tabpanel">
                    <p>活動詳情</p>
                    <p><a href="mailto:event@um.edu.mo">聯絡我們</a></p>
                </div>
            </div>
        </div>
    </div>`;

    const result = parseBulletinDetail(html, BASE_URL);

    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].lang).toBe('all');
    expect(result.sections[0].html.match(/<img\b/g)).toHaveLength(1);
    expect(result.sections[0].html).toContain('<a href="mailto:event@um.edu.mo">聯絡我們</a>');
    expect(result.sections[0].html.indexOf('<img')).toBeLessThan(result.sections[0].html.indexOf('活動詳情'));
    expect(result.attachments).toEqual([]);
});

test('沒有分頁的雙語公告保留表格、段落及圖片順序', () => {
    const html = `<div class="post-content">
        <h1>Library Notice</h1>
        <h1>圖書館通告</h1>
        <div class="um-single-post-meta"><a href="/notice/date/2026/12/15">2026-12-15</a></div>
        <p>English paragraph</p>
        <table><tr><td>Opening Hours</td></tr></table>
        <p><img data-src="/uploads/qr-one.jpg" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><noscript><img src="/uploads/qr-one.jpg"></noscript></p>
        <p>中文段落</p>
        <table><tr><td>開放時間</td></tr></table>
        <p><img data-src="/uploads/qr-two.jpg" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><noscript><img src="/uploads/qr-two.jpg"></noscript></p>
    </div>`;

    const result = parseBulletinDetail(html, BASE_URL);

    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].lang).toBe('all');
    const content = result.sections[0].html;
    expect(content.match(/<table>/g)).toHaveLength(2);
    expect(content.match(/<img\b/g)).toHaveLength(2);
    expect(content.indexOf('English paragraph')).toBeLessThan(content.indexOf('Opening Hours'));
    expect(content.indexOf('Opening Hours')).toBeLessThan(content.indexOf('中文段落'));
    expect(content.indexOf('中文段落')).toBeLessThan(content.indexOf('開放時間'));
    expect(content).toContain('https://e-bulletin.um.edu.mo/uploads/qr-one.jpg');
    expect(content).toContain('https://e-bulletin.um.edu.mo/uploads/qr-two.jpg');
});

test('只保留安全連結協議並解析相對圖片及連結', () => {
    const html = `<div class="post-content">
        <p><a href="relative/page.html">相對連結</a></p>
        <p><a href="//cdn.um.edu.mo/file">協議相對連結</a></p>
        <p><a href="mailto:help@um.edu.mo">電郵</a></p>
        <p><a href="tel:+85312345678">電話</a></p>
        <p><a href="data:text/html;base64,PHNjcmlwdD4=">資料連結</a></p>
        <p><a href="vbscript:msgbox(1)">腳本連結</a></p>
        <p><img data-lazy-src="uploads/photo.png" src="javascript:alert(1)"></p>
        <p><img src="data:image/png;base64,AAAA"></p>
    </div>`;

    const result = parseBulletinDetail(html, BASE_URL);

    const content = result.sections[0].html;
    expect(content).toContain('<a href="https://e-bulletin.um.edu.mo/notice/566247/relative/page.html">相對連結</a>');
    expect(content).toContain('<a href="https://cdn.um.edu.mo/file">協議相對連結</a>');
    expect(content).toContain('<a href="mailto:help@um.edu.mo">電郵</a>');
    expect(content).toContain('<a href="tel:+85312345678">電話</a>');
    expect(content).toContain('資料連結');
    expect(content).toContain('腳本連結');
    expect(content).not.toContain('data:text/html');
    expect(content).not.toContain('vbscript:');
    expect(content).not.toContain('javascript:');
    expect(content.match(/<img\b/g)).toHaveLength(1);
    expect(content).toContain('<img src="https://e-bulletin.um.edu.mo/notice/566247/uploads/photo.png">');
});

test('抽出中英文附件、解析相對路徑並去除重複', () => {
    const html = `<div class="post-content">
        <p><a href="/files/notice-chi.pdf">中文報告</a></p>
        <p><a href="https://e-bulletin.um.edu.mo/files/notice-eng.pdf">English Report</a></p>
        <p><a href="/files/notice-chi.pdf">重複附件</a></p>
        <p><a href="/download?id=9" download>說明文件</a></p>
        <p><a href="/files/form.docx"></a></p>
        <p><a href="javascript:alert(1)/evil.pdf">危險附件</a></p>
        <p><a href="mailto:help@um.edu.mo">聯絡人</a></p>
    </div>`;

    const result = parseBulletinDetail(html, BASE_URL);

    expect(result.attachments).toEqual([
        { url: 'https://e-bulletin.um.edu.mo/files/notice-chi.pdf', title: '中文報告' },
        { url: 'https://e-bulletin.um.edu.mo/files/notice-eng.pdf', title: 'English Report' },
        { url: 'https://e-bulletin.um.edu.mo/download?id=9', title: '說明文件' },
        { url: 'https://e-bulletin.um.edu.mo/files/form.docx', title: 'form.docx' },
    ]);
    expect(result.sections[0].html).not.toContain('javascript:');
});

test.each(['', '   ', null, undefined, 123])('空或無效輸入回傳空結果：%p', input => {
    expect(parseBulletinDetail(input, BASE_URL)).toEqual({ sections: [], attachments: [] });
});
