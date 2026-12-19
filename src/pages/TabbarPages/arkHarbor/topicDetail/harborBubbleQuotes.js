import { Element, Text as DomText, TRenderEngine } from '@native-html/render';

import { replaceHarborEmojiShortcodes } from '../../../../utils/harbor/harborHtml';
import { isHarborPostDeleted } from './harborTopicModels';

const BLOCK = /^(?:p|div|li|h[1-6]|pre|section|article|td|th|figcaption|body)$/;
const EXCLUDED = /^(?:aside|blockquote|script|style|iframe|svg|template|noscript|harbor-onebox)$/;
const OMIT_CLASS = /(?:^|\s)(?:meta|spoiler|spoiled|hidden|lightbox-wrapper)(?:\s|$)/;
const postTextCache = new WeakMap();
const leadingQuoteCache = new WeakMap();
let parser;

// 和正文共用同一套 HTML 解析規則，僅在需要引用時建立。
const parse = html => {
    if (!parser) {
        parser = new TRenderEngine({
            htmlParserOptions: { withEndIndices: true },
            ignoredDomTags: ['svg'],
        });
    }
    return parser.parseDocument(html);
};

const unavailable = post =>
    !post || post.hidden || isHarborPostDeleted(post);

const positiveInteger = value => {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
};

// 保留段落及換行供選句，引用內的引文、圖片檔名和隱藏內容不當作作者正文。
const readBody = (root, runs) => {
    let text = '';
    const visit = node => {
        const { name, attribs = {} } = node;
        if (node.type === 'text') {
            runs?.push({ node, start: text.length });
            text += node.data;
            return;
        }
        if (
            EXCLUDED.test(name) || OMIT_CLASS.test(attribs.class) ||
            attribs.hidden != null || attribs['aria-hidden'] === 'true' ||
            /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attribs.style)
        ) {
            return;
        }
        if (name === 'img' || name === 'harbor-emoji') {
            if (name === 'harbor-emoji' || /\bemoji\b/.test(attribs.class)) {
                text += replaceHarborEmojiShortcodes(attribs.alt || attribs.title);
            }
            return;
        }
        const block = BLOCK.test(name);
        if (block || name === 'br' || name === 'hr') {
            text += '\n';
        }
        node.children?.forEach(visit);
        if (block) {
            text += '\n';
        }
    };
    visit(root);
    return text;
};

const cleanText = text =>
    text.replace(/[^\S\n]+/g, ' ').replace(/ *\n[\s\n]*/g, '\n').trim();

export const getBubblePostText = post => {
    if (unavailable(post) || typeof post.cooked !== 'string' || !post.cooked) {
        return '';
    }
    const cached = postTextCache.get(post);
    if (cached?.cooked === post.cooked) {
        return cached.text;
    }
    const text = cleanText(readBody(parse(post.cooked)));
    postTextCache.set(post, { cooked: post.cooked, text });
    return text;
};

// 僅在點擊引用時處理新解析的 DOM，保留連結、粗體等行內節點及其原有行為。
const markRun = (node, start, end) => {
    const { parent, prev, next, data } = node;
    const part = new DomText(data.slice(start, end));
    const span = new Element('span', { class: 'harbor-quote-hit' }, [part]);
    part.parent = span;
    const nodes = [span];
    if (start > 0) {
        nodes.unshift(new DomText(data.slice(0, start)));
    }
    if (end < data.length) {
        nodes.push(new DomText(data.slice(end)));
    }
    nodes.forEach((child, index) => {
        child.parent = parent;
        child.prev = nodes[index - 1] || prev;
        child.next = nodes[index + 1] || next;
    });
    if (prev) {
        prev.next = nodes[0];
    }
    if (next) {
        next.prev = nodes[nodes.length - 1];
    }
    parent.children.splice(parent.children.indexOf(node), 1, ...nodes);
};

export const getBubbleHighlight = (cooked, text) => {
    const needle = text?.replace(/\s/g, '');
    if (!needle || !cooked) {
        return null;
    }
    const dom = parse(cooked);
    const runs = [];
    const body = readBody(dom, runs);
    let start = body.indexOf(text);
    let end = start + text.length;
    // Discourse 可能合併空白或將換行轉成段落，找不到原句才略過空白比對。
    if (start < 0) {
        const index = body.replace(/\s/g, '').indexOf(needle);
        if (index < 0) {
            return null;
        }
        let cursor = 0;
        for (let i = 0; i < body.length; i += 1) {
            if (/\s/.test(body[i])) {
                continue;
            }
            if (cursor === index) {
                start = i;
            }
            cursor += 1;
            if (cursor === index + needle.length) {
                end = i + 1;
                break;
            }
        }
    }
    let anchor = null;
    for (const run of runs) {
        const { node } = run;
        if (run.start >= end) {
            break;
        }
        if (run.start + node.data.length <= start) {
            continue;
        }
        if (!anchor) {
            anchor = node.parent;
            while (anchor && !BLOCK.test(anchor.name)) {
                anchor = anchor.parent;
            }
        }
        markRun(node, Math.max(0, start - run.start), end - run.start);
    }
    return anchor ? { dom, anchor } : null;
};

export const splitHarborQuoteSentences = text =>
    String(text || '')
        .replace(/([。！？!?；;]+[」』）”’"']*|\.+[”"']*(?=\s|$))/g, '$1\n')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);

export const buildHarborQuoteRaw = ({ username, postNumber, topicId, text }) => {
    const author = String(username || '').trim();
    const number = positiveInteger(postNumber);
    const topic = positiveInteger(topicId);
    const sentence = String(text || '').trim();
    if (!author || /[\s'",:\[\]<>\\]/.test(author) || !number || !topic || !sentence) {
        return '';
    }
    // 選句來自渲染後的純文字，防止引文內的方括號或標記重新觸發 BBCode。
    const body = sentence.replace(/[&<>\[\]\\*_\x60~]/g, char => '&#' + char.charCodeAt(0) + ';');
    return '[quote="' + author + ', post:' + number + ', topic:' + topic + '"]\n' +
        body + '\n[/quote]';
};

const leadingQuote = post => {
    const cooked = post?.cooked;
    if (!cooked || !/^\s*<aside\b/i.test(cooked)) {
        return null;
    }
    const cached = leadingQuoteCache.get(post);
    if (cached?.cooked === cooked) {
        return cached.quote;
    }
    const body = parse(cooked).children.find(node => node.name === 'body');
    const aside = body?.children.find(node => node.name);
    const attrs = aside?.attribs || {};
    const block = aside?.children?.find(node => node.name === 'blockquote');
    let quote = null;
    if (
        aside?.name === 'aside' && /(?:^|\s)quote(?:\s|$)/.test(attrs.class) &&
        block && Number.isInteger(aside.endIndex) &&
        /<\/aside>$/i.test(cooked.slice(0, aside.endIndex + 1))
    ) {
        quote = {
            postNumber: positiveInteger(attrs['data-post']),
            topicId: positiveInteger(attrs['data-topic']),
            username: attrs['data-username'],
            text: cleanText(readBody({ children: block.children })),
            end: aside.endIndex + 1,
        };
    }
    leadingQuoteCache.set(post, { cooked, quote });
    return quote;
};

export const getBubbleQuoteTarget = (post, topicId = post?.topic_id) => {
    if (unavailable(post)) {
        return null;
    }
    const quote = leadingQuote(post);
    const replyTo = positiveInteger(post.reply_to_post_number);
    if (quote) {
        // 跨話題、缺來源或與實際回覆對象不符的引文，交回原來的富文字顯示。
        if (!quote.topicId || quote.topicId !== Number(topicId) ||
            (replyTo && replyTo !== quote.postNumber)) {
            return null;
        }
        return quote.postNumber;
    }
    return replyTo > 1 ? replyTo : null;
};

export const getBubbleQuote = (post, parentPost, topicId = post?.topic_id) => {
    const postNumber = getBubbleQuoteTarget(post, topicId);
    if (!postNumber || postNumber === Number(post.post_number)) {
        return null;
    }
    const parent = Number(parentPost?.post_number) === postNumber &&
        (!parentPost.topic_id || Number(parentPost.topic_id) === Number(topicId))
        ? parentPost : null;
    const quote = leadingQuote(post);
    const restricted = parent && unavailable(parent);
    if (quote && !quote.text && !restricted) {
        return null;
    }
    return {
        postNumber,
        username: restricted ? '' : parent?.username || post.reply_to_user?.username ||
            post.__harborReplyToUsername || quote?.username || '',
        text: restricted ? '' : quote?.text || getBubblePostText(parent),
        cooked: quote ? post.cooked.slice(quote.end).trimStart() : post.cooked,
        hidden: Boolean(parent?.hidden),
        deleted: isHarborPostDeleted(parent),
    };
};
