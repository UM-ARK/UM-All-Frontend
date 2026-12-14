import {
    applyMarkdownFormat,
    parseMarkdownSections,
    renderHarborMarkdownPreviewHtml,
    shouldUseHarborProEditor,
    spliceMarkdownSection,
} from '../harborProEditorUtils';

describe('shouldUseHarborProEditor', () => {
    it('回覆永遠維持極速小紅書樣式', () => {
        expect(
            shouldUseHarborProEditor({
                mode: 'reply',
                isEdit: false,
                isEncyclopediaFirstPost: true,
                isWikiPost: true,
                raw: '# 很長的百科內容\n'.repeat(50),
            }),
        ).toBe(false);
    });

    it('短小普通新話題不進專業編輯', () => {
        expect(
            shouldUseHarborProEditor({
                mode: 'newTopic',
                isEdit: false,
                raw: '今日天氣真好，分享一下。',
            }),
        ).toBe(false);
    });

    it('百科首帖與 Wiki 帖直接進專業編輯', () => {
        expect(
            shouldUseHarborProEditor({
                mode: 'edit',
                isEdit: true,
                isEncyclopediaFirstPost: true,
                raw: '短文',
            }),
        ).toBe(true);
        expect(
            shouldUseHarborProEditor({
                mode: 'edit',
                isEdit: true,
                isWikiPost: true,
                raw: '短文',
            }),
        ).toBe(true);
    });

    it('含行內圖片的編輯帖不再被擋回網頁版', () => {
        expect(
            shouldUseHarborProEditor({
                mode: 'edit',
                isEdit: true,
                raw: '前言\n\n![圖片](upload://abc.jpeg)\n\n後記',
            }),
        ).toBe(true);
    });

    it('結構化長文 Markdown 進專業編輯', () => {
        expect(
            shouldUseHarborProEditor({
                mode: 'newTopic',
                raw: '## 章節\n內容',
            }),
        ).toBe(true);
        expect(
            shouldUseHarborProEditor({
                mode: 'newTopic',
                raw: '| A | B |\n| --- | --- |\n| 1 | 2 |',
            }),
        ).toBe(true);
        expect(
            shouldUseHarborProEditor({
                mode: 'newTopic',
                raw: '[map zoom=16]地點[/map]',
            }),
        ).toBe(true);
        expect(
            shouldUseHarborProEditor({
                mode: 'newTopic',
                raw: '看程式\n```\nlet a = 1;\n```',
            }),
        ).toBe(true);
        expect(
            shouldUseHarborProEditor({
                mode: 'newTopic',
                raw: '註腳[^1]\n\n[^1]: 來源',
            }),
        ).toBe(true);
        expect(
            shouldUseHarborProEditor({
                mode: 'newTopic',
                raw: '公式 $E=mc^2$ 很重要',
            }),
        ).toBe(true);
        expect(
            shouldUseHarborProEditor({
                mode: 'newTopic',
                raw: `${'長文'.repeat(300)}尾`,
            }),
        ).toBe(true);
    });
});

describe('parseMarkdownSections + spliceMarkdownSection', () => {
    const complexRaw = [
        '這是導言段落。',
        '',
        '## 第一章',
        '第一章內容，含表格：',
        '',
        '| A | B |',
        '| --- | --- |',
        '| 1 | 2 |',
        '',
        '```',
        '# 這是程式碼註解不是標題',
        'let a = 1;',
        '```',
        '',
        '[map zoom=16]',
        '## 地圖內的假標題',
        '某地點',
        '[/map]',
        '',
        '公式 $E=mc^2$ 與註腳[^1]。',
        '',
        '![圖片](upload://abc123.jpeg)',
        '',
        '### 第一節',
        '第一節內容。',
        '',
        '[^1]: 參考來源',
    ].join('\n');

    it('正確切分導言與章節並忽略圍欄／地圖內標題', () => {
        const sections = parseMarkdownSections(complexRaw);
        expect(sections.map(section => section.title)).toEqual([
            '導言',
            '第一章',
            '第一節',
        ]);
        expect(sections[0].level).toBe(0);
        expect(sections[1].level).toBe(2);
        expect(sections[2].level).toBe(3);
        expect(sections[1].content).toContain('# 這是程式碼註解不是標題');
        expect(sections[1].content).toContain('## 地圖內的假標題');
    });

    it('無標題全文視為單一導言', () => {
        const sections = parseMarkdownSections('純文字\n第二行');
        expect(sections).toHaveLength(1);
        expect(sections[0].title).toBe('導言');
        expect(sections[0].content).toBe('純文字\n第二行');
    });

    it('空字串回傳空陣列', () => {
        expect(parseMarkdownSections('')).toEqual([]);
        expect(parseMarkdownSections('   \n  ')).toEqual([]);
    });

    it('章節拼接無損 round-trip，其他區塊 byte-for-byte 相同', () => {
        const sections = parseMarkdownSections(complexRaw);
        const target = sections[1];
        const edited = `${target.content.replace(/\n+$/, '')}\n\n追加一句。\n\n`;
        const next = spliceMarkdownSection(complexRaw, target, edited);
        expect(next.startsWith(complexRaw.slice(0, target.startOffset))).toBe(
            true,
        );
        expect(
            next.endsWith(complexRaw.slice(target.endOffset)),
        ).toBe(true);
        // 未觸及區塊完全相同
        expect(next.slice(0, target.startOffset)).toBe(
            complexRaw.slice(0, target.startOffset),
        );
        expect(next.slice(target.startOffset + edited.length)).toBe(
            complexRaw.slice(target.endOffset),
        );
        // 重新 parse 仍可切出三節
        expect(parseMarkdownSections(next)).toHaveLength(3);
    });

    it('非法 section 回傳原文', () => {
        expect(spliceMarkdownSection(complexRaw, null, 'x')).toBe(complexRaw);
        expect(
            spliceMarkdownSection(complexRaw, {startOffset: 5, endOffset: 2}, 'x'),
        ).toBe(complexRaw);
    });
});

describe('applyMarkdownFormat', () => {
    it('粗體／斜體包裹選取', () => {
        expect(
            applyMarkdownFormat('你好世界', {start: 0, end: 2}, 'bold'),
        ).toEqual({
            text: '**你好**世界',
            selection: {start: 2, end: 4},
        });
        expect(
            applyMarkdownFormat('你好世界', {start: 0, end: 2}, 'italic'),
        ).toEqual({
            text: '*你好*世界',
            selection: {start: 1, end: 3},
        });
    });

    it('空選取插入佔位並定位游標', () => {
        const result = applyMarkdownFormat('你好', {start: 2, end: 2}, 'bold');
        expect(result.text).toBe('你好**粗體文字**');
        expect(result.selection).toEqual({start: 8, end: 8});
    });

    it('標題／清單／引用按行加前綴', () => {
        expect(
            applyMarkdownFormat('標題', {start: 0, end: 2}, 'h2').text,
        ).toBe('## 標題');
        expect(
            applyMarkdownFormat('## 舊標題', {start: 0, end: 6}, 'h3').text,
        ).toBe('### 舊標題');
        expect(
            applyMarkdownFormat('a\nb', {start: 0, end: 3}, 'bullet').text,
        ).toBe('- a\n- b');
        expect(
            applyMarkdownFormat('a\nb', {start: 0, end: 3}, 'ordered').text,
        ).toBe('1. a\n2. b');
        expect(
            applyMarkdownFormat('引文', {start: 0, end: 2}, 'quote').text,
        ).toBe('> 引文');
    });

    it('多行程式碼用圍欄包裹，單行用反引號', () => {
        const fenced = applyMarkdownFormat(
            'a\nb',
            {start: 0, end: 3},
            'code',
        );
        expect(fenced.text).toBe('```\na\nb\n```');
        const inline = applyMarkdownFormat('a', {start: 0, end: 1}, 'code');
        expect(inline.text).toBe('`a`');
    });

    it('連結與表格／圖片插入', () => {
        const link = applyMarkdownFormat(
            '點擊',
            {start: 0, end: 2},
            'link',
            {url: 'https://example.com'},
        );
        expect(link.text).toBe('[點擊](https://example.com)');
        const table = applyMarkdownFormat('正文', {start: 2, end: 2}, 'table');
        expect(table.text).toContain('| 欄位一 | 欄位二 |');
        expect(table.text.startsWith('正文')).toBe(true);
        const image = applyMarkdownFormat(
            '正文',
            {start: 2, end: 2},
            'image',
            {shortUrl: 'upload://abc.jpeg'},
        );
        expect(image.text).toBe('正文![圖片](upload://abc.jpeg)');
    });

    it('地圖區塊插入並將游標置於區塊之後', () => {
        const block = '[map zoom=16]\n22.1268, 113.5458 | 澳大地點\n[/map]';
        const atStart = applyMarkdownFormat('正文', {start: 0, end: 0}, 'map');
        expect(atStart.text).toBe(`${block}\n正文`);
        expect(atStart.selection).toEqual({
            start: block.length + 1,
            end: block.length + 1,
        });
        const midLine = applyMarkdownFormat('正文', {start: 2, end: 2}, 'map');
        expect(midLine.text).toBe(`正文\n\n${block}\n`);
        expect(midLine.selection).toEqual({
            start: midLine.text.length,
            end: midLine.text.length,
        });
    });
});

describe('renderHarborMarkdownPreviewHtml', () => {
    it('空字串回傳空字串', () => {
        expect(renderHarborMarkdownPreviewHtml('')).toBe('');
    });

    it('標題／粗斜體／引用／分隔線', () => {
        const html = renderHarborMarkdownPreviewHtml(
            '# 大標\n\n## 中標\n\n**粗**與*斜*文字\n\n> 引用\n\n---',
        );
        expect(html).toContain('<h1>大標</h1>');
        expect(html).toContain('<h2>中標</h2>');
        expect(html).toContain('<strong>粗</strong>');
        expect(html).toContain('<em>斜</em>');
        expect(html).toContain('<blockquote>引用</blockquote>');
        expect(html).toContain('<hr>');
    });

    it('GFM 表格與清單', () => {
        const html = renderHarborMarkdownPreviewHtml(
            '| A | B |\n| --- | --- |\n| 1 | 2 |\n\n- 甲\n- 乙\n\n1. 壹\n2. 貳',
        );
        expect(html).toContain('<table>');
        expect(html).toContain('<th>A</th>');
        expect(html).toContain('<td>1</td>');
        expect(html).toContain('<ul>');
        expect(html).toContain('<ol>');
    });

    it('圍欄程式碼轉義 HTML', () => {
        const html = renderHarborMarkdownPreviewHtml(
            '```\n<script>alert(1)</script>\n```',
        );
        expect(html).toContain('<pre><code>');
        expect(html).not.toContain('<script>');
        expect(html).toContain('&lt;script&gt;');
    });

    it('地圖區塊渲染摘要卡', () => {
        const html = renderHarborMarkdownPreviewHtml(
            '[map zoom=16]\n某地點\n[/map]',
        );
        expect(html).toContain('<blockquote>');
        expect(html).toContain('地圖（縮放 16）：地點清單');
        expect(html).toContain('某地點');
    });

    it('upload:// 圖片經 imageUrlMap 解析，缺圖用佔位', () => {
        const resolved = renderHarborMarkdownPreviewHtml(
            '![校巴](upload://abc.jpeg)',
            {'upload://abc.jpeg': 'https://example.com/abc.jpeg'},
        );
        expect(resolved).toContain(
            '<img src="https://example.com/abc.jpeg"',
        );
        const placeholder = renderHarborMarkdownPreviewHtml(
            '![校巴](upload://abc.jpeg)',
            {},
        );
        expect(placeholder).not.toContain('<img');
        expect(placeholder).toContain('[圖片：校巴]');
    });

    it('XSS 安全：原始 HTML 被轉義，危險連結被過濾', () => {
        const evilScheme = `java${'script:'}alert(1)`;
        const html = renderHarborMarkdownPreviewHtml(
            `<img src=x onerror=alert(1)>\n\n[點我](${evilScheme})`,
        );
        expect(html).not.toContain('<img src=x');
        expect(html).not.toContain('alert(1)</a>');
        expect(html).toContain('&lt;img');
    });
});
