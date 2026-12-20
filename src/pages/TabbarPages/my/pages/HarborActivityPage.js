import React from 'react';
import {
    ActivityIndicator,
    StyleSheet,
    View,
} from 'react-native';

import {isLiquidGlassSupported} from '../../../../utils/glassEffect';
import {HeaderHeightContext} from '@react-navigation/elements';
import {TideFlashList} from '../../../../components/TideRefresh';
import {useTranslation} from 'react-i18next';
import Toast from 'react-native-simple-toast';
import {scale, verticalScale} from 'react-native-size-matters';

import {useTheme} from '../../../../components/ThemeContext';
import {useHarborSession} from '../../../../contexts/HarborSessionContext';
import {deleteHarborBookmark} from '../../../../utils/harbor/harborApi';
import {
    fetchHarborActivityQuery,
    getHarborActivityQueryKey,
    readHarborActivityQuery,
} from '../../../../utils/harbor/harborPageQueries';
import {invalidateHarborQueryCache} from '../../../../utils/harbor/harborQueryCache';
import {publishHarborTopicUpdate} from '../../../../utils/harbor/harborTopicUpdates';
import {HarborInlineRetry} from '../../arkHarbor/components/HarborListStates';
import {HarborBubbleListState, HarborListBackground} from '../../arkHarbor/components/HarborBubbleList';
import HarborTopicCard from '../../arkHarbor/components/HarborTopicCard';
import { isHarborWikiTopic } from '../../../../utils/harbor/harborWiki';
import HarborActivityRow from '../components/HarborActivityRow';

const ListSeparator = () => <View style={styles.separator} />;

export const isBubbleActivity = kind => kind === 'bookmarks' || kind === 'likes';

const HarborActivityPage = ({
    route,
    navigation,
    kind: embeddedKind,
    title: embeddedTitle,
    embedded = false,
    contentBottomInset = verticalScale(32),
    contentTopInset = 0,
    onProfileRefresh,
    onScroll,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('my');
    const {user, status} = useHarborSession();
    const headerHeight = React.useContext(HeaderHeightContext) || 0;
    const kind = embeddedKind || route?.params?.kind || 'all';
    const isTopicsKind = kind === 'topics';
    const showBubbles = !embedded && isBubbleActivity(kind);
    const title = embeddedTitle || route?.params?.title || t('所有活動');
    // 可從 route 指定用戶名（個人資料頁查看他人活動）；否則用當前登入用戶
    const username =
        (typeof route?.params?.username === 'string' &&
            route.params.username.trim()) ||
        user?.username ||
        '';
    const controllerRef = React.useRef(null);
    const activeSwipe = React.useRef(null);
    const pendingBookmarks = React.useRef(new Set());
    const removedBookmarks = React.useRef(new Set());
    const canRemoveBookmark = showBubbles && kind === 'bookmarks' &&
        status === 'signedIn' && username === user?.username;
    const loadingMoreRef = React.useRef(false);
    const requestGenerationRef = React.useRef(0);
    const initialResult = React.useMemo(
        () => readHarborActivityQuery(username, kind, 0),
        [kind, username],
    );
    const [items, setItems] = React.useState(initialResult?.items || []);
    const [isLoading, setIsLoading] = React.useState(!initialResult);
    const [isRefreshing, setIsRefreshing] = React.useState(false);
    const [isLoadingMore, setIsLoadingMore] = React.useState(false);
    const [hasMore, setHasMore] = React.useState(
        initialResult?.hasMore || false,
    );
    const [nextCursor, setNextCursor] = React.useState(
        isTopicsKind
            ? initialResult?.nextPage || 0
            : initialResult?.nextOffset || 0,
    );
    const [loadError, setLoadError] = React.useState(false);
    const [loadMoreError, setLoadMoreError] = React.useState(false);

    React.useEffect(() => {
        if (!embedded) {
            navigation.setOptions({headerTitle: title});
        }
    }, [embedded, navigation, title]);

    const loadFirstPage = React.useCallback(
        async ({refresh = false} = {}) => {
            controllerRef.current?.abort();
            const controller = new AbortController();
            controllerRef.current = controller;
            if (refresh) {
                setIsRefreshing(true);
            } else {
                const cachedResult = readHarborActivityQuery(
                    username,
                    kind,
                    0,
                );
                if (cachedResult) {
                    setItems(cachedResult.items);
                    setHasMore(cachedResult.hasMore);
                    setNextCursor(
                        isTopicsKind
                            ? cachedResult.nextPage
                            : cachedResult.nextOffset,
                    );
                } else {
                    setIsLoading(true);
                }
            }
            setLoadError(false);

            try {
                const result = await fetchHarborActivityQuery(
                    username,
                    kind,
                    0,
                    {force: refresh},
                );
                if (controller.signal.aborted) {
                    return;
                }
                setItems(kind === 'bookmarks'
                    ? result.items.filter(item => !removedBookmarks.current.has(item.id))
                    : result.items);
                setHasMore(result.hasMore);
                setNextCursor(
                    isTopicsKind ? result.nextPage : result.nextOffset,
                );
                setLoadMoreError(false);
                return true;
            } catch (error) {
                if (!controller.signal.aborted) {
                    setLoadError(true);
                }
                return false;
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                    setIsRefreshing(false);
                    controllerRef.current = null;
                }
            }
        },
        [isTopicsKind, kind, username],
    );

    React.useEffect(() => {
        if (!username) {
            navigation.goBack();
            return undefined;
        }
        const cachedResult = readHarborActivityQuery(username, kind, 0);
        requestGenerationRef.current += 1;
        removedBookmarks.current.clear();
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
        setItems(cachedResult?.items || []);
        setHasMore(cachedResult?.hasMore || false);
        setNextCursor(
            isTopicsKind
                ? cachedResult?.nextPage || 0
                : cachedResult?.nextOffset || 0,
        );
        setIsLoading(!cachedResult);
        loadFirstPage();
        return () => {
            requestGenerationRef.current += 1;
            controllerRef.current?.abort();
        };
    }, [isTopicsKind, kind, loadFirstPage, navigation, username]);

    const loadMore = React.useCallback(
        async ({force = false} = {}) => {
            if (
                !hasMore ||
                loadingMoreRef.current ||
                !username ||
                nextCursor == null ||
                (loadMoreError && !force)
            ) {
                return;
            }
            loadingMoreRef.current = true;
            const requestGeneration = requestGenerationRef.current;
            const removedCount = removedBookmarks.current.size;
            setIsLoadingMore(true);
            setLoadMoreError(false);
            try {
                const result = await fetchHarborActivityQuery(
                    username,
                    kind,
                    nextCursor,
                    {force},
                );
                if (requestGeneration !== requestGenerationRef.current) {
                    return;
                }
                if (removedCount !== removedBookmarks.current.size) {
                    // 取消收藏後分頁位置已改變，沿用更新後的游標。
                    return;
                }
                setItems(currentItems => {
                    const seenIds = new Set(currentItems.map(item => item.id));
                    return [
                        ...currentItems,
                        ...result.items.filter(item => !seenIds.has(item.id)),
                    ];
                });
                setHasMore(result.hasMore);
                setNextCursor(
                    isTopicsKind ? result.nextPage : result.nextOffset,
                );
            } catch (error) {
                if (requestGeneration === requestGenerationRef.current) {
                    setLoadMoreError(true);
                }
            } finally {
                if (requestGeneration === requestGenerationRef.current) {
                    loadingMoreRef.current = false;
                    setIsLoadingMore(false);
                }
            }
        },
        [
            hasMore,
            isTopicsKind,
            kind,
            loadMoreError,
            nextCursor,
            username,
        ],
    );

    const handleItemPress = React.useCallback(
        item => {
            if (!item.topicId) {
                return;
            }
            navigation.navigate('HarborTopicDetail', {
                topicId: item.topicId,
                postNumber: item.postNumber,
                topicTitle: item.title,
            });
        },
        [navigation],
    );

    const handleTopicPress = React.useCallback(
        topic => {
            if (!topic?.id) {
                return;
            }
            navigation.navigate('HarborTopicDetail', {
                topicId: topic.id,
                topicTitle: topic.title,
                isWiki: isHarborWikiTopic(topic),
            });
        },
        [navigation],
    );

    const handleAuthorPress = React.useCallback(
        profileUsername => {
            if (!profileUsername) {
                return;
            }
            navigation.navigate('HarborProfile', {
                username: profileUsername,
                mode: 'preview',
            });
        },
        [navigation],
    );

    const handleRefresh = React.useCallback(() => {
        activeSwipe.current?.close();
        const request = loadFirstPage({refresh: true});
        onProfileRefresh?.();
        return request;
    }, [loadFirstPage, onProfileRefresh]);

    const removeBookmark = React.useCallback(async item => {
        if (!canRemoveBookmark || pendingBookmarks.current.has(item.id) || removedBookmarks.current.has(item.id)) {
            return;
        }
        const generation = requestGenerationRef.current;
        pendingBookmarks.current.add(item.id);
        try {
            await deleteHarborBookmark(item.id);
            invalidateHarborQueryCache(getHarborActivityQueryKey(username, 'bookmarks').slice(0, 3), {prefix: true});
            if (item.topicId) {
                publishHarborTopicUpdate(item.topicId, {
                    invalidateDetail: true,
                    ...(item.postNumber === 1 && item.bookmarkableType !== 'Topic' ? {firstBookmarkId: null} : {}),
                });
            }
            if (generation !== requestGenerationRef.current) {
                return;
            }
            removedBookmarks.current.add(item.id);
            setItems(current => current.filter(entry => entry.id !== item.id));
            // 後面的收藏會往前補位，下一次重取上一頁並沿用列表的 ID 去重。
            setNextCursor(cursor => cursor == null ? null : Math.max(0, cursor - 1));
            Toast.show(t('已取消收藏', {ns: 'harbor'}));
        } catch {
            Toast.show(t('未能取消收藏，請稍後再試。', {ns: 'harbor'}));
        } finally {
            pendingBookmarks.current.delete(item.id);
        }
    }, [canRemoveBookmark, t, username]);

    const renderItem = React.useCallback(
        ({item, index, extraData}) => {
            if (showBubbles) {
                return (
                    <HarborActivityRow
                        item={item}
                        previous={extraData[index - 1]}
                        onPress={handleItemPress}
                        swipeAction={canRemoveBookmark && Number(item.id) > 0 ? {
                            activeRow: activeSwipe,
                            label: t('取消收藏', {ns: 'harbor'}),
                            onPress: () => removeBookmark(item),
                        } : undefined}
                        bubble
                    />
                );
            }
            if (isTopicsKind) {
                return (
                    <HarborTopicCard
                        topic={item}
                        onPress={handleTopicPress}
                        onAuthorPress={handleAuthorPress}
                    />
                );
            }
            return (
                <View
                    style={[
                        styles.rowCard,
                        {backgroundColor: theme.white},
                        theme.viewShadow,
                    ]}>
                    <HarborActivityRow
                        item={item}
                        onPress={handleItemPress}
                        onAvatarPress={handleAuthorPress}
                    />
                </View>
            );
        },
        [
            handleAuthorPress,
            handleItemPress,
            handleTopicPress,
            canRemoveBookmark,
            removeBookmark,
            t,
            showBubbles,
            isTopicsKind,
            theme.viewShadow,
            theme.white,
        ],
    );

    if (isLoading) {
        return (
            <View
                style={[
                    styles.loading,
                    {
                        backgroundColor: embedded
                            ? theme.white
                            : theme.bg_color,
                    },
                ]}>
                {showBubbles ? <HarborListBackground headerHeight={headerHeight} /> : null}
                <ActivityIndicator size="large" color={theme.themeColor} />
            </View>
        );
    }

    const emptyIcon = kind === 'likes' || kind === 'likesReceived' ? 'heart'
        : kind === 'bookmarks' ? 'bookmark'
        : kind === 'replies' ? 'arrow-bend-up-left'
        : isTopicsKind ? 'messages-square' : 'sparkles';
    return (
        <View
            style={[
                styles.container,
                showBubbles && {paddingTop: headerHeight},
                {
                    backgroundColor: embedded
                        ? theme.white
                        : theme.bg_color,
                },
            ]}>
            {!embedded && (showBubbles || !items.length) ? <HarborListBackground headerHeight={headerHeight} /> : null}
            <TideFlashList
                data={items}
                extraData={showBubbles ? items : undefined}
                keyExtractor={item => String(item.id)}
                scrollIndicatorInsets={
                    isLiquidGlassSupported && !showBubbles ? {top: headerHeight} : undefined
                }
                contentInsetAdjustmentBehavior={
                    embedded || showBubbles || isLiquidGlassSupported ? 'never' : 'automatic'
                }
                contentContainerStyle={[
                    styles.content,
                    isTopicsKind && styles.topicsContent,
                    {
                        paddingBottom: contentBottomInset,
                        paddingTop: contentTopInset + verticalScale(12),
                    },
                    !embedded && isLiquidGlassSupported && {
                        paddingTop: headerHeight + verticalScale(12),
                    },
                    showBubbles && styles.bubbleContent,
                ]}
                showsVerticalScrollIndicator={false}
                onScroll={onScroll}
                onScrollBeginDrag={() => activeSwipe.current?.close()}
                scrollEventThrottle={16}
                renderItem={renderItem}
                ItemSeparatorComponent={
                    isTopicsKind || showBubbles ? undefined : ListSeparator
                }
                ListHeaderComponent={
                    loadError && items.length > 0 ? (
                        <HarborInlineRetry
                            message={t(
                                '無法取得 Harbor 活動，請檢查網絡後再試。',
                            )}
                            actionLabel={t('重試')}
                            onRetry={() => loadFirstPage({refresh: true})}
                        />
                    ) : null
                }
                ListEmptyComponent={
                    <HarborBubbleListState
                        compact={embedded}
                        icon={loadError ? 'cloud-slash' : emptyIcon}
                        title={
                            loadError
                                ? t('活動載入失敗')
                                : t('這裡暫時沒有內容')
                        }
                        description={
                            loadError
                                ? t(
                                    '無法取得 Harbor 活動，請檢查網絡後再試。',
                                )
                                : username !== user?.username ? undefined : t(
                                    kind === 'likes'
                                        ? '你讚好的帖子會顯示在這裡。'
                                        : kind === 'bookmarks'
                                        ? '你收藏的帖子會顯示在這裡。'
                                        : isTopicsKind
                                        ? '你建立的話題會顯示在這裡。'
                                        : kind === 'likesReceived'
                                          ? '別人給你的讚會顯示在這裡。'
                                          : '你在 Harbor 的新活動會顯示在這裡。',
                                )
                        }
                        actionLabel={loadError ? t('重試') : undefined}
                        onAction={loadError ? () => loadFirstPage() : undefined}
                    />
                }
                ListFooterComponent={
                    loadMoreError ? (
                        <HarborInlineRetry
                            message={t(
                                '無法取得 Harbor 活動，請檢查網絡後再試。',
                            )}
                            actionLabel={t('重試')}
                            onRetry={() => loadMore({force: true})}
                        />
                    ) : isLoadingMore ? (
                        <ActivityIndicator
                            style={styles.footer}
                            color={theme.themeColor}
                        />
                    ) : null
                }
                refreshing={isRefreshing}
                progressViewOffset={
                    !embedded && !showBubbles && isLiquidGlassSupported
                        ? headerHeight
                        : contentTopInset
                }
                onRefresh={handleRefresh}
                onEndReached={loadMore}
                onEndReachedThreshold={0.35}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    loading: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    content: {
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(12),
        paddingBottom: verticalScale(32),
    },
    topicsContent: {
        paddingHorizontal: scale(6),
    },
    bubbleContent: {
        paddingHorizontal: 0,
        paddingTop: verticalScale(6),
    },
    rowCard: {
        borderRadius: scale(18),
        overflow: 'hidden',
    },
    separator: {
        height: verticalScale(10),
    },
    footer: {
        paddingVertical: verticalScale(20),
    },
});

export default HarborActivityPage;
