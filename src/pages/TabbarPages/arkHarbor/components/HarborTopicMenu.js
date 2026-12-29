import React, { memo, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-simple-toast';
import { scale } from 'react-native-size-matters';

import { useTheme } from '../../../../components/ThemeContext';
import { useAppShare } from '../../../../contexts/AppShareContext';
import {
    createHarborPostBookmark,
    deleteHarborBookmark,
    fetchHarborFirstPost,
    harborTopicPrefetch,
    HARBOR_TOPIC_NOTIFICATION_LEVELS,
    saveHarborTopicTimings,
    setHarborTopicNotificationLevel,
} from '../../../../utils/harbor/harborApi';
import { setManualUnread } from '../../../../utils/harbor/harborManualUnread';
import { isHarborTopicUnseen, publishHarborTopicUpdate } from '../../../../utils/harbor/harborTopicUpdates';
import { isHarborWikiTopic } from '../../../../utils/harbor/harborWiki';
import { ARK_HARBOR_TOPIC_SHARE_URL, ARK_HARBOR_TOPIC_URL } from '../../../../utils/pathMap';
import { harborShareExcerpt } from '../../../../utils/shareText';
import { trigger } from '../../../../utils/trigger';
import HarborBubbleActionMenu from '../topicDetail/HarborBubbleActionMenu';
import { getHarborMutationError } from '../topicDetail/harborTopicModels';
import HarborMenuLift from './HarborMenuLift';
import HarborSwipeAction from './HarborSwipeAction';
import HarborTopicCard from './HarborTopicCard';

const pending = new Set();
const { normal, watching } = HARBOR_TOPIC_NOTIFICATION_LEVELS;

const hasUnreadContent = topic => isHarborTopicUnseen(topic) || topic.isUnread || topic.unreadCount > 0;

const TopicActions = ({ topic, manualUnread, userId, finger, select, onAction }) => {
    const { t } = useTranslation('harbor');
    const [firstPost, setFirstPost] = useState(null);
    const needsBookmark = userId && topic.hasBookmarks && topic.firstBookmarkId === undefined;
    useEffect(() => {
        if (!needsBookmark) {
            return;
        }
        const controller = new AbortController();
        fetchHarborFirstPost(topic.id, { signal: controller.signal })
            .then(setFirstPost)
            .catch(() => {
                if (!controller.signal.aborted) {
                    Toast.show(t('未能載入收藏狀態，請重試。'));
                }
            });
        return () => controller.abort();
    }, [needsBookmark, t, topic.id]);

    const unread = manualUnread || hasUnreadContent(topic);
    const bookmarkId = firstPost?.bookmark_id || topic.firstBookmarkId;
    const follows = topic.notificationLevel === watching;
    const actions = [
        {
            id: unread ? 'read' : 'unread',
            title: unread ? t('標為已讀') : t('標為未讀'),
            icon: unread ? 'envelope-open' : 'envelope',
        },
        {
            id: bookmarkId ? 'removeBookmark' : 'bookmark',
            title: bookmarkId ? t('取消收藏') : t('收藏'),
            icon: 'bookmark',
            attributes: { disabled: Boolean(needsBookmark && !firstPost) },
        },
        {
            id: follows ? 'unwatch' : 'watch',
            title: follows ? t('取消關注') : t('關注話題', { context: 'action' }),
            icon: follows ? 'bell-slash' : 'bell-ringing',
        },
        { id: 'copy', title: t('複製連結'), icon: 'link' },
        { id: 'share', title: t('分享'), icon: 'share-network' },
    ];
    return (
        <HarborBubbleActionMenu
            actions={actions}
            finger={finger}
            onSelect={id => select(() => onAction(id, firstPost, bookmarkId))}
        />
    );
};

const HarborTopicMenu = ({ topic, manualUnread, userId, sessionGeneration, login, isPressAllowed, watchingSwipe, ...cardProps }) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const { openShare } = useAppShare();
    const menuRef = useRef(null);
    const menuOpen = useRef(false);
    const [lifted, setLifted] = useState(false);
    const owner = useRef(userId);
    owner.current = userId;
    const onAction = async (id, firstPost, bookmarkId) => {
        const topicId = topic.id;
        if (id === 'share') {
            const wiki = isHarborWikiTopic(topic);
            openShare({
                title: topic.title,
                summary: topic.category && topic.visible !== false ? harborShareExcerpt(topic, topic) : '',
                url: ARK_HARBOR_TOPIC_SHARE_URL(topicId, 1) + (wiki ? '?isWiki=1' : ''),
                ...(wiki ? { contentType: 'wiki' } : {}),
            });
            return;
        }
        if (id === 'copy') {
            try {
                const copied = await Clipboard.setStringAsync(ARK_HARBOR_TOPIC_URL(topicId, 1));
                if (copied === false) {
                    throw new Error('Clipboard unavailable');
                }
                Toast.show(t('永久連結已複製'));
            } catch {
                Toast.show(t('未能複製連結，請重試。'));
            }
            return;
        }
        if (!userId) {
            try {
                await login({ routeName: 'Tabbar', params: { screen: 'ForumTabbar' } });
            } catch {
                Toast.show(t('需要登入 Harbor 才能完成此操作'));
            }
            return;
        }
        const key = `${userId}:${topicId}`;
        if (owner.current !== userId || pending.has(key)) {
            return;
        }
        pending.add(key);
        try {
            if (id === 'unread') {
                await setManualUnread(userId, topicId, true);
                Toast.show(t('話題已標為未讀'));
            } else if (id === 'read') {
                if (hasUnreadContent(topic)) {
                    const postNumber = topic.highestPostNumber || topic.postCount || 1;
                    await saveHarborTopicTimings(topicId, { postNumber });
                    if (owner.current !== userId) {
                        return;
                    }
                    publishHarborTopicUpdate(topicId, {
                        lastReadPostNumber: postNumber,
                        highestPostNumber: postNumber,
                        ...(topic.createdAt ? {createdAt: topic.createdAt} : {}),
                        isNew: false,
                        newContentType: null,
                        isUnread: false,
                        unreadCount: 0,
                        invalidateDetail: true,
                    }, sessionGeneration);
                }
                await setManualUnread(userId, topicId, false);
                Toast.show(t('話題已標為已讀'));
            } else if (id === 'watch' || id === 'unwatch') {
                const notificationLevel = id === 'watch' ? watching : normal;
                await setHarborTopicNotificationLevel(topicId, notificationLevel);
                if (owner.current !== userId) {
                    return;
                }
                publishHarborTopicUpdate(topicId, {
                    notificationLevel,
                    muted: false,
                    statuses: { ...topic.statuses, muted: false },
                    invalidateDetail: true,
                });
                Toast.show(id === 'watch' ? t('已關注話題') : t('已取消關注'));
            } else if (id === 'bookmark' || id === 'removeBookmark') {
                let firstBookmarkId = null;
                if (id === 'removeBookmark') {
                    await deleteHarborBookmark(bookmarkId);
                } else {
                    const post = firstPost || (topic.firstPostId ? { id: topic.firstPostId } : await fetchHarborFirstPost(topicId));
                    if (owner.current !== userId) {
                        return;
                    }
                    firstBookmarkId = post.bookmark_id || (await createHarborPostBookmark(post.id))?.id;
                    if (!firstBookmarkId) {
                        throw new Error('Missing Harbor bookmark');
                    }
                }
                if (owner.current !== userId) {
                    return;
                }
                publishHarborTopicUpdate(topicId, {
                    firstBookmarkId,
                    invalidateDetail: true,
                    invalidateActivity: true,
                });
                Toast.show(firstBookmarkId ? t('收藏已儲存') : t('已取消收藏'));
            }
        } catch (error) {
            Toast.show(getHarborMutationError(error, t('Harbor 暫時無法完成此操作')));
        } finally {
            pending.delete(key);
        }
    };

    const card = (
        <HarborMenuLift
            menuRef={menuRef}
            itemKey={`${userId}:${topic.id}`}
            onOpen={() => {
                watchingSwipe?.current?.close();
                menuOpen.current = true;
                setLifted(true);
                harborTopicPrefetch.cancelUnconfirmed();
                trigger('longPress');
            }}
            onClose={() => {
                menuOpen.current = false;
                setLifted(false);
            }}
            renderMenu={(finger, select) => (
                <TopicActions
                    topic={topic}
                    userId={userId}
                    manualUnread={manualUnread}
                    finger={finger}
                    select={select}
                    onAction={onAction}
                />
            )}>
            <View
                pointerEvents={lifted ? 'none' : 'auto'}
                style={lifted && cardProps.isRowLayout && { backgroundColor: theme.white, borderRadius: scale(16), overflow: 'hidden' }}>
                <HarborTopicCard
                    {...cardProps}
                    menuRef={menuRef}
                    topic={topic}
                    manualUnread={manualUnread}
                    isPressAllowed={() => !menuOpen.current && (!isPressAllowed || isPressAllowed())}
                />
            </View>
        </HarborMenuLift>
    );
    return watchingSwipe && topic.notificationLevel === watching ? (
        <HarborSwipeAction
            itemKey={topic.id}
            activeRow={watchingSwipe}
            label={t('取消關注')}
            onPress={() => onAction('unwatch')}>
            {card}
        </HarborSwipeAction>
    ) : card;
};

export default memo(HarborTopicMenu);
