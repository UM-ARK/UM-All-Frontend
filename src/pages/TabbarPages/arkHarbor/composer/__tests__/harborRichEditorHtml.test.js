/**
 * WebView 橋接測試：序列化器為純字串實作（不依賴 DOM），與注入 WebView 的
 * serializeHtmlToMarkdown.toString() 為同一函式；以下用瀏覽器正規化形態
 *（無自閉斜線、div 移出 p）的 HTML 驗證 DOM 樹還原能力。
 */
import {
    buildHarborWysiwygEditorHtml,
    markdownToWysiwygHtml,
    serializeHtmlToMarkdown,
} from '../harborRichEditorHtml';

it('本機預覽在切換模式後保留行內位置，正文不含圖片資料', () => {
    const raw = '上文\n\n![圖片](ark-local://123-0)\n\n下文';
    const preview = 'data:image/jpeg;base64,QUJD';
    const html = markdownToWysiwygHtml(raw, {'ark-local://123-0': preview});
    expect(html).toContain(preview);
    expect(serializeHtmlToMarkdown(html)).toBe(raw);
    expect(serializeHtmlToMarkdown(markdownToWysiwygHtml(raw))).toBe(raw);
});

const CANONICAL_IMAGE_MAP = {
    'upload://abc123.jpeg': 'https://cdn.example.com/abc123.jpeg',
};

const CANONICAL_MARKDOWN = [
    '# 大標題',
    '',
    '## 中標題',
    '',
    '這是**粗體**與*斜體*及~~刪除線~~和`程式碼`的段落，還有[連結](https://example.com)。',
    '',
    '> 引文第一行',
    '> 引文第二行',
    '',
    '- 甲',
    '- 乙',
    '',
    '1. 壹',
    '2. 貳',
    '',
    '---',
    '',
    '| 欄位一 | 欄位二 |',
    '| --- | --- |',
    '| 內容甲 | 內容乙 |',
    '',
    '```js',
    'let a = 1;',
    '  console.log(a);',
    '```',
    '',
    '[map zoom=16]',
    '22.1268, 113.5458 | 澳大地點',
    '[/map]',
    '',
    '$$E=mc^2$$',
    '',
    '[^1]: 參考來源',
    '',
    '![校巴](upload://abc123.jpeg)',
    '',
    '![風景](https://example.com/photo.png)',
].join('\n');

describe('markdownToWysiwygHtml', () => {
    it('空字串與非字串回傳空字串', () => {
        expect(markdownToWysiwygHtml('')).toBe('');
        expect(markdownToWysiwygHtml('   \n  ')).toBe('');
        expect(markdownToWysiwygHtml()).toBe('');
        expect(markdownToWysiwygHtml(null)).toBe('');
    });

    it('標題層級 h1／h2／h3', () => {
        expect(markdownToWysiwygHtml('# 大')).toBe('<h1>大</h1>');
        expect(markdownToWysiwygHtml('## 中')).toBe('<h2>中</h2>');
        expect(markdownToWysiwygHtml('### 小')).toBe('<h3>小</h3>');
    });

    it('行內粗體／斜體／刪除線／程式碼／連結', () => {
        const html = markdownToWysiwygHtml('**粗**與*斜*及~~刪~~和`碼`還有[站](https://example.com)');
        expect(html).toContain('<strong>粗</strong>');
        expect(html).toContain('<em>斜</em>');
        expect(html).toContain('<del>刪</del>');
        expect(html).toContain('<code>碼</code>');
        expect(html).toContain('<a href="https://example.com">站</a>');
    });

    it('引用／分隔線／清單', () => {
        const quote = markdownToWysiwygHtml('> 第一行\n> 第二行');
        expect(quote).toBe('<blockquote><p>第一行<br>第二行</p></blockquote>');
        expect(markdownToWysiwygHtml('---')).toBe('<hr>');
        expect(markdownToWysiwygHtml('- 甲\n- 乙')).toBe('<ul><li>甲</li><li>乙</li></ul>');
        expect(markdownToWysiwygHtml('* 甲\n* 乙')).toBe('<ul><li>甲</li><li>乙</li></ul>');
        expect(markdownToWysiwygHtml('1. 壹\n2. 貳')).toBe('<ol><li>壹</li><li>貳</li></ol>');
    });

    it('GFM 表格轉為可編輯 table', () => {
        const html = markdownToWysiwygHtml('| A | B |\n| --- | --- |\n| 1 | 2 |');
        expect(html).toContain('<table>');
        expect(html).toContain('<thead><tr><th>A</th><th>B</th></tr></thead>');
        expect(html).toContain('<tbody><tr><td>1</td><td>2</td></tr></tbody>');
    });

    it('已解析 upload:// 圖片輸出 img 並保留短網址', () => {
        const html = markdownToWysiwygHtml('![校巴](upload://abc123.jpeg)', CANONICAL_IMAGE_MAP);
        expect(html).toBe(
            '<p><img src="https://cdn.example.com/abc123.jpeg" alt="校巴" data-short-url="upload://abc123.jpeg"></p>',
        );
    });

    it('未解析 upload:// 絕不遺失，輸出 atom 晶片', () => {
        const html = markdownToWysiwygHtml('![校巴](upload://missing.png)', {});
        expect(html).toContain('ark-atom-image');
        expect(html).toContain('contenteditable="false"');
        expect(html).toContain(encodeURIComponent('![校巴](upload://missing.png)'));
        expect(html).not.toMatch(/<img[^>]*upload:\/\//);
    });

    it('地圖區塊輸出不透明 atom 卡', () => {
        const raw = '[map zoom=16]\n22.1268, 113.5458 | 澳大地點\n[/map]';
        const html = markdownToWysiwygHtml(`前言\n\n${raw}\n\n後記`);
        expect(html).toContain('ark-atom-map');
        expect(html).toContain('zoom 16');
        expect(html).toContain('澳大地點');
        expect(html).toContain(`data-ark-raw="${encodeURIComponent(raw)}"`);
        expect(html).toContain('<p>前言</p>');
        expect(html).toContain('<p>後記</p>');
    });

    it('圍欄程式碼保留語言與縮排（``` 與 ~~~）', () => {
        const backtick = '```js\n  let a = 1;\n```';
        const backtickHtml = markdownToWysiwygHtml(backtick);
        expect(backtickHtml).toContain('ark-atom-code');
        expect(backtickHtml).toContain('js');
        expect(backtickHtml).toContain(`data-ark-raw="${encodeURIComponent(backtick)}"`);
        const tilde = '~~~\ncode\n~~~';
        expect(markdownToWysiwygHtml(tilde)).toContain(encodeURIComponent(tilde));
    });

    it('區塊數學與註腳定義輸出 atom 卡', () => {
        const math = '$$\nE=mc^2\n$$';
        expect(markdownToWysiwygHtml(math)).toContain(encodeURIComponent(math));
        const singleMath = '$$E=mc^2$$';
        expect(markdownToWysiwygHtml(singleMath)).toContain(encodeURIComponent(singleMath));
        const footnote = '[^1]: 參考來源';
        const footnoteHtml = markdownToWysiwygHtml(`正文[^1]\n\n${footnote}`);
        expect(footnoteHtml).toContain(encodeURIComponent(footnote));
        expect(footnoteHtml).toContain('正文[^1]');
    });

    it('XSS 安全：原始 HTML 轉義，危險連結被過濾', () => {
        const evilScheme = `java${'script:'}alert(1)`;
        const html = markdownToWysiwygHtml(`<img src=x onerror=alert(1)>\n\n[點我](${evilScheme})`);
        expect(html).not.toContain('<img src=x');
        expect(html).toContain('&lt;img');
        expect(html).not.toContain(evilScheme);
        expect(html).toContain('點我');
        const codeHtml = markdownToWysiwygHtml('```\n<script>alert(1)</script>\n```');
        expect(codeHtml).not.toContain('<script>alert');
        expect(codeHtml).toContain('&lt;script&gt;');
    });
});

describe('serializeHtmlToMarkdown', () => {
    it('空字串回傳空字串', () => {
        expect(serializeHtmlToMarkdown('')).toBe('');
        expect(serializeHtmlToMarkdown('   ')).toBe('');
        expect(serializeHtmlToMarkdown()).toBe('');
    });

    it('標題／段落／行內格式', () => {
        expect(serializeHtmlToMarkdown('<h1>大</h1>')).toBe('# 大');
        expect(serializeHtmlToMarkdown('<h2>中</h2>')).toBe('## 中');
        expect(serializeHtmlToMarkdown('<h3>小</h3>')).toBe('### 小');
        expect(
            serializeHtmlToMarkdown('<p><strong>粗</strong>與<em>斜</em></p>'),
        ).toBe('**粗**與*斜*');
        expect(serializeHtmlToMarkdown('<p><del>刪</del><code>碼</code></p>')).toBe(
            '~~刪~~`碼`',
        );
        expect(
            serializeHtmlToMarkdown('<p><a href="https://example.com">站</a></p>'),
        ).toBe('[站](https://example.com)');
        expect(serializeHtmlToMarkdown('<p><a href="javascript:alert(1)">站</a></p>')).toBe('站');
    });

    it('圖片優先使用 data-short-url', () => {
        expect(
            serializeHtmlToMarkdown(
                '<p><img src="https://cdn.example.com/a.jpeg" alt="校巴" data-short-url="upload://a.jpeg"></p>',
            ),
        ).toBe('![校巴](upload://a.jpeg)');
        expect(
            serializeHtmlToMarkdown('<p><img src="https://example.com/p.png" alt="風景"></p>'),
        ).toBe('![風景](https://example.com/p.png)');
    });

    it('引用／清單／分隔線／表格／pre', () => {
        expect(
            serializeHtmlToMarkdown('<blockquote><p>一<br>二</p></blockquote>'),
        ).toBe('> 一\n> 二');
        expect(serializeHtmlToMarkdown('<ul><li>甲</li><li>乙</li></ul>')).toBe('- 甲\n- 乙');
        expect(serializeHtmlToMarkdown('<ol><li>壹</li><li>貳</li></ol>')).toBe('1. 壹\n2. 貳');
        expect(serializeHtmlToMarkdown('<hr>')).toBe('---');
        expect(
            serializeHtmlToMarkdown(
                '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
            ),
        ).toBe('| A | B |\n| --- | --- |\n| 1 | 2 |');
        expect(serializeHtmlToMarkdown('<pre><code>let a = 1;</code></pre>')).toBe(
            '```\nlet a = 1;\n```',
        );
    });

    it('atom 卡以 data-ark-raw 無損還原', () => {
        const raw = '[map zoom=16]\n22.1268, 113.5458 | 澳大地點\n[/map]';
        const html = `<div class="ark-atom ark-atom-map" contenteditable="false" data-ark-raw="${encodeURIComponent(raw)}">📍 地圖</div>`;
        expect(serializeHtmlToMarkdown(html)).toBe(raw);
    });

    it('HTML 實體正確解碼', () => {
        expect(serializeHtmlToMarkdown('<p>&lt;tag&gt; &amp; &quot;引&quot;</p>')).toBe(
            '<tag> & "引"',
        );
    });
});

describe('Markdown ⇆ HTML 無損 round-trip', () => {
    it('正典文件往返 byte-for-byte 一致', () => {
        const html = markdownToWysiwygHtml(CANONICAL_MARKDOWN, CANONICAL_IMAGE_MAP);
        expect(serializeHtmlToMarkdown(html)).toBe(CANONICAL_MARKDOWN);
    });

    it('二次轉換保持穩定', () => {
        const once = markdownToWysiwygHtml(CANONICAL_MARKDOWN, CANONICAL_IMAGE_MAP);
        const back = serializeHtmlToMarkdown(once);
        expect(markdownToWysiwygHtml(back, CANONICAL_IMAGE_MAP)).toBe(once);
    });

    it('未上傳圖片往返不遺失 upload://', () => {
        const raw = '![未上傳](upload://missing.png)';
        const html = markdownToWysiwygHtml(raw, {});
        expect(serializeHtmlToMarkdown(html)).toBe(raw);
    });

    it('瀏覽器 innerHTML 正規化形態仍可無損回寫', () => {
        const html = markdownToWysiwygHtml(CANONICAL_MARKDOWN, CANONICAL_IMAGE_MAP);
        // 瀏覽器序列化要點：void 元素無自閉斜線、屬性保持原樣、atom 為純 ASCII。
        const browserNormalized = html.replace(/ \/>/g, '>');
        expect(browserNormalized).not.toContain('/>');
        expect(serializeHtmlToMarkdown(browserNormalized)).toBe(CANONICAL_MARKDOWN);
    });

    it('混合段落中的未上傳圖片經 DOM 拆分後仍無資料遺失', () => {
        const rawImage = '![未上傳](upload://missing.png)';
        // 瀏覽器會把 p 內的 div atom 拆到 p 外，此為拆分後的等價形態。
        const splitHtml =
            `<p>看圖 </p><div class="ark-atom ark-atom-image" contenteditable="false" data-ark-raw="${encodeURIComponent(rawImage)}">🖼️ 未上傳</div><p> 後記</p>`;
        const back = serializeHtmlToMarkdown(splitHtml);
        expect(back).toContain(rawImage);
        expect(back).toContain('看圖');
        expect(back).toContain('後記');
    });
});

describe('WYSIWYG 工具列硬化（Worker 2）', () => {
    const toolbarTheme = {
        bg: 'aliceblue',
        text: 'darkslategray',
        secondaryText: 'dimgray',
        placeholder: 'silver',
        accent: 'dodgerblue',
        accentBg: 'lavender',
        border: 'darkgray',
        codeBg: 'gainsboro',
        isDark: false,
    };

    it('注入腳本包含全部硬化處理器', () => {
        const html = buildHarborWysiwygEditorHtml({themeColors: toolbarTheme});
        expect(html).toContain('ensureSelectionInEditor');
        expect(html).toContain('rangeInsideEditor');
        expect(html).toContain('findAncestor');
        expect(html).toContain('toggleQuote');
        expect(html).toContain('toggleList');
        expect(html).toContain('applyLink');
        expect(html).toContain('insertTable');
        expect(html).toContain('insertMapCard');
        expect(html).toContain('sanitizeImageSrc');
        expect(html).toContain('selectNodeContents');
        expect(html).toContain('collapseToStart');
        expect(html).toContain('連結文字');
        expect(html).toContain('BLOCKQUOTE');
        expect(html).toContain('file:');
        expect(html).toContain('insertOrderedList');
        expect(html).toContain('欄位一');
        expect(html).not.toContain('javascript:');
        expect(html).not.toContain('[bytecode]');
        expect(html).toContain('function serializeEditorDom');
        const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
        expect(scriptMatch).toBeTruthy();
        // eslint-disable-next-line no-new-func -- 驗證 WebView 字串腳本可被引擎解析
        expect(() => new Function(scriptMatch[1])).not.toThrow();
    });

    it('空標題佔位回寫為空字串（不留殘餘 Markdown）', () => {
        expect(serializeHtmlToMarkdown('<h2><br></h2>')).toBe('');
        expect(serializeHtmlToMarkdown('<blockquote><p><br></p></blockquote>')).toBe('');
    });

    it('圖片危險 scheme 不得進入序列化 Markdown', () => {
        expect(
            serializeHtmlToMarkdown('<p><img src="javascript:alert(1)" alt="壞"></p>'),
        ).toBe('![壞]()');
        expect(
            serializeHtmlToMarkdown(
                '<p><img src="https://example.com/p.png" alt="好" data-short-url="javascript:alert(1)"></p>',
            ),
        ).toBe('![好](https://example.com/p.png)');
    });
});

describe('工具列 12 指令輸出 HTML → Markdown（Worker 2）', () => {
    const mapRaw = '[map zoom=16]\n22.1268, 113.5458 | 澳大地點\n[/map]';
    const mapCardHtml =
        `<div class="ark-atom ark-atom-map" contenteditable="false" data-ark-raw="${encodeURIComponent(mapRaw)}">📍 地圖 (zoom 16) · 22.1268, 113.5458 | 澳大地點</div><p><br></p>`;
    const tableHtml =
        '<table><thead><tr><th>欄位一</th><th>欄位二</th></tr></thead><tbody><tr><td>內容</td><td>內容</td></tr></tbody></table><p><br></p>';
    const cases = [
        ['bold', '<p><strong>粗體</strong></p>', '**粗體**'],
        ['italic', '<p><em>斜體</em></p>', '*斜體*'],
        ['h2', '<h2>中標題</h2>', '## 中標題'],
        ['h3', '<h3>小標題</h3>', '### 小標題'],
        ['link（選取文字）', '<p><a href="https://example.com">連結文字</a></p>', '[連結文字](https://example.com)'],
        ['link（摺疊游標佔位）', '<p><a href="https://example.com">連結文字</a>&nbsp;</p>', '[連結文字](https://example.com)'],
        ['link（自訂網址）', '<p><a href="https://um.edu.mo">澳大</a></p>', '[澳大](https://um.edu.mo)'],
        ['quote', '<blockquote><p>引文第一行<br>引文第二行</p></blockquote>', '> 引文第一行\n> 引文第二行'],
        ['quote（拆包後段落）', '<p>引文</p>', '引文'],
        ['code', '<p><code>程式碼</code></p>', '`程式碼`'],
        ['map', mapCardHtml, mapRaw],
        ['image（遠端）', '<p><img src="https://example.com/photo.png" alt="風景"></p>', '![風景](https://example.com/photo.png)'],
        ['image（預覽＋短網址）', '<p><img src="https://cdn.example.com/a.jpeg" alt="校巴" data-short-url="upload://a.jpeg"></p>', '![校巴](upload://a.jpeg)'],
        ['image（file:// 預覽＋短網址）', '<p><img src="file:///tmp/preview.png" alt="校巴" data-short-url="upload://a.jpeg"></p>', '![校巴](upload://a.jpeg)'],
        ['image（純 file://）', '<p><img src="file:///tmp/preview.png" alt="圖片"></p>', '![圖片](file:///tmp/preview.png)'],
        ['bullet', '<ul><li>甲</li><li>乙</li></ul>', '- 甲\n- 乙'],
        ['ordered', '<ol><li>壹</li><li>貳</li></ol>', '1. 壹\n2. 貳'],
        ['table', tableHtml, '| 欄位一 | 欄位二 |\n| --- | --- |\n| 內容 | 內容 |'],
    ];

    it.each(cases)('%s：指令 HTML 回寫 Markdown', (name, html, expected) => {
        expect(serializeHtmlToMarkdown(html)).toBe(expected);
    });
});

describe('buildHarborWysiwygEditorHtml', () => {
    const themeColors = {
        bg: 'aliceblue',
        text: 'darkslategray',
        secondaryText: 'dimgray',
        placeholder: 'silver',
        accent: 'dodgerblue',
        accentBg: 'lavender',
        border: 'darkgray',
        codeBg: 'gainsboro',
        isDark: false,
    };

    it('輸出自包含離線 HTML5 頁面並注入主題色', () => {
        const html = buildHarborWysiwygEditorHtml({
            initialHtml: '<p>你好</p>',
            placeholder: '分享近況…',
            themeColors,
        });
        expect(html).toContain('<!DOCTYPE html>');
        expect(html).toContain('maximum-scale=1.0, user-scalable=no');
        expect(html).toContain('id="editor"');
        expect(html).toContain('contenteditable="true"');
        expect(html).toContain('<p>你好</p>');
        expect(html).toContain('data-placeholder="分享近況…"');
        expect(html).toContain('--ark-bg: aliceblue');
        expect(html).toContain('--ark-text: darkslategray');
        expect(html).toContain('--ark-accent: dodgerblue');
        expect(html).toContain('--ark-code-bg: gainsboro');
        expect(html).toContain('#editor:empty::before');
        expect(html).toContain('window.__harborEditor');
        expect(html).toContain('function serializeEditorDom');
    });

    it('預設參數仍可建構並提供安全 fallback', () => {
        const html = buildHarborWysiwygEditorHtml();
        expect(html).toContain('id="editor"');
        expect(html).toContain('--ark-bg:');
        expect(html).toContain('--ark-text:');
        const dark = buildHarborWysiwygEditorHtml({themeColors: {isDark: true}});
        expect(dark).toContain('content="dark"');
    });

    it('主題色注入可抵禦樣式 breakout XSS', () => {
        const html = buildHarborWysiwygEditorHtml({
            themeColors: {bg: 'white"></style><script>alert(1)</script>'},
        });
        expect(html).not.toContain('</style><script>');
        expect(html).not.toContain('alert(1)</script>');
        expect(html).toContain('--ark-bg:');
    });

    it('placeholder 屬性正確轉義', () => {
        const html = buildHarborWysiwygEditorHtml({placeholder: '"><img src=x>'});
        expect(html).not.toContain('"><img src=x>');
        expect(html).toContain('&quot;');
        expect(html).toContain('&lt;img');
    });

    it('WebView 橋接：ready／change／selection 與選區持久化', () => {
        const html = buildHarborWysiwygEditorHtml({themeColors});
        expect(html).toContain('"ready"');
        expect(html).toContain('"change"');
        expect(html).toContain('"selection"');
        expect(html).toContain('activeFormats');
        expect(html).toContain('heading');
        expect(html).toContain('isSettingContent');
        expect(html).toContain('selectionchange');
        expect(html).toContain('touchend');
        expect(html).toContain('setContent');
        expect(html).toContain('applyCommand');
    });

    it('工具列指令：粗斜體／標題／引用／清單／程式碼／連結／表格／地圖／圖片', () => {
        const html = buildHarborWysiwygEditorHtml({themeColors});
        expect(html).toContain('"bold"');
        expect(html).toContain('"italic"');
        expect(html).toContain('formatBlock');
        expect(html).toContain('"insertUnorderedList"');
        expect(html).toContain('"insertOrderedList"');
        expect(html).toContain('createLink');
        expect(html).toContain('欄位一');
        expect(html).toContain('22.1268, 113.5458');
        expect(html).toContain('ark-atom-map');
        expect(html).toContain('data-short-url');
    });

    it('零外部依賴：無外鏈腳本、樣式表與 CDN', () => {
        const html = buildHarborWysiwygEditorHtml({themeColors});
        expect(html).not.toContain('<link');
        expect(html).not.toContain('src="http');
        expect(html).not.toContain('href="http');
        expect(html).not.toContain('cdn');
    });
});

describe('Inline MapLibre 預覽（Worker 2）', () => {
    const mapRaw = '[map zoom=16]\n22.1268, 113.5458 | 澳大地點\n[/map]';
    const themeColors = {
        bg: 'aliceblue',
        text: 'darkslategray',
        secondaryText: 'dimgray',
        placeholder: 'silver',
        accent: 'dodgerblue',
        accentBg: 'lavender',
        border: 'darkgray',
        codeBg: 'gainsboro',
        isDark: false,
    };

    it('地圖 atom 含 data-map-id／編輯按鈕，且 round-trip 無損', () => {
        const html = markdownToWysiwygHtml(`前言\n\n${mapRaw}\n\n後記`);
        expect(html).toContain('class="ark-atom ark-atom-map"');
        expect(html).toContain('data-map-id="map-');
        expect(html).toContain(`data-ark-raw="${encodeURIComponent(mapRaw)}"`);
        expect(html).toContain('class="ark-map-edit-btn"');
        expect(html).toContain('編輯地圖');
        expect(html).toContain('class="ark-map-preview"');
        expect(html).toContain('class="ark-map-fallback"');
        expect(serializeHtmlToMarkdown(html)).toBe(`前言\n\n${mapRaw}\n\n後記`);
    });

    it('注入腳本含 updateMapCard／editMap／MapLibre，且無 bytecode', () => {
        const html = buildHarborWysiwygEditorHtml({themeColors});
        expect(html).toContain('updateMapCard');
        expect(html).toContain('editMap');
        expect(html).toContain('/ark-maps/5.6.2/maplibre-gl-csp.js');
        expect(html).not.toContain('[bytecode]');
        const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
        expect(scriptMatch).toBeTruthy();
        // eslint-disable-next-line no-new-func -- 驗證 WebView 字串腳本可被引擎解析
        expect(() => new Function(scriptMatch[1])).not.toThrow();
    });
});
