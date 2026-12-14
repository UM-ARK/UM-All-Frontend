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
    LOCAL_CLUB_ARCHIVE_URL,
    GET,
    ARK_HARBOR_LOCAL,
} from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';
import EventCard from '../components/EventCard';
import HarborFeedCard from '../components/HarborFeedCard';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';

import axios from 'axios';
import Toast from 'react-native-simple-toast';
import moment from 'moment-timezone';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';
// import TouchableScale from '../../../../components/TouchableScale';
// import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

const PAGE_SIZE = 10;
// 本地推薦頁固定批次（後端固定批次，前端只傳 limit=8 取首頁）
const FEED_LIMIT = 8;
const FEED_GAP = scale(5);
const ARCHIVE_HEADER = { _id: 'feed:archive', type: 'ARCHIVE_HEADER' };
const getItemType = item => {
    if (item === ARCHIVE_HEADER) {return 'archiveHeader';}
    if (item.type === 'HARBOR_TOPIC') {return item.image_url ? 'photo' : 'text';}
    return item.um_event ? 'campus' : 'club';
};
const setItemSpan = (layout, item, index, columns) => {
    layout.span = item === ARCHIVE_HEADER ? columns : 1;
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
    ],
    [
        // { kind: 'harbor', excerptHeight: verticalScale(56) },
        { kind: 'event', imageRatio: 1, titleWidth: '84%' },
        { kind: 'event', imageRatio: 0.9, titleWidth: '64%' },
    ],
    [
        { kind: 'event', imageRatio: 0.86, titleWidth: '80%' },
        // { kind: 'harbor', excerptHeight: verticalScale(84) },
        { kind: 'event', imageRatio: 1, titleWidth: '70%' },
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

const orderEventList = (eventList, seen, previous = []) => {
    // 只檢查新一頁，避免每次續頁都重新處理整份回顧。
    const added = [];
    for (const item of eventList) {
        if (!item) {continue;}
        const key = getEventKey(item);
        if (seen.has(key)) {continue;}
        seen.add(key);
        added.push(normalizeEvent(item));
    }
    const uniqueEvents = previous.concat(added);
    if (LOCAL_FEED_URL) {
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
// 刷新可帶 previous=上批 json.session_id，讓服務端優先未見內容。
// 回包：json.message=success，content 陣列，has_more 布林，另帶 next_cursor / session_id。
// 原線上 API（num_of_item + page）維持兼容，走 else 分支。
const fetchEventPage = async ({ page, cursor, seed, previous, signal }) => {
    const useFeed = Boolean(LOCAL_FEED_URL);
    const response = await requestWithRetry(
        () => axios.get(LOCAL_FEED_URL || BASE_URI + GET.EVENT_INFO_ALL, {
            params: useFeed
                ? (cursor != null
                    // 下一頁只傳 cursor，後端固定批次
                    ? { cursor }
                    : {
                        seed,
                        harbor: ARK_HARBOR_LOCAL ? 'local' : 1,
                        limit: FEED_LIMIT,
                        ...(previous ? { previous } : {}),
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
        return {
            items,
            hasMore: useFeed ? json.has_more === true : items.length >= PAGE_SIZE,
            nextCursor: useFeed ? (json.next_cursor ?? null) : null,
            sessionId: useFeed ? (json.session_id ?? null) : null,
        };
    }
    if (String(json?.code) === '2') {
        return { items: [], hasMore: false, nextCursor: null, sessionId: null };
    }

    throw new Error('Invalid event response');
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

const EventPage = forwardRef(({ children, listRef, topPadding, bottomPadding, ...listProps }, ref) => {
    const navigation = useNavigation();
    const { theme } = useTheme();
    const { t, i18n } = useTranslation('common');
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
    const [archive, setArchive] = useState({ items: [], page: 0, hasMore: true });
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
    const listData = useMemo(() => archive.page
        ? eventRawList.concat(ARCHIVE_HEADER, archive.items)
        : eventRawList, [archive, eventRawList]);
    const header = useMemo(() => <View>{children}</View>, [children]);

    // 成功前不替換舊卡；成功後按已載入 ID 比較新增幾項（只代表本批多見幾項，不等於新發佈）
    const countNewItems = (incomingItems, existingItems) => {
        const prevKeys = new Set((existingItems || []).map(getEventKey));
        return (incomingItems || []).filter(
            item => !prevKeys.has(getEventKey(item)),
        ).length;
    };

    const loadFirstPage = useCallback(async (isManualRefresh = false) => {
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

        try {
            const [eventResult] = await Promise.allSettled([
                fetchEventPage({ page: 1, seed, previous, signal: controller.signal }),
                wait(MIN_LOADING_DURATION),
            ]);

            if (
                controller.signal.aborted ||
                requestGeneration !== requestGenerationRef.current
            ) {
                return;
            }

            if (eventResult.status === 'fulfilled') {
                const seen = new Set();
                const ordered = orderEventList(eventResult.value.items, seen);
                seenRef.current = seen;
                const addedCount = countNewItems(ordered, eventListRef.current);
                pageRef.current = 1;
                setArchive({ items: [], page: 0, hasMore: true });
                cursorRef.current = eventResult.value.nextCursor;
                if (eventResult.value.sessionId) {
                    sessionIdRef.current = eventResult.value.sessionId;
                }
                eventListRef.current = ordered;
                setEventRawList(ordered);
                setNoMoreData(!eventResult.value.hasMore);
                setLoadMoreError(false);
                // 下拉刷新才簡短提示；首屏靜默，避免打擾
                if (isManualRefresh && LOCAL_FEED_URL) {
                    if (addedCount > 0) {
                        Toast.show(t('今次有 {{count}} 項不同的推薦', { count: addedCount }));
                    } else {
                        Toast.show(t('暫時沒有新推薦'));
                    }
                }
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

    const loadMoreData = useCallback(async (openArchive = false) => {
        const inArchive = Boolean(LOCAL_CLUB_ARCHIVE_URL && noMoreData && archive.hasMore && (archive.page || openArchive));
        if (isLoading || firstPageControllerRef.current || (noMoreData && !inArchive) || loadingMoreRef.current) {
            return;
        }

        loadingMoreRef.current = true;
        setIsLoadingMore(true);
        setLoadMoreError(false);
        const requestGeneration = requestGenerationRef.current;
        const nextPage = pageRef.current + 1;
        // 下一頁只傳 cursor（後端固定批次）；線上舊 API 才用 page
        const cursor = LOCAL_FEED_URL ? cursorRef.current : null;
        if (!inArchive && LOCAL_FEED_URL && cursor == null) {
            loadingMoreRef.current = false;
            setIsLoadingMore(false);
            setNoMoreData(true);
            return;
        }
        const controller = new AbortController();
        loadMoreControllerRef.current = controller;

        try {
            if (inArchive) {
                const page = archive.page + 1;
                const { data } = await axios.get(LOCAL_CLUB_ARCHIVE_URL, {
                    params: { page }, signal: controller.signal, timeout: REQUEST_TIMEOUT,
                });
                if (controller.signal.aborted || requestGeneration !== requestGenerationRef.current) {
                    return;
                }
                if (data?.message !== 'success' || !Array.isArray(data.content) || typeof data.has_more !== 'boolean') {
                    throw new Error('Invalid archive response');
                }
                setArchive({ items: orderEventList(data.content, seenRef.current, archive.items), page, hasMore: data.has_more === true });
                return;
            }
            const result = await fetchEventPage({ page: nextPage, cursor, signal: controller.signal });
            if (
                controller.signal.aborted ||
                requestGeneration !== requestGenerationRef.current
            ) {
                return;
            }

            if (LOCAL_FEED_URL) {
                cursorRef.current = result.nextCursor;
                if (result.sessionId) {
                    sessionIdRef.current = result.sessionId;
                }
            } else {
                pageRef.current = nextPage;
            }
            const merged = orderEventList(result.items, seenRef.current, eventListRef.current);
            eventListRef.current = merged;
            setEventRawList(merged);
            const reachedEnd = !result.hasMore || (LOCAL_FEED_URL && result.nextCursor == null);
            setNoMoreData(reachedEnd);
        } catch (error) {
            if (!isCanceledRequest(error, controller.signal) && requestGeneration === requestGenerationRef.current) {
                if (LOCAL_FEED_URL && !inArchive && error.response?.status === 410) {
                    setLoadMoreError('expired');
                    Toast.show(t('推薦已過期，輕觸重新整理'));
                    return;
                }
                // 保留舊卡，底部轉為重試入口，輕觸即可重試
                setLoadMoreError(true);
                Toast.show(inArchive ? t('社團活動回顧載入失敗，請再試一次') : t('更多活動載入失敗，輕觸重試'));
            }
        } finally {
            if (requestGeneration === requestGenerationRef.current) {
                loadingMoreRef.current = false;
                setIsLoadingMore(false);
                loadMoreControllerRef.current = null;
            }
        }
    }, [archive, isLoading, noMoreData, t]);

    const onRefresh = useCallback(async () => {
        trigger();
        await loadFirstPage(true);
    }, [loadFirstPage]);

    const handleHarborTopicPress = useCallback(item => {
        if (!item?.topic_id) {return;}
        trigger();
        logToFirebase('funcUse', { funcName: 'home_harbor_topic' });
        // 帖卡一律站內開啟詳情，不跳外部瀏覽器
        navigation.navigate('HarborTopicDetail', {
            topicId: item.topic_id,
            topicTitle: item.title,
        });
    }, [navigation]);

    useImperativeHandle(ref, () => ({ onRefresh }), [onRefresh]);

    const handleEndReached = useCallback(() => {
        // 回顧須先由用戶開啟；失敗後只接受手動重試。
        if (!loadMoreError && listData.length > 0) {
            loadMoreData();
        }
    }, [listData.length, loadMoreData, loadMoreError]);

    // 首次載入推薦
    useEffect(() => {
        loadFirstPage();

        return () => {
            requestGenerationRef.current += 1;
            firstPageControllerRef.current?.abort();
            loadMoreControllerRef.current?.abort();
        };
    }, [loadFirstPage]);

    const renderLoadMoreView = () => {
        if (eventRawList.length === 0 && !sessionIdRef.current) {
            return null;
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
                            loadMoreData(noMoreData);
                        }}>
                        <Text style={{ ...uiStyle.defaultText, color: white, fontSize: scale(14) }}>
                            {loadMoreError === 'expired' ? t('推薦已過期，輕觸重新整理') : t('更多活動載入失敗，輕觸重試')}
                        </Text>
                    </ScalePressable>
                ) : noMoreData && LOCAL_CLUB_ARCHIVE_URL && archive.hasMore ? (
                    <ScalePressable style={s.loadMore} onPress={() => {
                        trigger();
                        loadMoreData(true);
                    }}>
                        <Text style={{ ...uiStyle.defaultText, color: white, fontSize: scale(14) }}>
                            {archive.page ? t('查看更多社團活動') : t('社團活動回顧')}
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
        if (item === ARCHIVE_HEADER) {
            return <Text style={s.archiveTitle}>{t('社團活動回顧')}</Text>;
        }
        return (
            <View style={s.cell}>
                {item.type === 'HARBOR_TOPIC' ? (
                    <HarborFeedCard data={item} cardWidth={cardWidth} onPress={handleHarborTopicPress} />
                ) : (
                    <EventCard data={item} cardWidth={cardWidth} inFeed />
                )}
            </View>
        );
    }, [cardWidth, handleHarborTopicPress, s, t]);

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
                    optimizeItemArrangement
                    numColumns={numColumns}
                    data={listData}
                    extraData={`${cardWidth}:${bg_color}:${i18n.resolvedLanguage || i18n.language}`}
                    keyExtractor={keyExtractor}
                    getItemType={getItemType}
                    overrideItemLayout={setItemSpan}
                    renderItem={renderItem}
                    maintainVisibleContentPosition={{ disabled: true }}
                    contentContainerStyle={{ paddingTop: topPadding + FEED_GAP, paddingBottom: bottomPadding }}
                    drawDistance={500}
                    onEndReached={handleEndReached}
                    onEndReachedThreshold={0.6}
                    ListHeaderComponent={header}
                    ListEmptyComponent={isLoading ? renderSkeletonPage() : sessionIdRef.current ? null : (
                        <Text style={s.archiveTitle}>活動資料暫時無法載入，請下拉刷新</Text>
                    )}
                    ListFooterComponent={
                        <View>
                            {noMoreData && LOCAL_CLUB_ARCHIVE_URL && !archive.page && sessionIdRef.current ? (
                                <Text style={s.archiveTitle}>
                                    {eventRawList.length ? t('已看完本輪推薦') : t('暫時沒有新推薦')}
                                </Text>
                            ) : null}
                            {renderLoadMoreView()}
                        </View>
                    }
                />
            </View>
        </View>
    );
});

export default memo(EventPage);
