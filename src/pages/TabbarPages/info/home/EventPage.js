import React, {
    useState,
    useEffect,
    forwardRef,
    useImperativeHandle,
    useRef,
    useCallback,
    useMemo,
    memo,
} from 'react';
import {
    View,
    StyleSheet,
    ActivityIndicator,
    useWindowDimensions,
} from 'react-native';
import { AnimatedFlashList } from '@shopify/flash-list';
import { useNavigation } from '@react-navigation/native';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import {
    BASE_URI,
    BASE_HOST,
    LOCAL_FEED_URL,
    CAMPUS_FEED_URL,
    CAMPUS_SANDBOX,
    GET,
    ARK_HARBOR_LOCAL,
} from '../../../../utils/pathMap';
import { feedHistory, isCampusCardRead } from '../../../../utils/campusSubscription';
import useFeedImpressions, { feedViewability } from './useFeedImpressions';
import { takePendingDigest } from '../../../../utils/campusDigest';
import { trigger } from '../../../../utils/trigger';
import EventCard from '../components/EventCard';
import { readAudience, useBulletinAudience } from '../utils/bulletinAudience';
import { BulletinCard } from '../BulletinPage';
import HarborFeedCard from '../components/HarborFeedCard';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';

import axios from 'axios';
import Toast from 'react-native-simple-toast';
import moment from 'moment-timezone';
import { useTranslation } from 'react-i18next';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { scale, verticalScale } from 'react-native-size-matters';
// import TouchableScale from '../../../../components/TouchableScale';
// import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

const PAGE_SIZE = 10;
// 本地推薦頁固定批次（後端固定批次，前端只傳 limit=8 取首頁）
const FEED_LIMIT = 8;
const FEED_GAP = scale(5);
// 推薦更新輪詢：前景聚焦每 120 秒檢查一次，保留位置、不重排直至點擊。
const FEED_POLL_INTERVAL = 120000;
// 正式推薦優先，本地相容；Web 兩者皆為空，走舊版。
const getFeedBase = () => CAMPUS_FEED_URL || LOCAL_FEED_URL;
const getFeedUpdatesUrl = base => base.replace(/recommended\/$/, 'updates/');
const getItemType = item => {
    if (item.type === 'um_bulletin') {return 'bulletin';}
    if (item.type === 'HARBOR_TOPIC') {return item.image_url ? 'photo' : 'text';}
    return item.um_event ? 'campus' : 'club';
};
const REQUEST_TIMEOUT = 8000;
const RETRY_DELAY = 600;
const MIN_LOADING_DURATION = 500;
const SKELETON_BORDER_RADIUS = scale(8);

// 各欄骨架卡配置（僅 ARK 活動；Harbor 骨架已暫時關閉）
const SKELETON_COLUMN_VARIANTS = [
    [
        { kind: 'event', imageRatio: 1, titleWidth: '88%' },
        // { kind: 'harbor', excerptHeight: verticalScale(72) },
        { kind: 'event', imageRatio: 0.78, titleWidth: '72%' },
        { kind: 'event', imageRatio: 0.92, titleWidth: '76%' },
    ],
    [
        // { kind: 'harbor', excerptHeight: verticalScale(56) },
        { kind: 'event', imageRatio: 1, titleWidth: '84%' },
        { kind: 'event', imageRatio: 0.9, titleWidth: '64%' },
        { kind: 'event', imageRatio: 0.82, titleWidth: '90%' },
    ],
    [
        { kind: 'event', imageRatio: 0.86, titleWidth: '80%' },
        // { kind: 'harbor', excerptHeight: verticalScale(84) },
        { kind: 'event', imageRatio: 1, titleWidth: '70%' },
        { kind: 'event', imageRatio: 0.94, titleWidth: '68%' },
    ],
];

const EventSkeletonCard = ({ cardWidth, imageRatio, titleWidth }) => {
    const { theme } = useTheme();
    const { white, tonal } = theme;
    const imageHeight = cardWidth * imageRatio;

    return (
        <View
            style={{
                backgroundColor: white,
                borderRadius: SKELETON_BORDER_RADIUS,
                width: cardWidth,
                overflow: 'hidden',
            }}>
            <View
                style={{
                    width: cardWidth,
                    height: imageHeight,
                    backgroundColor: tonal.primary15,
                }}
            />
            <View style={{ padding: scale(8) }}>
                <View
                    style={{
                        height: verticalScale(11),
                        width: titleWidth,
                        borderRadius: scale(4),
                        backgroundColor: tonal.primary15,
                    }}
                />
                <View
                    style={{
                        marginTop: verticalScale(6),
                        height: verticalScale(11),
                        width: '62%',
                        borderRadius: scale(4),
                        backgroundColor: tonal.primary08,
                    }}
                />
                <View
                    style={{
                        marginTop: verticalScale(10),
                        height: verticalScale(9),
                        width: '38%',
                        borderRadius: scale(4),
                        backgroundColor: tonal.primary08,
                    }}
                />
            </View>
        </View>
    );
};

// TODO: Harbor Card 暫時關閉，恢復時取消下列註釋
// const HarborSkeletonCard = ({ cardWidth, excerptHeight }) => {
//     const { theme } = useTheme();
//     const { white, tonal } = theme;
//
//     return (
//         <View
//             style={{
//                 backgroundColor: tonal.primary15,
//                 borderRadius: SKELETON_BORDER_RADIUS,
//                 margin: scale(5),
//                 width: cardWidth,
//                 overflow: 'hidden',
//             }}>
//             <View
//                 style={{
//                     marginTop: verticalScale(13),
//                     marginHorizontal: scale(8),
//                     marginBottom: verticalScale(8),
//                 }}>
//                 <View
//                     style={{
//                         height: excerptHeight,
//                         borderRadius: scale(4),
//                         backgroundColor: tonal.primary08,
//                     }}
//                 />
//             </View>
//             <View
//                 style={{
//                     backgroundColor: white,
//                     paddingTop: verticalScale(8),
//                     paddingBottom: verticalScale(10),
//                     paddingHorizontal: scale(8),
//                     borderBottomStartRadius: SKELETON_BORDER_RADIUS,
//                     borderBottomEndRadius: SKELETON_BORDER_RADIUS,
//                 }}>
//                 <View
//                     style={{
//                         height: verticalScale(11),
//                         width: '86%',
//                         borderRadius: scale(4),
//                         backgroundColor: tonal.primary15,
//                     }}
//                 />
//                 <View
//                     style={{
//                         marginTop: verticalScale(6),
//                         height: verticalScale(11),
//                         width: '58%',
//                         borderRadius: scale(4),
//                         backgroundColor: tonal.primary08,
//                     }}
//                 />
//                 <View
//                     style={{
//                         marginTop: verticalScale(10),
//                         flexDirection: 'row',
//                         alignItems: 'center',
//                         justifyContent: 'space-between',
//                     }}>
//                     <View
//                         style={{
//                             width: verticalScale(12),
//                             height: verticalScale(12),
//                             borderRadius: scale(50),
//                             backgroundColor: tonal.primary15,
//                         }}
//                     />
//                     <View
//                         style={{
//                             height: verticalScale(8),
//                             width: '28%',
//                             borderRadius: scale(4),
//                             backgroundColor: tonal.primary08,
//                         }}
//                     />
//                 </View>
//             </View>
//         </View>
//     );
// };

const wait = duration => new Promise(resolve => setTimeout(resolve, duration));

const isCanceledRequest = (error, signal) => {
    return signal?.aborted || error?.code === 'ERR_CANCELED' || axios.isCancel(error);
};

const requestWithRetry = async (request, signal, retries = 1) => {
    let lastError;

    for (let attempt = 0; attempt <= retries; attempt++) {
        if (signal?.aborted) {
            const canceledError = new Error('Request canceled');
            canceledError.code = 'ERR_CANCELED';
            throw canceledError;
        }

        try {
            return await request();
        } catch (error) {
            if (isCanceledRequest(error, signal) || error.response?.status === 410) {
                throw error;
            }

            lastError = error;
            if (attempt < retries) {
                await wait(RETRY_DELAY);
            }
        }
    }

    throw lastError;
};

const normalizeEvent = item => {
    if (!item || typeof item.cover_image_url !== 'string') {
        return item;
    }

    const isAbsoluteUrl = /^https?:\/\//i.test(item.cover_image_url);
    return {
        ...item,
        cover_image_url: isAbsoluteUrl
            ? item.cover_image_url
            : BASE_HOST + item.cover_image_url,
    };
};

const getEventKey = item => {
    return item?._id || item?.id || `${item?.title}-${item?.startdatetime}`;
};

const orderEventList = (eventList, seen, previous = [], prioritiseUnread = true) => {
    // 只檢查新一頁，避免每次續頁都重新處理整份回顧。
    const added = [];
    for (const item of eventList) {
        if (!item) {continue;}
        const key = getEventKey(item);
        if (seen.has(key)) {continue;}
        seen.add(key);
        added.push(normalizeEvent(item));
    }
    // 只在收取新一批卡片時調整同類位置，保留推送置頂、社團名額和目前捲動位置。
    if (getFeedBase() && prioritiseUnread && !added.some(item => item.feed_signal)) {
        const slots = new Map();
        added.forEach((item, index) => {
            const kind = item.feed_category || item.type;
            if (!slots.has(kind)) {slots.set(kind, []);}
            slots.get(kind).push(index);
        });
        slots.forEach(indices => {
            const items = indices.map(index => added[index]);
            items.sort((a, b) => Number(isCampusCardRead(a)) - Number(isCampusCardRead(b)));
            indices.forEach((index, i) => {added[index] = items[i];});
        });
    }
    const uniqueEvents = previous.concat(added);
    if (getFeedBase()) {
        return uniqueEvents;
    }
    const now = moment();
    const activeEvents = [];
    const finishedEvents = [];

    uniqueEvents.forEach(item => {
        if (item?.enddatetime && now.isBefore(moment(item.enddatetime))) {
            activeEvents.push(item);
        } else {
            finishedEvents.push(item);
        }
    });

    return activeEvents.concat(finishedEvents);
};

const keyExtractor = item => String(getEventKey(item));

// LOCAL_FEED_URL（本地推薦頁）協議：
// 首頁傳 seed=Date.now()、limit=8、harbor=local（沙盒）或 1（公開站）；下一頁只傳 cursor=上次 json.next_cursor；
// 首批以 POST 正文傳入曝光及已讀記錄。舊服務只支援 GET，沿用 previous。
// 回包：json.message=success，content 陣列，has_more 布林，另帶 next_cursor / session_id。
// 正式推薦（CAMPUS_FEED_URL）首批回包另帶整數 revision；同級 updates/?since=數字 回 {total, revision}；
// 點擊浮動刷新帶 since=原 revision、可選 focus=keys；Web 保持舊版，走 else 分支。
// 原線上 API（num_of_item + page）維持兼容，走 else 分支。
const fetchEventPage = async ({ page, cursor, seed, previous, signal, since, focus }) => {
    const feedBase = getFeedBase();
    const useFeed = Boolean(feedBase);
    const history = useFeed && cursor == null ? await feedHistory() : null;
    const audience = useFeed && !cursor ? await readAudience() : null;
    const requestPage = async config => {
        if (history) {
            try {
                return await axios.post(feedBase, history, { ...config, withCredentials: false });
            } catch (error) {
                if (error.response?.status !== 405) {throw error;}
            }
        }
        return axios.get(feedBase || BASE_URI + GET.EVENT_INFO_ALL, config);
    };
    const response = await requestWithRetry(
        () => requestPage({
            params: useFeed
                ? (cursor != null
                    // 下一頁只傳 cursor，後端固定批次
                    ? { cursor }
                    : {
                        seed,
                        harbor: CAMPUS_SANDBOX || ARK_HARBOR_LOCAL ? 'local' : 1,
                        limit: FEED_LIMIT,
                        ...(audience ? { bulletin_audience: audience } : {}),
                        text_events: 1,
                        ...(previous ? { previous } : {}),
                        ...(since != null ? { since } : {}),
                        ...(focus ? { focus } : {}),
                    })
                : {
                    num_of_item: PAGE_SIZE,
                    page,
                },
            signal,
            timeout: REQUEST_TIMEOUT,
        }),
        signal,
    );
    const json = response.data;

    if (useFeed && (!Array.isArray(json?.content) || !json.session_id ||
        typeof json.has_more !== 'boolean' || (json.has_more && !json.next_cursor))) {
        throw new Error('Invalid recommendation batch');
    }
    if (json?.message === 'success') {
        const items = Array.isArray(json.content) ? json.content : [];
        const revision = Number.isInteger(json?.revision) ? json.revision : null;
        return {
            items,
            recommendedCount: json.recommended_count,
            hasMore: useFeed ? json.has_more === true : items.length >= PAGE_SIZE,
            nextCursor: useFeed ? (json.next_cursor ?? null) : null,
            sessionId: useFeed ? (json.session_id ?? null) : null,
            revision,
        };
    }
    if (String(json?.code) === '2') {
        return { items: [], hasMore: false, nextCursor: null, sessionId: null, revision: null };
    }

    throw new Error('Invalid event response');
};

// 同級 updates 檢查：GET <feedBase>updates/?since=數字，回 {total, revision}；只記數，不重排。
const fetchFeedUpdates = async ({ base, since, signal }) => {
    const response = await axios.get(getFeedUpdatesUrl(base), {
        params: { since },
        signal,
        timeout: REQUEST_TIMEOUT,
    });
    const json = response.data;
    const total = typeof json?.total === 'number' ? json.total : 0;
    const revision = Number.isInteger(json?.revision) ? json.revision : null;
    return { total, revision };
};

// TODO: Harbor Card 暫時關閉，恢復時取消下列註釋
// const fetchHarborTopics = async signal => {
//     const response = await requestWithRetry(
//         () => axios.get(ARK_HARBOR_LATEST, {
//             signal,
//             timeout: REQUEST_TIMEOUT,
//         }),
//         signal,
//     );
//     const topics = response.data?.topic_list?.topics;
//
//     if (!Array.isArray(topics)) {
//         throw new Error('Invalid Harbor response');
//     }
//
//     const visibleTopics = topics.filter(item => item?.pinned === false);
//     const sampledTopics = lodash.sampleSize(visibleTopics, 12);
//     return lodash.uniqBy(
//         lodash.shuffle(sampledTopics).map(item => ({ ...item, type: 'harbor' })),
//         'id',
//     );
// };

const EventPage = forwardRef(({ active, digestVersion, children, listRef, topPadding, bottomPadding, ...listProps }, ref) => {
    const navigation = useNavigation();
    const { theme } = useTheme();
    const { t, i18n } = useTranslation('common');
    const reducedMotion = useAppReducedMotion();
    const { black, white, themeColor, viewShadow, bg_color } = theme;
    const s = useMemo(() => StyleSheet.create({
        container: {
            flex: 1,
            width: '100%',
            backgroundColor: bg_color,
            alignItems: 'center',
        },
        cell: {
            alignItems: 'center',
            paddingBottom: FEED_GAP,
        },
        waterFlowContainer: {
            flexDirection: 'row',
            width: '100%',
            columnGap: FEED_GAP,
            paddingVertical: FEED_GAP,
            alignItems: 'flex-start',
            // 以內容寬度置中，避免 flex:1 把多餘空白擠到兩欄中間
            justifyContent: 'center',
        },
        archiveTitle: {
            ...uiStyle.defaultText,
            color: black.third,
            textAlign: 'center',
            fontSize: scale(13),
            marginVertical: scale(10),
        },
        loadMore: {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: themeColor,
            paddingHorizontal: scale(10),
            paddingVertical: scale(10),
            borderRadius: scale(15),
            marginBottom: scale(5),
            ...viewShadow,
        },
    }), [bg_color, black.third, themeColor, viewShadow]);

    const [eventRawList, setEventRawList] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [loadMoreError, setLoadMoreError] = useState(false);
    const [noMoreData, setNoMoreData] = useState(true);
    const [containerWidth, setContainerWidth] = useState(0);
    const windowLayout = useWindowDimensions();
    const pageRef = useRef(1);
    // 下一頁沿用游標，刷新時傳回上一批的識別碼。
    const cursorRef = useRef(null);
    const sessionIdRef = useRef(null);
    // 正式／本地推薦共用 revision：首批整數；updates/?since 輪詢只記數，不重排直至點擊。
    const revisionRef = useRef(null);
    const updatesControllerRef = useRef(null);
    const focusKeysRef = useRef(null);
    const [audience] = useBulletinAudience();
    const loadedAudience = useRef(null);
    const [pendingTotal, setPendingTotal] = useState(0);
    // 舊卡快照：刷新成功前不替換，成功後按 ID 比較新增幾項（不誤稱為新發佈）
    const eventListRef = useRef([]);
    const seenRef = useRef(new Set());
    const requestGenerationRef = useRef(0);
    const firstPageControllerRef = useRef(null);
    const loadMoreControllerRef = useRef(null);
    const loadingMoreRef = useRef(false);

    const numColumns = windowLayout.width > windowLayout.height ? 3 : 2;
    // 每個欄位左右各留半個間距，列表外側再補半個間距。
    const listWidth = Math.min((containerWidth || windowLayout.width) - FEED_GAP, (scale(220) + FEED_GAP) * numColumns);
    const cardWidth = listWidth / numColumns - FEED_GAP;
    // 刷新途中或網絡失敗時，舊批次也須遵守目前的顯示偏好。
    const listData = useMemo(() => {
        if (audience === 'all') {return eventRawList;}
        return eventRawList.filter(item => item.type !== 'um_bulletin' ||
            item.bulletin?.audiences?.includes(audience));
    }, [eventRawList, audience]);
    const onViewableItemsChanged = useFeedImpressions(active && Boolean(getFeedBase()), listData, sessionIdRef.current);
    const header = useMemo(() => <View>{children}</View>, [children]);

    const loadFirstPage = useCallback(async (options) => {
        updatesControllerRef.current?.abort();
        const requestGeneration = ++requestGenerationRef.current;
        firstPageControllerRef.current?.abort();
        loadMoreControllerRef.current?.abort();

        const controller = new AbortController();
        firstPageControllerRef.current = controller;
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
        setIsLoading(true);
        // 首頁 seed 每次刷新重取；previous 帶上批 session_id 令服務端優先未見內容
        const seed = Date.now();
        const previous = sessionIdRef.current;
        // 點擊浮動刷新帶 since=原 revision、可選 focus=keys；冷啟動 focus 來自 takePendingDigest。
        const since = options?.since ?? undefined;
        const focus = options?.focus ?? focusKeysRef.current ?? undefined;

        try {
            const [eventResult] = await Promise.allSettled([
                fetchEventPage({ page: 1, seed, previous, signal: controller.signal, since, focus }),
                wait(MIN_LOADING_DURATION),
            ]);

            if (
                controller.signal.aborted ||
                requestGeneration !== requestGenerationRef.current
            ) {
                return;
            }

            if (eventResult.status === 'fulfilled') {
                if (options?.manual && eventResult.value.recommendedCount === 0 &&
                    eventListRef.current.length && sessionIdRef.current && !options.expired) {
                    Toast.show(t('暫時沒有新推薦'));
                    return;
                }
                const seen = new Set();
                const ordered = orderEventList(eventResult.value.items, seen, [], !focus && since == null);
                seenRef.current = seen;
                pageRef.current = 1;
                cursorRef.current = eventResult.value.nextCursor;
                if (eventResult.value.sessionId) {
                    sessionIdRef.current = eventResult.value.sessionId;
                }
                if (Number.isInteger(eventResult.value.revision)) {
                    revisionRef.current = eventResult.value.revision;
                }
                // 刷新成功才清掉浮動提示；成功前保留舊卡與位置。
                focusKeysRef.current = null;
                setPendingTotal(0);
                eventListRef.current = ordered;
                setEventRawList(ordered);
                setNoMoreData(!eventResult.value.hasMore);
                setLoadMoreError(false);
            }
            if (eventResult.status === 'rejected') {
                Toast.show(t('活動資料載入失敗，請檢查網絡後再試', { ns: 'common' }));
            }
        } finally {
            if (requestGeneration === requestGenerationRef.current) {
                setIsLoading(false);
                firstPageControllerRef.current = null;
            }
        }
    }, [t]);

    const loadMoreData = useCallback(async () => {
        if (isLoading || firstPageControllerRef.current || noMoreData || loadingMoreRef.current) {
            return;
        }

        loadingMoreRef.current = true;
        setIsLoadingMore(true);
        setLoadMoreError(false);
        const requestGeneration = requestGenerationRef.current;
        const nextPage = pageRef.current + 1;
        // 下一頁只傳 cursor（後端固定批次）；線上舊 API 才用 page
        const feedBase = getFeedBase();
        const cursor = feedBase ? cursorRef.current : null;
        if (feedBase && cursor == null) {
            loadingMoreRef.current = false;
            setIsLoadingMore(false);
            setNoMoreData(true);
            return;
        }
        const controller = new AbortController();
        loadMoreControllerRef.current = controller;

        try {
            const result = await fetchEventPage({ page: nextPage, cursor, signal: controller.signal });
            if (
                controller.signal.aborted ||
                requestGeneration !== requestGenerationRef.current
            ) {
                return;
            }

            if (feedBase) {
                cursorRef.current = result.nextCursor;
                if (result.sessionId) {
                    sessionIdRef.current = result.sessionId;
                }
                if (Number.isInteger(result.revision)) {
                    revisionRef.current = result.revision;
                }
            } else {
                pageRef.current = nextPage;
            }
            const merged = orderEventList(result.items, seenRef.current, eventListRef.current);
            eventListRef.current = merged;
            setEventRawList(merged);
            const reachedEnd = !result.hasMore || (feedBase && result.nextCursor == null);
            setNoMoreData(reachedEnd);
        } catch (error) {
            if (!isCanceledRequest(error, controller.signal) && requestGeneration === requestGenerationRef.current) {
                if (feedBase && error.response?.status === 410) {
                    setLoadMoreError('expired');
                    Toast.show(t('推薦已過期，輕觸重新整理'));
                    return;
                }
                // 保留舊卡，底部轉為重試入口，輕觸即可重試
                setLoadMoreError(true);
                Toast.show(t('更多活動載入失敗，輕觸重試'));
            }
        } finally {
            if (requestGeneration === requestGenerationRef.current) {
                loadingMoreRef.current = false;
                setIsLoadingMore(false);
                loadMoreControllerRef.current = null;
            }
        }
    }, [isLoading, noMoreData, t]);

    const onRefresh = useCallback(async () => {
        trigger();
        logToFirebase('campus_feed_refresh', {
            trigger: loadMoreError === 'expired' ? 'expired' : 'pull',
        });
        focusKeysRef.current = null;
        await loadFirstPage({ manual: true, expired: loadMoreError === 'expired' });
    }, [loadFirstPage, loadMoreError]);

    const scrollToTop = useCallback(() => {
        listRef?.current?.scrollToOffset?.({ offset: 0, animated: !reducedMotion });
    }, [listRef, reducedMotion]);

    // 點擊浮動 ↑ 刷新：帶 since=原 revision、可選 focus=keys，刷新回頂。
    const handlePendingPress = useCallback(async (triggerSource = 'update_prompt') => {
        const pendingBucket = pendingTotal <= 0
            ? '0'
            : pendingTotal === 1
                ? '1'
                : pendingTotal <= 5
                    ? '2-5'
                    : '6+';
        logToFirebase('campus_feed_update_prompt_click', {
            trigger: triggerSource,
            pending_count_bucket: pendingBucket,
        });
        const since = Number.isInteger(revisionRef.current) ? revisionRef.current : undefined;
        const focus = focusKeysRef.current || undefined;
        trigger();
        await loadFirstPage(since != null || focus ? { since, focus } : undefined);
        scrollToTop();
    }, [loadFirstPage, scrollToTop, pendingTotal]);

    const handleHarborTopicPress = useCallback(item => {
        if (!item?.topic_id) {return;}
        trigger();
        logToFirebase('funcUse', { funcName: 'home_harbor_topic' });
        logToFirebase('clickEvent', { content_type: 'harbor_topic', source: 'info_feed' });
        // 帖卡一律站內開啟詳情，不跳外部瀏覽器
        navigation.navigate('HarborTopicDetail', {
            topicId: item.topic_id,
            topicTitle: item.title,
        });
    }, [navigation]);

    useImperativeHandle(ref, () => ({ onRefresh }), [onRefresh]);

    const handleEndReached = useCallback(() => {
        // 失敗後只接受手動重試。
        if (!loadMoreError && listData.length > 0) {
            loadMoreData();
        }
    }, [listData.length, loadMoreData, loadMoreError]);

    const startedRef = useRef(false);
    useEffect(() => () => {
        startedRef.current = false;
        requestGenerationRef.current += 1;
        firstPageControllerRef.current?.abort();
        loadMoreControllerRef.current?.abort();
    }, []);

    // 更新輪詢本體：回傳 {total, revision} 或 null。
    const checkForUpdatesNow = useCallback(async () => {
        const base = getFeedBase();
        const since = revisionRef.current;
        if (!base || !Number.isInteger(since) || firstPageControllerRef.current) {
            return null;
        }
        if (updatesControllerRef.current) {
            return null;
        }
        const controller = new AbortController();
        updatesControllerRef.current = controller;
        try {
            const { total, revision } = await fetchFeedUpdates({ base, since, signal: controller.signal });
            if (!controller.signal.aborted && revisionRef.current === since) {
                setPendingTotal(total);
            }
            return { total, revision };
        } catch {
            // 背景更新失敗時保留原有提示，下次輪詢再試。
            return null;
        } finally {
            if (updatesControllerRef.current === controller) {
                updatesControllerRef.current = null;
            }
        }
    }, []);

    // 只在推薦頁可見時取走摘要。失焦時保留列表與捲動位置。
    useEffect(() => {
        if (!active || !audience) {return undefined;}
        const base = getFeedBase();
        const pendingDigest = takePendingDigest();
        const focus = pendingDigest?.keys || null;
        const initial = !startedRef.current || (loadedAudience.current &&
            loadedAudience.current !== audience);
        loadedAudience.current = audience;
        startedRef.current = true;
        let disposed = false;
        if (pendingDigest) {
            logToFirebase('campus_digest_open', { entry: pendingDigest.entry });
        }
        if (initial || focus) {
            focusKeysRef.current = focus;
            loadFirstPage({ focus }).then(() => {
                if (focus && !disposed) {scrollToTop();}
            });
        }
        if (!base) {return undefined;}

        const checkForUpdates = async () => {
            if (disposed) {return;}
            await checkForUpdatesNow();
        };
        if (!initial && !focus) {checkForUpdates();}
        const timer = setInterval(checkForUpdates, FEED_POLL_INTERVAL);
        return () => {
            disposed = true;
            clearInterval(timer);
            updatesControllerRef.current?.abort();
            updatesControllerRef.current = null;
        };
    }, [active, audience, digestVersion, loadFirstPage, scrollToTop, checkForUpdatesNow]);

    const renderLoadMoreView = () => {
        if (eventRawList.length === 0 && !sessionIdRef.current) {
            return null;
        }
        const feedBase = getFeedBase();
        // 看完本輪仍可手動刷新，沒有新內容時不顯示更新數字。
        if (noMoreData && feedBase && !isLoadingMore && !loadMoreError) {
            return (
                <View
                    style={{
                        justifyContent: 'center', alignItems: 'center',
                        marginTop: scale(10), marginBottom: scale(20),
                    }}>
                    <ScalePressable
                        style={s.loadMore}
                        onPress={() => handlePendingPress('top_refresh')}>
                        <Text style={{ ...uiStyle.defaultText, color: white, fontSize: scale(14) }}>
                            {t('回到頂部並刷新')}
                        </Text>
                    </ScalePressable>
                </View>
            );
        }

        return (
            <View
                style={{
                    justifyContent: 'center', alignItems: 'center',
                    marginTop: scale(10), marginBottom: scale(20),
                }}>
                {isLoadingMore ? (
                    <ActivityIndicator size="small" color={themeColor} />
                ) : loadMoreError ? (
                    <ScalePressable
                        style={s.loadMore}
                        onPress={() => {
                            if (loadMoreError === 'expired') {
                                onRefresh();
                                return;
                            }
                            trigger();
                            loadMoreData();
                        }}>
                        <Text style={{ ...uiStyle.defaultText, color: white, fontSize: scale(14) }}>
                            {loadMoreError === 'expired' ? t('推薦已過期，輕觸重新整理') : t('更多活動載入失敗，輕觸重試')}
                        </Text>
                    </ScalePressable>
                ) : noMoreData ? (
                    <View style={{ alignItems: 'center' }}>
                        <Text style={{ ...uiStyle.defaultText, color: black.third, textAlign: 'center', fontSize: scale(12) }}>
                            恭喜你，達成『刨根問底』成就~
                        </Text>
                        <Text style={{ ...uiStyle.defaultText, color: black.third, fontSize: scale(12) }}>[]~(￣▽￣)~*</Text>
                    </View>
                ) : (
                    <ScalePressable
                        style={s.loadMore}
                        onPress={() => {
                            trigger();
                            loadMoreData();
                        }}>
                        <Text style={{ ...uiStyle.defaultText, color: white, fontSize: scale(14) }}>
                            {t('載入更多活動')}
                        </Text>
                    </ScalePressable>
                )}
            </View>
        );
    };

    const renderItem = useCallback(({ item }) => {
        return (
            <View style={s.cell}>
                {item.type === 'um_bulletin' ? (
                    <BulletinCard item={item.bulletin} cardWidth={cardWidth} />
                ) : item.type === 'HARBOR_TOPIC' ? (
                    <HarborFeedCard data={item} cardWidth={cardWidth} onPress={handleHarborTopicPress} />
                ) : (
                    <EventCard data={item} cardWidth={cardWidth} inFeed />
                )}
            </View>
        );
    }, [cardWidth, handleHarborTopicPress, s]);

    // 首頁載入骨架：僅 ARK 活動卡（Harbor 骨架已暫時關閉）
    const renderSkeletonPage = () => (
        <View style={s.waterFlowContainer}>
            {Array.from({ length: numColumns }, (_, columnIndex) => {
                const variants =
                    SKELETON_COLUMN_VARIANTS[columnIndex] ||
                    SKELETON_COLUMN_VARIANTS[0];
                return (
                    <View
                        key={`skeleton-col-${columnIndex}`}
                        style={{ alignItems: 'center', rowGap: FEED_GAP }}>
                        {variants.map((item, itemIndex) =>
                            // item.kind === 'harbor' ? (
                            //     <HarborSkeletonCard
                            //         key={`skeleton-harbor-${columnIndex}-${itemIndex}`}
                            //         cardWidth={cardWidth}
                            //         excerptHeight={item.excerptHeight}
                            //     />
                            // ) : (
                                <EventSkeletonCard
                                    key={`skeleton-event-${columnIndex}-${itemIndex}`}
                                    cardWidth={cardWidth}
                                    imageRatio={item.imageRatio}
                                    titleWidth={item.titleWidth}
                                />
                            // ),
                        )}
                    </View>
                );
            })}
        </View>
    );

    // TODO: Harbor Card 暫時關閉，恢復時取消下列註釋
    // // 渲染harbor的消息
    // const renderHarborMessage = (item) => {
    //     // unicode_title    直接返回對應的Emoji
    //     // title            例如:heart_eyes:以字符串形式返回
    //     // excerpt          主題內容
    //     // id               主題ID
    //     // like_count       點讚數
    //     // highest_post_number 回復數
    //     // views            瀏覽數
    //     // pinned           是否置頂
    //     const pinColor = black.third;
    //     const cleanExcerpt = item.excerpt ? item.excerpt.replace(/:[a-zA-Z0-9_+-]+:/g, '') : '';
    //     const borderRadius = scale(8);
    //     const borderTopRadiusStyle = item.excerpt ? null : {
    //         borderTopStartRadius: borderRadius, borderTopEndRadius: borderRadius,
    //     };
    //
    //     return (
    //         <TouchableScale style={{
    //             backgroundColor: `${themeColor}15`,
    //             borderRadius,
    //             margin: scale(5),
    //             width: cardWidth,
    //             alignItems: 'flex-start', justifyContent: 'center',
    //         }}
    //             onPress={() => handleHarborTopicPress(item)}
    //         >
    //             {/* 帖子內容 */}
    //             {item.excerpt && (
    //                 <View style={{
    //                     marginTop: verticalScale(13), marginHorizontal: scale(8),
    //                     paddingHorizontal: verticalScale(5), paddingBottom: verticalScale(5),
    //                 }}>
    //                     <Text style={{
    //                         ...uiStyle.defaultText, fontSize: verticalScale(10), color: themeColor,
    //                         lineHeight: verticalScale(16),
    //                     }} numberOfLines={5}>
    //                         {cleanExcerpt}
    //                     </Text>
    //                 </View>
    //             )}
    //
    //             <View style={{
    //                 marginTop: item.excerpt ? verticalScale(5) : null,
    //                 paddingTop: verticalScale(5),
    //                 backgroundColor: white,
    //                 paddingBottom: verticalScale(10), paddingHorizontal: scale(8),
    //                 borderBottomEndRadius: borderRadius, borderBottomStartRadius: borderRadius,
    //                 ...borderTopRadiusStyle,
    //             }}>
    //                 {/* 帖子標題 */}
    //                 <Text style={{
    //                     ...uiStyle.defaultText, fontWeight: '500', fontSize: verticalScale(11), color: black.second,
    //                     textAlign: 'left',
    //                     lineHeight: verticalScale(16),
    //                 }} numberOfLines={4}>
    //                     {item.unicode_title ? item.unicode_title : item.title}
    //                 </Text>
    //
    //                 {/* 底部Pin */}
    //                 <View style={{
    //                     marginTop: verticalScale(5),
    //                     flexDirection: 'row', width: '100%',
    //                     alignItems: 'center', justifyContent: 'space-between',
    //                 }}>
    //                     {/* 用戶頭像 */}
    //                     <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start' }}>
    //                         <Image
    //                             source={{ uri: ARK_HARBOR_AVATAR(item.last_poster_username) }}
    //                             style={{
    //                                 width: verticalScale(12), height: verticalScale(12),
    //                                 borderRadius: scale(50),
    //                                 backgroundColor: white,
    //                             }}
    //                             contentFit="cover"
    //                         />
    //                         <Text style={{
    //                             marginLeft: scale(2), ...uiStyle.defaultText, color: black.third,
    //                             fontSize: verticalScale(8), fontStyle: 'italic',
    //                             flexShrink: 1, textAlign: 'left',
    //                         }} numberOfLines={1}>
    //                             {item.last_poster_username}
    //                         </Text>
    //                     </View>
    //
    //                     {/* 點讚等資訊 */}
    //                     <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' }}>
    //                         {/* 點讚數 回復數 瀏覽數 */}
    //                         <View style={{ flexDirection: 'row' }}>
    //                             {item?.like_count > 0 && (
    //                                 <View style={{
    //                                     marginLeft: scale(5),
    //                                     alignItems: 'center', justifyContent: 'center', flexDirection: 'row',
    //                                 }}>
    //                                     <MaterialCommunityIcons name="thumb-up-outline" size={verticalScale(10)} color={pinColor} style={{ marginRight: scale(1) }} />
    //                                     <Text style={{ ...uiStyle.defaultText, fontSize: verticalScale(8), color: pinColor }}>
    //                                         {item.like_count}
    //                                     </Text>
    //                                 </View>
    //                             )}
    //
    //                             {item?.highest_post_number > 1 && (
    //                                 <View style={{
    //                                     marginLeft: scale(5),
    //                                     alignItems: 'center', justifyContent: 'center', flexDirection: 'row',
    //                                 }}>
    //                                     <MaterialCommunityIcons name="comment-outline" size={verticalScale(10)} color={pinColor} style={{ marginRight: scale(1) }} />
    //                                     <Text style={{ ...uiStyle.defaultText, fontSize: verticalScale(8), color: pinColor }}>
    //                                         {item.highest_post_number}
    //                                     </Text>
    //                                 </View>
    //                             )}
    //
    //                             {item?.views > 0 && (
    //                                 <View style={{
    //                                     marginLeft: scale(5),
    //                                     alignItems: 'center', justifyContent: 'center', flexDirection: 'row',
    //                                 }}>
    //                                     <MaterialCommunityIcons name="eye-outline" size={verticalScale(10)} color={pinColor} style={{ marginRight: scale(1) }} />
    //                                     <Text style={{ ...uiStyle.defaultText, fontSize: verticalScale(8), color: pinColor }}>
    //                                         {item.views}
    //                                     </Text>
    //                                 </View>
    //                             )}
    //                         </View>
    //                     </View>
    //                 </View>
    //             </View>
    //
    //         </TouchableScale>
    //     );
    // };

    return (
        <View
            onLayout={({ nativeEvent }) => setContainerWidth(nativeEvent.layout.width)}
            style={s.container}>
            <View style={{ flex: 1, width: listWidth }}>
                <AnimatedFlashList
                    {...listProps}
                    ref={listRef}
                    masonry
                    optimizeItemArrangement={false}
                    numColumns={numColumns}
                    data={listData}
                    viewabilityConfig={feedViewability}
                    onViewableItemsChanged={onViewableItemsChanged}
                    extraData={`${cardWidth}:${bg_color}:${i18n.resolvedLanguage || i18n.language}`}
                    keyExtractor={keyExtractor}
                    getItemType={getItemType}
                    renderItem={renderItem}
                    maintainVisibleContentPosition={{ disabled: true }}
                    contentContainerStyle={{ paddingTop: topPadding + FEED_GAP, paddingBottom: bottomPadding }}
                    drawDistance={500}
                    onEndReached={handleEndReached}
                    onEndReachedThreshold={0.6}
                    ListHeaderComponent={header}
                    ListEmptyComponent={isLoading ? renderSkeletonPage() : eventRawList.length === 0 ? (
                        <Text style={s.archiveTitle}>{sessionIdRef.current ? t('暫時沒有新推薦') : '活動資料暫時無法載入，請下拉刷新'}</Text>
                    ) : null}
                    ListFooterComponent={renderLoadMoreView()}
                />
                {pendingTotal > 0 ? (
                    <View
                        pointerEvents="box-none"
                        style={{
                            position: 'absolute',
                            top: topPadding + scale(8),
                            left: 0,
                            right: 0,
                            alignItems: 'center',
                            zIndex: 10,
                        }}>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('↑ 有 {{count}} 則更新', { count: pendingTotal })}
                            onPress={() => handlePendingPress('update_prompt')}
                            style={{
                                backgroundColor: themeColor,
                                paddingHorizontal: scale(12),
                                paddingVertical: scale(8),
                                borderRadius: scale(18),
                                ...viewShadow,
                            }}>
                            <Text style={{ ...uiStyle.defaultText, color: white, fontSize: scale(13) }}>
                                {t('↑ 有 {{count}} 則更新', { count: pendingTotal })}
                            </Text>
                        </ScalePressable>
                    </View>
                ) : null}
            </View>
        </View>
    );
});

export default memo(EventPage);
