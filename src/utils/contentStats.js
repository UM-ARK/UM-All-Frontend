import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { logToFirebase } from './firebaseAnalytics';
import { ARK_HARBOR_LOCAL, CAMPUS_SANDBOX } from './pathMap';
import { useWindowSizeClass } from './windowSizeClass';
import { useForeground } from './useForeground';

const types = {
    um: 'um_event',
    news: 'um_news',
    um_bulletin: 'um_bulletin',
    ark: 'ark_event',
    website: 'website',
    harbor: 'harbor_topic',
};
let audience = Platform.OS === 'web' ? 'guest' : 'unknown';

export function useContentStatsSession(status) {
    useEffect(() => {
        audience = status === 'signedIn' ? 'member'
            : status === 'signedOut' || status === 'expired' ? 'guest' : 'unknown';
    }, [status]);
}

// 只取公開資料的固定欄位。不同語言及搜尋結果沿用同一個標題，不傳連結、聯絡資料或搜尋詞。
function publicLabel(value) {
    if (Array.isArray(value)) {value = value.filter(part => typeof part === 'string').join('、');}
    if (typeof value !== 'string') {return '';}
    const label = value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (/@|https?:\/\/|www\.|\b[astm]\d{6,}\b|(?:\d[\s-]?){8}/i.test(label)) {return '';}
    return Array.from(label).slice(0, 80).join('');
}

function contentParams(kind, id, content, entry, index) {
    const type = types[kind];
    const params = { content_type: type, content_entry: entry, login_status: audience };
    const row = content?.um_event || content?.activity || content?.bulletin || content;
    const details = Array.isArray(row?.details) ? row.details : [];
    const detail = details.find(part => part?.locale === 'zh_TW' && part.title)
        || details.find(part => part?.locale === 'en_US' && part.title)
        || details.find(part => part?.title);
    const title = publicLabel(detail?.title || row?.titleZh || row?.titleEn || row?.title || content?.title);
    const club = publicLabel(detail?.organizedBys || row?.department || row?.club_name || content?.organizer);
    // 沿用 Firebase 已登記的兩個事件維度。公開編號使用標準項目欄位。
    if (title) {params.title = title;}
    if (club) {params.clubName = club;}
    const item = { item_category: type, item_list_name: entry, quantity: 1 };
    if (id != null && /^[a-z0-9_.:-]{1,80}$/i.test(String(id))) {
        item.item_id = type + ':' + id;
    }
    if (title) {item.item_name = title;}
    if (club) {item.item_brand = club;}
    if (Number.isInteger(index) && index >= 0) {item.index = index;}
    return { params, item };
}

function record(slot, kind, id, entry, click, content, index) {
    if (CAMPUS_SANDBOX || !types[kind]) {return;}
    if (kind === 'harbor') {
        if (ARK_HARBOR_LOCAL || content?.isPublicTopic !== true ||
            !Number.isSafeInteger(id) || id <= 0) {return;}
        // 只取話題標題，不傳帖子正文、作者資料或搜尋摘要。
        content = { title: content.title };
    }
    if (!click && slot.audience === audience) {return;}
    const { params, item } = contentParams(kind, id, content, entry, index);
    const feed = entry === 'info_feed';
    if (click) {
        // 舊報表繼續計算每次點擊，包括重複打開。
        logToFirebase('clickEvent', {
            ...params, source: feed ? 'info_feed' : 'list', in_feed: feed ? 1 : 0,
            ...(kind === 'harbor' ? { item_id: item.item_id } : null),
        });
    }
    if (!item.item_id && !item.item_name) {return;}
    const payload = { ...params, item_list_name: entry, items: [item] };
    // 未滿一秒就點開也計曝光。同一次曝光只計首次選取，方便按篇計算點擊率。
    if (slot.audience !== audience) {
        slot.audience = audience;
        slot.selected = false;
        logToFirebase('view_item_list', payload);
    }
    if (click && !slot.selected) {
        slot.selected = true;
        logToFirebase('select_item', payload);
    }
}

// 推薦流沿用 FlashList 的可見性判斷。
const feedSlots = new WeakMap();
export function recordFeedCard(item, click = false, index) {
    if (!item || typeof item !== 'object') {return;}
    let slot = feedSlots.get(item);
    if (!slot) {
        slot = {};
        feedSlots.set(item, slot);
    }
    if (item.type === 'HARBOR_TOPIC') {
        // 首頁話題來自後端以訪客身份取得的公開快照。
        const id = Number(item.topic_id);
        if (item.feed_category === 'harbor' && item._id === `harbor:${id}`) {
            record(slot, 'harbor', id, 'info_feed', click, { isPublicTopic: true, title: item.title }, index);
        }
        return;
    }
    const kind = item.type === 'um_bulletin' ? 'um_bulletin' : item.um_event ? 'um'
        : item.type === 'WEBSITE' ? 'website' : 'ark';
    const id = kind === 'um_bulletin' ? item.bulletin?.id : kind === 'um'
        ? item.ark_event_id || item._id?.replace?.(/^um:/, '') : item._id;
    record(slot, kind, id, 'info_feed', click, item, index);
}

// 論壇及搜尋沿用列表可見範圍；搜尋命中回覆時仍按原話題統計。
const topicViewability = { itemVisiblePercentThreshold: 50, minimumViewTime: 0 };
export function usePublicTopicStats(entry, active) {
    const focused = useIsFocused();
    const enabled = useForeground(active && focused);
    const slots = useRef(new WeakMap());
    const visible = useRef(new Map());
    const timers = useRef(new Map());
    const tracking = useRef(false);

    const track = useCallback((topic, click, index) => {
        if (!tracking.current || !topic?.isPublicTopic || topic.visible !== true ||
            topic.category?.publicRead !== true || topic.category.readRestricted) {return;}
        let slot = slots.current.get(topic);
        if (!slot) {
            slot = {};
            slots.current.set(topic, slot);
        }
        record(slot, 'harbor', topic.id, entry, click, topic, index);
    }, [entry]);

    const schedule = useCallback(() => {
        const pending = timers.current;
        pending.forEach((timerId, topic) => {
            if (!tracking.current || !visible.current.has(topic)) {
                clearTimeout(timerId);
                pending.delete(topic);
            }
        });
        if (!tracking.current) {return;}
        visible.current.forEach((index, topic) => {
            if (pending.has(topic) || slots.current.get(topic)?.audience === audience) {return;}
            pending.set(topic, setTimeout(() => {
                pending.delete(topic);
                if (AppState.currentState === 'active') {track(topic, false, index);}
            }, 1000));
        });
    }, [track]);

    useEffect(() => {
        tracking.current = enabled;
        schedule();
        return () => {
            tracking.current = false;
            schedule();
        };
    }, [enabled, schedule]);

    const onViewableItemsChanged = useCallback(({ viewableItems }) => {
        visible.current.clear();
        viewableItems.forEach(({ item, index }) => {
            const topic = item?.topic || item;
            if (topic?.isPublicTopic) {visible.current.set(topic, index);}
        });
        schedule();
    }, [schedule]);
    const onTopicClick = useCallback(topic => {
        track(topic, true, visible.current.get(topic));
    }, [track]);
    return { viewabilityConfig: topicViewability, onViewableItemsChanged, onTopicClick };
}

// 校園時間線一列可以有多張卡片。逐張量度，排除預載列和未選取的分頁。
const waiting = new Set();
let interval;
function stopWatching(sample) {
    waiting.delete(sample);
    if (!waiting.size) {
        clearInterval(interval);
        interval = null;
    }
}

export function useContentStats(kind, id, active, content, entry = 'list', index) {
    const ref = useRef(null);
    const measure = useRef(null);
    const { width, height } = useWindowSizeClass();
    const key = id ?? content;
    const slot = useMemo(() => ({}), [kind, key, entry]);
    const report = useCallback(click => {
        if (active) {record(slot, kind, id, entry, click, content, index);}
    }, [active, slot, kind, id, entry, content, index]);
    const onClick = useCallback(() => report(true), [report]);
    const onLayout = useCallback(() => measure.current?.(), []);

    useFocusEffect(useCallback(() => {
        if (CAMPUS_SANDBOX || !active || !key || slot.audience === audience) {return undefined;}
        if (Platform.OS === 'web' && ref.current && typeof IntersectionObserver !== 'undefined') {
            let timeout;
            const observer = new IntersectionObserver(entries => {
                clearTimeout(timeout);
                const last = entries[entries.length - 1];
                if (last?.isIntersecting && last.intersectionRatio >= 0.5 && !document.hidden) {
                    timeout = setTimeout(() => {
                        if (!document.hidden) {
                            report(false);
                            observer.disconnect();
                        }
                    }, 1000);
                }
            }, { threshold: 0.5 });
            const update = () => {
                clearTimeout(timeout);
                observer.disconnect();
                if (!document.hidden && ref.current && slot.audience !== audience) {observer.observe(ref.current);}
            };
            update();
            document.addEventListener('visibilitychange', update);
            return () => {
                clearTimeout(timeout);
                observer.disconnect();
                document.removeEventListener('visibilitychange', update);
            };
        }
        let since = 0;
        let lastSample = 0;
        let disposed = false;
        const sample = () => {
            if (AppState.currentState !== 'active' || !ref.current) {
                since = 0;
                return;
            }
            ref.current.measureInWindow?.((x, y, w, h) => {
                if (disposed || AppState.currentState !== 'active') {return;}
                const now = Date.now();
                if (now - lastSample > 750) {since = 0;}
                lastSample = now;
                const visibleWidth = Math.max(0, Math.min(width, x + w) - Math.max(0, x));
                const visibleHeight = Math.max(0, Math.min(height, y + h) - Math.max(0, y));
                if (!(w > 0 && h > 0 && visibleWidth * visibleHeight >= w * h / 2)) {
                    since = 0;
                    return;
                }
                if (!since) {since = now;}
                if (now - since >= 1000) {
                    report(false);
                    stopWatching(sample);
                    measure.current = null;
                }
            });
        };
        measure.current = sample;
        waiting.add(sample);
        if (!interval) {interval = setInterval(() => waiting.forEach(check => check()), 350);}
        sample();
        return () => {
            disposed = true;
            measure.current = null;
            stopWatching(sample);
        };
    }, [active, height, key, report, slot, width]));
    return { ref, onLayout, onClick };
}
