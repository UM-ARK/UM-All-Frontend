import React, {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { isClubEventId } from '../../../utils/eventDiscussionId';
import { noteReviewReading } from '../../../utils/storeReview';
import {
    ActivityIndicator,
    Alert,
    Keyboard,
    Pressable,
    ScrollView,
    View,
} from 'react-native';

import * as Clipboard from 'expo-clipboard';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useLiftScrollLock } from 'react-native-lift';
import Animated, { Easing, FadeIn } from 'react-native-reanimated';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { useHeaderHeight } from '@react-navigation/elements';
import { useFocusEffect } from '@react-navigation/native';
import Toast from 'react-native-simple-toast';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../components/AppText';
import { TideFlashList } from '../../../components/TideRefresh';
import ScalePressable from '../../../components/ScalePressable';
import { useTheme } from '../../../components/ThemeContext';
import { useAndroidScrollIndicator } from '../../../components/AndroidScrollIndicator';
import HarborScrollEdgeBackdrop, { HarborBlurTarget } from './components/HarborScrollEdgeBackdrop';
import { useAppShare } from '../../../contexts/AppShareContext';
import { harborShareExcerpt } from '../../../utils/shareText';
import { useHarborSession } from '../../../contexts/HarborSessionContext';
import useHarborPushRead from '../../../contexts/useHarborPushRead';
import { useAppReducedMotion } from '../../../contexts/ReducedMotionContext';
import { useOpenHarborContentLink } from '../../../navigation/useOpenAppLink';
import { openLocalCourse } from '../course/utils/courseInfoMenu';
import { openLink } from '../../../utils/browser';
import { logScreenViewToFirebase, logToFirebase } from '../../../utils/firebaseAnalytics';
import {
    HARBOR_TOPIC_NOTIFICATION_LEVELS,
    stripHtml,
} from '../../../utils/harbor/harborApi';
import {
    getHarborComposerDraftKey,
    getHarborDraftAccountId,
    loadHarborComposerDraft,
} from '../../../utils/harbor/harborDrafts';
import { subscribeHarborTopicUpdates } from '../../../utils/harbor/harborTopicUpdates';
import { setManualUnread } from '../../../utils/harbor/harborManualUnread';
import {
    openHarborComposer,
} from '../../../utils/harbor/harborNavigation';
import {
    fetchUmEventMeta,
    parseArkEventExternalId,
} from '../../../utils/umEventDiscussion';
import {
    ARK_HARBOR_TOPIC_SHARE_URL,
    ARK_HARBOR_TOPIC_URL,
} from '../../../utils/pathMap';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import {
    findHarborWikiIndexSection,
    getHarborWikiIndexTopicId,
    isHarborEncyclopediaFirstPost,
    isHarborWikiTopic,
} from '../../../utils/harbor/harborWiki';
import { useWindowSizeClass } from '../../../utils/windowSizeClass';
import { harborTopicMoreItems } from './components/HarborHeaderAction';
import HarborWikiNavigation, { WikiTitle } from './topicDetail/HarborWikiNavigation';
import { sectionPath } from './topicDetail/wikiSections';
import useWikiSections from './topicDetail/useWikiSections';
import HarborPostCard from './topicDetail/HarborPostCard';
import { HarborBubbleLabel } from './topicDetail/HarborReplyBubble';
import { HarborFullState } from './components/HarborListStates';
import HarborBubbleBackground from './topicDetail/HarborBubbleBackground';
import {
    HarborBubbleActionBar,
    HarborReadingBanner,
} from './topicDetail/HarborBubbleChrome';
import {
    bubbleBodyWidth,
    bubbleLikeCount,
    bubbleLikeDisabled,
    bubbleReplyParams,
    buildBubbleRows,
    usesHarborBubbles,
} from './topicDetail/harborBubbleLayout';
import useHarborBubbleReading, {
    HarborBubbleTitle,
    HarborReadingProgress,
} from './topicDetail/useHarborBubbleReading';
import { HarborPostMenuButton, postHeaderMenuItems } from './topicDetail/HarborPostMenu';
import HarborRelatedTopics from './topicDetail/HarborRelatedTopics';
import HarborTopicActionBar from './topicDetail/HarborTopicActionBar';
import HarborTopicDetailOverlays from './topicDetail/HarborTopicDetailOverlays';
import HarborTopicDetailSkeleton from './topicDetail/HarborTopicDetailSkeleton';
import {
    buildHarborPostMoreActions,
    canShowFlagMenu,
    canUpdatePostReaction,
    dispatchHarborPostMoreAction,
    extractPostImages,
    getLikeAction,
    getReactionCount,
} from './topicDetail/harborTopicModels';
import styles from './topicDetail/styles';
import useHarborCourseMentions from './topicDetail/useHarborCourseMentions';
import useHarborTopicActions from './topicDetail/useHarborTopicActions';
import useHarborTopicReading from './topicDetail/useHarborTopicReading';
import useHarborTopicData from './topicDetail/useHarborTopicData';

// 列表即帖子序列（話題標題已併入 1 樓）
const LIST_POST_INDEX_OFFSET = 0;
const firstPostFade = FadeIn.duration(200).easing(Easing.out(Easing.quad));
const getReplyTarget = (posts, postNumber) => {
    const number = Number(postNumber);
    if (!Number.isInteger(number) || number <= 0) {
        return null;
    }
    const post = posts.find(item => Number(item.post_number) === number);
    return post ? bubbleReplyParams(post) : { postNumber: number, username: '' };
};

const TOPIC_VIEWABILITY_CONFIG = {
    // 保留所有仍在畫面的樓層，再以標題下緣判斷目前閱讀樓層
    itemVisiblePercentThreshold: 1,
    minimumViewTime: 120,
};
const TOPIC_NOTIFICATION_OPTIONS = [
    {
        level: HARBOR_TOPIC_NOTIFICATION_LEVELS.normal,
        label: '一般',
        description: '只在有人提及或直接回覆你時通知',
        icon: 'bell',
    },
    {
        level: HARBOR_TOPIC_NOTIFICATION_LEVELS.tracking,
        label: '追蹤',
        description: '顯示新回覆數量，但不主動通知',
        icon: 'bell-ringing',
    },
    {
        level: HARBOR_TOPIC_NOTIFICATION_LEVELS.watching,
        label: '關注',
        description: '每篇新回覆都會通知你',
        icon: 'bell-ringing',
    },
    {
        level: HARBOR_TOPIC_NOTIFICATION_LEVELS.watchingFirstPost,
        label: '只關注第一篇',
        description: '只在這個話題的第一篇有活動時通知',
        icon: 'bell',
    },
    {
        level: HARBOR_TOPIC_NOTIFICATION_LEVELS.muted,
        label: '靜音',
        description: '不顯示這個話題的通知與未讀提示',
        icon: 'bell-slash',
    },
];

const createHarborTopicMoreButton = (actions, onAction) => () => (
    <HarborPostMenuButton actions={actions} onAction={onAction} style={styles.headerMoreButton} />
);

const SlowTopicIndicator = ({ color }) => {
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setVisible(true), 600);
        return () => clearTimeout(timer);
    }, []);
    return visible ? <ActivityIndicator size="small" color={color} style={styles.edgeLoader} /> : null;
};

const HarborBubbleList = ({ blurTarget, ...props }) => {
    const scrollEnabled = useLiftScrollLock();
    return (
        <HarborBlurTarget target={blurTarget} style={styles.page}>
            <TideFlashList {...props} scrollEnabled={scrollEnabled} />
        </HarborBlurTarget>
    );
};

const HarborTopicDetail = ({
    route,
    navigation,
    isSplitPane = false,
    availableWidth,
}) => {
    const { theme } = useTheme();
    const { openShare } = useAppShare();
    const openHarborLink = useOpenHarborContentLink(navigation);
    const { t } = useTranslation('harbor');
    const {
        login,
        status: sessionStatus,
        sessionGeneration,
        user: harborUser,
    } = useHarborSession();
    const { height, width, isExpanded } = useWindowSizeClass();
    const headerHeight = useHeaderHeight();
    const {
        black,
        bg_color,
        themeColor,
        tonal,
        trueWhite,
        white,
    } = theme;
    const topicId = Number(route.params?.topicId);
    const initialTopicTitle = route.params?.topicTitle;
    const openingWiki = Boolean(route.params?.isWiki || route.params?.focusWikiSection);
    const initialPost = !openingWiki && route.params?.initialPost?.sessionGeneration === sessionGeneration &&
        Number(route.params?.initialPost?.topic_id) === topicId ? route.params.initialPost : null;
    const requestedPostNumber = Number(route.params?.postNumber);
    const composerRefreshAt = route.params?.composerRefreshAt;
    const [inlineRequest, setInlineRequest] = useState(null);
    const [wikiDraft, setWikiDraft] = useState(null);
    const [inlineEditing, setInlineEditing] = useState(false);
    const [inlineResult, setInlineResult] = useState(null);
    const inlineBusy = useRef(false);
    const draftAccountId = getHarborDraftAccountId(harborUser);
    const inlineKey = String(topicId) + ':' + sessionGeneration + ':' + draftAccountId;
    const sentReply = inlineResult?.key === inlineKey &&
        inlineResult.refreshAt > Number(composerRefreshAt || 0) ? inlineResult : null;
    useEffect(() => {
        setInlineRequest(null);
        setInlineEditing(false);
        setInlineResult(null);
        inlineBusy.current = false;
    }, [inlineKey]);
    const [loginReply, setLoginReply] = useState(null);
    const pendingReply = route.params?.pendingReply || loginReply;
    const requestedWikiSection =
        typeof route.params?.focusWikiSection === 'string'
            ? route.params.focusWikiSection
            : null;
    const listRef = useRef(null);
    const blurTarget = useRef(null);
    const imageViewerRef = useRef(null);
    const readingBridgeRef = useRef({});
    const sessionStatusRef = useRef(sessionStatus);
    const lastSplitPaneTopicIdRef = useRef(null);
    const firstPostActionRef = useRef(null);
    const lastWikiFocusRef = useRef(null);
    const resetTopicReading = useCallback(() => {
        readingBridgeRef.current.resetTopicReading?.();
        readingBridgeRef.current.resetBubbleReading?.();
    }, []);
    const revealNewReplies = useCallback(latestPostNumber => {
        readingBridgeRef.current.revealNewReplies?.(latestPostNumber);
    }, []);
    const {
        canReplyToTopic,
        errorMessage,
        highestPostNumber,
        imageUrls,
        isLoading,
        isLoadingNext,
        isLoadingPrevious,
        isRefreshing,
        latestTopicRef,
        listData,
        loadAdjacentPosts,
        loadNewReplies,
        loadTopic,
        pendingNestedPostNumbers,
        pendingNewPostIds,
        posts,
        previewPost,
        setIsLoadingNext,
        setTopic,
        topic,
        toggleNestedReplies,
        unreadAfterPostNumber,
        updateTopicPost,
        validReactions,
    } = useHarborTopicData({
        initialPost,
        onNewRepliesLoaded: revealNewReplies,
        onResetReading: resetTopicReading,
        sessionStatus,
        sessionGeneration,
        sessionStatusRef,
        t,
        topicId,
    });

    const fromUmEvent = route.params?.fromUmEvent === true;
    const loadedTopicId = Number(topic?.id);
    const push = route.params?.harborPush;
    useEffect(() => {
        if (!push && !isLoading && !errorMessage && loadedTopicId === topicId) {
            noteReviewReading('harbor');
        }
    }, [errorMessage, isLoading, loadedTopicId, push, topicId]);
    useHarborPushRead(push, push?.topicId === topicId && loadedTopicId === topicId && !isLoading && !errorMessage);
    useFocusEffect(useCallback(() => {
        if (sessionStatus === 'signedIn' && harborUser?.id && loadedTopicId === topicId) {
            setManualUnread(harborUser.id, topicId, false).catch(() => {
                Toast.show(t('未能更新未讀標記，請重試。'));
            });
        }
    }, [harborUser?.id, loadedTopicId, sessionStatus, t, topicId]));

    const showingPreview = isLoading && !errorMessage && !topic && !openingWiki;
    const reducedMotion = useAppReducedMotion();
    const [awaitingFirstPost, setAwaitingFirstPost] = useState(showingPreview && !reducedMotion);
    const displayPosts = useMemo(() => showingPreview && previewPost ? [previewPost] : listData,
        [listData, previewPost, showingPreview]);
    const useBubbles = showingPreview || usesHarborBubbles(topic);
    const transparentHeader = isLiquidGlassSupported || (!isSplitPane && useBubbles);
    const topInset = transparentHeader ? headerHeight : 0;
    const floatingHeader = useBubbles && transparentHeader;
    const [readingBarHeight, setReadingBarHeight] = useState(0);
    // 透明導覽列下方的進度線及續讀提示同樣要預留跳樓空間。
    const listHeaderHeight = topInset + (floatingHeader ? readingBarHeight : 0);
    const {
        currentPostNumber,
        handleScroll,
        handleScrollBeginDrag,
        handleViewableItemsChanged,
        resetTopicReading: resetReading,
        revealNewReplies: revealReplies,
        scrollToPost,
    } = useHarborTopicReading({
        composerRefreshAt: sentReply?.refreshAt ?? composerRefreshAt,
        headerHeight: listHeaderHeight,
        latestTopicRef,
        listRef,
        loadTopic,
        posts,
        requestedPostNumber: sentReply?.number ?? requestedPostNumber,
        sessionGeneration,
        sessionStatusRef,
        setIsLoadingNext,
        setTopic,
        t,
        topic,
        topicId,
    });

    const {
        bookmarkEditor,
        changeNotificationLevel,
        deletePost,
        explainPostReactionDisabled,
        flagEditor,
        isBookmarkReminderVisible,
        isNotificationVisible,
        openBookmarkEditor,
        openFlagEditor,
        openNotificationLevels,
        pendingMutations,
        removePostBookmark,
        savePostBookmark,
        selectPostReaction,
        setBookmarkEditor,
        setFlagEditor,
        setIsBookmarkReminderVisible,
        setIsNotificationVisible,
        submitPostFlag,
        togglePostLike,
    } = useHarborTopicActions({
        currentTrustLevel: harborUser?.trustLevel,
        currentUsername: harborUser?.username,
        latestTopicRef,
        login,
        sessionStatusRef,
        setTopic,
        t,
        topicId,
        updateTopicPost,
    });

    const [topicActionBarHeight, setTopicActionBarHeight] = useState(
        verticalScale(48),
    );
    const [postBodyHeights, setPostBodyHeights] = useState({});
    // 從活動頁進入時預設收起 1 樓系統快照，直接顯示同學回覆。
    const [collapsedPostNumbers, setCollapsedPostNumbers] = useState(() => (
        fromUmEvent ? { 1: true } : {}
    ));
    const [isOpeningEvent, setIsOpeningEvent] = useState(false);
    const linkedArkEventId =
        route.params?.arkEventId ||
        parseArkEventExternalId(topic?.external_id) ||
        null;

    const firstPost = useMemo(
        () =>
            posts.find(post => Number(post.post_number) === 1) || posts[0] || null,
        [posts],
    );
    // 寬屏可在詳情仍然顯示時長按左欄，直接同步右欄，不重新載入或改變捲動位置。
    const firstPostId = Number(firstPost?.post_number) === 1 ? firstPost.id : null;
    useEffect(() => {
        if (!isSplitPane || loadedTopicId !== topicId) {
            return;
        }
        return subscribeHarborTopicUpdates((id, patch) => {
            if (id !== topicId) {
                return;
            }
            if (patch.notificationLevel != null) {
                setTopic(current => current && ({
                    ...current,
                    muted: patch.notificationLevel === HARBOR_TOPIC_NOTIFICATION_LEVELS.muted,
                    details: { ...current.details, notification_level: patch.notificationLevel },
                }));
            }
            if (firstPostId && patch.firstBookmarkId !== undefined) {
                updateTopicPost(firstPostId, post => post.bookmark_id === patch.firstBookmarkId ? post : ({
                    ...post,
                    bookmarked: Boolean(patch.firstBookmarkId),
                    bookmark_id: patch.firstBookmarkId,
                    bookmark_name: null,
                    bookmark_reminder_at: null,
                }));
            }
        });
    }, [firstPostId, isSplitPane, loadedTopicId, setTopic, topicId, updateTopicPost]);
    // 整個百科話題（包括其討論樓層）保留原本的閱讀、導覽和回覆方式。
    const bubbleRows = useMemo(
        () => useBubbles ? buildBubbleRows(posts, topicId, harborUser?.username) : null,
        [posts, topicId, useBubbles, harborUser?.username],
    );
    const mentionedCourses = useHarborCourseMentions({
        topic,
        firstPost,
    });
    const listExtraData = useMemo(
        () => ({
            currentPostNumber,
            mentionedCourses,
        }),
        [currentPostNumber, mentionedCourses],
    );
    const firstPostLikeAction = getLikeAction(firstPost);
    const firstPostLiked = Boolean(firstPostLikeAction?.acted);
    const firstPostReactionCount = getReactionCount(firstPost);
    const firstPostBookmarked = Boolean(firstPost?.bookmarked);
    const firstPostReactionDisabled =
        sessionStatus === 'signedIn' &&
        firstPost &&
        (useBubbles ? bubbleLikeDisabled(firstPost) : !canUpdatePostReaction(firstPost));
    const commentCount = Math.max(Number(topic?.posts_count || 1) - 1, 0);
    // 引用與圖片預覽會令回覆欄變高，不能因為開始打字而把短帖改判為長文。
    const baseBarHeight = useBubbles ? verticalScale(48) : topicActionBarHeight;
    const postLongThreshold = Math.max(
        height - topInset - baseBarHeight - verticalScale(24),
        verticalScale(320),
    );
    const wiki = useWikiSections(
        listRef,
        isHarborEncyclopediaFirstPost(firstPost, topic) ? firstPost.id : null,
        topInset,
        postBodyHeights[1],
    );
    const wikiHeight = postBodyHeights[1] ?? (
        wiki.sections.length ? wiki.sections[wiki.sections.length - 1].y - wiki.sections[0].y : 0
    );
    const hasDirectory = wiki.sections.length >= 3 && wikiHeight > postLongThreshold;
    const showDirectory = hasDirectory && currentPostNumber === 1 && !collapsedPostNumbers[1];
    const paneWidth = isExpanded && hasDirectory ? Math.min(220, (availableWidth || width) * 0.3) : 0;
    const columnWidth = (availableWidth || width) - paneWidth;
    const contentWidth = Math.max(
        columnWidth - scale(useBubbles ? 38 : 32),
        scale(220),
    );
    const wikiTitle = showDirectory && !paneWidth
        ? sectionPath(wiki.sections, wiki.active)
        : null;
    const isCurrentPostLong =
        Number(postBodyHeights[currentPostNumber] || 0) > postLongThreshold;
    const isCurrentPostCollapsed = Boolean(
        collapsedPostNumbers[currentPostNumber],
    );
    const showPostNavigation =
        !useBubbles && isCurrentPostLong && !isCurrentPostCollapsed && !showDirectory;
    const longArticle = useBubbles && !showingPreview && !collapsedPostNumbers[1] &&
        Number(postBodyHeights[1] || 0) > postLongThreshold;
    const {
        viewportRef, meter, edgeScrollY, onScroll: onBubbleScroll, enterDiscussion, resume, goToTop,
        reset: resetBubbleReading, beginDrag, discussion, highlight, hasReturn,
        onQuotePress, onHighlightLayout, resumeProgress,
        showJump, onContentSizeChange, onListLayout, jumpToEnd,
    } = useHarborBubbleReading({
        enabled: useBubbles,
        searchHighlight: !sentReply && Number(topic?.id) === topicId
            ? route.params?.searchHighlight
            : undefined,
        requestedPostNumber,
        topicId,
        listRef,
        topInset: floatingHeader ? listHeaderHeight : 0,
        bottomInset: topicActionBarHeight,
        scrollToPost,
        posts,
        longArticle,
    });
    const readingArticle = longArticle && !discussion;
    const showReadingBanner = longArticle && discussion && resumeProgress > 0;
    useLayoutEffect(() => {
        readingBridgeRef.current = {
            resetTopicReading: resetReading,
            resetBubbleReading: useBubbles ? resetBubbleReading : null,
            revealNewReplies: revealReplies,
        };
    }, [resetReading, resetBubbleReading, useBubbles, revealReplies]);

    useEffect(() => {
        if (!requestedWikiSection || !wiki.sections.length) {
            return;
        }
        const normalize = value =>
            String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const wanted = normalize(requestedWikiSection);
        if (!wanted) {
            return;
        }
        const focusKey = `${topicId}:${wanted}`;
        if (lastWikiFocusRef.current === focusKey) {
            return;
        }
        const leaf = normalize(wanted.split('/').pop());
        let target = null;
        for (let index = 0; index < wiki.sections.length; index += 1) {
            const section = wiki.sections[index];
            const title = normalize(section.title);
            const path = normalize(sectionPath(wiki.sections, index));
            if (
                title === wanted ||
                path === wanted ||
                (wanted.includes('/') && title === leaf)
            ) {
                target = section;
                break;
            }
        }
        if (!target) {
            return;
        }
        lastWikiFocusRef.current = focusKey;
        wiki.focus(target.id);
    }, [requestedWikiSection, topicId, wiki.sections, wiki.focus]);

    useEffect(() => {
        if (!isSplitPane || !topicId) {
            lastSplitPaneTopicIdRef.current = null;
            return;
        }
        if (lastSplitPaneTopicIdRef.current === topicId) {
            return;
        }
        lastSplitPaneTopicIdRef.current = topicId;
        // 寬螢幕分欄切換話題不會觸發 Stack 路由推入，改由此處補記一次 screen_view
        logScreenViewToFirebase('HarborTopicDetail');
    }, [isSplitPane, topicId]);

    useEffect(() => {
        setPostBodyHeights({});
        setCollapsedPostNumbers(fromUmEvent ? { 1: true } : {});
    }, [fromUmEvent, topicId]);

    const handlePostBodyLayout = useCallback((postNumber, event) => {
        if (collapsedPostNumbers[postNumber]) {
            return;
        }
        const bodyHeight = event.nativeEvent.layout.height;
        setPostBodyHeights(current =>
            current[postNumber] === bodyHeight
                ? current
                : { ...current, [postNumber]: bodyHeight },
        );
    }, [collapsedPostNumbers]);

    const togglePostCollapsed = useCallback(postNumber => {
        setCollapsedPostNumbers(current => ({
            ...current,
            [postNumber]: !current[postNumber],
        }));
        requestAnimationFrame(() => {
            scrollToPost(postNumber, { animated: false, allowFetch: false });
        });
    }, [scrollToPost]);

    const listBottomInset = topicActionBarHeight + verticalScale(8);
    const showIndicator = !showDirectory || Boolean(paneWidth);
    const { indicator, updateIndicator } = useAndroidScrollIndicator(listHeaderHeight, listBottomInset, paneWidth);

    const listContentContainerStyle = useMemo(
        () => ({
            paddingTop: listHeaderHeight,
            // 預留底部操作欄與閱讀控制高度
            paddingBottom: listBottomInset,
        }),
        [listHeaderHeight, listBottomInset],
    );

    const openImage = useCallback((index, previewUri) => {
        imageViewerRef.current?.handleOpenImage(index, { previewUri });
    }, []);

    const openMentionedCourse = useCallback(
        course => {
            if (!course?.courseCode) {
                return;
            }
            logToFirebase('harbor_course_card_click', {
                courseCode: course.courseCode,
                source: course.source,
                programmeLevel: course.programmeLevel,
                hasSection: Boolean(course.mentionedSection),
            });
            openLocalCourse({
                navigation,
                params: {
                    courseCode: course.courseCode,
                    programmeLevel: course.programmeLevel,
                    sectionCount: course.sectionCount,
                    ...(course.source === 'preenroll'
                        ? { catalogSource: 'preenroll' }
                        : {}),
                    ...(course.matchedSection
                        ? {
                            focusSection: course.matchedSection,
                            sectionStatuses: { [course.matchedSection]: 'mentioned' },
                        }
                        : {}),
                },
            });
        },
        [navigation],
    );

    const openAuthor = useCallback(
        username => {
            if (!username) {
                return;
            }
            navigation.navigate('HarborProfile', {
                username,
                mode: 'preview',
            });
        },
        [navigation],
    );

    const openCategory = useCallback(
        category => {
            navigation.navigate('HarborCategoryTopics', category);
        },
        [navigation],
    );

    const openTag = useCallback(
        tag => {
            navigation.navigate('HarborTagTopics', { tag });
        },
        [navigation],
    );

    // 百科目錄：有目錄話題就跳目錄帖，舊站缺欄位時退回百科分類頁。
    const wikiIndexTopicId = useMemo(
        () => getHarborWikiIndexTopicId(topic?.category),
        [topic?.category],
    );
    const wikiIndexSection = useMemo(
        () =>
            findHarborWikiIndexSection(
                topic?.category?.docCategoryIndex,
                topic?.id,
            ),
        [topic?.category, topic?.id],
    );
    const openWikiIndex = useCallback(section => {
        const sectionName =
            typeof section === 'string' ? section.trim() : '';
        const entry = sectionName ? 'breadcrumb_section' : 'breadcrumb';
        if (Number.isInteger(wikiIndexTopicId) && wikiIndexTopicId > 0) {
            logToFirebase('harbor_wiki_action', {
                action: 'open_index',
                entry,
                fallback_to_category: 0,
            });
            navigation.push('HarborTopicDetail', {
                topicId: wikiIndexTopicId,
                isWiki: true,
                ...(sectionName ? { focusWikiSection: sectionName } : {}),
            });
            return;
        }
        const categoryId = Number(
            topic?.category_id ?? topic?.category?.id,
        );
        if (!Number.isInteger(categoryId) || categoryId <= 0) {
            return;
        }
        logToFirebase('harbor_wiki_action', {
            action: 'open_index',
            entry,
            fallback_to_category: 1,
        });
        openCategory({
            categoryId,
            categorySlug:
                topic?.category?.slug || topic?.category_slug || '',
            categoryName:
                topic?.category?.name || topic?.category_name || '',
        });
    }, [navigation, openCategory, topic, wikiIndexTopicId]);

    const copyPostPermalink = useCallback(
        post => {
            Clipboard.setStringAsync(
                ARK_HARBOR_TOPIC_URL(topicId, post?.post_number),
            );
            Toast.show(t('永久連結已複製'));
        },
        [t, topicId],
    );

    const copyPostContent = useCallback(
        post => {
            Clipboard.setStringAsync(stripHtml(post?.cooked));
            Toast.show(t('內容已複製'));
        },
        [t],
    );

    // 章節隨捲動改變，只在分享首帖時取當前位置，避免逐列更新回調。
    const shareSection = useRef('');
    shareSection.current = showDirectory ? sectionPath(wiki.sections, wiki.active) : '';
    const wikiTopic = isHarborWikiTopic(topic) || isHarborEncyclopediaFirstPost(firstPost, topic);
    const sharePost = useCallback(
        post => {
            const baseUrl = ARK_HARBOR_TOPIC_SHARE_URL(
                topicId,
                post?.post_number,
            );
            const section = wikiTopic && post?.post_number === 1 ? shareSection.current : '';
            const url = wikiTopic
                ? baseUrl + '?isWiki=1' + (section ? '&focusWikiSection=' + encodeURIComponent(section) : '')
                : baseUrl;
            openShare({
                title: [topic?.title || initialTopicTitle || (wikiTopic ? 'Wiki' : 'Harbor'), section].filter(Boolean).join(' · '),
                summary: harborShareExcerpt(topic, post, section),
                url,
                ...(wikiTopic ? { contentType: 'wiki' } : {}),
            });
        },
        [initialTopicTitle, openShare, topic, topicId, wikiTopic],
    );


    const jumpToComments = useCallback(() => {
        if (highestPostNumber < 2) {
            Toast.show(t('暫無回覆'));
            return;
        }
        if (useBubbles) {
            enterDiscussion();
        } else {
            scrollToPost(2);
        }
    }, [enterDiscussion, highestPostNumber, scrollToPost, t, useBubbles]);

    const handleFirstPostLike = useCallback(onAddHeart => {
        if (!firstPost) {
            return;
        }
        togglePostLike(firstPost, onAddHeart);
    }, [firstPost, togglePostLike]);

    const handleFirstPostBookmark = useCallback(() => {
        if (!firstPost) {
            return;
        }
        openBookmarkEditor(firstPost);
    }, [firstPost, openBookmarkEditor]);

    const handleFirstPostReaction = useCallback(
        (reactionId, onAddHeart) => {
            if (!firstPost?.id) {
                return;
            }
            selectPostReaction(firstPost.id, reactionId, onAddHeart);
        },
        [firstPost?.id, selectPostReaction],
    );

    const handleFirstPostDisabledReaction = useCallback(() => {
        if (!firstPost?.id) {
            return;
        }
        explainPostReactionDisabled(firstPost.id);
    }, [explainPostReactionDisabled, firstPost?.id]);

    const setReplyBusy = useCallback(busy => {
        inlineBusy.current = busy;
    }, []);
    // 一般進帖先讀本機草稿。沒有草稿時維持輕量底欄，點回覆才載入編輯器。
    useFocusEffect(useCallback(() => {
        if (
            Number(topic?.id) !== topicId ||
            sessionStatus !== 'signedIn' || !draftAccountId ||
            pendingReply || inlineRequest
        ) {
            return;
        }
        let cancelled = false;
        const draftKey = getHarborComposerDraftKey({ mode: 'reply', topicId });
        loadHarborComposerDraft(draftAccountId, draftKey).then(draft => {
            if (cancelled) {
                return;
            }
            if (!useBubbles) {
                setWikiDraft(draft?.mode === 'reply' ? { key: inlineKey, draft } : null);
                return;
            }
            if (draft?.mode !== 'reply') {
                return;
            }
            const params = {
                mode: 'reply',
                draftKey,
                topicId,
                topicTitle: topic.title || initialTopicTitle,
                categoryId: topic.category_id ?? draft.data.categoryId,
                arkEventId: draft.data.appContext?.arkEventId,
            };
            // 讀取期間若已點選樓層或相簿，保留使用者主動開啟的回覆。
            setInlineRequest(current => current || { key: inlineKey, params, target: null, draft });
        }).catch(() => {
            if (!cancelled) {
                Toast.show(t('草稿載入失敗，請稍後再試。'));
            }
        });
        return () => {
            cancelled = true;
        };
    }, [
        draftAccountId, initialTopicTitle, inlineKey, inlineRequest, pendingReply,
        sessionStatus, t, topic?.category_id, topic?.id, topic?.title, topicId, useBubbles,
    ]));

    // 主帖、樓層、登入後返回與草稿續寫共用同一個回覆入口。
    const activateReply = useCallback((pickImages = false, target = null, resume = null) => {
        if ((!canReplyToTopic && !resume?.fromDraftBox) || inlineBusy.current) {
            return;
        }
        const params = {
            ...resume,
            mode: 'reply',
            topicId,
            topicTitle: topic?.title || resume?.topicTitle || initialTopicTitle,
            categoryId: topic?.category_id ?? resume?.categoryId,
            ...(target ? {
                replyToPostNumber: target.postNumber,
                replyToUsername: target.username,
            } : {}),
        };
        if (!useBubbles) {
            openHarborComposer(navigation, { ...params, replyPreview: target?.preview });
            return;
        }
        if (sessionStatus !== 'signedIn') {
            if (sessionStatus === 'authorizing' || sessionStatus === 'restoring') {
                return;
            }
            const reply = { mode: 'reply', topicId, replyToPostNumber: target?.postNumber, pickImages };
            login({
                routeName: 'HarborTopicDetail',
                params: { topicId, postNumber: target?.postNumber, pendingReply: reply },
            }).then(signedIn => {
                if (signedIn) {
                    setLoginReply(reply);
                }
            }).catch(() => Toast.show(t('Harbor 登入失敗，請稍後再試。')));
            return;
        }
        setInlineEditing(!pickImages);
        setInlineRequest({ key: inlineKey, params, target, pickImages });
    }, [
        canReplyToTopic, topicId, topic?.title, topic?.category_id, initialTopicTitle,
        useBubbles, sessionStatus, navigation, inlineKey, login, t,
    ]);
    const finishInlineReply = useCallback((resultTopicId, postNumber) => {
        Keyboard.dismiss();
        setInlineRequest(null);
        setInlineEditing(false);
        if (Number(resultTopicId) === topicId && postNumber > 0) {
            setInlineResult({ key: inlineKey, number: postNumber, refreshAt: Date.now() });
        } else if (resultTopicId > 0 && postNumber > 0) {
            // 活動原討論被刪除後，送出時可能重新建立話題。
            navigation.replace('HarborTopicDetail', {
                topicId: resultTopicId, postNumber, fromUmEvent: true,
                arkEventId: inlineRequest?.params.arkEventId,
            });
        }
    }, [topicId, inlineKey, navigation, inlineRequest]);

    const openPostReplyComposer = useCallback(
        post => activateReply(false, bubbleReplyParams(post)),
        [activateReply],
    );

    const replyToFirstPost = useCallback(() => {
        if (firstPost && canReplyToTopic) {
            openPostReplyComposer(firstPost);
        }
    }, [canReplyToTopic, firstPost, openPostReplyComposer]);

    useEffect(() => {
        if (
            pendingReply?.mode !== 'reply' ||
            Number(pendingReply.topicId) !== topicId ||
            Number(topic?.id) !== topicId ||
            isLoading ||
            sessionStatus !== 'signedIn'
        ) {
            return;
        }
        // 閱讀流程會按路由定位；未載入或已收起的樓層也要保留回覆對象。
        const target = getReplyTarget(posts, pendingReply.replyToPostNumber);
        if (route.params?.pendingReply) {
            navigation.setParams({ pendingReply: undefined });
        }
        setLoginReply(null);
        if (!canReplyToTopic && !pendingReply.fromDraftBox) {
            Toast.show(t('你目前沒有權限回覆這個話題。'));
            return;
        }
        activateReply(Boolean(pendingReply.pickImages), target, pendingReply);
    }, [
        activateReply, canReplyToTopic, isLoading, navigation, pendingReply, posts,
        route.params?.pendingReply, sessionStatus, t, topic?.id, topicId,
    ]);

    const openPostEditComposer = useCallback(
        post => {
            openHarborComposer(navigation, {
                mode: 'edit',
                fromTopicDetail: true,
                postId: post.id,
                postNumber: post.post_number,
                topicId,
                topicTitle: topic?.title || initialTopicTitle,
                categoryId: topic?.category_id,
                tags: topic?.tags,
                editImageUrls: extractPostImages(post?.cooked),
                isEncyclopediaFirstPost: isHarborEncyclopediaFirstPost(
                    post,
                    topic,
                ),
                canEditTopic: Boolean(topic?.details?.can_edit),
                isWikiPost: Boolean(post?.wiki),
            });
        },
        [
            initialTopicTitle,
            navigation,
            topic,
            topicId,
        ],
    );

    const confirmDeletePost = useCallback(
        post => {
            const isFirstPost = Number(post.post_number) === 1;
            Alert.alert(
                isFirstPost
                    ? t('刪除整個話題？')
                    : t('刪除這篇帖子？'),
                isFirstPost
                    ? t('刪除後，這個話題將無法再瀏覽。')
                    : t('刪除後，其他人將無法再看到這篇帖子。'),
                [
                    {
                        text: t('取消'),
                        style: 'cancel',
                    },
                    {
                        text: t('刪除'),
                        style: 'destructive',
                        onPress: async () => {
                            const deleted = await deletePost(post);
                            if (deleted && isFirstPost) {
                                navigation.goBack();
                            }
                        },
                    },
                ],
            );
        },
        [deletePost, navigation, t],
    );

    const openRelatedTopic = useCallback(
        relatedTopic => {
            navigation.push('HarborTopicDetail', {
                topicId: relatedTopic.id,
                topicTitle: relatedTopic.title,
                isWiki: isHarborWikiTopic(relatedTopic),
            });
        },
        [navigation],
    );

    // 關聯校園活動橫幅：讀取活動詳情後跳轉，讀不到則留在話題。
    const handleOpenLinkedEvent = useCallback(async () => {
        if (!linkedArkEventId || isOpeningEvent) {
            return;
        }
        if (isClubEventId(linkedArkEventId)) {
            navigation.navigate('EventDetail', { eventId: linkedArkEventId });
            return;
        }
        setIsOpeningEvent(true);
        try {
            const meta = await fetchUmEventMeta({
                arkEventId: linkedArkEventId,
            });
            if (!meta?.event) {
                Toast.show(t('活動詳情載入失敗，請稍後再試'));
                return;
            }
            navigation.navigate('UMEventDetail', {
                data: meta.event,
                arkEventId: linkedArkEventId,
                ...(meta.discussion ? { discussion: meta.discussion } : null),
            });
        } finally {
            setIsOpeningEvent(false);
        }
    }, [isOpeningEvent, linkedArkEventId, navigation, t]);

    const openOriginalTopic = useCallback(() => {
        openLink({
            URL: ARK_HARBOR_TOPIC_URL(
                topicId,
                currentPostNumber > 0
                    ? currentPostNumber
                    : undefined,
            ),
            mode: 'fullScreen',
        });
    }, [currentPostNumber, topicId]);

    const hasFirstPost = Boolean(firstPost);
    const firstPostActions = useMemo(() => {
        if (!firstPost || isSplitPane) {
            return [];
        }
        return buildHarborPostMoreActions({
            post: firstPost,
            topic,
            isFirstPost: true,
            canReply: canReplyToTopic,
            canShowFlag: canShowFlagMenu(firstPost, harborUser?.username),
            pendingNotification: Boolean(pendingMutations[`notification:${topicId}`]),
            pendingDelete: Boolean(pendingMutations[`delete:${firstPost.id}`]),
            pendingFlag: Boolean(pendingMutations[`flag:${firstPost.id}`]),
            t,
        });
    }, [canReplyToTopic, firstPost, harborUser?.username, isSplitPane, pendingMutations, t, topic, topicId]);
    // 捲動時「查看 Web 原文」要用最新樓層，毋須每次重建原生選單。
    firstPostActionRef.current = actionId => {
        if (!firstPost) {
            return;
        }
        dispatchHarborPostMoreAction({
            actionId,
            post: firstPost,
            onPressOpenOriginal: openOriginalTopic,
            onPressOpenNotifications: openNotificationLevels,
            onPressComposeReply: openPostReplyComposer,
            onPressEdit: openPostEditComposer,
            onPressDelete: confirmDeletePost,
            onPressBookmark: openBookmarkEditor,
            onPressCopyContent: copyPostContent,
            onPressCopy: copyPostPermalink,
            onPressShare: sharePost,
            onPressFlag: openFlagEditor,
        });
    };
    const runFirstPostAction = useCallback(actionId => firstPostActionRef.current?.(actionId), []);

    // 轉場開始時先沿用列表的標題及回覆數，首帖載入後才開放更多操作。
    const showBubbleTitle = useBubbles && Boolean(topic?.title || initialTopicTitle);
    const headerReplyCount = topic ? commentCount : route.params?.initialReplyCount;
    const bubbleTitle = useCallback(() => (
        <HarborBubbleTitle
            title={topic?.title || initialTopicTitle}
            count={headerReplyCount}
            reading={readingArticle}
            meter={meter}
            onTop={goToTop}
            maxWidth={columnWidth * 0.65}
        />
    ), [topic?.title, initialTopicTitle, headerReplyCount, readingArticle, meter, goToTop, columnWidth]);

    useLayoutEffect(() => {
        if (isSplitPane) {
            return;
        }
        navigation.setOptions({
            // 氣泡帖讓壁紙延伸至狀態列，捲動柔化由列表上方的遮罩處理。
            ...(!isLiquidGlassSupported && {
                headerTransparent: transparentHeader,
                headerShadowVisible: !transparentHeader,
                headerBlurEffect: transparentHeader ? null : 'systemThinMaterial',
                headerStyle: {
                    backgroundColor: transparentHeader ? 'transparent' : bg_color,
                    elevation: 0,
                },
            }),
            headerTitle: showBubbleTitle ? bubbleTitle : wikiTitle == null ? '' : () => (
                <WikiTitle title={wikiTitle} open={wiki.open} />
            ),
            // 液態玻璃 iOS 使用原生 UIBarButtonItem，其餘平台回退為 JS 按鈕
            headerRight:
                hasFirstPost && !isLiquidGlassSupported
                    ? createHarborTopicMoreButton(firstPostActions, runFirstPostAction)
                    : undefined,
            unstable_headerRightItems:
                (hasFirstPost || showBubbleTitle) && isLiquidGlassSupported
                    ? harborTopicMoreItems(
                        t('更多'),
                        postHeaderMenuItems(firstPostActions, runFirstPostAction),
                    )
                    : undefined,
        });
    }, [
        bg_color,
        firstPostActions,
        runFirstPostAction,
        hasFirstPost,
        isSplitPane,
        navigation,
        t,
        wikiTitle,
        wiki.open,
        transparentHeader,
        showBubbleTitle,
        bubbleTitle,
    ]);

    const bubbleActions = useMemo(() => useBubbles && firstPost ? ({
        archived: Boolean(topic?.archived),
        closed: Boolean(topic?.closed),
        bookmarkPending: pendingMutations[`bookmark:${firstPost.id}`],
        bookmarked: firstPostBookmarked,
        canReply: canReplyToTopic,
        commentCount,
        liked: firstPostLiked,
        likeCount: bubbleLikeCount(firstPost),
        onJumpToComments: jumpToComments,
        onPressBookmark: handleFirstPostBookmark,
        onPressDisabledReaction: handleFirstPostDisabledReaction,
        onPressLike: handleFirstPostLike,
        onReplyToPost: replyToFirstPost,
        postId: firstPost.id,
        reactionDisabled: firstPostReactionDisabled,
        reactionPending: pendingMutations[`like:${firstPost.id}`],
    }) : null, [
        useBubbles, topic?.archived, topic?.closed, pendingMutations,
        firstPost, firstPostBookmarked, firstPostLiked, firstPostReactionDisabled,
        canReplyToTopic, commentCount, jumpToComments, handleFirstPostBookmark,
        handleFirstPostDisabledReaction, handleFirstPostLike,
        replyToFirstPost,
    ]);

    const jumpToQuote = useCallback((number, text) => {
        if (collapsedPostNumbers[number]) {
            setCollapsedPostNumbers(current => ({ ...current, [number]: false }));
        }
        onQuotePress(number, text);
    }, [collapsedPostNumbers, onQuotePress]);

    const renderPost = useCallback(
        ({ item, index, target }) => {
            const postIndex = index - LIST_POST_INDEX_OFFSET;
            const previousPostNumber =
                postIndex > 0
                    ? Number(posts[postIndex - 1]?.post_number || 0)
                    : 0;
            const showUnreadDivider =
                !topic?.is_nested_view &&
                unreadAfterPostNumber >= 0 &&
                Number(item.post_number) > unreadAfterPostNumber &&
                (postIndex === 0 ||
                    previousPostNumber <= unreadAfterPostNumber);
            const isFirstPost = Number(item.post_number) === 1;
            const postNumber = Number(item.post_number);
            const row = showingPreview ? {} : bubbleRows?.[postIndex];
            const toggleRoot = row?.toggle || row?.more;
            const bubble = row ? {
                ...row,
                topicId,
                op: Boolean(firstPost?.username && item.username === firstPost.username),
                loading: Boolean(toggleRoot && pendingNestedPostNumbers.includes(
                    Number(toggleRoot.post_number),
                )),
            } : null;
            const highlightPost = bubble && target !== 'Measurement' &&
                highlight?.number === postNumber;
            const isPostCollapsed = Boolean(
                collapsedPostNumbers[postNumber],
            );
            const isPostLong =
                Number(postBodyHeights[postNumber] || 0) > postLongThreshold ||
                (isFirstPost && fromUmEvent);

            // 只在首帖首次掛載時淡入，量度列不消耗動畫，摘要補全和回收重用亦不重播。
            const firstCell = isFirstPost && bubble && target === 'Cell';
            const Row = firstCell ? Animated.View : View;
            const fadeIn = firstCell && awaitingFirstPost && !reducedMotion;
            return (
                <Row
                    pointerEvents={showingPreview ? 'none' : 'auto'}
                    entering={fadeIn ? firstPostFade : undefined}
                    onLayout={fadeIn ? () => setAwaitingFirstPost(false) : undefined}>
                    {isFirstPost && isLoadingPrevious ? (
                        <ActivityIndicator
                            size="small"
                            color={themeColor}
                            style={styles.edgeLoader}
                        />
                    ) : null}
                    {showUnreadDivider ? (
                        <View style={styles.unreadDivider}>
                            <View
                                style={[
                                    styles.unreadDividerLine,
                                    { backgroundColor: theme.disabled },
                                ]}
                            />
                            <Text
                                style={[
                                    styles.unreadDividerText,
                                    { color: black.third },
                                ]}>
                                {t('未讀回覆')}
                            </Text>
                            <View
                                style={[
                                    styles.unreadDividerLine,
                                    { backgroundColor: theme.disabled },
                                ]}
                            />
                        </View>
                    ) : null}
                    {bubble?.date && !isFirstPost ? (
                        <HarborBubbleLabel>{bubble.date}</HarborBubbleLabel>
                    ) : null}
                    <HarborPostCard
                        post={item}
                        preview={showingPreview}
                        bubble={bubble}
                        bubbleActions={isFirstPost ? bubbleActions : null}
                        highlightText={highlightPost ? highlight.text : undefined}
                        onHighlightLayout={highlightPost ? onHighlightLayout : undefined}
                        wikiRegistry={isFirstPost && target !== 'Measurement' ? wiki.registry : null}
                        wikiIndexSection={isFirstPost ? wikiIndexSection : null}
                        wikiIndexTopicId={isFirstPost ? wikiIndexTopicId : null}
                        topic={showingPreview ? { title: initialTopicTitle } : isFirstPost ? topic : null}
                        contentWidth={
                            bubble && !isFirstPost
                                ? bubbleBodyWidth(columnWidth, bubble)
                                : contentWidth -
                                    (Number(item.__harborNestedDepth || 0) > 0
                                        ? scale(38)
                                        : 0)
                        }
                        imageUrls={imageUrls}
                        onOpenImage={openImage}
                        showFirstPostMore={isFirstPost && isSplitPane && !showingPreview}
                        onPressAuthor={openAuthor}
                        onPressBookmark={openBookmarkEditor}
                        onPressCategory={openCategory}
                        onPressComposeReply={openPostReplyComposer}
                        onPressMentionedCourse={
                            isFirstPost ? openMentionedCourse : undefined
                        }
                        onPressCopyContent={copyPostContent}
                        onPressCopy={copyPostPermalink}
                        onPressDelete={confirmDeletePost}
                        onPressEdit={openPostEditComposer}
                        onPressFlag={openFlagEditor}
                        onPressLike={togglePostLike}
                        onPressLink={openHarborLink}
                        onPressOpenNotifications={openNotificationLevels}
                        onPressOpenOriginal={
                            isFirstPost ? openOriginalTopic : undefined
                        }
                        onPostBodyLayout={showingPreview && !item.cooked ? undefined : event =>
                            handlePostBodyLayout(postNumber, event)
                        }
                        onTogglePost={() => {
                            if (isFirstPost && fromUmEvent) {
                                logToFirebase('harbor_topic_action', {
                                    action: 'toggle_snapshot',
                                    expanded: isPostCollapsed ? 1 : 0,
                                    source: 'um_event',
                                });
                            }
                            togglePostCollapsed(postNumber);
                        }}
                        onPressReply={bubble ? jumpToQuote : scrollToPost}
                        onPressShare={sharePost}
                        onPressTag={openTag}
                        onPressWikiIndex={openWikiIndex}
                        onToggleNestedReplies={toggleNestedReplies}
                        onPressDisabledReaction={
                            explainPostReactionDisabled
                        }
                        onSelectReaction={selectPostReaction}
                        canReply={canReplyToTopic}
                        canShowFlag={canShowFlagMenu(
                            item,
                            harborUser?.username,
                        )}
                        nestedDepth={item.__harborNestedDepth}
                        nestedRepliesExpanded={
                            Number(
                                item.__harborNestedVisibleReplyCount || 0,
                            ) > 0
                        }
                        nestedRepliesAllVisible={
                            Number(item.__harborNestedReplyCount || 0) > 0 &&
                            Number(
                                item.__harborNestedVisibleReplyCount || 0,
                            ) >= Number(item.__harborNestedReplyCount || 0)
                        }
                        nestedRepliesLoading={
                            pendingNestedPostNumbers.includes(
                                Number(
                                    item.__harborNestedTogglePost
                                        ?.post_number || item.post_number,
                                ),
                            )
                        }
                        nestedReplyCount={
                            item.__harborNestedReplyCount || 0
                        }
                        nestedReplyPreviewCount={
                            item.__harborNestedReplyPreviewCount || 0
                        }
                        nestedVisibleReplyCount={
                            item.__harborNestedVisibleReplyCount || 0
                        }
                        pendingBookmark={
                            pendingMutations[`bookmark:${item.id}`]
                        }
                        pendingDelete={
                            pendingMutations[`delete:${item.id}`]
                        }
                        pendingFlag={pendingMutations[`flag:${item.id}`]}
                        pendingLike={pendingMutations[`like:${item.id}`]}
                        pendingNotification={
                            pendingMutations[`notification:${topicId}`]
                        }
                        pendingReaction={
                            pendingMutations[`reaction:${item.id}`]
                        }
                        reactionDisabled={
                            sessionStatus === 'signedIn' &&
                            (bubble ? bubbleLikeDisabled(item) : !canUpdatePostReaction(item))
                        }
                        reactions={validReactions}
                        reactionsEnabled={!bubble && validReactions.length > 0}
                        isPostCollapsed={isPostCollapsed}
                        isPostLong={isPostLong}
                        expandPostLabel={
                            isFirstPost && fromUmEvent
                                ? t('展開活動快照')
                                : undefined
                        }
                        mentionedCourses={
                            isFirstPost ? mentionedCourses : undefined
                        }
                    />
                </Row>
            );
        },
        [
            canReplyToTopic,
            black.third,
            bubbleRows,
            bubbleActions,
            showingPreview,
            awaitingFirstPost,
            reducedMotion,
            initialTopicTitle,
            columnWidth,
            firstPost?.username,
            highlight,
            onHighlightLayout,
            jumpToQuote,
            collapsedPostNumbers,
            wiki.registry,
            contentWidth,
            imageUrls,
            isLoadingPrevious,
            copyPostContent,
            copyPostPermalink,
            confirmDeletePost,
            explainPostReactionDisabled,
            harborUser?.username,
            handlePostBodyLayout,
            openAuthor,
            openBookmarkEditor,
            openCategory,
            openFlagEditor,
            openHarborLink,
            openImage,
            openMentionedCourse,
            openNotificationLevels,
            openOriginalTopic,
            isSplitPane,
            openPostEditComposer,
            openPostReplyComposer,
            openTag,
            openWikiIndex,
            pendingMutations,
            pendingNestedPostNumbers,
            postBodyHeights,
            postLongThreshold,
            posts,
            scrollToPost,
            selectPostReaction,
            sessionStatus,
            sharePost,
            t,
            themeColor,
            theme.disabled,
            togglePostCollapsed,
            togglePostLike,
            topic,
            topicId,
            fromUmEvent,
            toggleNestedReplies,
            unreadAfterPostNumber,
            validReactions,
            mentionedCourses,
            wikiIndexSection,
            wikiIndexTopicId,
        ],
    );

    const pageStyle = [styles.page, {
        backgroundColor: useBubbles ? theme.harborWallpaper.right : white,
    }];

    if (isLoading && !errorMessage && !topic && openingWiki) {
        return (
            <HarborTopicDetailSkeleton
                topInset={topInset}
                replyCount={headerReplyCount}
                theme={theme}
            />
        );
    }

    if (!topic && !showingPreview) {
        return (
            <View style={[styles.page, { backgroundColor: openingWiki ? white : theme.harborWallpaper.right }]}>
                {!openingWiki ? <HarborBubbleBackground /> : null}
                <ScrollView contentContainerStyle={[styles.centeredPage, { paddingTop: topInset }]}
                    contentInsetAdjustmentBehavior="never">
                    <HarborFullState
                        bubble={!openingWiki}
                        busy={isLoading}
                        icon="warning-circle"
                        title={t('暫時無法顯示帖子')}
                        description={errorMessage || t('請稍後再試')}
                        actionLabel={t('重新載入')}
                        onAction={() => loadTopic({ retry: true })}
                        secondaryLabel={Number.isInteger(topicId) && topicId > 0 ? t('在 Harbor 開啟') : undefined}
                        onSecondaryAction={openOriginalTopic}
                    />
                </ScrollView>
            </View>
        );
    }

    const PostList = useBubbles ? HarborBubbleList : TideFlashList;
    const Content = useBubbles ? KeyboardAvoidingView : React.Fragment;
    const ListViewport = useBubbles ? View : React.Fragment;
    const readingBar = useBubbles ? (
        <View
            pointerEvents="box-none"
            style={floatingHeader && [styles.floatingReadingBar, { top: topInset }]}
            onLayout={floatingHeader ? event => setReadingBarHeight(event.nativeEvent.layout.height) : undefined}>
            {isSplitPane && showBubbleTitle ? bubbleTitle() : null}
            {longArticle ? <HarborReadingProgress meter={meter} /> : null}
            {showReadingBanner ? (
                <HarborReadingBanner
                    title={topic.title || initialTopicTitle}
                    progress={resumeProgress}
                    onResume={resume}
                />
            ) : null}
        </View>
    ) : null;
    const activeReply = sessionStatus === 'signedIn' && inlineRequest?.key === inlineKey
        ? inlineRequest
        : null;
    const wikiReply = sessionStatus === 'signedIn' && wikiDraft?.key === inlineKey
        ? wikiDraft.draft.data
        : null;
    return (
        <View style={pageStyle}>
            {useBubbles ? <HarborBubbleBackground /> : null}
            <Content {...(useBubbles ? { automaticOffset: true, behavior: 'padding', style: styles.page } : {})}>
            {!floatingHeader ? readingBar : null}
            <ListViewport {...(useBubbles ? {
                ref: viewportRef,
                collapsable: false,
                style: [styles.page, { overflow: 'hidden' }],
            } : {})}>
            <PostList
                ref={listRef}
                style={{ marginRight: paneWidth }}
                {...(useBubbles ? {
                    blurTarget: floatingHeader ? blurTarget : null,
                    onContentSizeChange,
                    onLayout: onListLayout,
                    keyboardDismissMode: 'interactive',
                    keyboardShouldPersistTaps: 'handled',
                } : {})}
                data={displayPosts}
                renderItem={renderPost}
                ListHeaderComponent={
                    linkedArkEventId ? (
                        <View style={styles.eventBannerWrap}>
                            <ScalePressable
                                accessibilityRole="link"
                                accessibilityLabel={t('查看關聯校園活動')}
                                onPress={handleOpenLinkedEvent}
                                style={[
                                    styles.eventBanner,
                                    { backgroundColor: tonal.primary15 },
                                ]}>
                                {isOpeningEvent ? (
                                    <ActivityIndicator
                                        size="small"
                                        color={themeColor}
                                    />
                                ) : (
                                    <PhosphorFeatureIcon
                                        name="calendar"
                                        size={scale(18)}
                                        color={themeColor}
                                        weight="regular"
                                    />
                                )}
                                <Text
                                    style={[
                                        styles.eventBannerText,
                                        { color: themeColor },
                                    ]}>
                                    關聯校園活動 · 查看活動詳情 ›
                                </Text>
                            </ScalePressable>
                        </View>
                    ) : null
                }
                keyExtractor={item => {
                    if (initialPost && Number(item.post_number) === 1) {
                        return `harbor-first-${topicId}`;
                    }
                    return `harbor-post-${item.id}`;
                }}
                getItemType={item => {
                    return 'post';
                }}
                contentContainerStyle={listContentContainerStyle}
                extraData={listExtraData}
                contentInsetAdjustmentBehavior={
                    transparentHeader ? 'never' : 'automatic'
                }
                automaticallyAdjustsScrollIndicatorInsets={false}
                scrollIndicatorInsets={{ top: listHeaderHeight, bottom: listBottomInset, right: 1 }}
                showsVerticalScrollIndicator={showIndicator && !indicator}
                drawDistance={700}
                ListFooterComponent={
                    <View>
                        {showingPreview ? <SlowTopicIndicator color={themeColor} /> : null}
                        {isLoadingNext ? (
                            <ActivityIndicator
                                size="small"
                                color={themeColor}
                                style={styles.edgeLoader}
                            />
                        ) : null}
                        {!useBubbles ? (
                            <HarborRelatedTopics
                                topics={topic.suggested_topics}
                                onPressTopic={openRelatedTopic}
                            />
                        ) : null}
                    </View>
                }
                onStartReached={showingPreview ? undefined : () => loadAdjacentPosts('previous')}
                onStartReachedThreshold={0.25}
                onEndReached={showingPreview ? undefined : () => loadAdjacentPosts('next')}
                onEndReachedThreshold={0.4}
                onViewableItemsChanged={handleViewableItemsChanged}
                viewabilityConfig={TOPIC_VIEWABILITY_CONFIG}
                onScroll={event => {
                    if (showIndicator) {
                        updateIndicator(event.nativeEvent);
                    }
                    if (!showingPreview) {handleScroll(event);}
                    if (useBubbles) {
                        onBubbleScroll(event);
                    }
                    if (wiki.registry) {
                        wiki.update(event.nativeEvent.contentOffset.y);
                    }
                }}
                scrollEventThrottle={floatingHeader || (showIndicator && indicator) ? 16 : 80}
                onScrollBeginDrag={useBubbles ? () => {
                    beginDrag();
                    handleScrollBeginDrag();
                } : handleScrollBeginDrag}
                progressViewOffset={transparentHeader ? listHeaderHeight : undefined}
                refreshing={isRefreshing}
                onRefresh={showingPreview ? undefined : () => loadTopic({ refresh: true, force: true })}
            />

            {showIndicator && indicator}
            {floatingHeader ? (
                <>
                    <HarborScrollEdgeBackdrop
                        headerHeight={listHeaderHeight}
                        scrollY={edgeScrollY}
                        blurTarget={blurTarget}
                        backgroundColor={theme.harborWallpaper.topLeft}
                    />
                    {readingBar}
                </>
            ) : null}

            {showDirectory ? (
                <HarborWikiNavigation
                    wiki={wiki}
                    top={topInset}
                    bottom={listBottomInset}
                    paneWidth={paneWidth}
                    height={height}
                />
            ) : null}

            {useBubbles ? (
                <HarborBubbleActionBar
                    {...bubbleActions}
                    key={inlineKey}
                    onLayoutHeight={setTopicActionBarHeight}
                    reading={!inlineEditing && (readingArticle || hasReturn)}
                    returnToDiscussion={hasReturn}
                    onReturnToDiscussion={enterDiscussion}
                    showJump={!showingPreview && showJump && pendingNewPostIds.length === 0}
                    onJumpToEnd={jumpToEnd}
                    request={activeReply}
                    posts={posts}
                    navigation={navigation}
                    onActivate={activateReply}
                    onEditing={setInlineEditing}
                    onBusy={setReplyBusy}
                    onFinish={finishInlineReply}
                />
            ) : (
            <HarborTopicActionBar
                archived={Boolean(topic?.archived)}
                bookmarkPending={
                    firstPost
                        ? pendingMutations[`bookmark:${firstPost.id}`]
                        : false
                }
                bookmarked={firstPostBookmarked}
                canReply={canReplyToTopic}
                closed={Boolean(topic?.closed)}
                commentCount={commentCount}
                currentReaction={firstPost?.current_user_reaction?.id}
                likeCount={firstPostReactionCount}
                liked={firstPostLiked}
                onJumpToComments={jumpToComments}
                onLayoutHeight={setTopicActionBarHeight}
                onPressBookmark={handleFirstPostBookmark}
                replyDraft={wikiReply}
                onPressCompose={() => activateReply(false, getReplyTarget(
                    posts, wikiReply?.reply_to_post_number ?? wikiReply?.appContext?.replyToPostNumber,
                ))}
                onPressDisabledReaction={handleFirstPostDisabledReaction}
                onPressLike={handleFirstPostLike}
                onSelectReaction={handleFirstPostReaction}
                postId={firstPost?.id}
                reactionDisabled={firstPostReactionDisabled}
                reactionPending={
                    firstPost
                        ? pendingMutations[`like:${firstPost.id}`] ||
                          pendingMutations[`reaction:${firstPost.id}`]
                        : false
                }
                reactions={validReactions}
                reactionsEnabled={validReactions.length > 0}
            />
            )}

            {showPostNavigation ? (
                <View
                    style={[
                        styles.postNavigation,
                        {
                            bottom: topicActionBarHeight + verticalScale(6),
                            backgroundColor: white,
                            borderColor: theme.disabled,
                        },
                    ]}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('收起 {{postNumber}} 樓的正文', {
                            postNumber: currentPostNumber,
                        })}
                        onPress={() => {
                            togglePostCollapsed(currentPostNumber);
                        }}
                        style={({ pressed }) => [
                            styles.postNavigationButton,
                            pressed ? styles.pressedLink : null,
                        ]}>
                        <PhosphorFeatureIcon
                            name="arrows-in-line-vertical"
                            size={scale(15)}
                            color={themeColor}
                            weight="regular"
                        />
                        <Text
                            style={[
                                styles.postNavigationText,
                                { color: themeColor },
                            ]}>
                            {t('收起 {{postNumber}} 樓的正文', {
                                postNumber: currentPostNumber,
                            })}
                        </Text>
                    </Pressable>
                </View>
            ) : null}

            {pendingNewPostIds.length > 0 ? (
                <ScalePressable
                    onPress={() => {
                        loadNewReplies();
                    }}
                    style={[
                        styles.newRepliesButton,
                        {
                            bottom:
                                topicActionBarHeight +
                                verticalScale(
                                    showPostNavigation ? 48 : 10,
                                ),
                            backgroundColor: themeColor,
                        },
                    ]}>
                    {isLoadingNext ? (
                        <ActivityIndicator
                            size="small"
                            color={trueWhite}
                        />
                    ) : (
                        <PhosphorFeatureIcon
                            name="arrow-circle-down"
                            size={scale(18)}
                            color={trueWhite}
                            weight="regular"
                        />
                    )}
                    <Text
                        style={[
                            styles.newRepliesButtonText,
                            { color: trueWhite },
                        ]}>
                        {t('{{count}} 個新回覆', {
                            count: pendingNewPostIds.length,
                        })}
                    </Text>
                </ScalePressable>
            ) : null}

            </ListViewport>
            </Content>

            {topic ? <HarborTopicDetailOverlays
                bookmarkEditor={bookmarkEditor}
                changeNotificationLevel={changeNotificationLevel}
                flagEditor={flagEditor}
                imageUrls={imageUrls}
                imageViewerRef={imageViewerRef}
                isBookmarkReminderVisible={isBookmarkReminderVisible}
                isNotificationVisible={isNotificationVisible}
                notificationOptions={TOPIC_NOTIFICATION_OPTIONS}
                pendingFlag={Boolean(
                    flagEditor?.post?.id &&
                        pendingMutations[`flag:${flagEditor.post.id}`],
                )}
                removePostBookmark={removePostBookmark}
                savePostBookmark={savePostBookmark}
                setBookmarkEditor={setBookmarkEditor}
                setFlagEditor={setFlagEditor}
                setIsBookmarkReminderVisible={setIsBookmarkReminderVisible}
                setIsNotificationVisible={setIsNotificationVisible}
                submitPostFlag={submitPostFlag}
                topic={topic}
            /> : null}
        </View>
    );
};

export default HarborTopicDetail;
