import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
    ActivityIndicator,
    Alert,
    Animated,
    AppState,
    StyleSheet,
    View,
} from 'react-native';

import {useFocusEffect} from '@react-navigation/native';
import {useHeaderHeight} from '@react-navigation/elements';
import {FlashList} from '@shopify/flash-list';
import {MenuView} from '@react-native-menu/menu';
import {useTranslation} from 'react-i18next';
import {
    KeyboardAvoidingView,
    KeyboardController,
    KeyboardEvents,
    useKeyboardState,
} from 'react-native-keyboard-controller';
import moment from 'moment-timezone';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import TextInput from '../../../components/AppTextInput';
import HyperlinkText from '../../../components/HyperlinkText';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {SCROLL_EDGE_FADE_DISTANCE} from '../../../components/TopScrollEdgeBackdrop';
import {useAndroidScrollIndicator} from '../../../components/AndroidScrollIndicator';
import HarborScrollEdgeBackdrop, {HarborBlurTarget} from './components/HarborScrollEdgeBackdrop';
import {useAppReducedMotion} from '../../../contexts/ReducedMotionContext';
import {useWindowSizeClass} from '../../../utils/windowSizeClass';
import {useHarborSession} from '../../../contexts/HarborSessionContext';
import {useProgrammeLevel} from '../../../contexts/ProgrammeLevelContext';
import {logHarborOperation} from '../../../utils/harbor/harborAnalytics';
import {getHarborCourseLinkParams, preloadCourseLinkIndex} from '../../../utils/harbor/harborCourseMentions';
import {splitArkAppLinkContent} from '../../../utils/appLinks';
import {openLocalCourse} from '../course/utils/courseInfoMenu';
import {
    fetchHarborChatChannels,
    fetchHarborChatMessages,
    markHarborChatChannelRead,
    sendHarborChatMessage,
} from '../../../utils/harbor/harborApi';
import {
    getHarborChannelErrorNotice,
    getHarborChatAccessReason,
    getHarborChatNotice,
    getHarborChatPlainText,
    mergeHarborChatMessages,
} from '../../../utils/harbor/harborChat';
import {
    getHarborChatMessagesCacheKey,
    patchHarborChatChannelMessagesCache,
    patchHarborChatMessagesCache,
    readHarborChatMessagesCache,
    writeHarborChatMessagesCache,
} from '../../../utils/harbor/harborChatQueries';
import {
    getLocalHarborChatDraft,
    saveLocalHarborChatDraft,
} from '../../../utils/harbor/harborChatDrafts';
import {getHarborDraftAccountId} from '../../../utils/harbor/harborDrafts';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import {ChatAvatar, getArkAppLinkCardContent} from './components/HarborChatContent';
import HarborDirectMessageSettingsModal from './components/HarborDirectMessageSettingsModal';
import HarborBubbleBackground from './topicDetail/HarborBubbleBackground';
import HarborBubbleGlass from './topicDetail/HarborBubbleGlass';
import HarborBubbleFrame, {HarborBubbleLabel} from './components/HarborBubbleFrame';
import {bubbleAvatar, bubbleAvatarGap, bubbleGutter, bubbleOppositeGap} from './topicDetail/harborBubbleLayout';
import HarborChatState from './components/HarborChatState';

const CHAT_POLL_INTERVAL_MS = 8000;
const CHAT_DRAFT_SAVE_DELAY_MS = 250;
const NEAR_END_THRESHOLD = verticalScale(64);

const getChatSendErrorMessage = (error, t) => {
    const {status, data} = error?.response || {};
    const notice = getHarborChannelErrorNotice(t, error);
    if (notice) {
        return notice;
    }
    // 私訊設定及訊息內容限制通常只有 errors 文字，沒有獨立錯誤碼。
    if (status === 400 || status === 422) {
        const errors = Array.isArray(data?.errors) ? data.errors : [data?.errors];
        const reason = errors
            .filter(item => typeof item === 'string')
            .map(getHarborChatPlainText)
            .filter(Boolean)
            .join('\n');
        return reason || t('Harbor 未能接受這則訊息。');
    }
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
        return t('連線逾時，請先查看對話，避免重複傳送。');
    }
    return '';
};

const HarborChatTitle = ({avatarUrl, title, isGroup, onPress}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const {width} = useWindowSizeClass();
    return (
        <ScalePressable
            accessibilityRole={onPress ? 'button' : 'header'}
            accessibilityHint={onPress ? t('查看個人檔案') : undefined}
            disabled={!onPress}
            onPress={() => {
                onPress?.();
            }}
            style={[styles.headerTitle, {maxWidth: width * 0.62}]}>
            <HarborBubbleGlass />
            <ChatAvatar avatarUrl={avatarUrl} isGroup={isGroup} size={Math.min(scale(30), 34)} />
            <View style={styles.headerText}>
                <Text numberOfLines={1} style={[styles.headerName, {color: theme.black.main}]}>
                    {title || t('私聊')}
                </Text>
                {isGroup != null && title ? (
                    <Text numberOfLines={1} style={[styles.headerCaption, {color: theme.harborChat.accent}]}>
                        {isGroup ? t('群聊') : t('私聊')}
                    </Text>
                ) : null}
            </View>
        </ScalePressable>
    );
};

const getHarborChatPeerUsername = ({
    channelUsers,
    currentUsername,
    isGroup,
    messages,
}) => {
    const users = Array.isArray(channelUsers) ? channelUsers : [];
    const others = users.filter(
        candidate =>
            candidate?.username &&
            candidate.username !== currentUsername,
    );
    if (others.length === 1) {
        return others[0].username;
    }
    if (isGroup || others.length > 1) {
        return '';
    }
    const otherMessage = messages.find(
        message =>
            message?.user?.username &&
            message.user.username !== currentUsername,
    );
    return otherMessage?.user?.username || '';
};

const formatChatDate = (date, t) => {
    const today = moment();
    if (date.isSame(today, 'day')) {
        return t('今天');
    }
    if (date.isSame(today.subtract(1, 'day'), 'day')) {
        return t('昨天');
    }
    return date.format('YYYY/M/D');
};

const ArkAppLinkCard = ({appLink, navigation, title}) => {
    const {theme} = useTheme();
    const {programmeLevel} = useProgrammeLevel();
    const {t} = useTranslation('harbor');
    const content = getArkAppLinkCardContent(appLink, t);

    useEffect(() => {
        if (appLink?.type === 'course') preloadCourseLinkIndex();
    }, [appLink?.type, appLink?.params?.courseCode]);

    if (!content) {
        return null;
    }

    // 分享時附帶的標題（如活動名稱）優先顯示，沒有才用類型默認標題
    const cardTitle = title || content.title;

    return (
        <ScalePressable
            accessibilityHint={t('在 ARK ALL 內開啟')}
            accessibilityLabel={`${content.label}，${cardTitle}`}
            accessibilityRole="link"
            onPress={() => {
                if (appLink.type === 'course') {
                    openLocalCourse({navigation, params: getHarborCourseLinkParams(appLink.params, programmeLevel)});
                    return;
                }
                navigation.navigate(appLink.routeName, appLink.params);
            }}
            style={[
                styles.appLinkCard,
                {
                    backgroundColor: theme.harborChat.surface,
                },
            ]}>
            <View
                style={[
                    styles.appLinkIcon,
                    {backgroundColor: theme.white},
                ]}>
                <PhosphorFeatureIcon
                    color={theme.harborChat.accent}
                    name={content.icon}
                    size={scale(22)}
                />
            </View>
            <View style={styles.appLinkContent}>
                <Text
                    numberOfLines={1}
                    style={[styles.appLinkLabel, {color: theme.harborChat.accent}]}>
                    {content.label}
                </Text>
                <Text
                    numberOfLines={3}
                    style={[styles.appLinkTitle, {color: theme.black.main}]}>
                    {cardTitle}
                </Text>
                <Text
                    numberOfLines={2}
                    style={[styles.appLinkDescription, {color: theme.black.third}]}>
                    {content.description}
                </Text>
            </View>
            <PhosphorFeatureIcon
                color={theme.black.third}
                name="caret-right"
                size={scale(19)}
                weight="regular"
            />
        </ScalePressable>
    );
};

const HarborChatMessage = ({isGroup, isOwn, message, previous, next, navigation}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const date = moment(message.createdAt);
    const dayStart = date.isValid() && (!previous || !date.isSame(previous.createdAt, 'day'));
    const joinsNext = next && message.user.username && next.user.username === message.user.username &&
        date.isSame(next.createdAt, 'day') && moment(next.createdAt).diff(date, 'seconds') < 300;
    const parts = message.deleted
        ? [{type: 'text', content: t('此訊息已刪除')}]
        : splitArkAppLinkContent(message.content);
    const inlineTime = parts.length === 1 && parts[0].type === 'text';

    return (
        <>
            {dayStart ? (
                <HarborBubbleLabel backgroundColor={theme.harborChat.date}>
                    {formatChatDate(date, t)}
                </HarborBubbleLabel>
            ) : null}
            <View style={[
                styles.messageRow,
                isOwn && styles.messageRowOwn,
                joinsNext && styles.messageJoined,
            ]}>
                {!isOwn ? (
                    <View style={styles.messageAvatar}>
                        {!joinsNext ? <ChatAvatar avatarUrl={message.user.avatarUrl} size={bubbleAvatar} /> : null}
                    </View>
                ) : null}
                <HarborBubbleFrame
                    backgroundColor={isOwn ? theme.harborChat.outgoing : theme.white}
                    own={isOwn}
                    showTail={!joinsNext}
                    style={styles.bubble}>
                    {!isOwn && isGroup ? (
                        <Text
                            numberOfLines={1}
                            style={[styles.messageAuthor, {color: theme.harborChat.accent}]}>
                            {message.user.displayName || message.user.username}
                        </Text>
                    ) : null}
                    <View style={inlineTime ? styles.messageLine : styles.messageStack}>
                        {parts.map((part, index) => part.type === 'appLink' ? (
                            <ArkAppLinkCard
                                appLink={part.appLink}
                                key={`${part.type}-${index}`}
                                navigation={navigation}
                                title={part.title}
                            />
                        ) : (
                            <HyperlinkText
                                key={`${part.type}-${index}`}
                                linkStyle={[
                                    styles.messageLink,
                                    {color: isOwn ? theme.trueWhite : theme.harborChat.accent},
                                ]}
                                navigation={navigation}>
                                <Text
                                    selectable
                                    style={[
                                        styles.messageText,
                                        {
                                            color: isOwn
                                                ? theme.trueWhite
                                                : message.deleted ? theme.black.third : theme.black.main,
                                        },
                                    ]}>
                                    {part.content}
                                </Text>
                            </HyperlinkText>
                        ))}
                        <Text style={[
                            styles.messageTime,
                            {color: isOwn ? theme.harborChat.outgoingTime : theme.black.third},
                        ]}>
                            {date.isValid() ? date.format('HH:mm') : ''}
                            {message.edited ? ` · ${t('已編輯')}` : ''}
                        </Text>
                    </View>
                </HarborBubbleFrame>
            </View>
        </>
    );
};

const HarborChatChannelPage = ({navigation, route}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const reducedMotion = useAppReducedMotion();
    const [isSettingsVisible, setIsSettingsVisible] = useState(false);
    const [edgeScrollY] = useState(() => new Animated.Value(0));
    const edgeOffsetRef = useRef(0);
    const blurTarget = useRef(null);
    const {user} = useHarborSession();
    const accessReason = getHarborChatAccessReason(user);
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const isKeyboardVisible = useKeyboardState(state => state.isVisible);
    const [composerHeight, setComposerHeight] = useState(
        scale(48) + Math.max(insets.bottom, scale(8)),
    );
    const listRef = useRef(null);
    const initialScrollRef = useRef(false);
    const isNearEndRef = useRef(true);
    const followKeyboardRef = useRef(true);
    const isKeyboardAnimatingRef = useRef(false);
    const listHeightRef = useRef(0);
    const initialTargetMessageRef = useRef(Number(route.params?.messageId) || null);
    const lastMarkedReadRef = useRef(0);
    const loadingRef = useRef(false);
    const draftRef = useRef('');
    const draftEditedRef = useRef(false);
    const draftSaveTimerRef = useRef(null);
    const channelId = Number(route.params?.channelId);
    const isGroup = route.params?.isGroup ?? true;
    const initialTargetMessageId = Number(route.params?.messageId) || null;
    const initialCacheKey = getHarborChatMessagesCacheKey(
        user?.username,
        channelId,
        initialTargetMessageId,
    );
    const initialCachedResultRef = useRef();
    if (initialCachedResultRef.current === undefined) {
        initialCachedResultRef.current =
            readHarborChatMessagesCache(initialCacheKey) || null;
    }
    const initialCachedResult = initialCachedResultRef.current;
    const currentCacheKeyRef = useRef(initialCacheKey);
    const messagesRef = useRef(initialCachedResult?.items || []);
    const hasCachedResultRef = useRef(Boolean(initialCachedResult));
    const [messages, setMessages] = useState(initialCachedResult?.items || []);
    const [draft, setDraft] = useState('');
    const [canLoadMorePast, setCanLoadMorePast] = useState(
        Boolean(initialCachedResult?.canLoadMorePast),
    );
    const [isLoading, setIsLoading] = useState(!initialCachedResult);
    const [isLoadingPast, setIsLoadingPast] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [error, setError] = useState(null);
    const [channelBlocked, setChannelBlocked] = useState(false);
    const username = user?.username || '';
    // 鎖屏通知只帶編號，對話名稱及成員由目前帳號載入。
    useEffect(() => {
        if (accessReason || !username || !channelId || route.params?.isGroup != null) {
            return;
        }
        const controller = new AbortController();
        fetchHarborChatChannels({signal: controller.signal}).then(result => {
            const channel = result.items.find(item => item.id === channelId);
            if (channel && !controller.signal.aborted) {
                navigation.setParams({
                    channelTitle: channel.title,
                    channelAvatarUrl: channel.avatarUrl,
                    channelUsers: channel.users,
                    isGroup: channel.isGroup,
                });
            }
        }).catch(() => {
            // 補充資料暫不可用時仍可讀取訊息，沿用通用標題。
        });
        return () => controller.abort();
    }, [accessReason, channelId, navigation, route.params?.isGroup, username]);
    const draftAccountId = getHarborDraftAccountId(user);
    const cacheIdentityRef = useRef(`${username}:${channelId}`);
    const peerUsername = useMemo(
        () =>
            getHarborChatPeerUsername({
                channelUsers: route.params?.channelUsers,
                currentUsername: username,
                isGroup,
                messages,
            }),
        [isGroup, messages, route.params?.channelUsers, username],
    );

    const openPeerProfile = useCallback(() => {
        if (!peerUsername) {
            return;
        }
        navigation.navigate('HarborProfile', {
            username: peerUsername,
            mode: 'preview',
        });
    }, [navigation, peerUsername]);

    const patchCachedMessages = useCallback(
        updater => patchHarborChatChannelMessagesCache(
            username,
            channelId,
            updater,
        ),
        [channelId, username],
    );

    const updateMessages = useCallback(
        updater => {
            setMessages(current => {
                const nextMessages =
                    typeof updater === 'function' ? updater(current) : updater;
                messagesRef.current = nextMessages;
                patchCachedMessages(currentCache => ({
                    ...currentCache,
                    items: nextMessages,
                }));
                return nextMessages;
            });
        },
        [patchCachedMessages],
    );

    const persistDraft = useCallback(
        value => {
            if (!draftAccountId || !channelId) {
                return Promise.resolve('');
            }
            return saveLocalHarborChatDraft(
                draftAccountId,
                channelId,
                value,
            ).catch(() => null);
        },
        [channelId, draftAccountId],
    );

    const flushDraft = useCallback(
        value => {
            if (draftSaveTimerRef.current) {
                clearTimeout(draftSaveTimerRef.current);
                draftSaveTimerRef.current = null;
            }
            return persistDraft(value);
        },
        [persistDraft],
    );

    const handleDraftChange = useCallback(
        value => {
            draftEditedRef.current = true;
            draftRef.current = value;
            setDraft(value);
            if (draftSaveTimerRef.current) {
                clearTimeout(draftSaveTimerRef.current);
            }
            draftSaveTimerRef.current = setTimeout(() => {
                draftSaveTimerRef.current = null;
                persistDraft(value);
            }, CHAT_DRAFT_SAVE_DELAY_MS);
        },
        [persistDraft],
    );

    useEffect(() => {
        let active = true;
        draftEditedRef.current = false;
        draftRef.current = '';
        setDraft('');
        getLocalHarborChatDraft(draftAccountId, channelId)
            .then(value => {
                if (active && !draftEditedRef.current) {
                    draftRef.current = value;
                    setDraft(value);
                }
            })
            .catch(() => null);
        return () => {
            active = false;
        };
    }, [channelId, draftAccountId]);

    useEffect(
        () => () => {
            flushDraft(draftRef.current);
        },
        [flushDraft],
    );

    const renderTitle = useCallback(() => (
        <HarborChatTitle
            avatarUrl={route.params?.channelAvatarUrl}
            title={route.params?.channelTitle}
            isGroup={route.params?.isGroup}
            onPress={peerUsername ? openPeerProfile : undefined}
        />
    ), [
        openPeerProfile, peerUsername, route.params?.channelAvatarUrl,
        route.params?.channelTitle, route.params?.isGroup,
    ]);

    const renderMenu = useCallback(() => (
        <MenuView
            actions={[
                ...(peerUsername ? [{id: 'profile', title: t('查看個人檔案')}] : []),
                {id: 'settings', title: t('私聊設定')},
            ]}
            onPressAction={({nativeEvent}) => {
                if (nativeEvent.event === 'profile') {
                    openPeerProfile();
                } else if (nativeEvent.event === 'settings') {
                    setIsSettingsVisible(true);
                }
            }}
            shouldOpenOnLongPress={false}>
            <View
                accessible
                accessibilityRole="button"
                accessibilityLabel={t('更多')}
                style={styles.headerMenu}>
                <HarborBubbleGlass />
                <PhosphorFeatureIcon
                    name="dots-three"
                    size={scale(22)}
                    color={theme.black.main}
                    weight="bold"
                />
            </View>
        </MenuView>
    ), [openPeerProfile, peerUsername, t, theme.black.main]);

    useLayoutEffect(() => {
        navigation.setOptions({
            headerTitle: renderTitle,
            headerRight: renderMenu,
            headerRightBackgroundVisible: false,
            scrollEdgeEffects: {top: 'hidden'},
        });
    }, [navigation, renderMenu, renderTitle]);

    useEffect(() => {
        const cacheIdentity = `${username}:${channelId}`;
        if (cacheIdentityRef.current === cacheIdentity) {
            return;
        }
        cacheIdentityRef.current = cacheIdentity;
        const cacheKey = getHarborChatMessagesCacheKey(
            username,
            channelId,
            initialTargetMessageRef.current,
        );
        const cachedResult = readHarborChatMessagesCache(cacheKey);
        currentCacheKeyRef.current = cacheKey;
        hasCachedResultRef.current = Boolean(cachedResult);
        messagesRef.current = cachedResult?.items || [];
        setMessages(messagesRef.current);
        setCanLoadMorePast(Boolean(cachedResult?.canLoadMorePast));
        setIsLoading(!cachedResult);
        setError(null);
        setChannelBlocked(false);
        initialScrollRef.current = false;
        lastMarkedReadRef.current = 0;
    }, [channelId, username]);

    const markLatestRead = useCallback(
        nextMessages => {
            const latest = nextMessages[nextMessages.length - 1];
            if (latest?.id && latest.id > lastMarkedReadRef.current) {
                lastMarkedReadRef.current = latest.id;
                markHarborChatChannelRead(channelId, latest.id).catch(() => {
                    if (lastMarkedReadRef.current === latest.id) {
                        lastMarkedReadRef.current = 0;
                    }
                });
            }
        },
        [channelId],
    );

    const loadLatest = useCallback(
        async ({poll = false} = {}) => {
            if (loadingRef.current) {
                return;
            }
            if (!channelId) {
                setChannelBlocked(true);
                setError(t('找不到此對話，請重新開啟私聊列表。'));
                setIsLoading(false);
                return;
            }
            loadingRef.current = true;
            if (!poll && !hasCachedResultRef.current) {
                setIsLoading(true);
            }
            try {
                const targetMessageId = initialTargetMessageRef.current;
                const result = await fetchHarborChatMessages(channelId, {
                    targetMessageId,
                });
                initialTargetMessageRef.current = null;
                const cacheKey = getHarborChatMessagesCacheKey(
                    username,
                    channelId,
                    targetMessageId,
                );
                currentCacheKeyRef.current = cacheKey;
                setMessages(current => {
                    const nextMessages = mergeHarborChatMessages(
                        current,
                        result.items,
                    );
                    messagesRef.current = nextMessages;
                    hasCachedResultRef.current = true;
                    writeHarborChatMessagesCache(cacheKey, {
                        canLoadMorePast: result.canLoadMorePast,
                        items: nextMessages,
                    });
                    patchCachedMessages(currentCache => ({
                        ...currentCache,
                        items: mergeHarborChatMessages(
                            currentCache.items,
                            result.items,
                        ),
                    }));
                    markLatestRead(nextMessages);
                    return nextMessages;
                });
                setCanLoadMorePast(result.canLoadMorePast);
                setError(null);
                if (!poll) {
                    logHarborOperation('chat_messages_load', 'success', {stage: 'latest'});
                }
            } catch (error) {
                const blocked = [401, 403, 404].includes(error?.response?.status);
                if (!poll || blocked) {
                    setChannelBlocked(blocked);
                    logHarborOperation('chat_messages_load', 'failure', {stage: 'latest', error});
                    setError(getHarborChannelErrorNotice(t, error) || t('暫時無法取得訊息。'));
                }
            } finally {
                loadingRef.current = false;
                if (!poll) {
                    setIsLoading(false);
                }
            }
        },
        [channelId, markLatestRead, patchCachedMessages, t, username],
    );

    useFocusEffect(
        useCallback(() => {
            if (accessReason || channelBlocked) {
                return;
            }
            let poller = null;
            const startPoller = () => {
                if (poller) {
                    return;
                }
                poller = setInterval(
                    () => loadLatest({poll: true}),
                    CHAT_POLL_INTERVAL_MS,
                );
            };
            const stopPoller = () => {
                if (poller) {
                    clearInterval(poller);
                    poller = null;
                }
            };
            loadLatest();
            if (AppState.currentState === 'active') {
                startPoller();
            }
            const subscription = AppState.addEventListener('change', nextState => {
                if (nextState === 'active') {
                    loadLatest({poll: true});
                    startPoller();
                } else {
                    stopPoller();
                }
            });
            return () => {
                stopPoller();
                subscription.remove();
            };
        }, [accessReason, channelBlocked, loadLatest]),
    );

    const loadPast = useCallback(async () => {
        const firstMessage = messages[0];
        if (!firstMessage || !canLoadMorePast || isLoadingPast) {
            return;
        }
        setIsLoadingPast(true);
        try {
            const result = await fetchHarborChatMessages(channelId, {
                direction: 'past',
                targetMessageId: firstMessage.id,
            });
            updateMessages(current =>
                mergeHarborChatMessages(result.items, current),
            );
            setCanLoadMorePast(result.canLoadMorePast);
            patchHarborChatMessagesCache(currentCacheKeyRef.current, current => ({
                ...current,
                canLoadMorePast: result.canLoadMorePast,
            }));
            logHarborOperation('chat_messages_load', 'success', {stage: 'older'});
        } catch (error) {
            logHarborOperation('chat_messages_load', 'failure', {stage: 'older', error});
            Alert.alert(
                t('無法載入較早訊息'),
                t('請檢查網絡後再試。'),
                [{text: t('確定')}],
            );
        } finally {
            setIsLoadingPast(false);
        }
    }, [canLoadMorePast, channelId, isLoadingPast, messages, t, updateMessages]);

    const sendMessage = useCallback(async () => {
        const content = draft.trim();
        if (!content || isSending) {
            return;
        }
        setIsSending(true);
        try {
            const messageId = await sendHarborChatMessage(channelId, content);
            logHarborOperation('chat_send', 'success');
            draftRef.current = '';
            setDraft('');
            flushDraft('');
            if (messageId) {
                const optimisticMessage = {
                    id: messageId,
                    channelId,
                    content,
                    createdAt: new Date().toISOString(),
                    deleted: false,
                    edited: false,
                    user: {
                        id: user?.id || null,
                        username: user?.username || '',
                        displayName: user?.displayName || user?.username || '',
                        avatarUrl: user?.avatarUrl || '',
                    },
                };
                updateMessages(current =>
                    mergeHarborChatMessages(current, [optimisticMessage]),
                );
                lastMarkedReadRef.current = messageId;
                markHarborChatChannelRead(channelId, messageId).catch(() => {
                    if (lastMarkedReadRef.current === messageId) {
                        lastMarkedReadRef.current = 0;
                    }
                });
            }
            await loadLatest();
            requestAnimationFrame(() => listRef.current?.scrollToEnd({animated: !reducedMotion}));
        } catch (error) {
            logHarborOperation('chat_send', 'failure', {error});
            const reason = getChatSendErrorMessage(error, t);
            Alert.alert(
                t('訊息傳送失敗'),
                reason
                    ? `${reason}\n\n${t('訊息仍保留在輸入框。')}`
                    : t('訊息仍保留在輸入框，請稍後再試。'),
                [{text: t('確定')}],
            );
        } finally {
            setIsSending(false);
        }
    }, [channelId, draft, flushDraft, isSending, loadLatest, reducedMotion, t, updateMessages, user]);

    const {indicator, updateIndicator} = useAndroidScrollIndicator(headerHeight, composerHeight);
    const handleListScroll = useCallback(event => {
        updateIndicator(event.nativeEvent);
        const offset = Math.max(0, Math.min(event.nativeEvent.contentOffset.y, SCROLL_EDGE_FADE_DISTANCE));
        if (offset !== edgeOffsetRef.current) {
            edgeOffsetRef.current = offset;
            edgeScrollY.setValue(offset);
        }
        if (isKeyboardAnimatingRef.current) {
            return;
        }
        const {contentOffset, contentSize, layoutMeasurement} =
            event.nativeEvent;
        isNearEndRef.current =
            contentOffset.y + layoutMeasurement.height >=
            contentSize.height - NEAR_END_THRESHOLD;
    }, [edgeScrollY, updateIndicator]);

    const scrollToLatest = useCallback((animated = true) => {
        requestAnimationFrame(() => {
            listRef.current?.scrollToEnd({animated: animated && !reducedMotion});
        });
    }, [reducedMotion]);

    const handleListLayout = useCallback(event => {
        const height = event.nativeEvent.layout.height;
        const previousHeight = listHeightRef.current;
        listHeightRef.current = height;
        if (
            previousHeight > 0 &&
            height < previousHeight - 8 &&
            followKeyboardRef.current
        ) {
            scrollToLatest(false);
        }
    }, [scrollToLatest]);

    const dismissKeyboard = useCallback(() => {
        KeyboardController.dismiss();
    }, []);

    useFocusEffect(
        useCallback(() => {
            const willShow = KeyboardEvents.addListener('keyboardWillShow', () => {
                followKeyboardRef.current = isNearEndRef.current;
                isKeyboardAnimatingRef.current = true;
            });
            const didShow = KeyboardEvents.addListener('keyboardDidShow', () => {
                if (followKeyboardRef.current) {
                    scrollToLatest(true);
                }
                isKeyboardAnimatingRef.current = false;
            });
            const didHide = KeyboardEvents.addListener('keyboardDidHide', () => {
                isKeyboardAnimatingRef.current = false;
            });
            return () => {
                willShow.remove();
                didShow.remove();
                didHide.remove();
            };
        }, [scrollToLatest]),
    );

    const contentContainerStyle = useMemo(
        () => ({
            paddingTop: headerHeight + verticalScale(12),
            paddingBottom: composerHeight + scale(6),
        }),
        [composerHeight, headerHeight],
    );

    const settingsModal = (
        <HarborDirectMessageSettingsModal
            onClose={() => setIsSettingsVisible(false)}
            username={username}
            visible={isSettingsVisible}
        />
    );

    if (accessReason || channelBlocked) {
        return (
            <>
                {settingsModal}
                <HarborChatState
                    actionLabel={t('返回私聊列表')}
                    description={getHarborChatNotice(t, accessReason) || error}
                    icon="lock"
                    onAction={() => navigation.navigate('HarborChatList')}
                    title={t('無法載入對話')}
                />
            </>
        );
    }

    if (isLoading && messages.length === 0) {
        return (
            <>
                <HarborChatState loading />
                {settingsModal}
            </>
        );
    }

    return (
        <View style={[styles.page, {backgroundColor: theme.harborChat.wallpaper.topLeft}]}>
            <HarborBubbleBackground wallpaper={theme.harborChat.wallpaper} />
            <KeyboardAvoidingView
                automaticOffset
                behavior="padding"
                style={styles.page}>
                <View style={styles.page}>
                    <HarborBlurTarget target={blurTarget} style={styles.page}>
                    <FlashList
                        ref={listRef}
                        contentContainerStyle={contentContainerStyle}
                        contentInsetAdjustmentBehavior="never"
                        automaticallyAdjustsScrollIndicatorInsets={false}
                        showsVerticalScrollIndicator={!indicator}
                        scrollIndicatorInsets={{top: headerHeight, bottom: composerHeight, right: 1}}
                        data={messages}
                        keyExtractor={item => String(item.id)}
                        keyboardDismissMode="interactive"
                        keyboardShouldPersistTaps="handled"
                        ListHeaderComponent={
                            canLoadMorePast ? (
                                <ScalePressable
                                    accessibilityRole="button"
                                    disabled={isLoadingPast}
                                    onPress={() => {
                                        loadPast();
                                    }}
                                    style={[styles.loadPastButton, {backgroundColor: theme.white}]}>
                                    {isLoadingPast ? (
                                        <ActivityIndicator
                                            color={theme.harborChat.accent}
                                            size="small"
                                        />
                                    ) : (
                                        <Text
                                            style={[
                                                styles.loadPastText,
                                                {color: theme.harborChat.accent},
                                            ]}>
                                            {t('載入較早訊息')}
                                        </Text>
                                    )}
                                </ScalePressable>
                            ) : null
                        }
                        onContentSizeChange={() => {
                            if (!initialScrollRef.current && messages.length > 0) {
                                initialScrollRef.current = true;
                                listRef.current?.scrollToEnd({animated: false});
                            }
                        }}
                        onLayout={handleListLayout}
                        onScroll={handleListScroll}
                        renderItem={({item, index}) => (
                            <HarborChatMessage
                                isGroup={isGroup}
                                isOwn={item.user.username === user?.username}
                                previous={messages[index - 1]}
                                next={messages[index + 1]}
                                message={item}
                                navigation={navigation}
                            />
                        )}
                        scrollEventThrottle={16}
                    />
                    </HarborBlurTarget>
                    {!messages.length && error ? (
                        <View style={[StyleSheet.absoluteFill, {top: headerHeight, bottom: composerHeight}]}>
                            <HarborChatState
                                embedded
                                actionLabel={t('重試')}
                                description={error}
                                icon="cloud-slash"
                                onAction={loadLatest}
                                title={t('無法載入對話')}
                            />
                        </View>
                    ) : !messages.length && !canLoadMorePast ? (
                        <View
                            pointerEvents="none"
                            style={[styles.emptyChat, {top: headerHeight, bottom: composerHeight}]}>
                            <HarborBubbleFrame
                                backgroundColor={theme.white}
                                showTail={false}
                                style={styles.emptyBubble}>
                                <PhosphorFeatureIcon
                                    color={theme.harborChat.accent}
                                    name="message-circle"
                                    size={scale(21)}
                                />
                                <Text style={[styles.emptyTitle, {color: theme.harborChat.accent}]}>
                                    {t('開始聊聊吧')}
                                </Text>
                            </HarborBubbleFrame>
                        </View>
                    ) : null}
                    {indicator}
                    <View
                        pointerEvents="box-none"
                        onLayout={event => {
                            const height = event.nativeEvent.layout.height;
                            if (height !== composerHeight) {
                                setComposerHeight(height);
                                if (isNearEndRef.current) {
                                    scrollToLatest(false);
                                }
                            }
                        }}
                        style={[
                            styles.composer,
                            {paddingBottom: isKeyboardVisible ? scale(6) : Math.max(insets.bottom, scale(8))},
                        ]}>
                        <View style={styles.inputSurface}>
                            <HarborBubbleGlass />
                            <TextInput
                                accessibilityLabel={t('私聊訊息')}
                                maxLength={6000}
                                multiline
                                onBlur={() => flushDraft(draftRef.current)}
                                onChangeText={handleDraftChange}
                                placeholder={t('輸入訊息')}
                                placeholderTextColor={theme.black.third}
                                style={[styles.input, {color: theme.black.main}]}
                                value={draft}
                            />
                            {isKeyboardVisible ? (
                                <ScalePressable
                                    accessibilityLabel={t('完成')}
                                    accessibilityRole="button"
                                    hitSlop={scale(4)}
                                    onPress={dismissKeyboard}
                                    style={styles.doneButton}>
                                    <Text style={[styles.doneText, {color: theme.harborChat.accent}]}>
                                        {t('完成')}
                                    </Text>
                                </ScalePressable>
                            ) : null}
                        </View>
                        <ScalePressable
                            accessibilityLabel={t('傳送')}
                            accessibilityRole="button"
                            accessibilityState={{disabled: !draft.trim() || isSending}}
                            disabled={!draft.trim() || isSending}
                            onPress={sendMessage}
                            style={styles.sendButton}>
                            <HarborBubbleGlass tintColor={draft.trim() || isSending ? theme.harborChat.action : undefined} />
                            {isSending ? (
                                <ActivityIndicator color={theme.trueWhite} size="small" />
                            ) : (
                                <PhosphorFeatureIcon
                                    color={draft.trim() ? theme.trueWhite : theme.black.third}
                                    name="paper-plane-tilt"
                                    weight="regular"
                                    size={scale(20)}
                                />
                            )}
                        </ScalePressable>
                    </View>
                </View>
            </KeyboardAvoidingView>
            <HarborScrollEdgeBackdrop
                headerHeight={headerHeight}
                scrollY={edgeScrollY}
                blurTarget={blurTarget}
                backgroundColor={theme.harborChat.wallpaper.topLeft}
            />
            {settingsModal}
        </View>
    );
};

const styles = StyleSheet.create({
    appLinkCard: {
        alignItems: 'center',
        borderRadius: scale(9),
        flexDirection: 'row',
        gap: scale(9),
        maxWidth: '100%',
        paddingHorizontal: scale(8),
        paddingVertical: scale(8),
        width: scale(218),
    },
    appLinkContent: {
        flex: 1,
    },
    appLinkDescription: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        lineHeight: verticalScale(14),
        marginTop: verticalScale(3),
    },
    appLinkIcon: {
        alignItems: 'center',
        borderRadius: scale(11),
        height: scale(34),
        justifyContent: 'center',
        width: scale(34),
    },
    appLinkLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        fontWeight: '620',
    },
    appLinkTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '700',
        marginTop: verticalScale(1),
    },
    bubble: {
        flexShrink: 1,
        gap: scale(1),
    },
    emptyChat: {
        position: 'absolute',
        left: 0,
        right: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyBubble: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(6),
        paddingHorizontal: scale(14),
        paddingVertical: scale(9),
    },
    emptyTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        fontWeight: '600',
    },
    headerMenu: {
        width: Math.min(scale(38), 44),
        height: Math.min(scale(38), 44),
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(7),
        paddingLeft: scale(4),
        paddingRight: scale(14),
        paddingVertical: scale(3),
    },
    headerText: {
        flexShrink: 1,
        alignItems: 'flex-start',
    },
    headerName: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '650',
    },
    headerCaption: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '500',
    },
    composer: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: scale(7),
        paddingHorizontal: scale(10),
        paddingTop: scale(8),
    },
    doneButton: {
        height: scale(40),
        justifyContent: 'center',
        paddingRight: scale(14),
    },
    doneText: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '700',
    },
    inputSurface: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'flex-end',
    },
    input: {
        ...uiStyle.defaultText,
        flex: 1,
        minHeight: scale(40),
        maxHeight: verticalScale(110),
        fontSize: scale(14),
        lineHeight: scale(20),
        paddingHorizontal: scale(14),
        paddingVertical: scale(10),
    },
    loadPastButton: {
        minHeight: scale(32),
        borderRadius: scale(16),
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(12),
        marginBottom: scale(6),
    },
    loadPastText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '620',
    },
    messageAuthor: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '600',
    },
    messageAvatar: {
        width: bubbleAvatar,
        marginRight: bubbleAvatarGap,
    },
    messageLine: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'flex-end',
        columnGap: scale(5),
    },
    messageStack: {
        gap: scale(3),
    },
    messageLink: {
        textDecorationLine: 'underline',
    },
    messageRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        marginLeft: bubbleGutter,
        marginRight: bubbleOppositeGap,
        paddingBottom: scale(9),
    },
    messageJoined: {
        paddingBottom: scale(3),
    },
    messageRowOwn: {
        marginLeft: bubbleOppositeGap,
        marginRight: bubbleGutter,
        justifyContent: 'flex-end',
    },
    messageText: {
        ...uiStyle.defaultText,
        maxWidth: '100%',
        fontSize: scale(14),
        lineHeight: scale(20),
    },
    messageTime: {
        ...uiStyle.defaultText,
        alignSelf: 'flex-end',
        marginLeft: 'auto',
        fontSize: scale(10),
    },
    page: {
        flex: 1,
    },
    sendButton: {
        width: scale(40),
        height: scale(40),
        borderRadius: scale(20),
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default HarborChatChannelPage;
