import React from 'react';
import {
    ActivityIndicator,
    Animated,
    Alert,
    Pressable,
    RefreshControl,
    StyleSheet,
    View,
} from 'react-native';

import {isLiquidGlassSupported} from '../../../../utils/glassEffect';
import {HeaderHeightContext} from '@react-navigation/elements';
import {FlashList} from '@shopify/flash-list';
import PagerView from 'react-native-pager-view';
import {Image} from 'expo-image';
import {useTranslation} from 'react-i18next';
import Toast from 'react-native-simple-toast';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {scale, verticalScale} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import SegmentedTabControl from '../../../../components/SegmentedTabControl';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import {useHarborSession} from '../../../../contexts/HarborSessionContext';
import {logHarborOperation} from '../../../../utils/harbor/harborAnalytics';
import {openLink} from '../../../../utils/browser';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {
    calculateHarborInboxUnreadCount,
    fetchHarborChatChannels,
    fetchHarborMessages,
    fetchHarborNotificationPage,
    fetchHarborUnreadNotificationCount,
    markHarborNotificationRead,
    markHarborNotificationsReadAll,
} from '../../../../utils/harbor/harborApi';
import {getHarborChatAccessReason} from '../../../../utils/harbor/harborChat';
import {
    fetchHarborInboxFirstPage,
    patchHarborInboxMessageRead,
    patchHarborInboxNotificationRead,
    patchHarborInboxNotificationsReadAll,
    readHarborInboxFirstPage,
} from '../../../../utils/harbor/harborInboxQueries';
import {ARK_HARBOR_ABSOLUTE_URL, ARK_HARBOR_AVATAR} from '../../../../utils/pathMap';
import {trigger} from '../../../../utils/trigger';
import {HarborInlineRetry} from '../../arkHarbor/components/HarborListStates';
import {HarborReactionIcon} from '../../arkHarbor/topicDetail/HarborReactionControl';
import HarborEmptyState from '../components/HarborEmptyState';
import {
    formatRelativeTime,
    getHarborInboxActor,
    getHarborNotificationPresentation,
    getHarborNotificationTarget,
} from '../utils/harborUi';

const ListSeparator = () => <View style={styles.separator} />;

const HarborInboxLeading = ({
    avatarUrl,
    accentColor,
    fallbackIcon,
    reactionValue,
    unread,
    theme,
}) => {
    const [failed, setFailed] = React.useState(false);
    React.useEffect(() => {
        setFailed(false);
    }, [avatarUrl]);
    const leading =
        avatarUrl && !failed ? (
            <Image
                source={{uri: avatarUrl}}
                style={[
                    styles.avatar,
                    {backgroundColor: theme.trueWhite},
                ]}
                contentFit="cover"
                placeholder={theme.imagePlaceholder}
                placeholderContentFit="cover"
                transition={200}
                onError={() => setFailed(true)}
            />
        ) : (
            <View
                style={[
                    styles.iconWrap,
                    {
                        backgroundColor: unread
                            ? theme.tonal.primary30
                            : theme.tonal.primary15,
                    },
                ]}>
                <PhosphorFeatureIcon
                    weight="duotone"
                    name={fallbackIcon}
                    size={scale(20)}
                    color={accentColor}
                />
            </View>
        );

    return (
        <View style={styles.leadingWrap}>
            {leading}
            {reactionValue ? (
                <View style={styles.reactionBadge}>
                    <HarborReactionIcon
                        name={reactionValue}
                        size={verticalScale(20)}
                    />
                </View>
            ) : null}
        </View>
    );
};

const sortInboxItems = items => {
    return [...items].sort((a, b) => {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
};

const HarborInboxMarkAllButton = ({
    accessibilityLabel,
    onPress,
    themeColor,
}) => (
    <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => {
            trigger();
            onPress();
        }}
        style={styles.headerButton}>
        <PhosphorFeatureIcon
            weight="regular"
            name="checks"
            size={scale(22)}
            color={themeColor}
        />
    </Pressable>
);

const createHarborInboxMarkAllButton = props => () => (
    <HarborInboxMarkAllButton {...props} />
);

const useInboxList = ({
    username,
    notificationFilter,
    active,
    publishUnreadCount,
    unreadCountRequestRef,
    setUnreadNotificationCount,
}) => {
    const listRef = React.useRef(null);
    const initialCachedPageRef = React.useRef(
        readHarborInboxFirstPage(username, notificationFilter),
    );
    const initialCachedPage = initialCachedPageRef.current;
    const [items, setItems] = React.useState(
        () => initialCachedPage?.items || [],
    );
    const [isLoading, setIsLoading] = React.useState(!initialCachedPage);
    const [isRefreshing, setIsRefreshing] = React.useState(false);
    const [isLoadingMore, setIsLoadingMore] = React.useState(false);
    const [loadError, setLoadError] = React.useState(false);
    const [hasMore, setHasMore] = React.useState(
        Boolean(initialCachedPage?.hasMore),
    );
    const controllerRef = React.useRef(null);
    const nextPageRef = React.useRef(initialCachedPage?.nextPage ?? null);
    const loadItems = React.useCallback(
        async ({refresh = false, append = false} = {}) => {
            if (append && (controllerRef.current || !nextPageRef.current)) {
                return;
            }
            if (!append) {
                controllerRef.current?.abort();
                setIsLoadingMore(false);
            }
            const controller = new AbortController();
            controllerRef.current = controller;
            const stage = append ? 'more' : refresh ? 'refresh' : 'initial';
            const unreadCountRequestId =
                !append
                    ? unreadCountRequestRef.current + 1
                    : null;
            if (unreadCountRequestId != null) {
                unreadCountRequestRef.current = unreadCountRequestId;
            }
            if (append) {
                setIsLoadingMore(true);
            } else if (refresh) {
                setIsRefreshing(true);
            } else if (!readHarborInboxFirstPage(username, notificationFilter)) {
                setIsLoading(true);
            }
            setLoadError(false);

            try {
                let nextItems;
                let partialError = false;
                if (append) {
                    const page = await fetchHarborNotificationPage({
                        filter: notificationFilter,
                        page: nextPageRef.current,
                        signal: controller.signal,
                    });
                    if (controller.signal.aborted) {
                        return;
                    }
                    nextItems = page.items.map(item => ({
                        ...item,
                        inboxType: 'notification',
                        listId: `notification:${item.id}`,
                    }));
                    nextPageRef.current = page.nextPage;
                    setHasMore(page.hasMore);
                } else {
                    const {cachedResult, request} =
                        fetchHarborInboxFirstPage(
                            username,
                            notificationFilter,
                            async ({signal}) => {
                                const unreadCountRequest =
                                    !notificationFilter
                                        ? fetchHarborUnreadNotificationCount({
                                            signal,
                                        })
                                        : Promise.resolve(null);
                                const [
                                    pageResult,
                                    messagesResult,
                                    unreadCountResult,
                                ] = await Promise.allSettled([
                                    fetchHarborNotificationPage({
                                        filter: notificationFilter,
                                        signal,
                                    }),
                                    fetchHarborMessages(username, {signal}),
                                    unreadCountRequest,
                                ]);
                                if (pageResult.status === 'rejected') {
                                    throw pageResult.reason;
                                }
                                const page = pageResult.value;
                                const notifications = page.items.map(item => ({
                                    ...item,
                                    inboxType: 'notification',
                                    listId: `notification:${item.id}`,
                                }));
                                const messages =
                                    messagesResult.status === 'fulfilled'
                                        ? messagesResult.value
                                            .filter(
                                                item =>
                                                    !notificationFilter ||
                                                    item.unreadCount > 0,
                                            )
                                            .map(item => ({
                                                ...item,
                                                inboxType: 'message',
                                                listId: `message:${item.id}`,
                                            }))
                                        : [];
                                const nextUnreadNotificationCount =
                                    notificationFilter
                                        ? page.totalCount
                                        : unreadCountResult.status === 'fulfilled'
                                        ? unreadCountResult.value
                                        : null;
                                return {
                                    items: sortInboxItems([
                                        ...notifications,
                                        ...messages,
                                    ]),
                                    hasMore: page.hasMore,
                                    nextPage: page.nextPage,
                                    unreadNotificationCount:
                                        nextUnreadNotificationCount,
                                    partialError:
                                        messagesResult.status === 'rejected',
                                };
                            },
                            {force: refresh},
                        );
                    const applyPage = payload => {
                        if (controller.signal.aborted) {
                            return false;
                        }
                        nextItems = payload.items;
                        nextPageRef.current = payload.nextPage;
                        setHasMore(payload.hasMore);
                        setLoadError(payload.partialError);
                        if (payload.unreadNotificationCount != null) {
                            setUnreadNotificationCount(
                                payload.unreadNotificationCount,
                            );
                        }
                        return true;
                    };
                    if (cachedResult) {
                        applyPage(cachedResult);
                        setItems(cachedResult.items);
                        setIsLoading(false);
                    }
                    const payload = await request;
                    if (!applyPage(payload)) {
                        return;
                    }
                    partialError = payload.partialError;
                    nextItems = payload.items;
                    const canPublishUnreadCount =
                        !payload.partialError &&
                        payload.unreadNotificationCount != null;
                    if (
                        canPublishUnreadCount &&
                        unreadCountRequestRef.current ===
                            unreadCountRequestId
                    ) {
                        const nextUnreadCount =
                            calculateHarborInboxUnreadCount(
                                payload.unreadNotificationCount,
                                payload.items.filter(
                                    item => item.inboxType === 'message',
                                ),
                            );
                        publishUnreadCount(nextUnreadCount);
                    }
                }
                if (!controller.signal.aborted) {
                    logHarborOperation('inbox_load', partialError ? 'partial_success' : 'success', {stage});
                    setItems(currentItems =>
                        append
                            ? sortInboxItems([
                                ...currentItems,
                                ...nextItems.filter(
                                    nextItem =>
                                        !currentItems.some(
                                            currentItem =>
                                                currentItem.listId ===
                                                nextItem.listId,
                                        ),
                                ),
                            ])
                            : nextItems,
                    );
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    logHarborOperation('inbox_load', 'failure', {stage, error});
                    setLoadError(true);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                    setIsRefreshing(false);
                    setIsLoadingMore(false);
                    controllerRef.current = null;
                }
            }
        },
        [
            notificationFilter,
            publishUnreadCount,
            username,
        ],
    );

    React.useEffect(() => {
        if (!username || !active) {
            return undefined;
        }
        loadItems();
        return () => {
            controllerRef.current?.abort();
            controllerRef.current = null;
        };
    }, [active, loadItems, username]);

    React.useEffect(() => {
        if (!active) {
            listRef.current?.scrollToOffset({offset: 0, animated: false});
            setIsLoadingMore(false);
            setIsRefreshing(false);
        }
    }, [active]);

    return {
        listRef, items, setItems, isLoading, isRefreshing, isLoadingMore,
        loadError, hasMore, setHasMore, loadItems,
    };
};

const HarborInboxPage = ({
    navigation,
    embedded = false,
    contentBottomInset = verticalScale(32),
    contentTopInset = 0,
    onProfileRefresh,
    onUnreadCountChange,
    onScroll,
}) => {
    const {theme} = useTheme();
    const {t, i18n} = useTranslation('my');
    const {
        user,
        inboxUnreadCount,
        patchInboxUnreadCount,
    } = useHarborSession();
    const headerHeight = React.useContext(HeaderHeightContext) || 0;
    const username = user?.username || '';
    const [notificationFilterIndex, setNotificationFilterIndex] =
        React.useState(0);
    const [unreadNotificationCount, setUnreadNotificationCount] =
        React.useState(() => readHarborInboxFirstPage(username)?.unreadNotificationCount || 0);
    const pagerRef = React.useRef(null);
    const reducedMotion = useAppReducedMotion();
    const position = React.useRef(new Animated.Value(0)).current;
    const markingIdsRef = React.useRef(new Set());
    const markingAllRef = React.useRef(false);
    const unreadCountRef = React.useRef(inboxUnreadCount);
    const unreadCountRequestRef = React.useRef(0);
    const filterOptions = [
        {key: 'all', label: t('全部消息')},
        {
            key: 'unread',
            label: t('未讀'),
            badge:
                inboxUnreadCount > 0 ? (
                    <View
                        pointerEvents="none"
                        style={[
                            styles.filterDot,
                            {backgroundColor: theme.unread},
                        ]}
                    />
                ) : null,
        },
    ];
    const publishUnreadCount = React.useCallback(
        count => {
            const normalizedCount = Math.max(0, Number(count) || 0);
            unreadCountRef.current = normalizedCount;
            patchInboxUnreadCount(normalizedCount, username);
            onUnreadCountChange?.(normalizedCount);
        },
        [onUnreadCountChange, patchInboxUnreadCount, username],
    );

    React.useEffect(() => {
        unreadCountRef.current = inboxUnreadCount;
    }, [inboxUnreadCount]);

    React.useEffect(() => {
        if (!username) {
            navigation.goBack();
        }
    }, [navigation, username]);

    const listOptions = {
        username, publishUnreadCount, unreadCountRequestRef, setUnreadNotificationCount,
    };
    const all = useInboxList({...listOptions, active: notificationFilterIndex === 0});
    const unread = useInboxList({
        ...listOptions,
        notificationFilter: 'unread',
        active: notificationFilterIndex === 1,
    });
    const {setItems: setAllItems} = all;
    const {setItems: setUnreadItems, setHasMore: setUnreadHasMore} = unread;
    const {items, isLoading} = notificationFilterIndex === 1 ? unread : all;
    const itemsRef = React.useRef(items);
    itemsRef.current = items;

    const markAllNotificationsRead = React.useCallback(async () => {
        if (markingAllRef.current) {
            return;
        }
        markingAllRef.current = true;
        try {
            await markHarborNotificationsReadAll();
            patchHarborInboxNotificationsReadAll(username);
            unreadCountRequestRef.current += 1;
            setUnreadNotificationCount(0);
            setUnreadHasMore(false);
            setUnreadItems(currentItems =>
                currentItems.filter(item => item.inboxType !== 'notification'),
            );
            setAllItems(currentItems =>
                currentItems.map(item =>
                    item.inboxType === 'notification'
                        ? {...item, isRead: true}
                        : item,
                ),
            );
            publishUnreadCount(
                itemsRef.current.filter(
                    item =>
                        item.inboxType === 'message' &&
                        item.unreadCount > 0,
                ).length,
            );
            logToFirebase('harbor_inbox_action', {
                action: 'mark_all_read',
                outcome: 'success',
            });
            Toast.show(t('通知已全部標為已讀'));
        } catch (error) {
            logToFirebase('harbor_inbox_action', {
                action: 'mark_all_read',
                outcome: 'failure',
            });
            Toast.show(t('通知已讀狀態更新失敗，請稍後再試。'));
        } finally {
            markingAllRef.current = false;
        }
    }, [publishUnreadCount, setAllItems, setUnreadHasMore, setUnreadItems, t, username]);

    const handleMarkAllRead = React.useCallback(() => {
        if (unreadNotificationCount <= 0 || markingAllRef.current) {
            return;
        }
        Alert.alert(
            t('將所有通知標為已讀？'),
            t('只會清除通知的未讀狀態，私人訊息仍會保持未讀。'),
            [
                {
                    text: t('取消'),
                    style: 'cancel',
                    onPress: () => trigger(),
                },
                {
                    text: t('全部已讀'),
                    onPress: () => {
                        trigger();
                        markAllNotificationsRead();
                    },
                },
            ],
        );
    }, [markAllNotificationsRead, t, unreadNotificationCount]);

    const canMarkAllRead =
        !embedded && unreadNotificationCount > 0 && !isLoading;

    React.useEffect(() => {
        if (embedded) {
            return;
        }
        navigation.setOptions({
            headerTitle: t('消息中心'),
            headerRight: canMarkAllRead
                ? isLiquidGlassSupported
                    ? undefined
                    : createHarborInboxMarkAllButton({
                        accessibilityLabel: t('全部已讀'),
                        onPress: handleMarkAllRead,
                        themeColor: theme.black.main,
                    })
                : undefined,
            unstable_headerRightItems:
                canMarkAllRead && isLiquidGlassSupported
                    ? () => [
                        {
                            type: 'button',
                            label: t('全部已讀'),
                            accessibilityLabel: t('全部已讀'),
                            icon: {
                                type: 'sfSymbol',
                                name: 'checkmark.circle',
                            },
                            tintColor: theme.black.main,
                            onPress: () => {
                                trigger();
                                handleMarkAllRead();
                            },
                        },
                    ]
                    : undefined,
        });
    }, [
        canMarkAllRead,
        embedded,
        handleMarkAllRead,
        navigation,
        t,
        theme.black.main,
    ]);

    const updateBothLists = updater => {
        setAllItems(updater);
        setUnreadItems(updater);
    };

    const handlePress = async item => {
        trigger();
        const isNotification = item.inboxType === 'notification';
        const presentation = isNotification
            ? getHarborNotificationPresentation(item, t)
            : null;
        if (
            isNotification &&
            !item.isRead &&
            !markingIdsRef.current.has(item.id)
        ) {
            markingIdsRef.current.add(item.id);
            updateBothLists(currentItems =>
                currentItems.map(currentItem =>
                    currentItem.inboxType === 'notification' &&
                    currentItem.id === item.id
                        ? {...currentItem, isRead: true}
                        : currentItem,
                ),
            );
            markHarborNotificationRead(item.id)
                .then(() => {
                    patchHarborInboxNotificationRead(username, item.id);
                    setUnreadItems(currentItems =>
                        currentItems.filter(currentItem => currentItem.listId !== item.listId),
                    );
                    unreadCountRequestRef.current += 1;
                    publishUnreadCount(unreadCountRef.current - 1);
                    setUnreadNotificationCount(count =>
                        Math.max(0, count - 1),
                    );
                })
                .catch(() => {
                    updateBothLists(currentItems =>
                        currentItems.map(currentItem =>
                            currentItem.inboxType === 'notification' &&
                            currentItem.id === item.id
                                ? {...currentItem, isRead: false}
                                : currentItem,
                        ),
                    );
                    Toast.show(
                        t('通知已讀狀態更新失敗，請稍後再試。'),
                    );
                })
                .finally(() => {
                    markingIdsRef.current.delete(item.id);
                });
        }

        if (!isNotification) {
            if (item.unreadCount > 0) {
                patchHarborInboxMessageRead(username, item.id);
                setUnreadItems(currentItems =>
                    currentItems.filter(currentItem => currentItem.listId !== item.listId),
                );
                setAllItems(currentItems =>
                    currentItems.map(currentItem =>
                        currentItem.listId === item.listId
                            ? {...currentItem, unreadCount: 0}
                            : currentItem,
                    ),
                );
                publishUnreadCount(unreadCountRef.current - 1);
            }
            navigation.navigate('HarborTopicDetail', {
                topicId: item.topicId,
                topicTitle: item.title,
            });
            return;
        }

        const target = getHarborNotificationTarget(item, username);
        if (target.kind === 'review') {
            navigation.navigate('HarborReviewDetail', {reviewableId: target.reviewableId});
        } else if (target.kind === 'reviewQueue') {
            navigation.navigate('HarborReviewQueue');
        } else if (target.kind === 'topic') {
            navigation.navigate('HarborTopicDetail', {
                topicId: target.topicId,
                postNumber: target.postNumber,
                topicTitle: presentation.title,
            });
        } else if (target.kind === 'badges') {
            navigation.navigate('HarborBadges');
        } else if (target.kind === 'messages') {
            return;
        } else if (target.kind === 'category') {
            navigation.navigate('HarborCategoryTopics', {
                categoryId: target.categoryId,
                categorySlug: target.categorySlug,
            });
        } else if (target.kind === 'tag') {
            navigation.navigate('HarborTagTopics', {tag: target.tag});
        } else if (target.kind === 'search') {
            navigation.navigate('HarborSearch', {query: target.query});
        } else if (target.kind === 'chat') {
            if (getHarborChatAccessReason(user)) {
                navigation.navigate('HarborChatList');
                return;
            }
            try {
                const result = await fetchHarborChatChannels();
                const channel = result.items.find(
                    candidate => candidate.id === target.channelId,
                );
                if (channel) {
                    navigation.navigate('HarborChatChannel', {
                        channelId: channel.id,
                        messageId: target.messageId,
                        channelTitle: channel.title,
                        channelAvatarUrl: channel.avatarUrl,
                        channelUsers: channel.users,
                        isGroup: channel.isGroup,
                    });
                    return;
                }
            } catch (error) {
                if ([401, 403].includes(error?.response?.status)) {
                    navigation.navigate('HarborChatList');
                    return;
                }
            }
            openLink({
                URL: ARK_HARBOR_ABSOLUTE_URL(
                    `/chat/c/-/${target.channelId}` +
                    (target.messageId ? `/${target.messageId}` : ''),
                ),
                mode: 'fullScreen',
            });
        } else if (target.kind === 'web') {
            const url = ARK_HARBOR_ABSOLUTE_URL(target.path);
            console.warn('[HarborInbox] Web fallback link:', url);
            openLink({
                URL: url,
                mode: 'fullScreen',
            });
        } else {
            Toast.show(t('此通知沒有可查看的相關內容'));
        }
    };

    const renderItem = ({item}) => {
        const isNotification = item.inboxType === 'notification';
        const presentation = isNotification
            ? getHarborNotificationPresentation(item, t)
            : null;
        const unread = isNotification ? !item.isRead : item.unreadCount > 0;
        const fallbackExcerpt =
            !isNotification
                ? t('點擊開啟私人對話')
                : presentation.excerpt;
        const accentColor =
            isNotification && presentation.isAdmin
                ? theme.warning
                : theme.themeColor;
        const avatarActor = getHarborInboxActor(item);
        const avatarUrl =
            avatarActor.avatarUrl ||
            (avatarActor.username
                ? ARK_HARBOR_AVATAR(avatarActor.username)
                : '');
        return (
            <ScalePressable
                accessibilityRole="button"
                style={[
                    styles.row,
                    {
                        backgroundColor: theme.white,
                        borderColor: theme.themeColorUltraLight,
                    },
                    unread && {borderColor: theme.themeColor},
                ]}
                onPress={() => handlePress(item)}>
                <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={avatarActor.username}
                    disabled={!avatarActor.username}
                    onPress={event => {
                        event.stopPropagation?.();
                        trigger();
                        navigation.navigate('HarborProfile', {
                            username: avatarActor.username,
                            mode: 'preview',
                        });
                    }}
                    style={({pressed}) => [
                        pressed && styles.avatarPressed,
                    ]}>
                    <HarborInboxLeading
                        avatarUrl={avatarUrl}
                        accentColor={accentColor}
                        fallbackIcon={
                            isNotification
                                ? presentation.icon
                                : 'envelope'
                        }
                        reactionValue={
                            isNotification ? item.reactionValue : ''
                        }
                        unread={unread}
                        theme={theme}
                    />
                </Pressable>
                <View style={styles.rowContent}>
                    <View style={styles.rowHeader}>
                        <Text
                            numberOfLines={1}
                            style={[
                                styles.rowTitle,
                                {color: theme.black.main},
                                unread && styles.unreadTitle,
                            ]}>
                            {isNotification
                                ? presentation.title
                                : item.title || t('Harbor 通知')}
                        </Text>
                        <Text
                            style={[
                                styles.rowTime,
                                {color: theme.black.third},
                            ]}>
                            {formatRelativeTime(item.createdAt, i18n.language)}
                        </Text>
                    </View>
                    <Text
                        numberOfLines={1}
                        style={[
                            styles.rowType,
                            {color: accentColor},
                        ]}>
                        {isNotification
                            ? presentation.isAdmin
                                ? `${t('管理員')} · ${presentation.label}`
                                : presentation.label
                            : t('私人訊息')}
                    </Text>
                    {isNotification && !presentation.excerpt ? null : (
                        <Text
                            numberOfLines={2}
                            style={[
                                styles.rowExcerpt,
                                {color: theme.black.third},
                            ]}>
                            {isNotification
                                ? presentation.excerpt
                                : item.excerpt || fallbackExcerpt}
                        </Text>
                    )}
                </View>
                {unread ? (
                    <View
                        style={[
                            styles.unreadDot,
                            {backgroundColor: theme.unread},
                        ]}
                    />
                ) : (
                    <PhosphorFeatureIcon
                        weight="regular"
                        name="caret-right"
                        size={scale(17)}
                        color={theme.black.third}
                    />
                )}
            </ScalePressable>
        );
    };

    const renderList = (list, index) => {
        const {
            listRef, items, isLoading, isRefreshing, isLoadingMore,
            loadError, hasMore, loadItems,
        } = list;
        const active = index === notificationFilterIndex;
        const handleRefresh = () => {
            trigger();
            loadItems({refresh: true});
            onProfileRefresh?.();
        };
        const handleLoadMore = () => {
            if (active && hasMore && !isLoadingMore && !isRefreshing) {
                loadItems({append: true});
            }
        };

        return isLoading ? (
            <View style={styles.loading}>
                <ActivityIndicator size="large" color={theme.themeColor} />
            </View>
        ) : (
            <FlashList
                ref={listRef}
                data={items}
                scrollsToTop={active}
                maintainVisibleContentPosition={{disabled: true}}
                keyExtractor={item => item.listId || item.id}
                contentInsetAdjustmentBehavior={
                    embedded || isLiquidGlassSupported
                        ? 'never'
                        : 'automatic'
                }
                contentContainerStyle={[
                    styles.content,
                    {
                        paddingBottom: contentBottomInset,
                        paddingTop: 0,
                    },
                ]}
                showsVerticalScrollIndicator={false}
                onScroll={active ? onScroll : undefined}
                scrollEventThrottle={16}
                onEndReached={handleLoadMore}
                onEndReachedThreshold={0.35}
                renderItem={renderItem}
                ItemSeparatorComponent={ListSeparator}
                ListHeaderComponent={
                    loadError && items.length > 0 ? (
                        <HarborInlineRetry
                            message={t('無法取得 Harbor 消息，請檢查網絡後再試。')}
                            actionLabel={t('重試')}
                            onRetry={() => loadItems({refresh: true})}
                        />
                    ) : null
                }
                ListEmptyComponent={
                    <HarborEmptyState
                        icon={
                            loadError
                                ? 'cloud-slash'
                                : 'bell-slash'
                        }
                        title={
                            loadError
                                ? t('收件匣載入失敗')
                                : index === 1
                                ? t('目前沒有未讀消息')
                                : t('目前沒有消息')
                        }
                        description={
                            loadError
                                ? t(
                                    '無法取得 Harbor 消息，請檢查網絡後再試。',
                                )
                                : t(
                                    'Harbor 的通知與站內訊息會集中顯示在這裡。',
                                )
                        }
                        actionLabel={loadError ? t('重試') : undefined}
                        onAction={
                            loadError ? () => loadItems() : undefined
                        }
                    />
                }
                refreshControl={
                    <RefreshControl
                        refreshing={isRefreshing}
                        tintColor={theme.themeColor}
                        colors={[theme.themeColor]}
                        onRefresh={handleRefresh}
                    />
                }
                ListFooterComponent={
                    isLoadingMore ? (
                        <ActivityIndicator
                            style={styles.loadingMore}
                            color={theme.themeColor}
                        />
                    ) : null
                }
            />
        );
    };

    const selectFilter = index => {
        if (index === notificationFilterIndex) {
            return;
        }
        trigger('selection');
        logToFirebase('harbor_inbox_action', {
            action: 'filter_change',
            filter: index === 1 ? 'unread' : 'all',
        });
        setNotificationFilterIndex(index);
    };

    const handleFilterPress = index => {
        if (index === notificationFilterIndex) {
            trigger('tap');
            return;
        }
        if (reducedMotion) {
            pagerRef.current?.setPageWithoutAnimation(index);
        } else {
            pagerRef.current?.setPage(index);
        }
    };

    return (
        <View
            style={[
                styles.container,
                {
                    backgroundColor: embedded
                        ? theme.white
                        : theme.bg_color,
                },
                !embedded &&
                isLiquidGlassSupported && {paddingTop: headerHeight},
            ]}>
            <View style={[styles.listHeader, {paddingTop: contentTopInset + verticalScale(8)}]}>
                <SegmentedTabControl
                    options={filterOptions}
                    selectedIndex={notificationFilterIndex}
                    position={position}
                    onChange={handleFilterPress}
                    raisedTrack
                />
            </View>
            <PagerView
                ref={pagerRef}
                style={styles.container}
                initialPage={0}
                onPageScroll={({nativeEvent}) =>
                    position.setValue(nativeEvent.position + nativeEvent.offset)
                }
                onPageSelected={({nativeEvent}) => selectFilter(nativeEvent.position)}>
                <View key="all" collapsable={false} style={styles.container}>
                    {renderList(all, 0)}
                </View>
                <View key="unread" collapsable={false} style={styles.container}>
                    {renderList(unread, 1)}
                </View>
            </PagerView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    listHeader: {
        alignItems: 'center',
        paddingBottom: verticalScale(8),
    },
    filterDot: {
        width: scale(5),
        height: scale(5),
        borderRadius: scale(2.5),
    },
    loading: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerButton: {
        width: scale(36),
        height: scale(36),
        borderRadius: scale(18),
        alignItems: 'center',
        justifyContent: 'center',
    },
    content: {
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(8),
        paddingBottom: verticalScale(32),
    },
    row: {
        minHeight: verticalScale(68),
        borderRadius: scale(16),
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(10),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(9),
    },
    leadingWrap: {
        width: scale(38),
        height: scale(38),
    },
    iconWrap: {
        width: scale(38),
        height: scale(38),
        borderRadius: scale(12),
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatar: {
        width: scale(38),
        height: scale(38),
        borderRadius: scale(19),
    },
    reactionBadge: {
        position: 'absolute',
        right: scale(-6),
        bottom: verticalScale(-6),
        width: scale(22),
        height: scale(22),
        borderRadius: scale(11),
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarPressed: {
        opacity: 0.65,
    },
    rowContent: {
        flex: 1,
        minWidth: 0,
    },
    rowHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
    },
    rowTitle: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(13),
        fontWeight: '600',
    },
    unreadTitle: {
        fontWeight: '760',
    },
    rowTime: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
    },
    rowType: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        fontWeight: '600',
        marginTop: verticalScale(4),
    },
    rowExcerpt: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        lineHeight: verticalScale(16),
        marginTop: verticalScale(2),
    },
    unreadDot: {
        width: scale(8),
        height: scale(8),
        borderRadius: scale(4),
    },
    separator: {
        height: verticalScale(4),
    },
    loadingMore: {
        paddingVertical: verticalScale(16),
    },
});

export default HarborInboxPage;
