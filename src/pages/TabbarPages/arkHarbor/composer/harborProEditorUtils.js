import {canUseHarborComposerImageGrid, splitHarborComposerRaw} from '../harborComposerText';

const PRO_EDITOR_LONG_FORM_LENGTH = 600;
const PRO_EDITOR_HEADING_PATTERN = /^#{1,3}\s+\S/m;
const PRO_EDITOR_TABLE_PATTERN = /^\|.+\|\s*$/m;
const PRO_EDITOR_FENCED_CODE_PATTERN = /```|~~~/;
const PRO_EDITOR_FOOTNOTE_PATTERN = /\[\^[^\]]+\]/;
const PRO_EDITOR_MATH_PATTERN = /\$.+\$/;
const PRO_EDITOR_MAP_PATTERN = /\[map\s+zoom=/i;

export function shouldUseHarborProEditor({
    mode,
    isEdit,
    isEncyclopediaFirstPost,
    isWikiPost,
    raw,
} = {}) {
    // 回覆保持小紅書式極速體驗，永不進專業編輯。
    if (mode === 'reply') {
        return false;
    }
    if (isEncyclopediaFirstPost || isWikiPost) {
        return true;
    }
    const text = typeof raw === 'string' ? raw : '';
    // 含行內／文中圖片的編輯帖不再擋回網頁版，原生 Pro Editor 直接承接。
    if (isEdit && !canUseHarborComposerImageGrid(text)) {
        return true;
    }
    if (text.length >= PRO_EDITOR_LONG_FORM_LENGTH) {
        return true;
    }
    return (
        PRO_EDITOR_HEADING_PATTERN.test(text) ||
        PRO_EDITOR_TABLE_PATTERN.test(text) ||
        PRO_EDITOR_MAP_PATTERN.test(text) ||
        PRO_EDITOR_FENCED_CODE_PATTERN.test(text) ||
        PRO_EDITOR_FOOTNOTE_PATTERN.test(text) ||
        PRO_EDITOR_MATH_PATTERN.test(text)
    );
}

// 專業編輯器保留原文，圖片只供預覽，避免保存時再附加到文末。
export function prepareHarborEditBody(raw, post, params, options) {
    const inline = shouldUseHarborProEditor({
        mode: 'edit',
        isEdit: true,
        isEncyclopediaFirstPost: params?.isEncyclopediaFirstPost ?? post.isEncyclopedia,
        isWikiPost: params?.isWikiPost ?? post.wiki,
        raw,
    });
    if (!inline) {
        return {...splitHarborComposerRaw(raw, options), inline};
    }
    // 預覽按原文圖片順序配對，正文保留行內位置及原有換行。
    const matches = raw
        .replace(/```[\s\S]*?```|`[^`\n]+`/g, '')
        .match(/!\[[^\]\n]*\]\([^\s)]+(?:\s+["'][^)]*["'])?\)/g) || [];
    const uploads = [];
    const previewUrls = [];
    matches.forEach((markdown, index) => {
        if (/^!\[[^\]]*\]\(upload:\/\//i.test(markdown)) {
            uploads.push(markdown);
            previewUrls.push(options?.previewUrls?.[index]);
        }
    });
    const {images} = splitHarborComposerRaw(uploads.join('\n'), {
        existingImages: options?.existingImages,
        previewUrls,
    });
    return {
        text: raw,
        images: images.map(image => ({
            ...image,
            inlineUrl: image.shortUrl,
        })),
        inline,
    };
}

const SECTION_HEADING_PATTERN = /^(#{1,3})\s+(.+?)\s*$/;
const FENCE_PATTERN = /^\s*(```|~~~)/;
const MAP_OPEN_PATTERN = /\[map\b/i;
const MAP_CLOSE_PATTERN = /\[\/map\]/i;
const INTRO_SECTION_TITLE = '導言';

export function parseMarkdownSections(raw) {
    const text = typeof raw === 'string' ? raw : '';
    if (!text.trim()) {
        return [];
    }
    const lines = text.split('\n');
    const headings = [];
    let inFence = false;
    let inMap = false;
    let offset = 0;

    lines.forEach(line => {
        if (!inMap && FENCE_PATTERN.test(line)) {
            inFence = !inFence;
        }
        if (!inFence) {
            if (!inMap && MAP_OPEN_PATTERN.test(line)) {
                inMap = true;
            } else if (inMap && MAP_CLOSE_PATTERN.test(line)) {
                inMap = false;
            }
        }
        if (!inFence && !inMap) {
            const match = line.match(SECTION_HEADING_PATTERN);
            if (match) {
                headings.push({
                    level: match[1].length,
                    title: match[2].trim() || match[2],
                    startOffset: offset,
                });
            }
        }
        offset += line.length + 1;
    });

    const sections = [];
    if (headings.length === 0) {
        sections.push({
            index: 0,
            title: INTRO_SECTION_TITLE,
            level: 0,
            startOffset: 0,
            endOffset: text.length,
            content: text,
        });
        return sections;
    }
    if (headings[0].startOffset > 0) {
        sections.push({
            index: 0,
            title: INTRO_SECTION_TITLE,
            level: 0,
            startOffset: 0,
            endOffset: headings[0].startOffset,
            content: text.slice(0, headings[0].startOffset),
        });
    }
    headings.forEach((heading, headingIndex) => {
        const startOffset = heading.startOffset;
        const endOffset =
            headingIndex + 1 < headings.length
                ? headings[headingIndex + 1].startOffset
                : text.length;
        sections.push({
            index: sections.length,
            title: heading.title,
            level: heading.level,
            startOffset,
            endOffset,
            content: text.slice(startOffset, endOffset),
        });
    });
    return sections;
}

export function spliceMarkdownSection(fullRaw, section, nextSectionRaw) {
    const text = typeof fullRaw === 'string' ? fullRaw : '';
    const replacement = typeof nextSectionRaw === 'string' ? nextSectionRaw : '';
    if (
        !section ||
        !Number.isInteger(section.startOffset) ||
        !Number.isInteger(section.endOffset) ||
        section.startOffset < 0 ||
        section.endOffset > text.length ||
        section.startOffset > section.endOffset
    ) {
        return text;
    }
    return (
        text.slice(0, section.startOffset) +
        replacement +
        text.slice(section.endOffset)
    );
}

const normalizeSelection = (text, selection) => {
    const length = text.length;
    const start = Math.max(
        0,
        Math.min(Number(selection?.start) || 0, length),
    );
    const end = Math.max(
        start,
        Math.min(Number(selection?.end) || 0, length),
    );
    return {start, end};
};

const getLineBounds = (text, index) => {
    const safeIndex = Math.max(0, Math.min(index, text.length));
    const lineStart = text.lastIndexOf('\n', safeIndex - 1) + 1;
    const lineEndIndex = text.indexOf('\n', safeIndex);
    return {
        lineStart,
        lineEnd: lineEndIndex === -1 ? text.length : lineEndIndex,
    };
};

const prefixLines = (text, start, end, prefixLine) => {
    const {lineStart} = getLineBounds(text, start);
    const {lineEnd} = getLineBounds(text, end);
    const block = text.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const nextLines = lines.map((line, lineIndex) =>
        prefixLine(line, lineIndex),
    );
    const nextBlock = nextLines.join('\n');
    const delta = nextBlock.length - block.length;
    return {
        text: text.slice(0, lineStart) + nextBlock + text.slice(lineEnd),
        selection: {start: lineStart, end: lineEnd + delta},
    };
};

export function applyMarkdownFormat(text, selection, action, payload) {
    const source = typeof text === 'string' ? text : '';
    const {start, end} = normalizeSelection(source, selection);
    const selected = source.slice(start, end);

    const wrapSelection = (before, after, placeholder) => {
        if (start === end) {
            const word = typeof placeholder === 'string' ? placeholder : '';
            const inserted = `${before}${word}${after}`;
            const cursor = start + before.length + word.length;
            return {
                text:
                    source.slice(0, start) + inserted + source.slice(end),
                selection: {start: cursor, end: cursor},
            };
        }
        const inserted = `${before}${selected}${after}`;
        return {
            text: source.slice(0, start) + inserted + source.slice(end),
            selection: {
                start: start + before.length,
                end: start + before.length + selected.length,
            },
        };
    };

    switch (action) {
        case 'h2':
            return prefixLines(source, start, end, line =>
                line.replace(/^\s*(#{1,6}\s+)?/, '## '),
            );
        case 'h3':
            return prefixLines(source, start, end, line =>
                line.replace(/^\s*(#{1,6}\s+)?/, '### '),
            );
        case 'bold':
            return wrapSelection('**', '**', '粗體文字');
        case 'italic':
            return wrapSelection('*', '*', '斜體文字');
        case 'bullet':
            return prefixLines(source, start, end, line =>
                line.replace(/^\s*([-*+]\s+|\d+[.)]\s+)?/, '- '),
            );
        case 'ordered':
            return prefixLines(source, start, end, (line, lineIndex) =>
                line.replace(/^\s*([-*+]\s+|\d+[.)]\s+)?/, `${lineIndex + 1}. `),
            );
        case 'quote':
            return prefixLines(source, start, end, line =>
                line.replace(/^\s*(>\s*)*/, '> '),
            );
        case 'code':
            if (selected.includes('\n')) {
                const fence = '```\n';
                return {
                    text:
                        `${source.slice(0, start)}${fence}${selected}\n` +
                        `\`\`\`${source.slice(end)}`,
                    selection: {
                        start: start + fence.length,
                        end: start + fence.length + selected.length,
                    },
                };
            }
            return wrapSelection('`', '`', '程式碼');
        case 'link': {
            const url =
                typeof payload?.url === 'string' && payload.url.trim()
                    ? payload.url.trim()
                    : 'https://';
            const label =
                typeof payload?.text === 'string' && payload.text
                    ? payload.text
                    : selected || '連結文字';
            const inserted = `[${label}](${url})`;
            const cursorStart = start + 1;
            return {
                text:
                    source.slice(0, start) + inserted + source.slice(end),
                selection: {
                    start: selected ? start + inserted.length : cursorStart,
                    end: selected
                        ? start + inserted.length
                        : cursorStart + label.length,
                },
            };
        }
        case 'table': {
            const table =
                '\n\n| 欄位一 | 欄位二 |\n| --- | --- |\n| 內容 | 內容 |\n';
            const atLineStart = start === 0 || source[start - 1] === '\n';
            const inserted = atLineStart ? table.trimStart() : table;
            const cursor = start + inserted.length;
            return {
                text:
                    source.slice(0, start) + inserted + source.slice(end),
                selection: {start: cursor, end: cursor},
            };
        }
        case 'map': {
            const block = '[map zoom=16]\n22.1268, 113.5458 | 澳大地點\n[/map]';
            const atMapLineStart = start === 0 || source[start - 1] === '\n';
            const inserted = atMapLineStart ? `${block}\n` : `\n\n${block}\n`;
            const cursor = start + inserted.length;
            return {
                text:
                    source.slice(0, start) + inserted + source.slice(end),
                selection: {start: cursor, end: cursor},
            };
        }
        case 'image': {
            const shortUrl =
                typeof payload?.shortUrl === 'string' &&
                payload.shortUrl.trim()
                    ? payload.shortUrl.trim()
                    : 'upload://';
            const alt =
                typeof payload?.alt === 'string' && payload.alt.trim()
                    ? payload.alt.trim()
                    : '圖片';
            const inserted = `![${alt}](${shortUrl})`;
            const cursor = start + inserted.length;
            return {
                text:
                    source.slice(0, start) + inserted + source.slice(end),
                selection: {start: cursor, end: cursor},
            };
        }
        default:
            return {text: source, selection: {start, end}};
    }
}

const escapePreviewHtml = value =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const sanitizePreviewUrl = url => {
    const trimmed = String(url || '').trim();
    if (!trimmed) {
        return null;
    }
    if (/^(https?:\/\/|\/[^/]|#[^ ]*)/i.test(trimmed)) {
        return trimmed;
    }
    return null;
};

const renderPreviewInline = (text, imageUrlMap) => {
    let html = escapePreviewHtml(text);
    html = html.replace(/`([^`\n]+)`/g, (match, code) => `<code>${code}</code>`);
    html = html.replace(
        /!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*?&quot;)?\)/g,
        (match, alt, url) => {
            const rawUrl = String(url || '').replace(/&quot;/g, '').trim();
            if (/^upload:\/\//i.test(rawUrl)) {
                const resolved =
                    imageUrlMap && typeof imageUrlMap === 'object'
                        ? imageUrlMap[rawUrl] || imageUrlMap[rawUrl.trim()]
                        : null;
                const safeUrl = resolved ? sanitizePreviewUrl(resolved) : null;
                if (safeUrl) {
                    return `<img src="${escapePreviewHtml(safeUrl)}" alt="${alt}">`;
                }
                return `<p>[圖片：${alt || '未上傳'}]</p>`;
            }
            const safeUrl = sanitizePreviewUrl(
                rawUrl.replace(/&amp;/g, '&'),
            );
            if (!safeUrl) {
                return alt || '';
            }
            return `<img src="${escapePreviewHtml(safeUrl)}" alt="${alt}">`;
        },
    );
    html = html.replace(
        /\[([^\]]+)\]\(([^)\s]+)\)/g,
        (match, label, url) => {
            const safeUrl = sanitizePreviewUrl(
                String(url || '').replace(/&amp;/g, '&'),
            );
            if (!safeUrl) {
                return label;
            }
            return `<a href="${escapePreviewHtml(safeUrl)}">${label}</a>`;
        },
    );
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    return html;
};

const isTableDelimiterLine = line =>
    /^\|?[\s:|-]+\|?[\s:|-]*$/.test(line) && line.includes('-');

const splitTableRow = line =>
    String(line || '')
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map(cell => cell.trim());

const renderPreviewTable = (headerCells, bodyRows, imageUrlMap) => {
    const headerHtml = headerCells
        .map(cell => `<th>${renderPreviewInline(cell, imageUrlMap)}</th>`)
        .join('');
    const bodyHtml = bodyRows
        .map(
            row =>
                `<tr>${row
                    .map(cell => `<td>${renderPreviewInline(cell, imageUrlMap)}</td>`)
                    .join('')}</tr>`,
        )
        .join('');
    return `<table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`;
};

const renderPreviewMapBlock = (zoom, inner, imageUrlMap) => {
    const places = String(inner || '')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => renderPreviewInline(line, imageUrlMap))
        .join('<br>');
    return (
        `<blockquote><p>地圖（縮放 ${escapePreviewHtml(zoom)}）：` +
        `地點清單</p>${places ? `<p>${places}</p>` : ''}</blockquote>`
    );
};

export function renderHarborMarkdownPreviewHtml(raw, imageUrlMap = {}) {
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
                .map(line => renderPreviewInline(line, map))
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
                .map(item => `<li>${renderPreviewInline(item, map)}</li>`)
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

        if (/^\s*(```|~~~)/.test(line)) {
            flushParagraph();
            const codeLines = [];
            index += 1;
            while (index < lines.length && !/^\s*(```|~~~)/.test(lines[index])) {
                codeLines.push(lines[index]);
                index += 1;
            }
            index += 1;
            htmlParts.push(
                `<pre><code>${escapePreviewHtml(codeLines.join('\n'))}</code></pre>`,
            );
            continue;
        }

        const mapOpen = line.match(/\[map\s+zoom=([^\]]*)\]/i);
        if (mapOpen) {
            flushParagraph();
            const zoom = (mapOpen[1] || '').trim() || '?';
            const innerLines = [];
            const restOfLine = line.slice(mapOpen[0].length + line.indexOf(mapOpen[0]));
            if (restOfLine.trim()) {
                innerLines.push(restOfLine);
            }
            index += 1;
            while (index < lines.length && !/\[\/map\]/i.test(lines[index])) {
                innerLines.push(lines[index]);
                index += 1;
            }
            if (index < lines.length) {
                const closeLine = lines[index].replace(/\[\/map\]/i, '');
                if (closeLine.trim()) {
                    innerLines.push(closeLine);
                }
                index += 1;
            }
            htmlParts.push(
                renderPreviewMapBlock(zoom, innerLines.join('\n'), map),
            );
            continue;
        }

        const headingMatch = trimmed.match(/^(#{1,3})\s+(.+?)\s*$/);
        if (headingMatch) {
            flushParagraph();
            const level = headingMatch[1].length;
            htmlParts.push(
                `<h${level}>${renderPreviewInline(headingMatch[2], map)}</h${level}>`,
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
                quoteLines.push(
                    lines[index].trim().replace(/^>\s?/, ''),
                );
                index += 1;
            }
            htmlParts.push(
                `<blockquote>${quoteLines
                    .map(quoteLine => renderPreviewInline(quoteLine, map))
                    .join('<br>')}</blockquote>`,
            );
            continue;
        }

        if (/^(\||.+?\|.*)$/.test(trimmed) && trimmed.includes('|')) {
            const nextLine = (lines[index + 1] || '').trim();
            if (isTableDelimiterLine(nextLine)) {
                flushParagraph();
                const headerCells = splitTableRow(trimmed);
                const bodyRows = [];
                index += 2;
                while (
                    index < lines.length &&
                    lines[index].trim().includes('|') &&
                    lines[index].trim()
                ) {
                    bodyRows.push(splitTableRow(lines[index].trim()));
                    index += 1;
                }
                htmlParts.push(renderPreviewTable(headerCells, bodyRows, map));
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

        paragraphLines.push(line.trim());
        index += 1;
    }
    flushParagraph();
    return htmlParts.join('');
}
