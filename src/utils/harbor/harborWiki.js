import moment from 'moment-timezone';

export const HARBOR_ENCYCLOPEDIA_SLUG = 'ark-encyclopedia';

const RECENT_HOURS = 24;
// 方舟百科目錄話題的固定標題，用於舊版站點沒有目錄 topic ID 時反查。
const WIKI_INDEX_TITLE = '百科目錄';
const WIKI_INDEX_MAX_DEPTH = 12;

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readText(value) {
    if (value == null) {
        return null;
    }
    const text = String(value).trim();
    return text ? text : null;
}

function parseContributorsPayload(raw) {
    let data = raw;
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return null;
        }
    }
    return isPlainObject(data) ? data : null;
}

// 保留舊站原始日期，避免用匯入或本站修訂時間代替。
export function getHarborWikiSource(raw, cooked) {
    const data = parseContributorsPayload(raw) || {};
    const source = isPlainObject(data.source) ? data.source : {};
    const id = value => /^\d+$/.test(String(value)) ? String(value) : null;
    const revision = id(data.revision_id || source.revision_id);
    const page = id(data.page_id || source.page_id);
    const wikiLink = value => typeof value === 'string' &&
        /^https:\/\/wiki\.umall\.one\//i.test(value) ? value : null;
    const original = wikiLink(source.oldid_url || data.oldid_url) ||
        (revision ? 'https://wiki.umall.one/index.php?oldid=' + revision : null);
    const history = wikiLink(source.history_url || data.history_url) ||
        (page ? 'https://wiki.umall.one/index.php?curid=' + page + '&action=history' : null);
    const date = value => readText(value)?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    const legacyDates = typeof cooked === 'string' && cooked.includes('最早公開編輯')
        ? cooked.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
            .match(/最早公開編輯\s+(\d{4}-\d{2}-\d{2}).{0,40}本版\s+(\d{4}-\d{2}-\d{2})/)
        : null;
    const firstEdit = date(source.first_edit_utc || data.first_edit_utc) || legacyDates?.[1] || null;
    const updated = date(source.updated_utc || data.updated_utc) || legacyDates?.[2] || null;
    const license = readText(source.license || data.license);
    const licenseUrl = readText(source.license_url || data.license_url);
    if (!original && !history && !firstEdit && !updated && !license) {
        return null;
    }
    // 授權名稱先定案，網址預設值不應超出名稱所宣稱的授權。
    const resolvedLicense = license || (original || history ? 'GFDL 1.3+' : null);
    return {
        revision,
        original,
        history,
        firstEdit,
        updated,
        license: resolvedLicense,
        licenseUrl: /^https:\/\/www\.gnu\.org\/licenses\//i.test(licenseUrl)
            ? licenseUrl
            : resolvedLicense === 'GFDL 1.3+'
                ? 'https://www.gnu.org/licenses/fdl-1.3.html'
                : null,
        hasLegacy: Array.isArray(data.legacy) && data.legacy.length > 0,
    };
}

export function normalizeHarborWikiMeta(raw) {
    if (!isPlainObject(raw)) {
        return null;
    }
    const updatedAt = readText(raw.updated_at);
    const lastEditorUsername = readText(raw.last_editor_username);
    // 兩個欄位皆空時視為沒有 meta，避免空物件遮蔽上層資料。
    if (!updatedAt && !lastEditorUsername) {
        return null;
    }
    return {updatedAt, lastEditorUsername};
}

function getTopicWikiMeta(topic) {
    return topic?.arkWikiMeta ?? normalizeHarborWikiMeta(topic?.ark_wiki_meta);
}

export function isHarborEncyclopediaTopic(topic) {
    if (!isPlainObject(topic)) {
        return false;
    }
    const slug = topic.category?.slug || topic.category_slug || '';
    if (slug === HARBOR_ENCYCLOPEDIA_SLUG) {
        return true;
    }
    if (slug) {
        return false;
    }
    return Boolean(getTopicWikiMeta(topic));
}

export function isHarborEncyclopediaFirstPost(post, topic) {
    if (!isPlainObject(post) || Number(post.post_number) !== 1) {
        return false;
    }
    if (isHarborEncyclopediaTopic(topic || post.topic)) {
        return true;
    }
    if (post.ark_wiki_contributors != null) {
        return true;
    }
    return Boolean(normalizeHarborWikiMeta(post.ark_wiki_meta));
}

function readPositiveId(value) {
    if (typeof value !== 'number' && typeof value !== 'string') {
        return null;
    }
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// 目錄條目優先讀 topic_id，舊資料只有 href 時才從 /t/(slug/)id 取。
function readIndexEntryTopicId(entry) {
    const direct = readPositiveId(entry?.topic_id ?? entry?.topicId);
    if (direct) {
        return direct;
    }
    if (typeof entry?.href !== 'string') {
        return null;
    }
    return readPositiveId(entry.href.match(/\/t\/(?:[^/]+\/)?(\d+)/)?.[1]);
}

function findIndexSectionIn(entries, targetId, path, depth) {
    if (!Array.isArray(entries) || depth > WIKI_INDEX_MAX_DEPTH) {
        return null;
    }
    for (const entry of entries) {
        if (!isPlainObject(entry)) {
            continue;
        }
        // Doc Categories 的分區可能省略 type，但一定帶 items／links。
        const children =
            entry.type === 'section' ||
            Array.isArray(entry.items) ||
            Array.isArray(entry.links)
                ? (entry.items ?? entry.links ?? [])
                : null;
        if (children) {
            const name = readText(entry.text ?? entry.title);
            const found = findIndexSectionIn(
                children,
                targetId,
                name ? [...path, name] : path,
                depth + 1,
            );
            if (found !== null) {
                return found;
            }
            continue;
        }
        if (readIndexEntryTopicId(entry) === targetId) {
            return path.length > 0 ? path.join(' / ') : null;
        }
    }
    return null;
}

export function findHarborWikiIndexSection(docCategoryIndex, topicId) {
    const targetId = readPositiveId(topicId);
    if (!targetId) {
        return null;
    }
    return findIndexSectionIn(docCategoryIndex, targetId, [], 0);
}

function findIndexTopicIdByTitle(entries, depth = 0) {
    if (!Array.isArray(entries) || depth > WIKI_INDEX_MAX_DEPTH) {
        return null;
    }
    for (const entry of entries) {
        if (!isPlainObject(entry)) {
            continue;
        }
        if (readText(entry.text ?? entry.title) === WIKI_INDEX_TITLE) {
            const topicId = readIndexEntryTopicId(entry);
            if (topicId) {
                return topicId;
            }
        }
        const children = entry.items ?? entry.links;
        const nestedId = findIndexTopicIdByTitle(children, depth + 1);
        if (nestedId) {
            return nestedId;
        }
    }
    return null;
}

export function getHarborWikiIndexTopicId(category) {
    if (!isPlainObject(category)) {
        return null;
    }
    const customFields = isPlainObject(category.customFields)
        ? category.customFields
        : isPlainObject(category.custom_fields)
            ? category.custom_fields
            : {};
    const candidates = [
        category.docCategoryIndexTopicId,
        category.doc_category_index_topic_id,
        category.docIndexTopicId,
        category.doc_index_topic_id,
        customFields.doc_category_index_topic_id,
        customFields.doc_category_index_topic,
        customFields.doc_index_topic_id,
    ];
    for (const candidate of candidates) {
        const topicId = readPositiveId(candidate);
        if (topicId) {
            return topicId;
        }
    }
    return findIndexTopicIdByTitle(
        Array.isArray(category.docCategoryIndex)
            ? category.docCategoryIndex
            : category.doc_category_index,
    );
}

// 只有已知的 Wiki 文章及目錄才用百科載入畫面，分類資料不足時先顯示一般帖。
export function isHarborWikiTopic(topic) {
    const indexId = getHarborWikiIndexTopicId(topic?.category);
    return Boolean(
        topic?.wiki || isHarborEncyclopediaTopic(topic) ||
        (indexId && indexId === Number(topic?.id ?? topic?.topic_id)),
    );
}

// 只取正文修訂時間；列表缺欄時寧可留空，勿用最後回覆／bumped_at。
export function getHarborWikiUpdatedAt(topic, post) {
    const meta = normalizeHarborWikiMeta(post?.ark_wiki_meta) ??
        getTopicWikiMeta(topic);
    return meta?.updatedAt ?? null;
}

export function getHarborWikiLastEditorUsername(topic, post) {
    const meta = normalizeHarborWikiMeta(post?.ark_wiki_meta) ??
        getTopicWikiMeta(topic);
    return meta?.lastEditorUsername ?? null;
}

function normalizeWikiPerson(item, key) {
    const row = isPlainObject(item) ? item : {};
    const name = readText(row.name);
    const username = readText(row.username);
    if (!name && !username) {
        return null;
    }
    const count = Number.parseInt(row.count, 10);
    return {
        key,
        name: name || username,
        username,
        anonymous: row.anonymous === true,
        avatarTemplate: readText(row.avatar_template),
        count: Number.isFinite(count) && count > 0 ? count : 1,
    };
}

export function getHarborWikiContributors(raw) {
    const data = parseContributorsPayload(raw);
    if (!data) {
        return [];
    }
    const harbor = Array.isArray(data.harbor) ? data.harbor : [];
    const legacy = Array.isArray(data.legacy) ? data.legacy : [];
    return [
        ...harbor.map((item, index) =>
            normalizeWikiPerson(item, `harbor-${index}`),
        ),
        ...legacy.map((item, index) =>
            normalizeWikiPerson(item, `legacy-${index}`),
        ),
    ].filter(Boolean);
}

export function formatHarborWikiTime(iso, language) {
    if (!iso) {
        return '';
    }
    const created = moment.tz(iso, 'Asia/Macau');
    if (!created.isValid()) {
        return '';
    }
    const now = moment.tz('Asia/Macau');
    const diffMinutes = now.diff(created, 'minutes');
    if (diffMinutes >= 0 && diffMinutes < RECENT_HOURS * 60) {
        if (diffMinutes < 1) {
            return language === 'en' ? 'just now' : '剛剛';
        }
        if (diffMinutes < 60) {
            return language === 'en'
                ? `${diffMinutes}m ago`
                : `${diffMinutes} 分鐘前`;
        }
        const hours = Math.max(1, Math.floor(diffMinutes / 60));
        return language === 'en' ? `${hours}h ago` : `${hours} 小時前`;
    }
    return created.format('YYYY/MM/DD HH:mm');
}
