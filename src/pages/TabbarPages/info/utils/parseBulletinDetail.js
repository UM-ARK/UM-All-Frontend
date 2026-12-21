import { DOMParser } from 'react-native-html-parser';

const DROP_CONTENT_TAGS = new Set([
    'script',
    'style',
    'noscript',
    'iframe',
    'object',
    'embed',
    'applet',
    'form',
    'input',
    'button',
    'select',
    'option',
    'textarea',
    'meta',
    'link',
    'base',
    'title',
    'head',
    'svg',
    'canvas',
    'video',
    'audio',
    'source',
    'track',
    'template',
    'map',
    'area',
    'frame',
    'frameset',
    'header',
    'footer',
    'nav',
]);

const ALLOWED_TAGS = new Set([
    'p',
    'div',
    'span',
    'br',
    'strong',
    'b',
    'em',
    'u',
    's',
    'del',
    'ins',
    'sub',
    'sup',
    'mark',
    'small',
    'blockquote',
    'ul',
    'ol',
    'li',
    'dl',
    'dt',
    'dd',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'table',
    'thead',
    'tbody',
    'tfoot',
    'tr',
    'th',
    'td',
    'caption',
    'colgroup',
    'col',
    'a',
    'img',
    'hr',
    'pre',
    'code',
    'figure',
    'figcaption',
    'section',
    'article',
]);

const SKIP_CLASSES = new Set([
    'um-single-post-meta',
    'entry-title',
    'rich-snippet-hidden',
    'screen-reader-text',
    'sr-only',
    'visually-hidden',
    'fusion-header',
    'fusion-footer',
    'fusion-mobile-tab-nav',
    'to-top-container',
    'fusion-one-page-text-link',
    'post-meta',
    'entry-meta',
    'nav',
    'nav-tabs',
    'tab-link',
]);

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const WEB_PROTOCOLS = new Set(['http:', 'https:']);
const ATTACHMENT_EXTENSIONS = /\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|7z|csv|rtf|odt|ods|odp|txt)$/i;

function emptyResult() {
    return { sections: [], attachments: [] };
}

function isElement(node) {
    return !!node && node.nodeType === 1;
}

function elementTag(node) {
    return isElement(node) ? String(node.tagName || node.nodeName || '').toLowerCase() : '';
}

function elementClasses(node) {
    if (!isElement(node)) {return [];}
    const value = node.getAttribute('class');
    return value ? String(value).trim().split(/\s+/).filter(Boolean) : [];
}

function hasClass(node, className) {
    return elementClasses(node).includes(className);
}

function nodeText(node) {
    if (!node) {return '';}
    if (typeof node.textContent === 'string') {return node.textContent;}
    if (typeof node.data === 'string') {return node.data;}
    if (typeof node.nodeValue === 'string') {return node.nodeValue;}
    return '';
}

function escapeText(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttribute(value) {
    return escapeText(value).replace(/"/g, '&quot;');
}

function normalizeWhitespace(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
}

function normalizeBaseUrl(url) {
    if (typeof url !== 'string' || !url.trim()) {return undefined;}
    try {
        return new URL(url.trim()).href;
    } catch {
        return undefined;
    }
}

function resolveUrl(value, baseUrl, protocols) {
    if (value === null || value === undefined) {return '';}
    const raw = String(value).trim();
    if (!raw || /^\s*data:/i.test(raw)) {return '';}
    try {
        const parsed = baseUrl ? new URL(raw, baseUrl) : new URL(raw);
        if (!protocols.has(parsed.protocol.toLowerCase())) {return '';}
        return parsed.href;
    } catch {
        return '';
    }
}

function shouldSkipElement(node) {
    if (!isElement(node)) {return false;}
    const tag = elementTag(node);
    if (DROP_CONTENT_TAGS.has(tag)) {return true;}
    if (node.hasAttribute('hidden')) {return true;}
    const style = node.getAttribute('style');
    if (style && /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(String(style))) {return true;}
    return elementClasses(node).some(className => SKIP_CLASSES.has(className.toLowerCase()));
}

function visibleText(node, isRoot = true) {
    if (!node) {return '';}
    if (node.nodeType === 3 || node.nodeType === 4) {return nodeText(node);}
    if (!isElement(node)) {return '';}
    if (!isRoot && shouldSkipElement(node)) {return '';}
    if (elementTag(node) === 'br') {return ' ';}
    let text = '';
    const children = node.childNodes;
    if (!children) {return text;}
    for (let index = 0; index < children.length; index += 1) {
        text += visibleText(children[index], false);
    }
    return text;
}

function serializeAttributes(attributes) {
    return attributes
        .filter(attribute => attribute.value !== null && attribute.value !== undefined)
        .map(attribute => ` ${attribute.name}="${escapeAttribute(attribute.value)}"`)
        .join('');
}

function positiveInteger(value, allowZero = false) {
    if (value === null || value === undefined || String(value).trim() === '') {return null;}
    const parsed = Number.parseInt(String(value), 10);
    if (!Number.isFinite(parsed)) {return null;}
    if (allowZero ? parsed < 0 : parsed < 1) {return null;}
    return String(parsed);
}

function safeAttributesForTag(tag, node) {
    const attributes = [];
    if (tag === 'td' || tag === 'th') {
        const colspan = positiveInteger(node.getAttribute('colspan'));
        const rowspan = positiveInteger(node.getAttribute('rowspan'));
        if (colspan) {attributes.push({ name: 'colspan', value: colspan });}
        if (rowspan) {attributes.push({ name: 'rowspan', value: rowspan });}
    } else if (tag === 'ol') {
        const start = positiveInteger(node.getAttribute('start'), true);
        if (start) {attributes.push({ name: 'start', value: start });}
    } else if (tag === 'col' || tag === 'colgroup') {
        const span = positiveInteger(node.getAttribute('span'));
        if (span) {attributes.push({ name: 'span', value: span });}
    }
    return attributes;
}

function imageSource(node, baseUrl) {
    const sourceAttributes = ['data-src', 'src', 'data-lazy-src', 'data-original'];
    for (let index = 0; index < sourceAttributes.length; index += 1) {
        const resolved = resolveUrl(node.getAttribute(sourceAttributes[index]), baseUrl, WEB_PROTOCOLS);
        if (resolved) {return resolved;}
    }
    const srcsetValues = [node.getAttribute('data-srcset'), node.getAttribute('srcset')];
    for (let index = 0; index < srcsetValues.length; index += 1) {
        if (!srcsetValues[index]) {continue;}
        const candidates = String(srcsetValues[index]).split(',').map(part => part.trim().split(/\s+/)[0]);
        for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
            const resolved = resolveUrl(candidates[candidateIndex], baseUrl, WEB_PROTOCOLS);
            if (resolved) {return resolved;}
        }
    }
    return '';
}

function attachmentTitle(node, resolvedUrl) {
    const text = normalizeWhitespace(visibleText(node));
    if (text) {return text;}
    try {
        const parsed = new URL(resolvedUrl);
        const filename = parsed.pathname.split('/').filter(Boolean).pop() || '';
        if (!filename) {return resolvedUrl;}
        try {
            return decodeURIComponent(filename);
        } catch {
            return filename;
        }
    } catch {
        return resolvedUrl;
    }
}

function isAttachmentLink(node, resolvedUrl) {
    try {
        const parsed = new URL(resolvedUrl);
        if (!WEB_PROTOCOLS.has(parsed.protocol.toLowerCase())) {return false;}
        if (ATTACHMENT_EXTENSIONS.test(parsed.pathname.toLowerCase())) {return true;}
        if (node.hasAttribute('download')) {return true;}
        return /(?:^|[?&])(?:download|attachment)(?:=|&|$)/i.test(parsed.search);
    } catch {
        return false;
    }
}

function collectAttachment(node, resolvedUrl, context) {
    if (!isAttachmentLink(node, resolvedUrl) || context.attachmentUrls.has(resolvedUrl)) {return;}
    context.attachmentUrls.add(resolvedUrl);
    context.attachments.push({
        url: resolvedUrl,
        title: attachmentTitle(node, resolvedUrl),
    });
}

function renderElement(node, context) {
    if (shouldSkipElement(node)) {return '';}
    const tag = elementTag(node);
    if (!tag) {return '';}

    if (tag === 'img') {
        const src = imageSource(node, context.baseUrl);
        if (!src) {return '';}
        const attributes = [{ name: 'src', value: src }];
        if (node.hasAttribute('alt')) {attributes.push({ name: 'alt', value: String(node.getAttribute('alt')) });}
        const title = node.getAttribute('title');
        if (title) {attributes.push({ name: 'title', value: String(title) });}
        return `<img${serializeAttributes(attributes)}>`;
    }

    if (tag === 'br' || tag === 'hr') {return `<${tag}>`;}
    if (tag === 'col') {
        return `<col${serializeAttributes(safeAttributesForTag(tag, node))}>`;
    }

    let children = renderChildren(node, context);
    if (tag === 'p') {
        // 校方常用連續不換行空格推齊落款，手機上會變成多行空白。
        children = children.replace(/(?:\u00a0[ \t]*){2,}/g, ' ').trim();
        if (!isMeaningfulHtml(children)) {return '';}
    }
    if (!ALLOWED_TAGS.has(tag)) {return children;}

    if (tag === 'a') {
        const href = resolveUrl(node.getAttribute('href'), context.baseUrl, LINK_PROTOCOLS);
        if (!href) {return children;}
        collectAttachment(node, href, context);
        const attributes = [{ name: 'href', value: href }];
        const title = node.getAttribute('title');
        if (title) {attributes.push({ name: 'title', value: String(title) });}
        return `<a${serializeAttributes(attributes)}>${children}</a>`;
    }

    if (!children && tag !== 'td' && tag !== 'th') {return '';}
    const attributes = safeAttributesForTag(tag, node);
    return `<${tag}${serializeAttributes(attributes)}>${children}</${tag}>`;
}

function renderNode(node, context) {
    if (!node) {return '';}
    if (node.nodeType === 3 || node.nodeType === 4) {return escapeText(nodeText(node));}
    if (node.nodeType !== 1) {return '';}
    return renderElement(node, context);
}

function renderChildren(node, context) {
    let output = '';
    const children = node && node.childNodes;
    if (!children) {return output;}
    for (let index = 0; index < children.length; index += 1) {
        output += renderNode(children[index], context);
    }
    return output;
}

function containsFusionTabs(node) {
    if (!isElement(node)) {return false;}
    return node.getElementsByClassName('fusion-tabs', false).length > 0;
}

function isInsideClass(node, className, stopNode) {
    let current = node && node.parentNode;
    while (current && current !== stopNode) {
        if (isElement(current) && hasClass(current, className)) {return true;}
        current = current.parentNode;
    }
    return false;
}

function collectTabLabelMap(tabRoot) {
    const labels = new Map();
    const elements = tabRoot.getElementsByTagName('*');
    for (let index = 0; index < elements.length; index += 1) {
        const node = elements[index];
        if (!isElement(node) || isInsideClass(node, 'tab-pane', tabRoot)) {continue;}
        const tag = elementTag(node);
        const role = node.getAttribute('role');
        const href = node.getAttribute('href');
        const controls = node.getAttribute('aria-controls');
        const isTabLink = hasClass(node, 'tab-link')
            || role === 'tab'
            || (tag === 'a' && typeof href === 'string' && href.trim().startsWith('#'));
        if (!isTabLink) {continue;}
        const label = normalizeWhitespace(visibleText(node));
        if (!label) {continue;}
        const id = node.getAttribute('id');
        if (id) {labels.set(id, label);}
        if (controls) {labels.set(controls, label);}
        if (href && href.trim().startsWith('#')) {
            const target = href.trim().slice(1);
            if (target) {labels.set(target, label);}
        }
    }
    return labels;
}

function classifyLanguage(value) {
    const text = normalizeWhitespace(value);
    if (!text) {return 'all';}
    if (/中文|繁體/.test(text)) {return 'tc';}
    const lower = text.toLowerCase();
    if (/\b(?:tc|zh(?:[-_](?:hk|tw|hant|cht))?|chinese|chi)\b/.test(lower)) {return 'tc';}
    if (/\b(?:en|eng|english)\b/.test(lower)) {return 'en';}
    return 'all';
}

function paneLanguage(pane, labels) {
    const candidates = [];
    const labelledBy = pane.getAttribute('aria-labelledby');
    if (labelledBy) {candidates.push(...String(labelledBy).trim().split(/\s+/).filter(Boolean));}
    const id = pane.getAttribute('id');
    if (id) {candidates.push(id);}

    for (let index = 0; index < candidates.length; index += 1) {
        if (!labels.has(candidates[index])) {continue;}
        const language = classifyLanguage(labels.get(candidates[index]));
        if (language !== 'all') {return language;}
    }
    for (let index = 0; index < candidates.length; index += 1) {
        const language = classifyLanguage(candidates[index]);
        if (language !== 'all') {return language;}
    }
    return 'all';
}

function isMeaningfulHtml(html) {
    if (!html || !html.trim()) {return false;}
    if (/<(?:img|table|ul|ol|hr)\b/i.test(html)) {return true;}
    return html.replace(/<[^>]*>/g, '').replace(/&(?:nbsp|#160);/gi, '').trim().length > 0;
}

function findFirstElement(root, tagName) {
    if (!root || !root.getElementsByTagName) {return null;}
    if (elementTag(root) === tagName) {return root;}
    const elements = root.getElementsByTagName('*');
    for (let index = 0; index < elements.length; index += 1) {
        if (elementTag(elements[index]) === tagName) {return elements[index];}
    }
    return null;
}

function collectSections(root, rootIsPostContent, context) {
    const sections = [];
    let allParts = [];

    function appendMerged(language, html) {
        if (!isMeaningfulHtml(html)) {return;}
        const last = sections[sections.length - 1];
        if (last && last.lang === language) {
            last.html += html;
            return;
        }
        sections.push({ lang: language, html });
    }

    function flushAll() {
        if (!allParts.length) {return;}
        const html = allParts.join('');
        allParts = [];
        appendMerged('all', html);
    }

    function handleTabs(tabRoot) {
        const labels = collectTabLabelMap(tabRoot);
        const panes = tabRoot.getElementsByClassName('tab-pane', false);
        for (let index = 0; index < panes.length; index += 1) {
            const pane = panes[index];
            const html = renderChildren(pane, context);
            if (!isMeaningfulHtml(html)) {continue;}
            const language = paneLanguage(pane, labels);
            if (language === 'all') {
                allParts.push(html);
            } else {
                flushAll();
                appendMerged(language, html);
            }
        }
    }

    function processNode(node, topLevel) {
        if (!node) {return;}
        if (node.nodeType === 3 || node.nodeType === 4) {
            allParts.push(escapeText(nodeText(node)));
            return;
        }
        if (!isElement(node)) {return;}
        const tag = elementTag(node);
        if (topLevel && rootIsPostContent && tag === 'h1') {return;}
        if (shouldSkipElement(node)) {return;}
        if (hasClass(node, 'fusion-tabs')) {
            handleTabs(node);
            return;
        }
        if (containsFusionTabs(node)) {
            const children = node.childNodes;
            for (let index = 0; index < children.length; index += 1) {
                processNode(children[index], false);
            }
            return;
        }
        allParts.push(renderElement(node, context));
    }

    const children = root && root.childNodes;
    if (children) {
        for (let index = 0; index < children.length; index += 1) {
            processNode(children[index], rootIsPostContent);
        }
    }
    flushAll();
    return sections;
}

export function parseBulletinDetail(html, url) {
    if (typeof html !== 'string' || !html.trim()) {return emptyResult();}

    let document;
    try {
        document = new DOMParser({
            errorHandler: {
                warning() {},
                error() {},
                fatalError() {},
            },
        }).parseFromString(html, 'text/html');
    } catch {
        return emptyResult();
    }

    const postNodes = document.getElementsByClassName('post-content', false);
    const postContent = postNodes.length ? postNodes[0] : null;
    const body = findFirstElement(document, 'body');
    const root = postContent || body || document.documentElement || document;
    const context = {
        baseUrl: normalizeBaseUrl(url),
        attachments: [],
        attachmentUrls: new Set(),
    };
    const sections = collectSections(root, !!postContent, context);
    const title = normalizeWhitespace(nodeText(document.getElementsByClassName('entry-title', false)[0]));
    return { sections, attachments: context.attachments, ...(title ? { title } : {}) };
}
