import moment from 'moment-timezone';

export const HARBOR_ENCYCLOPEDIA_SLUG = 'ark-encyclopedia';

const RECENT_HOURS = 24;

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
