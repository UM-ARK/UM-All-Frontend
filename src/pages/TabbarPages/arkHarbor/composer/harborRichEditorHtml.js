// harbor 離線 WYSIWYG 編輯引擎：Markdown ⇆ 可編輯 HTML。
// 圍欄程式碼／地圖／數學／註腳／未上傳圖片以不透明 atom 卡無損保存。
// 注意：WebView 內所有顏色一律經 themeColors 動態傳入，本檔不得出現硬編碼色值。

import { IMAGE_DRAG_SCRIPT } from './harborEditorImageDrag';

const escapeWysiwygHtml = value =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const sanitizeWysiwygUrl = url => {
    const trimmed = String(url || '').trim();
    if (!trimmed) {
        return null;
    }
    if (/^(https?:\/\/|\/[^/]|#[^ ]*)/i.test(trimmed)) {
        return trimmed;
    }
    return null;
};

const sanitizeWysiwygCssValue = value => {
    if (typeof value !== 'string') {
        return '';
    }
    return value.replace(/[^a-zA-Z0-9\s,._()#%/-]/g, '').trim().slice(0, 48);
};

const WYSIWYG_FENCE_PATTERN = /^\s*(```|~~~)/;
const WYSIWYG_MAP_OPEN_PATTERN = /\[map\s+zoom=([^\]]*)\]/i;
const WYSIWYG_MAP_CLOSE_PATTERN = /\[\/map\]/i;
const WYSIWYG_SINGLE_UPLOAD_IMAGE_PATTERN =
    /^!\[([^\]]*)\]\(((?:upload|ark-local):\/\/[^)\s]+)(?:\s+"[^"]*")?\)$/i;

const isWysiwygTableDelimiterLine = line =>
    /^\|?[\s:|-]+\|?[\s:|-]*$/.test(line) && line.includes('-');

const splitWysiwygTableRow = line =>
    String(line || '')
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map(cell => cell.trim());

const lookupWysiwygPreviewUrl = (imageUrlMap, rawUrl) => {
    if (!imageUrlMap || typeof imageUrlMap !== 'object') {
        return null;
    }
    return imageUrlMap[rawUrl] || imageUrlMap[String(rawUrl).trim()] || null;
};

const renderWysiwygInline = (text, imageUrlMap) => {
    const source = String(text ?? '');
    const codeSpans = [];
    const codeProtected = source.replace(/`([^`\n]+)`/g, (match, code) => {
        codeSpans.push(`<code>${escapeWysiwygHtml(code)}</code>`);
        return `@@ARKWYSIWYGCODE${codeSpans.length - 1}@@`;
    });
    const imageCards = [];
    const imageProtected = codeProtected.replace(
        /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
        (match, alt, url) => {
            const rawUrl = String(url || '').trim();
            if (/^(?:upload|ark-local):\/\//i.test(rawUrl)) {
                const resolved = lookupWysiwygPreviewUrl(imageUrlMap, rawUrl);
                const safeUrl = resolved?.startsWith('data:image/jpeg;base64,')
                    ? resolved
                    : sanitizeWysiwygUrl(resolved);
                if (!safeUrl && rawUrl.startsWith('ark-local://')) {
                    imageCards.push(`<img alt="${escapeWysiwygHtml(alt)}" data-short-url="${escapeWysiwygHtml(rawUrl)}">`);
                } else if (safeUrl) {
                    imageCards.push(
                        `<img src="${escapeWysiwygHtml(safeUrl)}" alt="${escapeWysiwygHtml(alt)}" data-short-url="${escapeWysiwygHtml(rawUrl)}">`,
                    );
                } else {
                    imageCards.push(
                        `<div class="ark-atom ark-atom-image" contenteditable="false" data-ark-raw="${encodeURIComponent(match)}">🖼️ ${escapeWysiwygHtml(alt) || '圖片'}</div>`,
                    );
                }
            } else {
                const safeUrl = sanitizeWysiwygUrl(rawUrl);
                if (!safeUrl) {
                    imageCards.push(escapeWysiwygHtml(alt || ''));
                } else {
                    imageCards.push(
                        `<img src="${escapeWysiwygHtml(safeUrl)}" alt="${escapeWysiwygHtml(alt)}">`,
                    );
                }
            }
            return `@@ARKWYSIWYGIMG${imageCards.length - 1}@@`;
        },
    );
    let html = escapeWysiwygHtml(imageProtected);
    html = html.replace(
        /@@ARKWYSIWYGIMG(\d+)@@/g,
        (match, index) => imageCards[Number(index)] ?? match,
    );
    html = html.replace(
        /\[([^\]]+)\]\(([^)\s]+)\)/g,
        (match, label, url) => {
            const safeUrl = sanitizeWysiwygUrl(
                String(url || '').replace(/&amp;/g, '&'),
            );
            if (!safeUrl) {
                return label;
            }
            return `<a href="${escapeWysiwygHtml(safeUrl)}">${label}</a>`;
        },
    );
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    html = html.replace(
        /@@ARKWYSIWYGCODE(\d+)@@/g,
        (match, index) => codeSpans[Number(index)] ?? match,
    );
    return html;
};

let wysiwygMapSeq = 0;

const buildWysiwygMapFallback = rawBlock => {
    const block = String(rawBlock || '');
    const zoomMatch = block.match(/zoom\s*=\s*([^\]\s]+)/i);
    const zoom = zoomMatch ? zoomMatch[1].trim() : '?';
    const labels = block
        .replace(/\[map[^\]]*\]/i, '')
        .replace(/\[\/map\]/i, '')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean);
    const suffix = labels.length > 0 ? ` · ${labels.join(' / ')}` : '';
    return `📍 地圖 (zoom ${escapeWysiwygHtml(zoom)})${escapeWysiwygHtml(suffix)}`;
};

const buildWysiwygMapAtom = rawBlock => {
    const block = String(rawBlock || '');
    wysiwygMapSeq += 1;
    const mapId = `map-${wysiwygMapSeq}`;
    return `<div class="ark-atom ark-atom-map" contenteditable="false" data-ark-raw="${encodeURIComponent(block)}" data-map-id="${mapId}"><div class="ark-map-preview"></div><button type="button" class="ark-map-edit-btn">編輯地圖</button><div class="ark-map-fallback">${buildWysiwygMapFallback(block)}</div></div>`;
};

const buildWysiwygCodeAtom = rawBlock => {
    const block = String(rawBlock || '');
    const lines = block.split('\n');
    const opener = lines[0] || '';
    const language = opener.replace(/^\s*(```|~~~)\s*/, '').trim() || 'code';
    const body = lines.slice(1);
    if (body.length > 0 && /^\s*(```|~~~)\s*$/.test(body[body.length - 1])) {
        body.pop();
    }
    const preview = body[0] || '';
    const extra = body.length > 1 ? `（等 ${body.length} 行）` : '';
    const summary = preview ? ` · ${preview}` : '';
    return `<div class="ark-atom ark-atom-code" contenteditable="false" data-ark-raw="${encodeURIComponent(block)}">💻 ${escapeWysiwygHtml(language)}${escapeWysiwygHtml(summary)}${escapeWysiwygHtml(extra)}</div>`;
};

const buildWysiwygGenericAtom = (rawBlock, icon) => {
    const block = String(rawBlock || '');
    const summary = block.replace(/\s+/g, ' ').trim().slice(0, 80);
    return `<div class="ark-atom" contenteditable="false" data-ark-raw="${encodeURIComponent(block)}">${icon} ${escapeWysiwygHtml(summary)}</div>`;
};

const renderWysiwygTable = (headerCells, bodyRows, imageUrlMap) => {
    const headerHtml = headerCells
        .map(cell => `<th>${renderWysiwygInline(cell, imageUrlMap)}</th>`)
        .join('');
    const bodyHtml = bodyRows
        .map(
            row =>
                `<tr>${row
                    .map(cell => `<td>${renderWysiwygInline(cell, imageUrlMap)}</td>`)
                    .join('')}</tr>`,
        )
        .join('');
    return `<table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`;
};

export function markdownToWysiwygHtml(raw, imageUrlMap = {}) {
    wysiwygMapSeq = 0;
    const text = typeof raw === 'string' ? raw : '';
    if (!text.trim()) {
        return '';
    }
    const map = imageUrlMap && typeof imageUrlMap === 'object' ? imageUrlMap : {};
    const lines = text.split('\n');
    const htmlParts = [];
    let index = 0;
    let paragraphLines = [];

    const flushParagraph = () => {
        if (paragraphLines.length === 0) {
            return;
        }
        htmlParts.push(
            `<p>${paragraphLines
                .map(line => renderWysiwygInline(line, map))
                .join('<br>')}</p>`,
        );
        paragraphLines = [];
    };

    const flushList = (items, ordered) => {
        if (items.length === 0) {
            return;
        }
        const tag = ordered ? 'ol' : 'ul';
        htmlParts.push(
            `<${tag}>${items
                .map(item => `<li>${renderWysiwygInline(item, map)}</li>`)
                .join('')}</${tag}>`,
        );
    };

    while (index < lines.length) {
        const line = lines[index];
        const trimmed = line.trim();

        if (!trimmed) {
            flushParagraph();
            index += 1;
            continue;
        }

        if (WYSIWYG_FENCE_PATTERN.test(line)) {
            flushParagraph();
            const start = index;
            index += 1;
            while (index < lines.length && !WYSIWYG_FENCE_PATTERN.test(lines[index])) {
                index += 1;
            }
            const end = index < lines.length ? index + 1 : index;
            htmlParts.push(buildWysiwygCodeAtom(lines.slice(start, end).join('\n')));
            index = end;
            continue;
        }

        if (WYSIWYG_MAP_OPEN_PATTERN.test(line)) {
            flushParagraph();
            const start = index;
            index += 1;
            while (index < lines.length && !WYSIWYG_MAP_CLOSE_PATTERN.test(lines[index])) {
                index += 1;
            }
            const end = index < lines.length ? index + 1 : index;
            htmlParts.push(buildWysiwygMapAtom(lines.slice(start, end).join('\n')));
            index = end;
            continue;
        }

        if (trimmed.startsWith('$$')) {
            flushParagraph();
            const inner = trimmed.length > 2 ? trimmed.slice(2) : '';
            if (inner.includes('$$')) {
                htmlParts.push(buildWysiwygGenericAtom(line, '🧮'));
                index += 1;
                continue;
            }
            const start = index;
            index += 1;
            while (index < lines.length && !lines[index].includes('$$')) {
                index += 1;
            }
            const end = index < lines.length ? index + 1 : index;
            htmlParts.push(
                buildWysiwygGenericAtom(lines.slice(start, end).join('\n'), '🧮'),
            );
            index = end;
            continue;
        }

        if (/^\[\^[^\]]+\]:/.test(trimmed)) {
            flushParagraph();
            htmlParts.push(buildWysiwygGenericAtom(line, '🔖'));
            index += 1;
            continue;
        }

        const headingMatch = trimmed.match(/^(#{1,3})\s+(.+?)\s*$/);
        if (headingMatch) {
            flushParagraph();
            const level = headingMatch[1].length;
            htmlParts.push(
                `<h${level}>${renderWysiwygInline(headingMatch[2], map)}</h${level}>`,
            );
            index += 1;
            continue;
        }

        if (/^([-*_])\1{2,}\s*$/.test(trimmed)) {
            flushParagraph();
            htmlParts.push('<hr>');
            index += 1;
            continue;
        }

        if (/^>\s?/.test(trimmed)) {
            flushParagraph();
            const quoteLines = [];
            while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
                quoteLines.push(lines[index].trim().replace(/^>\s?/, ''));
                index += 1;
            }
            htmlParts.push(
                `<blockquote><p>${quoteLines
                    .map(quoteLine => renderWysiwygInline(quoteLine, map))
                    .join('<br>')}</p></blockquote>`,
            );
            continue;
        }

        if (trimmed.includes('|')) {
            const nextLine = (lines[index + 1] || '').trim();
            if (isWysiwygTableDelimiterLine(nextLine)) {
                flushParagraph();
                const headerCells = splitWysiwygTableRow(trimmed);
                const bodyRows = [];
                index += 2;
                while (
                    index < lines.length &&
                    lines[index].trim().includes('|') &&
                    lines[index].trim()
                ) {
                    bodyRows.push(splitWysiwygTableRow(lines[index].trim()));
                    index += 1;
                }
                htmlParts.push(renderWysiwygTable(headerCells, bodyRows, map));
                continue;
            }
        }

        const unorderedMatch = trimmed.match(/^([-*+])\s+(.+)$/);
        if (unorderedMatch) {
            flushParagraph();
            const items = [];
            while (index < lines.length) {
                const itemMatch = lines[index].trim().match(/^([-*+])\s+(.+)$/);
                if (!itemMatch) {
                    break;
                }
                items.push(itemMatch[2]);
                index += 1;
            }
            flushList(items, false);
            continue;
        }

        const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
        if (orderedMatch) {
            flushParagraph();
            const items = [];
            while (index < lines.length) {
                const itemMatch = lines[index].trim().match(/^\d+[.)]\s+(.+)$/);
                if (!itemMatch) {
                    break;
                }
                items.push(itemMatch[1]);
                index += 1;
            }
            flushList(items, true);
            continue;
        }

        const singleImageMatch = trimmed.match(WYSIWYG_SINGLE_UPLOAD_IMAGE_PATTERN);
        if (singleImageMatch && paragraphLines.length === 0) {
            const rawUrl = singleImageMatch[2];
            const resolved = lookupWysiwygPreviewUrl(map, rawUrl);
            if (!rawUrl.startsWith('ark-local://') && (!resolved || (!resolved.startsWith('data:image/jpeg;base64,') && !sanitizeWysiwygUrl(resolved)))) {
                htmlParts.push(renderWysiwygInline(trimmed, map));
                index += 1;
                continue;
            }
        }

        paragraphLines.push(line.trim());
        index += 1;
    }
    flushParagraph();
    return htmlParts.join('');
}

// 純字串 HTML → Markdown 序列化器：不依賴 DOM，可在 Node／Jest 與 WebView 共用同一實作。
// WebView 內嵌版本經 buildHarborWysiwygEditorHtml 以 toString 注入，兩邊演算法完全一致。
export function serializeHtmlToMarkdown(html) {
    var source = typeof html === 'string' ? html : '';
    if (!source.trim()) {
        return '';
    }
    function decodeEntities(value) {
        return String(value == null ? '' : value)
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/&nbsp;/g, ' ')
            .replace(/&#160;/g, ' ')
            .replace(/&amp;/g, '&');
    }
    function sanitizeUrl(url) {
        var trimmed = String(url || '').trim();
        if (!trimmed) {
            return null;
        }
        if (/^(https?:\/\/|\/[^/]|#[^ ]*)/i.test(trimmed)) {
            return trimmed;
        }
        return null;
    }
    function sanitizeImageSrc(src) {
        var trimmed = String(src || '').trim();
        if (/^(https?:\/\/|file:\/\/|\/[^/])/i.test(trimmed)) {
            return trimmed;
        }
        return '';
    }
    function decodeAtomRaw(raw) {
        if (!raw) {
            return '';
        }
        try {
            return decodeURIComponent(raw);
        } catch (ignored) {
            return raw;
        }
    }
    function parseAttrs(inner) {
        var attrs = {};
        var attrPattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
        var found = attrPattern.exec(inner);
        while (found) {
            var name = String(found[1] || '').toLowerCase();
            var raw = found[2] != null ? found[2] : (found[3] != null ? found[3] : (found[4] != null ? found[4] : ''));
            if (name) {
                attrs[name] = decodeEntities(raw);
            }
            found = attrPattern.exec(inner);
        }
        return attrs;
    }
    function parseNodes(input) {
        var root = { type: 'root', tag: 'root', attrs: {}, children: [] };
        var stack = [root];
        var voids = { br: true, hr: true, img: true };
        var pattern = /<!--[\s\S]*?-->|<[^>]*>|[^<]+/g;
        var found = pattern.exec(input);
        while (found) {
            var token = found[0];
            if (token.charAt(0) === '<') {
                if (token.indexOf('<!--') !== 0) {
                    var nameFound = /^<\s*\/?\s*([a-zA-Z0-9]+)/.exec(token);
                    if (nameFound) {
                        var tagName = nameFound[1].toLowerCase();
                        if (/^<\s*\//.test(token)) {
                            var depth = stack.length - 1;
                            while (depth > 0 && stack[depth].tag !== tagName) {
                                depth -= 1;
                            }
                            if (depth > 0) {
                                stack.length = depth;
                            }
                        } else {
                            var inner = token.replace(/^<\s*[a-zA-Z0-9]+\s*/, '').replace(/\/?\s*>$/, '');
                            var node = { type: 'element', tag: tagName, attrs: parseAttrs(inner), children: [] };
                            stack[stack.length - 1].children.push(node);
                            var selfClosing = /\/\s*>$/.test(token) || voids[tagName] === true;
                            if (!selfClosing) {
                                stack.push(node);
                            }
                        }
                    }
                }
            } else {
                var host = stack[stack.length - 1];
                host.children.push({ type: 'text', text: decodeEntities(token) });
            }
            found = pattern.exec(input);
        }
        return root.children;
    }
    function inlineOf(children) {
        var out = '';
        for (var i = 0; i < children.length; i += 1) {
            out += inlineNode(children[i]);
        }
        return out;
    }
    function inlineNode(node) {
        if (!node) {
            return '';
        }
        if (node.type === 'text') {
            return node.text;
        }
        if (node.type !== 'element') {
            return '';
        }
        var tag = node.tag;
        if (tag === 'div' || tag === 'span') {
            var klass = node.attrs.class || '';
            if (klass.indexOf('ark-atom') !== -1) {
                return decodeAtomRaw(node.attrs['data-ark-raw'] || '');
            }
        }
        var inner = inlineOf(node.children);
        if (tag === 'strong' || tag === 'b') {
            return '**' + inner + '**';
        }
        if (tag === 'em' || tag === 'i') {
            return '*' + inner + '*';
        }
        if (tag === 'del' || tag === 's' || tag === 'strike') {
            return '~~' + inner + '~~';
        }
        if (tag === 'code') {
            return '`' + inner + '`';
        }
        if (tag === 'a') {
            var href = sanitizeUrl(node.attrs.href || '');
            if (!href) {
                return inner;
            }
            return '[' + inner + '](' + href + ')';
        }
        if (tag === 'img') {
            var rawShort = node.attrs['data-short-url'] || node.attrs['data-shorturl'] || '';
            var shortUrl = /^(?:upload|ark-local):\/\//i.test(String(rawShort).trim()) ? String(rawShort).trim() : '';
            var src = shortUrl || sanitizeImageSrc(node.attrs.src || '');
            var alt = node.attrs.alt || '圖片';
            return '![' + alt + '](' + src + ')';
        }
        if (tag === 'br') {
            return '\n';
        }
        return inner;
    }
    function tableToMarkdown(tableNode) {
        var rows = [];
        function walk(node) {
            if (!node) {
                return;
            }
            if (node.type === 'element' && node.tag === 'tr') {
                var cells = [];
                for (var i = 0; i < node.children.length; i += 1) {
                    var cell = node.children[i];
                    if (cell && cell.type === 'element' && (cell.tag === 'th' || cell.tag === 'td')) {
                        cells.push(inlineOf(cell.children).trim());
                    }
                }
                if (cells.length > 0) {
                    rows.push(cells);
                }
                return;
            }
            var kids = node.children || [];
            for (var j = 0; j < kids.length; j += 1) {
                walk(kids[j]);
            }
        }
        walk(tableNode);
        if (rows.length === 0) {
            return '';
        }
        var dividerCells = [];
        for (var d = 0; d < rows[0].length; d += 1) {
            dividerCells.push('---');
        }
        var lines = ['| ' + rows[0].join(' | ') + ' |', '| ' + dividerCells.join(' | ') + ' |'];
        for (var r = 1; r < rows.length; r += 1) {
            var padded = rows[r].slice();
            while (padded.length < rows[0].length) {
                padded.push('');
            }
            lines.push('| ' + padded.join(' | ') + ' |');
        }
        return lines.join('\n');
    }
    function preToMarkdown(node) {
        function codeText(n) {
            var out = '';
            var kids = n.children || [];
            for (var i = 0; i < kids.length; i += 1) {
                var kid = kids[i];
                if (kid) {
                    if (kid.type === 'text') {
                        out += kid.text;
                    } else if (kid.type === 'element' && kid.tag === 'br') {
                        out += '\n';
                    } else if (kid.children) {
                        out += codeText(kid);
                    }
                }
            }
            return out;
        }
        for (var c = 0; c < node.children.length; c += 1) {
            var child = node.children[c];
            if (child && child.type === 'element' && child.tag === 'code') {
                return '```\n' + codeText(child).replace(/^\n+|\n+$/g, '') + '\n```';
            }
        }
        return '```\n' + codeText(node).replace(/^\n+|\n+$/g, '') + '\n```';
    }
    function blocksOf(nodes) {
        var blocks = [];
        for (var i = 0; i < nodes.length; i += 1) {
            collectBlock(nodes[i], blocks);
        }
        return blocks;
    }
    function collectBlock(node, blocks) {
        if (!node) {
            return;
        }
        if (node.type === 'text') {
            if (node.text.trim()) {
                blocks.push(node.text.trim());
            }
            return;
        }
        if (node.type !== 'element') {
            return;
        }
        var tag = node.tag;
        var klass = node.attrs.class || '';
        if (tag === 'div' && klass.indexOf('ark-atom') !== -1) {
            var decoded = decodeAtomRaw(node.attrs['data-ark-raw'] || '');
            if (decoded) {
                blocks.push(decoded);
            }
            return;
        }
        if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
            var marker = tag === 'h1' ? '# ' : (tag === 'h2' ? '## ' : '### ');
            var heading = inlineOf(node.children).trim();
            if (heading) {
                blocks.push(marker + heading);
            }
            return;
        }
        if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article') {
            var paragraph = inlineOf(node.children).replace(/[ \t]+\n/g, '\n').trim();
            if (paragraph) {
                blocks.push(paragraph);
            }
            return;
        }
        if (tag === 'blockquote') {
            var quotedBlocks = blocksOf(node.children);
            var quoteText = quotedBlocks.length > 0 ? quotedBlocks.join('\n') : inlineOf(node.children).trim();
            var quotedLines = quoteText.split('\n');
            var quoted = [];
            for (var q = 0; q < quotedLines.length; q += 1) {
                quoted.push('> ' + quotedLines[q].trim());
            }
            if (quoted.join('').replace(/>/g, '').trim()) {
                blocks.push(quoted.join('\n'));
            }
            return;
        }
        if (tag === 'ul' || tag === 'ol') {
            var items = [];
            for (var k = 0; k < node.children.length; k += 1) {
                var item = node.children[k];
                if (item && item.type === 'element' && item.tag === 'li') {
                    var itemBlocks = blocksOf(item.children);
                    var itemText = itemBlocks.length > 0 ? itemBlocks.join('\n') : inlineOf(item.children).trim();
                    if (itemText.trim()) {
                        var prefix = tag === 'ol' ? String(items.length + 1) + '. ' : '- ';
                        items.push(prefix + itemText.trim());
                    }
                }
            }
            if (items.length > 0) {
                blocks.push(items.join('\n'));
            }
            return;
        }
        if (tag === 'li') {
            var liText = inlineOf(node.children).trim();
            if (liText) {
                blocks.push('- ' + liText);
            }
            return;
        }
        if (tag === 'hr') {
            blocks.push('---');
            return;
        }
        if (tag === 'table') {
            var tableMd = tableToMarkdown(node);
            if (tableMd) {
                blocks.push(tableMd);
            }
            return;
        }
        if (tag === 'pre') {
            blocks.push(preToMarkdown(node));
            return;
        }
        if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot' || tag === 'tr') {
            var rowBlocks = blocksOf(node.children);
            for (var n = 0; n < rowBlocks.length; n += 1) {
                blocks.push(rowBlocks[n]);
            }
            return;
        }
        var inlineTags = { strong: 1, b: 1, em: 1, i: 1, del: 1, s: 1, strike: 1, code: 1, a: 1, img: 1, br: 1, span: 1, u: 1, ins: 1, small: 1, mark: 1, sub: 1, sup: 1, th: 1, td: 1 };
        if (inlineTags[tag] === 1) {
            var flat = inlineOf([node]).trim();
            if (flat) {
                blocks.push(flat);
            }
            return;
        }
        var nested = blocksOf(node.children);
        for (var m = 0; m < nested.length; m += 1) {
            blocks.push(nested[m]);
        }
        if (nested.length === 0) {
            var fallback = inlineOf(node.children).trim();
            if (fallback) {
                blocks.push(fallback);
            }
        }
    }
    return blocksOf(parseNodes(source)).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

const WYSIWYG_EDITOR_SCRIPT = String.raw`(function () {
    var editor = document.getElementById("editor");
    var savedRange = null;
    var isSettingContent = false;
    var changeTimer = null;
    function canPostMessage() {
        return typeof window !== "undefined" && window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function";
    }
    function postMessage(data) {
        if (!canPostMessage()) {
            return;
        }
        window.ReactNativeWebView.postMessage(JSON.stringify(data));
    }
    function saveRange() {
        var selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            return;
        }
        var range = selection.getRangeAt(0);
        if (editor.contains(range.commonAncestorContainer)) {
            savedRange = range.cloneRange();
        }
    }
    function rangeInsideEditor(range) {
        if (!range) {
            return false;
        }
        var node = range.commonAncestorContainer;
        while (node) {
            if (node === editor) {
                return true;
            }
            node = node.parentNode;
        }
        return false;
    }
    function ensureSelectionInEditor() {
        editor.focus();
        var selection = window.getSelection();
        if (!selection) {
            return false;
        }
        if (savedRange && rangeInsideEditor(savedRange)) {
            try {
                selection.removeAllRanges();
                selection.addRange(savedRange);
                return true;
            } catch (error) {
                // 舊選區失效時改用文末游標，不讓工具列按鈕靜默無效
            }
        }
        try {
            var range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
            savedRange = range.cloneRange();
            return true;
        } catch (error) {
            return false;
        }
    }
    function restoreRange() {
        editor.focus();
        var selection = window.getSelection();
        if (!selection) {
            return;
        }
        if (savedRange && rangeInsideEditor(savedRange)) {
            selection.removeAllRanges();
            try {
                selection.addRange(savedRange);
                return;
            } catch (error) {
                // 歷史選區已失效時改用文末游標
            }
        }
        try {
            var range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
            savedRange = range.cloneRange();
        } catch (error) {
            // 游標維持在編輯器內即可
        }
    }
    function escapeAttr(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }
    function sanitizeOptionUrl(url) {
        var trimmed = String(url || "").trim();
        if (/^(https?:\/\/|file:\/\/|\/[^/]|#[^ ]*)/i.test(trimmed)) {
            return trimmed;
        }
        return "";
    }
    function sanitizeImageSrc(src) {
        var trimmed = String(src || "").trim();
        if (/^(https?:\/\/|file:\/\/|\/[^/])/i.test(trimmed)) {
            return trimmed;
        }
        return "";
    }
    function currentBlockName() {
        var selection = window.getSelection();
        var node = selection && selection.anchorNode ? selection.anchorNode : null;
        if (node && node.nodeType !== 1) {
            node = node.parentNode;
        }
        while (node && node !== editor) {
            if (node.nodeType === 1 && /^(H1|H2|H3|BLOCKQUOTE|PRE|LI|CODE)$/.test(node.tagName)) {
                return node.tagName;
            }
            node = node.parentNode;
        }
        return "";
    }
    function hasAncestor(tagName) {
        var selection = window.getSelection();
        var node = selection && selection.anchorNode ? selection.anchorNode : null;
        if (node && node.nodeType !== 1) {
            node = node.parentNode;
        }
        while (node && node !== editor) {
            if (node.nodeType === 1 && node.tagName === tagName) {
                return true;
            }
            node = node.parentNode;
        }
        return false;
    }
    function findAncestor(tagName) {
        var selection = window.getSelection();
        var node = selection && selection.anchorNode ? selection.anchorNode : null;
        if (node && node.nodeType !== 1) {
            node = node.parentNode;
        }
        while (node && node !== editor) {
            if (node.nodeType === 1 && node.tagName === tagName) {
                return node;
            }
            node = node.parentNode;
        }
        return null;
    }
    function currentBlockElement() {
        var selection = window.getSelection();
        var node = selection && selection.anchorNode ? selection.anchorNode : null;
        if (node && node.nodeType !== 1) {
            node = node.parentNode;
        }
        while (node && node !== editor) {
            if (node.nodeType === 1 && /^(P|H1|H2|H3|H4|H5|H6|DIV|LI|BLOCKQUOTE|PRE)$/.test(node.tagName)) {
                return node;
            }
            node = node.parentNode;
        }
        return null;
    }
    function editorTopChild(node) {
        var cursor = node;
        while (cursor && cursor.parentNode && cursor.parentNode !== editor) {
            cursor = cursor.parentNode;
        }
        if (cursor && cursor.parentNode === editor) {
            return cursor;
        }
        return null;
    }
    function editorIsEmpty() {
        var text = editor.textContent || "";
        if (text.replace(/\s+/g, "") !== "") {
            return false;
        }
        var kids = editor.children;
        for (var i = 0; i < kids.length; i += 1) {
            var child = kids[i];
            var tag = child.tagName;
            if (/^(TABLE|UL|OL|IMG|BLOCKQUOTE|PRE|H1|H2|H3|HR)$/.test(tag)) {
                return false;
            }
            var klass = child.className ? String(child.className) : "";
            if (klass.indexOf("ark-atom") !== -1) {
                return false;
            }
            if (child.querySelector && child.querySelector("img,table,ul,ol")) {
                return false;
            }
        }
        return true;
    }
    function selectNodeContents(node) {
        try {
            var selection = window.getSelection();
            if (!selection || !node) {
                return;
            }
            var range = document.createRange();
            range.selectNodeContents(node);
            selection.removeAllRanges();
            selection.addRange(range);
            savedRange = range.cloneRange();
        } catch (error) {
            // 選取失敗時保持現有游標
        }
    }
    function collapseToStart(node) {
        try {
            var selection = window.getSelection();
            if (!selection || !node) {
                return;
            }
            var range = document.createRange();
            range.selectNodeContents(node);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            savedRange = range.cloneRange();
        } catch (error) {
            // 游標復位失敗時保持現狀
        }
    }
    function moveCaretAfter(node) {
        try {
            var selection = window.getSelection();
            if (!selection || !node || !node.parentNode) {
                return false;
            }
            var range = document.createRange();
            range.setStartAfter(node);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            savedRange = range.cloneRange();
            return true;
        } catch (error) {
            return false;
        }
    }
    function getActiveFormats() {
        var block = currentBlockName();
        var formats = { bold: false, italic: false, heading: "", quote: false, code: false, bullet: false, ordered: false };
        try {
            formats.bold = document.queryCommandState("bold");
            formats.italic = document.queryCommandState("italic");
            formats.bullet = document.queryCommandState("insertUnorderedList");
            formats.ordered = document.queryCommandState("insertOrderedList");
        } catch (error) {
            // 部分 WebView 不支援查詢指令狀態，保持預設值
        }
        if (block === "H1" || block === "H2" || block === "H3") {
            formats.heading = block.toLowerCase();
        }
        formats.quote = block === "BLOCKQUOTE" || hasAncestor("BLOCKQUOTE");
        formats.code = block === "CODE" || block === "PRE" || hasAncestor("CODE");
        return formats;
    }
    function postSelection() {
        postMessage({ type: "selection", activeFormats: getActiveFormats() });
    }
    function serializeEditor() {
        try {
            return serializeEditorDom(editor);
        } catch (error) {
            return "";
        }
    }
    function postChange() {
        if (isSettingContent) {
            return;
        }
        postMessage({ type: "change", raw: serializeEditor() });
    }
    function scheduleChange() {
        if (changeTimer) {
            clearTimeout(changeTimer);
        }
        changeTimer = setTimeout(postChange, 80);
    }
    function insertHtml(html) {
        ensureSelectionInEditor();
        if (document.queryCommandSupported && document.queryCommandSupported("insertHTML")) {
            document.execCommand("insertHTML", false, html);
            return;
        }
        var selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
            var range = selection.getRangeAt(0);
            range.deleteContents();
            var holder = document.createElement("div");
            holder.innerHTML = html;
            var fragment = document.createDocumentFragment();
            var child = holder.firstChild;
            while (child) {
                var next = child.nextSibling;
                fragment.appendChild(child);
                child = next;
            }
            range.insertNode(fragment);
        } else {
            editor.insertAdjacentHTML("beforeend", html);
        }
    }
    function toggleBlock(tag) {
        ensureSelectionInEditor();
        var upper = String(tag || "").toUpperCase();
        if (editorIsEmpty() && (upper === "H2" || upper === "H3")) {
            try {
                editor.innerHTML = "";
                var fresh = document.createElement(upper.toLowerCase());
                fresh.appendChild(document.createElement("br"));
                editor.appendChild(fresh);
                collapseToStart(fresh);
            } catch (error) {
                insertHtml("<" + upper.toLowerCase() + "><br></" + upper.toLowerCase() + ">");
            }
            return;
        }
        var current = currentBlockName();
        var value = current === upper ? "P" : upper;
        try {
            document.execCommand("formatBlock", false, value);
        } catch (error) {
            // 部分 WebView 不支援 formatBlock，改用下方 DOM 兜底
        }
        var now = currentBlockName();
        if (now !== value && !(value === "P" && now === "")) {
            try {
                var block = currentBlockElement();
                var top = block ? editorTopChild(block) : null;
                var target = top || block;
                if (target && target !== editor && target.parentNode) {
                    var replacement = document.createElement(value.toLowerCase());
                    while (target.firstChild) {
                        replacement.appendChild(target.firstChild);
                    }
                    if (!replacement.firstChild) {
                        replacement.appendChild(document.createElement("br"));
                    }
                    target.parentNode.replaceChild(replacement, target);
                    collapseToStart(replacement);
                }
            } catch (error) {
                // DOM 兜底失敗時保持 execCommand 結果
            }
        }
    }
    function toggleQuote() {
        ensureSelectionInEditor();
        var quote = findAncestor("BLOCKQUOTE");
        if (quote && quote.parentNode) {
            try {
                var parent = quote.parentNode;
                var fragment = document.createDocumentFragment();
                var first = null;
                var probe = quote.firstChild;
                var hasBlockChild = false;
                while (probe) {
                    if (probe.nodeType === 1 && /^(P|H1|H2|H3|UL|OL|PRE|TABLE|DIV)$/.test(probe.tagName)) {
                        hasBlockChild = true;
                        break;
                    }
                    probe = probe.nextSibling;
                }
                if (hasBlockChild) {
                    var kid = quote.firstChild;
                    while (kid) {
                        var nextKid = kid.nextSibling;
                        fragment.appendChild(kid);
                        if (!first) {
                            first = kid;
                        }
                        kid = nextKid;
                    }
                } else {
                    var paragraph = document.createElement("p");
                    var inner = quote.firstChild;
                    while (inner) {
                        var nextInner = inner.nextSibling;
                        paragraph.appendChild(inner);
                        inner = nextInner;
                    }
                    if (!paragraph.firstChild) {
                        paragraph.appendChild(document.createElement("br"));
                    }
                    fragment.appendChild(paragraph);
                    first = paragraph;
                }
                parent.insertBefore(fragment, quote);
                parent.removeChild(quote);
                if (first) {
                    collapseToStart(first);
                }
            } catch (error) {
                try {
                    document.execCommand("formatBlock", false, "P");
                } catch (ignored) {
                    // iOS 上 formatBlock 對 BLOCKQUOTE 常無效，已盡力拆包
                }
            }
            return;
        }
        var applied = false;
        try {
            applied = document.execCommand("formatBlock", false, "BLOCKQUOTE");
        } catch (error) {
            applied = false;
        }
        if (hasAncestor("BLOCKQUOTE")) {
            return;
        }
        try {
            var block = currentBlockElement();
            var top = block ? editorTopChild(block) : null;
            var target = top || block;
            if (target && target !== editor && target.parentNode && target.tagName !== "BLOCKQUOTE") {
                var wrapper = document.createElement("blockquote");
                var body = document.createElement("p");
                if (target.tagName === "P" || /^H[1-6]$/.test(target.tagName)) {
                    while (target.firstChild) {
                        body.appendChild(target.firstChild);
                    }
                    if (!body.firstChild) {
                        body.appendChild(document.createElement("br"));
                    }
                    wrapper.appendChild(body);
                    target.parentNode.replaceChild(wrapper, target);
                } else {
                    target.parentNode.insertBefore(wrapper, target);
                    wrapper.appendChild(target);
                }
                collapseToStart(wrapper);
            } else if (!target) {
                var freshQuote = document.createElement("blockquote");
                var freshBody = document.createElement("p");
                freshBody.appendChild(document.createElement("br"));
                freshQuote.appendChild(freshBody);
                if (editorIsEmpty()) {
                    editor.innerHTML = "";
                    editor.appendChild(freshQuote);
                } else {
                    insertHtml("<blockquote><p><br></p></blockquote>");
                    var quotes = editor.getElementsByTagName("blockquote");
                    var last = quotes[quotes.length - 1];
                    if (last) {
                        freshBody = last.getElementsByTagName("p")[0] || last;
                    } else {
                        editor.appendChild(freshQuote);
                    }
                }
                collapseToStart(freshBody);
            }
        } catch (error) {
            // DOM 兜底失敗時保持 execCommand 結果
        }
    }
    function toggleList(ordered) {
        ensureSelectionInEditor();
        var cmd = ordered ? "insertOrderedList" : "insertUnorderedList";
        try {
            document.execCommand(cmd, false, null);
        } catch (error) {
            // 部分 WebView 不支援清單指令，改用下方 DOM 兜底
        }
        if (hasAncestor("UL") || hasAncestor("OL") || hasAncestor("LI")) {
            return;
        }
        try {
            var block = currentBlockElement();
            var top = block ? editorTopChild(block) : null;
            var target = top || block;
            if (target && target !== editor && /^(UL|OL)$/.test(target.tagName)) {
                return;
            }
            var list = document.createElement(ordered ? "ol" : "ul");
            var item = document.createElement("li");
            if (target && target !== editor && target.parentNode) {
                var text = target.textContent || "";
                if (text.replace(/\s+/g, "") !== "") {
                    item.textContent = text.replace(/^\s+|\s+$/g, "");
                } else {
                    item.appendChild(document.createElement("br"));
                }
                list.appendChild(item);
                target.parentNode.replaceChild(list, target);
            } else {
                item.appendChild(document.createElement("br"));
                list.appendChild(item);
                if (editorIsEmpty()) {
                    editor.innerHTML = "";
                    editor.appendChild(list);
                } else {
                    var selection = window.getSelection();
                    if (selection && selection.rangeCount > 0) {
                        var range = selection.getRangeAt(0);
                        range.deleteContents();
                        range.insertNode(list);
                    } else {
                        editor.appendChild(list);
                    }
                }
            }
            collapseToStart(item);
        } catch (error) {
            // DOM 兜底失敗時保持 execCommand 結果
        }
    }
    function wrapSelectionCode() {
        ensureSelectionInEditor();
        var selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
            try {
                var range = selection.getRangeAt(0);
                var code = document.createElement("code");
                code.textContent = range.toString() || "程式碼";
                range.deleteContents();
                range.insertNode(code);
                range.setStartAfter(code);
                range.collapse(true);
                selection.removeAllRanges();
                selection.addRange(range);
                return;
            } catch (error) {
                // 包裹失敗時改用插入佔位寫法
            }
        }
        insertHtml("<code>程式碼</code>&nbsp;");
    }
    function defaultMapRaw() {
        return "[map zoom=16]\n22.1268, 113.5458 | 澳大地點\n[/map]";
    }
    function mapSummary(raw) {
        var zoomFound = /zoom\s*=\s*([^\]\s]+)/i.exec(raw);
        var zoom = zoomFound ? zoomFound[1] : "16";
        var inner = String(raw || "").replace(/\[map[^\]]*\]/i, "").replace(/\[\/map\]/i, "").split("\n");
        var labels = [];
        for (var i = 0; i < inner.length; i += 1) {
            var label = inner[i].trim();
            if (label) {
                labels.push(label);
            }
        }
        var suffix = labels.length > 0 ? " · " + labels.join(" / ") : "";
        return "📍 地圖 (zoom " + zoom + ")" + suffix;
    }
    var liveMaps = {};
    var mapLibreLoader = null;
    var campusBuildings = null;
    var planetTiles = null;
    var insertedMapSeq = 0;
    function nextMapId() {
        insertedMapSeq += 1;
        return "map-live-" + insertedMapSeq;
    }
    function canLoadMaps() {
        var origin = "";
        try {
            origin = String((window.location && window.location.origin) || "");
        } catch (error) {
            origin = "";
        }
        return origin.indexOf("http://") === 0 || origin.indexOf("https://") === 0;
    }
    function hx(code) {
        return "#" + String(code || "");
    }
    function decodeCardRaw(card) {
        var encoded = card && card.getAttribute ? (card.getAttribute("data-ark-raw") || "") : "";
        try {
            return decodeURIComponent(encoded);
        } catch (error) {
            return encoded;
        }
    }
    function parseMapRaw(raw) {
        var zoomFound = /zoom\s*=\s*([^\]\s]+)/i.exec(raw);
        var zoom = zoomFound ? Number(zoomFound[1]) : 16;
        if (!isFinite(zoom) || zoom < 1) {
            zoom = 16;
        }
        var inner = String(raw || "").replace(/\[map[^\]]*\]/i, "").replace(/\[\/map\]/i, "");
        var lines = inner.split("\n");
        var points = [];
        for (var i = 0; i < lines.length; i += 1) {
            var line = lines[i].trim();
            if (!line) {
                continue;
            }
            var found = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*\|\s*(.*))?$/.exec(line);
            if (!found) {
                continue;
            }
            var lat = Number(found[1]);
            var lng = Number(found[2]);
            if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) {
                continue;
            }
            points.push({ lat: lat, lng: lng, label: found[3] ? String(found[3]).trim() : "" });
        }
        return { zoom: zoom, points: points };
    }
    function destroyMap(mapId) {
        var rec = liveMaps[mapId];
        if (!rec) {
            return;
        }
        rec.cancelled = true;
        if (rec.map) {
            try {
                rec.map.remove();
            } catch (error) {
                // WebGL context 釋放失敗時仍清掉引用
            }
        }
        delete liveMaps[mapId];
    }
    function destroyAllMaps() {
        var ids = Object.keys(liveMaps);
        for (var i = 0; i < ids.length; i += 1) {
            destroyMap(ids[i]);
        }
    }
    function loadHeadAsset(tag, href) {
        return new Promise(function (resolve, reject) {
            var el = document.createElement(tag);
            el.onload = function () {
                resolve();
            };
            el.onerror = function () {
                if (el.parentNode) {
                    el.parentNode.removeChild(el);
                }
                reject(new Error("load fail"));
            };
            if (tag === "link") {
                el.rel = "stylesheet";
                el.href = href;
            } else {
                el.src = href;
            }
            document.head.appendChild(el);
        });
    }
    function loadMapLibre() {
        if (mapLibreLoader) {
            return mapLibreLoader;
        }
        mapLibreLoader = Promise.all([
            loadHeadAsset("link", "/ark-maps/5.6.2/maplibre-gl.css"),
            loadHeadAsset("script", "/ark-maps/5.6.2/maplibre-gl-csp.js")
        ]).then(function () {
            var lib = window.maplibregl;
            if (!lib) {
                throw new Error("missing maplibre");
            }
            lib.setWorkerUrl(new URL("/ark-maps/5.6.2/maplibre-gl-csp-worker.js", window.location.origin).href);
            return lib;
        }).catch(function (error) {
            mapLibreLoader = null;
            throw error;
        });
        return mapLibreLoader;
    }
    function loadCampusBuildings() {
        if (campusBuildings) {
            return Promise.resolve(campusBuildings);
        }
        return fetch("/ark-maps/buildings.json").then(function (response) {
            if (!response.ok) {
                throw new Error("Campus labels unavailable");
            }
            return response.json();
        }).then(function (json) {
            var features = [];
            var keys = Object.keys(json || {});
            for (var i = 0; i < keys.length; i += 1) {
                var code = keys[i];
                var row = json[code] || [];
                features.push({
                    type: "Feature",
                    properties: { code: code, name: row[0] },
                    geometry: { type: "Point", coordinates: [row[1], row[2]] }
                });
            }
            campusBuildings = { type: "FeatureCollection", features: features };
            return campusBuildings;
        });
    }
    function loadPlanetTiles() {
        if (planetTiles) {
            return Promise.resolve(planetTiles);
        }
        return fetch("https://tiles.openfreemap.org/planet").then(function (response) {
            if (!response.ok) {
                throw new Error("Vector tiles unavailable");
            }
            return response.json();
        }).then(function (data) {
            planetTiles = {
                type: "vector",
                tiles: data.tiles,
                maxzoom: data.maxzoom,
                attribution: "OpenFreeMap"
            };
            return planetTiles;
        });
    }
    function campusStyle(positions, campus, source, narrow) {
        var dark = false;
        try {
            var meta = document.querySelector("meta[name=\"color-scheme\"]");
            dark = meta ? String(meta.getAttribute("content") || "") === "dark" : false;
        } catch (error) {
            dark = false;
        }
        function color(day, night) {
            return dark ? night : day;
        }
        function layer(id, sourceLayer, type, paint, filter) {
            var item = { id: id, source: "planet", "source-layer": sourceLayer, type: type, paint: paint };
            if (filter) {
                item.filter = filter;
            }
            return item;
        }
        function width(a, b) {
            return ["interpolate", ["exponential", 2], ["zoom"], 13, a, 18, b];
        }
        var path = ["in", "class", "path", "track", "pedestrian", "footway", "steps", "cycleway"];
        var pinned = [];
        var feats = campus && campus.features ? campus.features : [];
        for (var p = 0; p < feats.length; p += 1) {
            var feat = feats[p];
            var xy = feat.geometry && feat.geometry.coordinates ? feat.geometry.coordinates : [];
            var x = xy[0];
            var y = xy[1];
            for (var q = 0; q < positions.length; q += 1) {
                if (Math.abs(positions[q][0] - x) < 0.00001 && Math.abs(positions[q][1] - y) < 0.00001) {
                    pinned.push(feat.properties.code);
                    break;
                }
            }
        }
        var nameZoom = narrow && positions.length > 2 ? 17.5 : 16;
        return {
            version: 8,
            glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
            sources: {
                planet: source,
                campus: { type: "geojson", data: campus }
            },
            layers: [
                { id: "land", type: "background", paint: { "background-color": color(hx("f6f4ec"), hx("202a32")) } },
                layer("green", "landcover", "fill", { "fill-color": color(hx("cce7c6"), hx("28473c")) }),
                layer("gardens", "landuse", "fill", { "fill-color": color(hx("d4edca"), hx("294a40")) }, ["in", "class", "grass", "park", "garden", "recreation_ground", "forest"]),
                layer("park", "park", "fill", { "fill-color": color(hx("c5e7bd"), hx("23443a")) }),
                layer("water", "water", "fill", { "fill-color": color(hx("a5d9f4"), hx("204e68")) }),
                layer("outline", "transportation", "line", { "line-color": color(hx("d5d5cc"), hx("26333f")), "line-width": width(1.5, 24) }, ["!in", "class", "path", "track", "pedestrian", "footway", "steps", "cycleway"]),
                layer("roads", "transportation", "line", { "line-color": color(hx("ffffff"), hx("455463")), "line-width": width(0.8, 21) }, ["!in", "class", "path", "track", "pedestrian", "footway", "steps", "cycleway"]),
                layer("paths", "transportation", "line", { "line-color": color(hx("dec39d"), hx("786c5e")), "line-width": width(0.4, 4), "line-dasharray": [2, 1] }, path),
                layer("buildings", "building", "fill", { "fill-color": color(hx("d7dfea"), hx("425569")), "fill-outline-color": color(hx("acbacb"), hx("64788b")) }),
                {
                    id: "building-names",
                    type: "symbol",
                    source: "campus",
                    minzoom: 14,
                    layout: {
                        "text-field": ["step", ["zoom"], ["get", "code"], nameZoom, ["concat", ["get", "code"], "\n", ["get", "name"]]],
                        "text-font": ["Noto Sans Regular"],
                        "text-size": ["interpolate", ["linear"], ["zoom"], 14, 11, 18, 15],
                        "text-max-width": 10,
                        "text-line-height": 1.35,
                        "text-anchor": ["case", ["in", ["get", "code"], ["literal", pinned]], "top", "center"],
                        "text-offset": ["case", ["in", ["get", "code"], ["literal", pinned]], ["literal", [0, 0.4]], ["literal", [0, 0]]]
                    },
                    paint: {
                        "text-color": color(hx("253e60"), hx("f3f8ff")),
                        "text-halo-color": color(hx("f8fafc"), hx("233344")),
                        "text-halo-width": 1.6
                    }
                }
            ]
        };
    }
    function showMapFallback(card) {
        var preview = card.querySelector(".ark-map-preview");
        var fallback = card.querySelector(".ark-map-fallback");
        if (preview) {
            preview.className = "ark-map-preview";
        }
        if (fallback) {
            fallback.style.display = "";
        }
    }
    function hideMapFallback(card) {
        var preview = card.querySelector(".ark-map-preview");
        var fallback = card.querySelector(".ark-map-fallback");
        if (preview) {
            preview.className = "ark-map-preview is-ready";
        }
        if (fallback) {
            fallback.style.display = "none";
        }
    }
    function ensureMapCardDom(card, raw, mapId) {
        var id = mapId || card.getAttribute("data-map-id") || nextMapId();
        card.setAttribute("data-map-id", id);
        card.setAttribute("data-ark-raw", encodeURIComponent(raw));
        card.setAttribute("contenteditable", "false");
        if (String(card.className || "").indexOf("ark-atom-map") === -1) {
            card.className = "ark-atom ark-atom-map";
        }
        var preview = card.querySelector(".ark-map-preview");
        if (!preview) {
            preview = document.createElement("div");
            preview.className = "ark-map-preview";
            card.insertBefore(preview, card.firstChild);
        }
        var btn = card.querySelector(".ark-map-edit-btn");
        if (!btn) {
            btn = document.createElement("button");
            btn.type = "button";
            btn.className = "ark-map-edit-btn";
            btn.textContent = "編輯地圖";
            card.appendChild(btn);
        }
        var fallback = card.querySelector(".ark-map-fallback");
        if (!fallback) {
            fallback = document.createElement("div");
            fallback.className = "ark-map-fallback";
            card.appendChild(fallback);
        }
        fallback.textContent = mapSummary(raw);
        return id;
    }
    function mountMapPreview(card) {
        if (!card || !editor.contains(card)) {
            return;
        }
        var mapId = card.getAttribute("data-map-id") || nextMapId();
        card.setAttribute("data-map-id", mapId);
        destroyMap(mapId);
        showMapFallback(card);
        var parsed = parseMapRaw(decodeCardRaw(card));
        if (!parsed.points.length || !canLoadMaps()) {
            return;
        }
        var rec = { cancelled: false, map: null };
        liveMaps[mapId] = rec;
        var preview = card.querySelector(".ark-map-preview");
        if (!preview) {
            return;
        }
        preview.innerHTML = "";
        Promise.all([loadMapLibre(), loadCampusBuildings(), loadPlanetTiles()]).then(function (loaded) {
            if (rec.cancelled || !editor.contains(card)) {
                return;
            }
            var lib = loaded[0];
            var campus = loaded[1];
            var source = loaded[2];
            if (typeof lib.supported === "function" && !lib.supported()) {
                showMapFallback(card);
                return;
            }
            var positions = [];
            for (var i = 0; i < parsed.points.length; i += 1) {
                positions.push([parsed.points[i].lng, parsed.points[i].lat]);
            }
            var style = campusStyle(positions, campus, source, preview.clientWidth < 420);
            var zoom = Math.max(0, parsed.zoom - 1);
            var map = new lib.Map({
                container: preview,
                style: style,
                center: positions[0],
                zoom: zoom,
                maxZoom: 20,
                minPitch: 0,
                maxPitch: 0,
                pitch: 0,
                bearing: 0,
                dragRotate: false,
                pitchWithRotate: false,
                touchPitch: false,
                scrollZoom: false,
                dragPan: false,
                attributionControl: false
            });
            rec.map = map;
            map.addControl(new lib.AttributionControl({ compact: false }));
            if (map.touchZoomRotate && map.touchZoomRotate.disableRotation) {
                map.touchZoomRotate.disableRotation();
            }
            if (map.keyboard && map.keyboard.disableRotation) {
                map.keyboard.disableRotation();
            }
            map.addControl(new lib.NavigationControl({ showCompass: false, visualizePitch: false }), "top-left");
            var bounds = new lib.LngLatBounds();
            for (var b = 0; b < parsed.points.length; b += 1) {
                bounds.extend([parsed.points[b].lng, parsed.points[b].lat]);
            }
            var ready = false;
            map.once("load", function () {
                ready = true;
                if (!rec.cancelled) {
                    hideMapFallback(card);
                    try {
                        map.resize();
                        // 預覽顯示後才有實際尺寸，按可見範圍容納所有圖釘。
                        if (positions.length > 1) {
                            map.fitBounds(bounds, {
                                padding: { top: 40, bottom: 40, left: 44, right: 44 },
                                maxZoom: zoom,
                                animate: false
                            });
                        }
                    } catch (error) {
                        // resize 失敗時仍保留已掛載地圖
                    }
                }
            });
            map.on("error", function () {
                if (!ready) {
                    destroyMap(mapId);
                    showMapFallback(card);
                }
            });
            for (var m = 0; m < parsed.points.length; m += 1) {
                var point = parsed.points[m];
                var pin = document.createElement("div");
                pin.className = "ark-map-pin";
                pin.title = point.label || (point.lat + ", " + point.lng);
                new lib.Marker({ element: pin, anchor: "bottom", offset: [0, 4] })
                    .setLngLat([point.lng, point.lat])
                    .addTo(map);
            }
            if (rec.cancelled) {
                try {
                    map.remove();
                } catch (error) {
                    // 已取消時盡力釋放
                }
                rec.map = null;
            }
        }).catch(function () {
            if (!rec.cancelled) {
                showMapFallback(card);
            }
        });
    }
    function mountAllMapPreviews() {
        var cards = editor.querySelectorAll(".ark-atom-map");
        for (var i = 0; i < cards.length; i += 1) {
            mountMapPreview(cards[i]);
        }
    }
    function postEditMap(card) {
        if (!card) {
            return;
        }
        postMessage({
            type: "editMap",
            mapId: card.getAttribute("data-map-id") || "",
            raw: decodeCardRaw(card)
        });
    }
    function updateMapCard(mapId, nextRaw) {
        var raw = typeof nextRaw === "string" ? nextRaw : "";
        var id = String(mapId || "");
        var card = id ? editor.querySelector(".ark-atom-map[data-map-id=\"" + id + "\"]") : null;
        if (!card || !raw) {
            return;
        }
        ensureMapCardDom(card, raw, id);
        mountMapPreview(card);
        postChange();
    }
    function applyLink(url) {
        ensureSelectionInEditor();
        var safeUrl = sanitizeOptionUrl(url) || "https://";
        var selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
            var linked = false;
            try {
                linked = document.execCommand("createLink", false, safeUrl);
            } catch (error) {
                linked = false;
            }
            if (linked && hasAncestor("A")) {
                return;
            }
            if (linked) {
                return;
            }
            try {
                var range = selection.getRangeAt(0);
                var anchor = document.createElement("a");
                anchor.setAttribute("href", safeUrl);
                anchor.textContent = range.toString() || "連結文字";
                range.deleteContents();
                range.insertNode(anchor);
                selectNodeContents(anchor);
                return;
            } catch (error) {
                // 包裹失敗時改用佔位連結寫法
            }
        }
        insertHtml("<a href=\"" + escapeAttr(safeUrl) + "\">連結文字</a>&nbsp;");
        try {
            var anchors = editor.getElementsByTagName("a");
            var last = anchors[anchors.length - 1];
            if (last) {
                selectNodeContents(last);
            }
        } catch (error) {
            // 佔位連結已插入，選取失敗不影響輸入
        }
    }
    function endsWithMedia(block, insertedImage) {
        if (!block || block.nodeType !== 1) {
            return false;
        }
        if (block.matches("table, img, .ark-atom-map, .ark-atom-image")) {
            return !insertedImage || block === insertedImage;
        }
        var end = block.lastChild;
        while (end && (end.nodeName === "BR" || (end.nodeType === 3 && !end.textContent.trim()))) {
            end = end.previousSibling;
        }
        return !!end && end.nodeType === 1 && (!insertedImage || end === insertedImage) && end.matches("img, .ark-atom-image");
    }
    function paragraphAfter(block) {
        var next = block.nextSibling;
        if (next && next.nodeName === "P" && !next.textContent && !next.querySelector("img, .ark-atom")) {
            return next;
        }
        var paragraph = document.createElement("p");
        paragraph.appendChild(document.createElement("br"));
        editor.insertBefore(paragraph, next);
        return paragraph;
    }
    function focusPlainParagraphAfter(block) {
        var line = paragraphAfter(block);
        editor.focus();
        collapseToStart(line);
        line.scrollIntoView({ block: "nearest" });
        postSelection();
    }
    function ensureMediaTail() {
        var last = editor.lastChild;
        if (endsWithMedia(last)) {
            paragraphAfter(last);
        }
    }
    function insertTable() {
        ensureSelectionInEditor();
        var selection = window.getSelection();
        var anchorNode = selection && selection.anchorNode ? selection.anchorNode : null;
        var holder = anchorNode && anchorNode.nodeType === 1 ? anchorNode : (anchorNode ? anchorNode.parentNode : null);
        var top = holder ? editorTopChild(holder) : null;
        if (top) {
            moveCaretAfter(top);
        }
        var html = "<table><thead><tr><th>欄位一</th><th>欄位二</th></tr></thead><tbody><tr><td>內容</td><td>內容</td></tr></tbody></table><p><br></p>";
        var table = null;
        try {
            var sel = window.getSelection();
            var range = sel.getRangeAt(0);
            var box = document.createElement("div");
            box.innerHTML = html;
            var tableNode = box.firstChild;
            var tailNode = tableNode ? tableNode.nextSibling : null;
            range.deleteContents();
            if (tailNode) {
                range.insertNode(tailNode);
            }
            if (tableNode) {
                range.insertNode(tableNode);
            }
            table = tableNode;
        } catch (error) {
            table = null;
        }
        if (!table || !editor.contains(table)) {
            try {
                editor.insertAdjacentHTML("beforeend", html);
                var tables = editor.getElementsByTagName("table");
                table = tables[tables.length - 1] || null;
            } catch (error) {
                table = null;
            }
        }
        if (table) {
            var heads = table.getElementsByTagName("th");
            if (heads[0]) {
                selectNodeContents(heads[0]);
            }
        }
    }
    function insertMapCard(raw) {
        ensureSelectionInEditor();
        var selection = window.getSelection();
        var anchorNode = selection && selection.anchorNode ? selection.anchorNode : null;
        var holder = anchorNode && anchorNode.nodeType === 1 ? anchorNode : (anchorNode ? anchorNode.parentNode : null);
        var top = holder ? editorTopChild(holder) : null;
        if (top) {
            moveCaretAfter(top);
        }
        var mapId = nextMapId();
        var card = "<div class=\"ark-atom ark-atom-map\" contenteditable=\"false\" data-ark-raw=\"" + encodeURIComponent(raw) + "\" data-map-id=\"" + mapId + "\"><div class=\"ark-map-preview\"></div><button type=\"button\" class=\"ark-map-edit-btn\">編輯地圖</button><div class=\"ark-map-fallback\">" + escapeAttr(mapSummary(raw)) + "</div></div><p><br></p>";
        var tail = null;
        try {
            var sel = window.getSelection();
            var range = sel.getRangeAt(0);
            var box = document.createElement("div");
            box.innerHTML = card;
            var cardNode = box.firstChild;
            var tailNode = cardNode ? cardNode.nextSibling : null;
            range.deleteContents();
            if (tailNode) {
                range.insertNode(tailNode);
            }
            if (cardNode) {
                range.insertNode(cardNode);
            }
            tail = tailNode;
        } catch (error) {
            tail = null;
        }
        if (!tail || !editor.contains(tail)) {
            try {
                editor.insertAdjacentHTML("beforeend", card);
                var paras = editor.getElementsByTagName("p");
                tail = paras[paras.length - 1] || null;
            } catch (error) {
                tail = null;
            }
        }
        if (tail) {
            collapseToStart(tail);
        }
        var inserted = editor.querySelector(".ark-atom-map[data-map-id=\"" + mapId + "\"]");
        if (inserted) {
            mountMapPreview(inserted);
        }
    }
    function applyCommand(cmd, payload) {
        var options = payload && typeof payload === "object" ? payload : {};
        ensureSelectionInEditor();
        if (cmd === "bold") {
            document.execCommand("bold", false, null);
        } else if (cmd === "italic") {
            document.execCommand("italic", false, null);
        } else if (cmd === "h2") {
            toggleBlock("H2");
        } else if (cmd === "h3") {
            toggleBlock("H3");
        } else if (cmd === "quote") {
            toggleQuote();
        } else if (cmd === "bullet") {
            toggleList(false);
        } else if (cmd === "ordered") {
            toggleList(true);
        } else if (cmd === "code") {
            wrapSelectionCode();
        } else if (cmd === "link") {
            applyLink(options.url || options.href || "");
        } else if (cmd === "table") {
            insertTable();
        } else if (cmd === "map") {
            var raw = typeof options.raw === "string" && options.raw ? options.raw : defaultMapRaw();
            insertMapCard(raw);
        } else if (cmd === "image") {
            var previewUrl = options.previewUrl && options.previewUrl.indexOf("data:image/jpeg;base64,") === 0
                ? options.previewUrl
                : sanitizeImageSrc(options.previewUrl || options.previewUri || "");
            var shortUrl = String(options.shortUrl || "").trim();
            if (shortUrl.indexOf("ark-local://") === 0) {
                var img = document.createElement("img");
                img.alt = "圖片";
                img.setAttribute("data-short-url", shortUrl);
                img.setAttribute("data-ark-inserting", "1");
                if (previewUrl) {
                    img.src = previewUrl;
                }
                var imageRange = window.getSelection().getRangeAt(0);
                imageRange.deleteContents();
                if (imageRange.startContainer === editor) {
                    var paragraph = document.createElement("p");
                    paragraph.appendChild(img);
                    imageRange.insertNode(paragraph);
                } else {
                    imageRange.insertNode(img);
                }
            } else if (previewUrl && shortUrl) {
                insertHtml("<img data-ark-inserting=\"1\" src=\"" + escapeAttr(previewUrl) + "\" alt=\"圖片\" data-short-url=\"" + escapeAttr(shortUrl) + "\">");
            } else if (previewUrl) {
                insertHtml("<img data-ark-inserting=\"1\" src=\"" + escapeAttr(previewUrl) + "\" alt=\"圖片\">");
            } else if (shortUrl) {
                var imageRaw = "![" + (options.alt || "圖片") + "](" + shortUrl + ")";
                insertHtml("<div data-ark-inserting=\"1\" class=\"ark-atom ark-atom-image\" contenteditable=\"false\" data-ark-raw=\"" + encodeURIComponent(imageRaw) + "\">🖼️ " + escapeAttr(options.alt || "圖片") + "</div><p><br></p>");
            }
            var image = editor.querySelector("[data-ark-inserting]");
            if (image) {
                image.removeAttribute("data-ark-inserting");
                var block = editorTopChild(image);
                if (endsWithMedia(block, image)) {
                    var line = paragraphAfter(block);
                    collapseToStart(line);
                    line.scrollIntoView({ block: "nearest" });
                } else {
                    moveCaretAfter(image);
                }
            }
        }
        saveRange();
        postChange();
        postSelection();
    }
    editor.addEventListener("beforeinput", function (event) {
        if (event.inputType !== "insertParagraph" || event.isComposing || !event.cancelable) {
            return;
        }
        var selection = window.getSelection();
        if (!selection || !selection.isCollapsed || !selection.rangeCount) {
            return;
        }
        var block = editorTopChild(selection.anchorNode);
        if (!block || block.nodeName !== "BLOCKQUOTE" || !endsWithMedia(block.nextElementSibling)) {
            return;
        }
        // 只在引用末尾跳出引用，段落中間仍沿用原生換行。
        var rest = selection.getRangeAt(0).cloneRange();
        rest.setEnd(block, block.childNodes.length);
        if (rest.toString().length || rest.cloneContents().querySelector("img, .ark-atom")) {
            return;
        }
        event.preventDefault();
        focusPlainParagraphAfter(block);
    });
    editor.addEventListener("click", function (event) {
        var target = event.target;
        if (!target || !target.closest) {
            return;
        }
        var quote = target.closest("blockquote");
        if (quote && quote.parentNode === editor && endsWithMedia(quote.nextElementSibling)
            && event.clientY >= quote.getBoundingClientRect().bottom - 8) {
            event.preventDefault();
            focusPlainParagraphAfter(quote);
            return;
        }
        if (target === editor) {
            // 點圖前或圖後的留白時，在兩個區塊之間建立獨立正文。
            var block = editor.lastElementChild;
            while (block && block.getBoundingClientRect().top > event.clientY) {
                block = block.previousElementSibling;
            }
            if (block && block.getBoundingClientRect().bottom <= event.clientY) {
                if (block.nodeName === "P" && !block.textContent && !block.querySelector("img, .ark-atom")) {
                    editor.focus();
                    collapseToStart(block);
                } else if (endsWithMedia(block) || endsWithMedia(block.nextElementSibling)) {
                    focusPlainParagraphAfter(block);
                }
            }
            return;
        }
        if (target.closest(".maplibregl-ctrl") || target.closest(".maplibregl-popup")) {
            return;
        }
        var card = target.closest(".ark-atom-map");
        if (!card || !editor.contains(card)) {
            return;
        }
        event.preventDefault();
        postEditMap(card);
    });
    editor.addEventListener("input", function (event) {
        if (editor.dataset.trackTyping === "true" && event.isTrusted && !isSettingContent) {
            postMessage({ type: "typing" });
        }
        saveRange();
        scheduleChange();
    });
    editor.addEventListener("keyup", function () {
        saveRange();
        postSelection();
    });
    editor.addEventListener("mouseup", function () {
        saveRange();
        postSelection();
    });
    editor.addEventListener("touchend", function () {
        saveRange();
        postSelection();
    });
    document.addEventListener("selectionchange", function () {
        var active = document.activeElement === editor;
        saveRange();
        if (active) {
            postSelection();
        }
    });
    ${IMAGE_DRAG_SCRIPT}
    window.__harborEditor = {
        setContent: function (html) {
            var next = typeof html === "string" ? html : "";
            if (editor.innerHTML === next) {
                return;
            }
            isSettingContent = true;
            finishImageDrag(false);
            destroyAllMaps();
            editor.innerHTML = next;
            savedRange = null;
            ensureMediaTail();
            isSettingContent = false;
            mountAllMapPreviews();
        },
        focus: function () {
            editor.focus();
        },
        showLocalImage: function (url, src) {
            editor.querySelectorAll("img[data-short-url]").forEach(function (img) {
                if (img.getAttribute("data-short-url") === url) {
                    img.addEventListener("load", function () {
                        var selection = window.getSelection();
                        var block = editorTopChild(img);
                        var line = block && block.nextElementSibling;
                        if (line && selection && line.contains(selection.anchorNode)) {
                            line.scrollIntoView({ block: "nearest" });
                        }
                    }, { once: true });
                    img.src = src;
                }
            });
        },
        applyCommand: applyCommand,
        updateMapCard: updateMapCard
    };
    ensureMediaTail();
    mountAllMapPreviews();
    document.addEventListener("DOMContentLoaded", function () {
        postMessage({ type: "ready" });
    });
})();`;

// 供 WebView 直接執行之純字串 DOM 序列化腳本（禁止使用 Function.prototype.toString，因 Hermes 會輸出 [bytecode]）
const WEBVIEW_DOM_SERIALIZER_SCRIPT = String.raw`function serializeEditorDom(root) {
    if (!root) {
        return "";
    }
    function cleanText(text) {
        return String(text == null ? "" : text).replace(/\u00a0/g, " ");
    }
    function decodeAtom(raw) {
        if (!raw) {
            return "";
        }
        try {
            return decodeURIComponent(raw);
        } catch (e) {
            return raw;
        }
    }
    function isAtomEl(el) {
        return el && el.nodeType === 1 && el.getAttribute && el.getAttribute("data-ark-raw") != null;
    }
    function inlineChildren(node) {
        var out = "";
        var kids = node.childNodes || [];
        for (var i = 0; i < kids.length; i += 1) {
            out += serializeInline(kids[i]);
        }
        return out;
    }
    function serializeInline(node) {
        if (!node) {
            return "";
        }
        if (node.nodeType === 3) {
            return cleanText(node.nodeValue);
        }
        if (node.nodeType !== 1) {
            return "";
        }
        if (isAtomEl(node)) {
            return decodeAtom(node.getAttribute("data-ark-raw"));
        }
        var tag = node.tagName ? node.tagName.toLowerCase() : "";
        if (tag === "br") {
            return "\n";
        }
        if (tag === "img") {
            var alt = cleanText(node.getAttribute("alt") || "").trim();
            var shortUrl = String(node.getAttribute("data-short-url") || "").trim();
            var src = String(node.getAttribute("src") || "").trim();
            var target = /^(?:upload|ark-local):\/\//i.test(shortUrl) ? shortUrl : src;
            return target ? "![" + alt + "](" + target + ")" : "";
        }
        if (tag === "a") {
            var label = inlineChildren(node).trim();
            var href = String(node.getAttribute("href") || "").trim();
            if (!href) {
                return label;
            }
            return "[" + (label || href) + "](" + href + ")";
        }
        if (tag === "strong" || tag === "b") {
            var bText = inlineChildren(node);
            return bText.trim() ? "**" + bText.trim() + "**" : "";
        }
        if (tag === "em" || tag === "i") {
            var iText = inlineChildren(node);
            return iText.trim() ? "*" + iText.trim() + "*" : "";
        }
        if (tag === "del" || tag === "s" || tag === "strike") {
            var sText = inlineChildren(node);
            return sText.trim() ? "~~" + sText.trim() + "~~" : "";
        }
        if (tag === "code") {
            var cText = cleanText(node.textContent || "");
            var bt = String.fromCharCode(96);
            return cText ? bt + cText.split(bt).join("\\" + bt) + bt : "";
        }
        return inlineChildren(node);
    }
    function serializeTable(tableEl) {
        var rows = [];
        var trs = tableEl.querySelectorAll ? tableEl.querySelectorAll("tr") : [];
        for (var i = 0; i < trs.length; i += 1) {
            var tr = trs[i];
            var cells = [];
            var kids = tr.children || [];
            for (var j = 0; j < kids.length; j += 1) {
                var cell = kids[j];
                var cTag = cell.tagName ? cell.tagName.toLowerCase() : "";
                if (cTag === "th" || cTag === "td") {
                    cells.push(inlineChildren(cell).replace(/\n+/g, " ").replace(/\|/g, "\\|").trim());
                }
            }
            if (cells.length > 0) {
                rows.push(cells);
            }
        }
        if (rows.length === 0) {
            return "";
        }
        var colCount = 0;
        for (var r = 0; r < rows.length; r += 1) {
            if (rows[r].length > colCount) {
                colCount = rows[r].length;
            }
        }
        function padRow(cells) {
            var padded = cells.slice();
            while (padded.length < colCount) {
                padded.push("");
            }
            return "| " + padded.join(" | ") + " |";
        }
        var sep = [];
        for (var c = 0; c < colCount; c += 1) {
            sep.push("---");
        }
        var lines = [padRow(rows[0]), "| " + sep.join(" | ") + " |"];
        for (var k = 1; k < rows.length; k += 1) {
            lines.push(padRow(rows[k]));
        }
        return lines.join("\n");
    }
    function collectBlocks(parent, blocks) {
        var kids = parent.childNodes || [];
        for (var i = 0; i < kids.length; i += 1) {
            var node = kids[i];
            if (!node) {
                continue;
            }
            if (node.nodeType === 3) {
                var txt = cleanText(node.nodeValue).trim();
                if (txt) {
                    blocks.push(txt);
                }
                continue;
            }
            if (node.nodeType !== 1) {
                continue;
            }
            if (isAtomEl(node)) {
                var atomRaw = decodeAtom(node.getAttribute("data-ark-raw"));
                if (atomRaw) {
                    blocks.push(atomRaw);
                }
                continue;
            }
            var tag = node.tagName ? node.tagName.toLowerCase() : "";
            if (tag === "h1" || tag === "h2" || tag === "h3") {
                var prefix = tag === "h1" ? "# " : (tag === "h2" ? "## " : "### ");
                var hText = inlineChildren(node).trim();
                if (hText) {
                    blocks.push(prefix + hText);
                }
                continue;
            }
            if (tag === "blockquote") {
                var qBlocks = [];
                collectBlocks(node, qBlocks);
                var qBody = qBlocks.length > 0 ? qBlocks.join("\n") : inlineChildren(node).trim();
                if (qBody.trim()) {
                    var qLines = qBody.split("\n");
                    var prefixed = [];
                    for (var q = 0; q < qLines.length; q += 1) {
                        prefixed.push("> " + qLines[q].trim());
                    }
                    blocks.push(prefixed.join("\n"));
                }
                continue;
            }
            if (tag === "ul" || tag === "ol") {
                var listItems = [];
                var liKids = node.children || [];
                for (var liIdx = 0; liIdx < liKids.length; liIdx += 1) {
                    var li = liKids[liIdx];
                    if (li && li.tagName && li.tagName.toLowerCase() === "li") {
                        var liText = inlineChildren(li).trim();
                        if (liText) {
                            listItems.push((tag === "ol" ? String(listItems.length + 1) + ". " : "- ") + liText);
                        }
                    }
                }
                if (listItems.length > 0) {
                    blocks.push(listItems.join("\n"));
                }
                continue;
            }
            if (tag === "table") {
                var tMd = serializeTable(node);
                if (tMd) {
                    blocks.push(tMd);
                }
                continue;
            }
            if (tag === "pre") {
                var preText = cleanText(node.textContent || "").replace(/^\n+|\n+$/g, "");
                var fence = String.fromCharCode(96, 96, 96);
                blocks.push(fence + "\n" + preText + "\n" + fence);
                continue;
            }
            if (tag === "hr") {
                blocks.push("---");
                continue;
            }
            if (tag === "p" || tag === "div") {
                var hasNestedBlock = false;
                var cKids = node.children || [];
                for (var n = 0; n < cKids.length; n += 1) {
                    var nTag = cKids[n].tagName ? cKids[n].tagName.toLowerCase() : "";
                    if (isAtomEl(cKids[n]) || /^(p|div|h1|h2|h3|blockquote|ul|ol|table|pre|hr)$/.test(nTag)) {
                        hasNestedBlock = true;
                        break;
                    }
                }
                if (hasNestedBlock) {
                    collectBlocks(node, blocks);
                } else {
                    var pText = inlineChildren(node).replace(/[ \t]+\n/g, "\n").trim();
                    if (pText) {
                        blocks.push(pText);
                    }
                }
                continue;
            }
            var fallback = serializeInline(node).trim();
            if (fallback) {
                blocks.push(fallback);
            }
        }
    }
    var blocks = [];
    collectBlocks(root, blocks);
    return blocks.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}`;

export function buildHarborWysiwygEditorHtml({
    initialHtml = '',
    placeholder = '',
    themeColors = {},
    trackTyping = false,
} = {}) {
    const theme = themeColors && typeof themeColors === 'object' ? themeColors : {};
    const isDark = theme.isDark === true || theme.isDark === 'true';
    const bg = sanitizeWysiwygCssValue(theme.bg) || (isDark ? 'black' : 'white');
    const headingText =
        sanitizeWysiwygCssValue(theme.headingText) ||
        sanitizeWysiwygCssValue(theme.text) ||
        (isDark ? 'white' : 'black');
    const text =
        sanitizeWysiwygCssValue(theme.text) || (isDark ? 'white' : 'black');
    const secondaryText = sanitizeWysiwygCssValue(theme.secondaryText) || text;
    const placeholderColor = sanitizeWysiwygCssValue(theme.placeholder) || 'gray';
    const accent = sanitizeWysiwygCssValue(theme.accent) || 'blue';
    const accentBg = sanitizeWysiwygCssValue(theme.accentBg) || 'transparent';
    const tonalFill =
        sanitizeWysiwygCssValue(theme.tonalFill) ||
        sanitizeWysiwygCssValue(theme.codeBg) ||
        accentBg;
    const border = sanitizeWysiwygCssValue(theme.border) || 'gray';
    const codeBg =
        sanitizeWysiwygCssValue(theme.codeBg) ||
        tonalFill ||
        (isDark ? 'dimgray' : 'gainsboro');
    const clampPx = (value, fallback) => {
        const num = Number(value);
        return Number.isFinite(num) && num >= 10 && num <= 40
            ? Math.round(num * 10) / 10
            : fallback;
    };
    const bodyFontSize = clampPx(theme.bodyFontSize, 14);
    const bodyLineHeight = clampPx(theme.bodyLineHeight, 21);
    const h1FontSize = clampPx(theme.h1FontSize, 21);
    const h2FontSize = clampPx(theme.h2FontSize, 18);
    const h3FontSize = clampPx(theme.h3FontSize, 16);
    const colorScheme = isDark ? 'dark' : 'light';
    const safePlaceholder = escapeWysiwygHtml(placeholder);
    const safeInitialHtml = typeof initialHtml === 'string' ? initialHtml : '';
    return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<meta name="color-scheme" content="${colorScheme}">
<style>
:root {
    --ark-bg: ${bg};
    --ark-heading: ${headingText};
    --ark-text: ${text};
    --ark-secondary: ${secondaryText};
    --ark-placeholder: ${placeholderColor};
    --ark-accent: ${accent};
    --ark-accent-bg: ${accentBg};
    --ark-tonal-fill: ${tonalFill};
    --ark-border: ${border};
    --ark-code-bg: ${codeBg};
}
html, body {
    margin: 0;
    padding: 0;
    background: var(--ark-bg);
    color: var(--ark-text);
}
body {
    font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", Roboto, sans-serif;
    font-size: ${bodyFontSize}px;
    line-height: ${bodyLineHeight}px;
}
#editor {
    box-sizing: border-box;
    min-height: max(260px, 100vh);
    padding: 8px 14px 36px;
    outline: none;
    word-wrap: break-word;
    overflow-wrap: break-word;
    -webkit-user-select: text;
    user-select: text;
}
#editor:empty::before {
    content: attr(data-placeholder);
    color: var(--ark-placeholder);
    pointer-events: none;
}
#editor h1, #editor h2, #editor h3 {
    color: var(--ark-heading);
    font-weight: 700;
}
#editor h1 { font-size: ${h1FontSize}px; line-height: ${Math.round(h1FontSize * 1.33)}px; margin: 10px 0 8px; }
#editor h2 { font-size: ${h2FontSize}px; line-height: ${Math.round(h2FontSize * 1.38)}px; margin: 9px 0 7px; }
#editor h3 { font-size: ${h3FontSize}px; line-height: ${Math.round(h3FontSize * 1.43)}px; margin: 8px 0 6px; }
#editor p { margin: 0 0 6px; }
#editor > p:last-child:has(> br:only-child) { min-height: 44px; }
#editor strong, #editor b { color: var(--ark-heading); }
#editor a { color: var(--ark-accent); text-decoration: underline; }
#editor blockquote {
    margin: 8px 0;
    padding: 8px 10px;
    background: var(--ark-accent-bg);
    border-left: 3px solid var(--ark-accent);
    color: var(--ark-text);
}
#editor blockquote p:last-child { margin-bottom: 0; }
#editor > blockquote:has(+ .ark-atom-map, + p img, + .ark-atom-image) { margin-bottom: 16px; }
#editor ul, #editor ol { margin: 6px 0; padding-left: 20px; }
#editor li { margin: 3px 0; }
#editor table {
    border-collapse: collapse;
    width: 100%;
    margin: 8px 0;
    border: 1px solid var(--ark-border);
}
#editor th {
    color: var(--ark-heading);
    background: var(--ark-tonal-fill);
    border: 1px solid var(--ark-border);
    padding: 6px;
    text-align: left;
    font-weight: 600;
}
#editor td {
    color: var(--ark-text);
    background: var(--ark-bg);
    border: 1px solid var(--ark-border);
    padding: 6px;
    text-align: left;
}
#editor code {
    color: var(--ark-text);
    background: var(--ark-code-bg);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    padding: 1px 4px;
    border-radius: 4px;
    font-size: 0.92em;
}
#editor pre {
    color: var(--ark-text);
    background: var(--ark-accent-bg);
    border: 0.5px solid var(--ark-border);
    border-radius: 8px;
    padding: 10px;
    margin: 8px 0;
    overflow-x: auto;
}
#editor pre code { background: none; padding: 0; }
#editor > p img, #editor > img {
    -webkit-touch-callout: none;
    -webkit-user-drag: none;
    -webkit-user-select: none;
    user-select: none;
}
#editor .ark-drag-source { opacity: 0.32; }
.ark-drag-ghost, .ark-drop-line {
    position: fixed;
    pointer-events: none;
    z-index: 100;
    border-radius: 8px;
}
.ark-drag-ghost {
    left: 0;
    top: 0;
    max-width: 120px;
    max-height: 100px;
    outline: 2px solid var(--ark-accent);
    background: var(--ark-bg);
}
.ark-drop-line {
    left: 14px;
    right: 14px;
    height: 3px;
    background: var(--ark-accent);
}
#editor img {
    max-width: 100%;
    max-height: 200px;
    height: auto;
    border-radius: 8px;
    margin: 5px 0;
    object-fit: cover;
}
#editor hr { border: none; border-top: 0.5px solid var(--ark-border); margin: 10px 0; }
#editor .ark-atom {
    border: 0.5px solid var(--ark-border);
    background: var(--ark-accent-bg);
    color: var(--ark-text);
    border-radius: 10px;
    padding: 10px;
    margin: 8px 0;
    font-size: ${Math.max(12, Math.round(bodyFontSize - 1))}px;
    line-height: ${Math.max(18, Math.round(bodyLineHeight - 2))}px;
}
#editor .ark-atom-map {
    position: relative;
    padding: 0;
    overflow: hidden;
    -webkit-user-select: none;
    user-select: none;
}
#editor .ark-map-preview {
    display: none;
    width: 100%;
    height: 190px;
    border-radius: 10px;
    overflow: hidden;
    background: var(--ark-tonal-fill);
}
#editor .ark-map-preview.is-ready {
    display: block;
}
#editor .ark-map-preview canvas,
#editor .ark-map-preview img {
    max-width: none;
    max-height: none;
    margin: 0;
    border-radius: 0;
}
#editor .ark-map-edit-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 3;
    border: 0.5px solid var(--ark-border);
    border-radius: 8px;
    background: var(--ark-bg);
    color: var(--ark-heading);
    font-size: 12px;
    line-height: 16px;
    padding: 6px 10px;
}
#editor .ark-map-fallback {
    padding: 10px;
    color: var(--ark-text);
}
#editor .ark-map-pin {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--ark-accent);
    border: 2px solid var(--ark-bg);
}
</style>
</head>
<body>
<div id="editor" contenteditable="true" data-placeholder="${safePlaceholder}" data-track-typing="${Boolean(trackTyping)}">${safeInitialHtml}</div>
<script>
${WEBVIEW_DOM_SERIALIZER_SCRIPT}
${WYSIWYG_EDITOR_SCRIPT}
</script>
</body>
</html>`;
}
