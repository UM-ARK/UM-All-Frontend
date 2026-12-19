import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
    ActivityIndicator,
    Alert,
    AppState,
    StyleSheet,
    View,
} from 'react-native';

import {isLiquidGlassSupported} from '../../../utils/glassEffect';
import {useFocusEffect} from '@react-navigation/native';
import {useHeaderHeight} from '@react-navigation/elements';
import {FlashList} from '@shopify/flash-list';
import {Image} from 'expo-image';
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
import {useHarborSession} from '../../../contexts/HarborSessionContext';
import {logHarborOperation} from '../../../utils/harbor/harborAnalytics';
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
import {trigger} from '../../../utils/trigger';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import {HarborFullState} from './components/HarborListStates';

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

const HarborChatProfileButton = ({
    accessibilityLabel,
    onPress,
    themeColor,
}) => (
    <ScalePressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        onPress={() => {
            trigger();
            onPress();
        }}
        style={styles.headerProfileButton}>
        <PhosphorFeatureIcon
            color={themeColor}
            name="user-circle"
            size={scale(22)}
            weight="regular"
        />
    </ScalePressable>
);

const createHarborChatProfileButton = props => () => (
    <HarborChatProfileButton {...props} />
);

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

const formatMessageTime = (value, language) => {
    const date = moment(value);
    if (!date.isValid()) {
        return '';
    }
    const now = moment();
    const isEnglish = String(language).toLowerCase().startsWith('en');
    if (date.isSame(now, 'day')) {
        return date.format('HH:mm');
    }
    if (date.isSame(now, 'year')) {
        return isEnglish
            ? date.format('M/D HH:mm')
            : date.format('M月D日 HH:mm');
    }
    return date.format('YYYY/M/D HH:mm');
};

const MessageAvatar = ({user}) => {
    const {theme} = useTheme();
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFailed(false);
    }, [user.avatarUrl]);

    if (user.avatarUrl && !failed) {
        return (
            <Image
                contentFit="cover"
                onError={() => setFailed(true)}
                placeholder={theme.imagePlaceholder}
                placeholderContentFit="cover"
                source={{uri: user.avatarUrl}}
                style={styles.messageAvatar}
                transition={160}
            />
        );
    }

    return (
        <View
            style={[
                styles.messageAvatar,
                styles.avatarFallback,
                {backgroundColor: theme.tonal.primary15},
            ]}>
            <PhosphorFeatureIcon
                color={theme.themeColor}
                name="user"
                size={scale(20)}
            />
        </View>
    );
};

const getArkAppLinkCardContent = (appLink, t) => {
    switch (appLink.type) {
        case 'course':
            return {
                description: t('查看課程資料、班別與時間'),
                icon: 'book-open',
                label: t('ARK ALL · 課程'),
                title: appLink.params.courseCode,
            };
        case 'club':
            return {
                description: t('查看社團資料與活動'),
                icon: 'users',
                label: t('ARK ALL · 社團'),
                title: t('社團 #{{id}}', {id: appLink.params.clubNum}),
            };
        case 'event':
            return {
                description: t('查看校園活動詳情'),
                icon: 'sparkles',
                label: t('ARK ALL · 活動'),
                title: t('校園活動'),
            };
        case 'harborTopic':
            return {
                description: t('查看 Harbor 帖子與回覆'),
                icon: 'messages-square',
                label: t('ARK ALL · Harbor'),
                title: t('Harbor 帖子 #{{id}}', {
                    id: appLink.params.topicId,
                }),
            };
        case 'team':
            return {
                description: t('查看活動詳情與共享課表'),
                icon: 'calendar-check',
                label: t('ARK ALL · 組隊約時間'),
                title: t('組隊活動'),
            };
        default:
            return null;
    }
};

const ArkAppLinkCard = ({appLink, navigation, title}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const content = getArkAppLinkCardContent(appLink, t);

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
                trigger();
                if (appLink.type === 'course') {
                    openLocalCourse({navigation, params: appLink.params});
                    return;
                }
                navigation.navigate(appLink.routeName, appLink.params);
            }}
            style={[
                styles.appLinkCard,
                {
                    backgroundColor: theme.white,
                    borderColor: theme.themeColorUltraLight,
                },
            ]}>
            <View
                style={[
                    styles.appLinkIcon,
                    {backgroundColor: theme.tonal.primary15},
                ]}>
                <PhosphorFeatureIcon
                    color={theme.themeColor}
                    name={content.icon}
                    size={scale(22)}
                />
            </View>
            <View style={styles.appLinkContent}>
                <Text
                    numberOfLines={1}
                    style={[styles.appLinkLabel, {color: theme.themeColor}]}>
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

const HarborChatMessage = ({isGroup, isOwn, language, message, navigation}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const content = message.deleted
        ? t('此訊息已刪除')
        : message.content;
    const parts = message.deleted
        ? [{type: 'text', content}]
        : splitArkAppLinkContent(content);

    return (
        <View
            style={[
                styles.messageRow,
                isOwn && styles.messageRowOwn,
            ]}>
            {!isOwn ? <MessageAvatar user={message.user} /> : null}
            <View
                style={[
                    styles.messageColumn,
                    isOwn && styles.messageColumnOwn,
                ]}>
                {!isOwn && isGroup ? (
                    <Text
                        numberOfLines={1}
                        style={[
                            styles.messageAuthor,
                            {color: theme.black.third},
                        ]}>
                        {message.user.displayName || message.user.username}
                    </Text>
                ) : null}
                <View
                    style={[
                        styles.messageParts,
                        isOwn && styles.messagePartsOwn,
                    ]}>
                    {parts.map((part, index) => part.type === 'appLink' ? (
                        <ArkAppLinkCard
                            appLink={part.appLink}
                            key={`${part.type}-${index}`}
                            navigation={navigation}
                            title={part.title}
                        />
                    ) : (
                        <View
                            key={`${part.type}-${index}`}
                            style={[
                                styles.bubble,
                                {
                                    backgroundColor: isOwn
                                        ? theme.themeColor
                                        : theme.tonal.primary15,
                                },
                            ]}>
                            <HyperlinkText
                                linkStyle={[
                                    styles.messageLink,
                                    {
                                        color: isOwn
                                            ? theme.trueWhite
                                            : theme.themeColor,
                                    },
                                ]}
                                navigation={navigation}>
                                <Text
                                    selectable
                                    style={[
                                        styles.messageText,
                                        {
                                            color: isOwn
                                                ? theme.trueWhite
                                                : message.deleted
                                                    ? theme.black.third
                                                    : theme.black.main,
                                        },
                                    ]}>
                                    {part.content}
                                </Text>
                            </HyperlinkText>
                        </View>
                    ))}
                </View>
                <Text
                    style={[
                        styles.messageTime,
                        {color: theme.black.third},
                    ]}>
                    {formatMessageTime(message.createdAt, language)}
                    {message.edited ? ` · ${t('已編輯')}` : ''}
                </Text>
            </View>
        </View>
    );
};

const HarborChatChannelPage = ({navigation, route}) => {
    const {theme} = useTheme();
    const {t, i18n} = useTranslation('harbor');
    const {user} = useHarborSession();
    const accessReason = getHarborChatAccessReason(user);
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const isKeyboardVisible = useKeyboardState(state => state.isVisible);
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

    useEffect(() => {
        const canOpenPeerProfile = Boolean(peerUsername);
        navigation.setOptions({
            headerTitle: route.params?.channelTitle || t('Chat'),
            // 液態玻璃 iOS 使用原生 UIBarButtonItem，其餘平台回退為 JS 按鈕
            headerRight: canOpenPeerProfile
                ? isLiquidGlassSupported
                    ? undefined
                    : createHarborChatProfileButton({
                          accessibilityLabel: t('查看個人檔案'),
                          onPress: openPeerProfile,
                          themeColor: theme.black.main,
                      })
                : undefined,
            unstable_headerRightItems:
                canOpenPeerProfile && isLiquidGlassSupported
                    ? () => [
                          {
                              type: 'button',
                              label: t('查看個人檔案'),
                              accessibilityLabel: t('查看個人檔案'),
                              icon: {
                                  type: 'sfSymbol',
                                  name: 'person.crop.circle',
                              },
                              tintColor: theme.black.main,
                              onPress: () => {
                                  trigger();
                                  openPeerProfile();
                              },
                          },
                      ]
                    : undefined,
        });
    }, [
        navigation,
        openPeerProfile,
        peerUsername,
        route.params?.channelTitle,
        t,
        theme.black.main,
    ]);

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
                setError(t('找不到此對話，請重新開啟私訊列表。'));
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
                    setError(getHarborChannelErrorNotice(t, error) || t('暫時無法取得 Chat 訊息。'));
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
                [{text: t('確定'), onPress: () => trigger()}],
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
        trigger();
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
            requestAnimationFrame(() => listRef.current?.scrollToEnd({animated: true}));
        } catch (error) {
            logHarborOperation('chat_send', 'failure', {error});
            const reason = getChatSendErrorMessage(error, t);
            Alert.alert(
                t('訊息傳送失敗'),
                reason
                    ? `${reason}\n\n${t('訊息仍保留在輸入框。')}`
                    : t('訊息仍保留在輸入框，請稍後再試。'),
                [{text: t('確定'), onPress: () => trigger()}],
            );
        } finally {
            setIsSending(false);
        }
    }, [channelId, draft, flushDraft, isSending, loadLatest, t, updateMessages, user]);

    const handleListScroll = useCallback(event => {
        if (isKeyboardAnimatingRef.current) {
            return;
        }
        const {contentOffset, contentSize, layoutMeasurement} =
            event.nativeEvent;
        isNearEndRef.current =
            contentOffset.y + layoutMeasurement.height >=
            contentSize.height - NEAR_END_THRESHOLD;
    }, []);

    const scrollToLatest = useCallback((animated = true) => {
        requestAnimationFrame(() => {
            listRef.current?.scrollToEnd({animated});
        });
    }, []);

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
        trigger();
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
            paddingTop:
                (isLiquidGlassSupported ? headerHeight : 0) + verticalScale(12),
            paddingBottom: verticalScale(16),
        }),
        [headerHeight],
    );

    if (accessReason || channelBlocked) {
        return (
            <View style={[styles.page, {backgroundColor: theme.bg_color}]}>
                <HarborFullState
                    actionLabel={t('前往 Chat')}
                    description={getHarborChatNotice(t, accessReason) || error}
                    icon="message-circle"
                    onAction={() => navigation.navigate('HarborChatList')}
                    title={t('無法載入對話')}
                />
            </View>
        );
    }

    if (isLoading && messages.length === 0) {
        return (
            <View style={[styles.center, {backgroundColor: theme.bg_color}]}>
                <ActivityIndicator color={theme.themeColor} size="small" />
            </View>
        );
    }

    return (
        <View style={[styles.page, {backgroundColor: theme.bg_color}]}>
            <KeyboardAvoidingView
                automaticOffset
                behavior="padding"
                style={styles.page}>
                <FlashList
                    ref={listRef}
                    contentContainerStyle={contentContainerStyle}
                    data={messages}
                    keyExtractor={item => String(item.id)}
                    keyboardDismissMode="interactive"
                    keyboardShouldPersistTaps="handled"
                    ListEmptyComponent={
                        error ? (
                            <HarborFullState
                                actionLabel={t('重試')}
                                description={error}
                                icon="warning-circle"
                                onAction={loadLatest}
                                title={t('無法載入對話')}
                            />
                        ) : (
                            <HarborFullState
                                description={t('傳送第一則訊息，開始這段 Chat。')}
                                icon="message-circle"
                                title={t('開始聊聊吧')}
                            />
                        )
                    }
                    ListHeaderComponent={
                        canLoadMorePast ? (
                            <ScalePressable
                                accessibilityRole="button"
                                disabled={isLoadingPast}
                                onPress={() => {
                                    trigger();
                                    loadPast();
                                }}
                                style={styles.loadPastButton}>
                                {isLoadingPast ? (
                                    <ActivityIndicator
                                        color={theme.themeColor}
                                        size="small"
                                    />
                                ) : (
                                    <Text
                                        style={[
                                            styles.loadPastText,
                                            {color: theme.themeColor},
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
                    renderItem={({item}) => (
                        <HarborChatMessage
                            isGroup={isGroup}
                            isOwn={item.user.username === user?.username}
                            language={i18n.language}
                            message={item}
                            navigation={navigation}
                        />
                    )}
                    scrollEventThrottle={16}
                />
                <View
                    style={[
                        styles.composer,
                        {
                            backgroundColor: theme.white,
                            borderTopColor: theme.disabled,
                            paddingBottom: isKeyboardVisible
                                ? verticalScale(8)
                                : Math.max(
                                    insets.bottom,
                                    verticalScale(8),
                                ),
                        },
                    ]}>
                    <TextInput
                        accessibilityLabel={t('Chat 訊息')}
                        maxLength={6000}
                        multiline
                        onBlur={() => flushDraft(draftRef.current)}
                        onChangeText={handleDraftChange}
                        placeholder={t('輸入訊息')}
                        placeholderTextColor={theme.black.third}
                        style={[
                            styles.input,
                            {
                                backgroundColor: theme.tonal.primary08,
                                color: theme.black.main,
                            },
                        ]}
                        value={draft}
                    />
                    {isKeyboardVisible ? (
                        <ScalePressable
                            accessibilityLabel={t('完成')}
                            accessibilityRole="button"
                            hitSlop={scale(8)}
                            onPress={dismissKeyboard}
                            style={styles.doneButton}>
                            <Text
                                style={[
                                    styles.doneText,
                                    {color: theme.themeColor},
                                ]}>
                                {t('完成')}
                            </Text>
                        </ScalePressable>
                    ) : null}
                    <ScalePressable
                        accessibilityLabel={t('傳送')}
                        accessibilityRole="button"
                        accessibilityState={{disabled: !draft.trim() || isSending}}
                        disabled={!draft.trim() || isSending}
                        onPress={sendMessage}
                        style={[
                            styles.sendButton,
                            {
                                backgroundColor:
                                    !draft.trim() || isSending
                                        ? theme.disabled
                                        : theme.themeColor,
                            },
                        ]}>
                        {isSending ? (
                            <ActivityIndicator
                                color={theme.trueWhite}
                                size="small"
                            />
                        ) : (
                            <PhosphorFeatureIcon
                                color={theme.trueWhite}
                                name="paper-plane-tilt"
                                size={scale(17)}
                            />
                        )}
                    </ScalePressable>
                </View>
            </KeyboardAvoidingView>
        </View>
    );
};

const styles = StyleSheet.create({
    appLinkCard: {
        alignItems: 'center',
        borderRadius: scale(15),
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: scale(9),
        maxWidth: '100%',
        paddingHorizontal: scale(11),
        paddingVertical: verticalScale(11),
        width: scale(240),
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
        height: scale(42),
        justifyContent: 'center',
        width: scale(42),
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
    avatarFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    bubble: {
        maxWidth: '100%',
        borderRadius: scale(15),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(9),
    },
    center: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerProfileButton: {
        width: scale(36),
        height: scale(36),
        borderRadius: scale(18),
        alignItems: 'center',
        justifyContent: 'center',
    },
    composer: {
        borderTopWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: scale(8),
        paddingHorizontal: scale(10),
        paddingTop: verticalScale(8),
    },
    doneButton: {
        height: scale(38),
        justifyContent: 'center',
        paddingHorizontal: scale(4),
    },
    doneText: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '700',
    },
    input: {
        ...uiStyle.defaultText,
        flex: 1,
        minHeight: verticalScale(38),
        maxHeight: verticalScale(110),
        borderRadius: scale(16),
        fontSize: scale(13),
        lineHeight: verticalScale(18),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(9),
    },
    loadPastButton: {
        minHeight: verticalScale(38),
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(12),
    },
    loadPastText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '620',
    },
    messageAuthor: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        marginBottom: verticalScale(3),
        marginLeft: scale(3),
    },
    messageAvatar: {
        width: scale(34),
        height: scale(34),
        borderRadius: scale(10),
        marginRight: scale(8),
    },
    messageColumn: {
        maxWidth: '78%',
        alignItems: 'flex-start',
    },
    messageColumnOwn: {
        alignItems: 'flex-end',
    },
    messageLink: {
        textDecorationLine: 'underline',
    },
    messageParts: {
        alignItems: 'flex-start',
        gap: verticalScale(5),
        maxWidth: '100%',
    },
    messagePartsOwn: {
        alignItems: 'flex-end',
    },
    messageRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(5),
    },
    messageRowOwn: {
        justifyContent: 'flex-end',
    },
    messageText: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: verticalScale(19),
    },
    messageTime: {
        ...uiStyle.defaultText,
        fontSize: scale(8),
        marginHorizontal: scale(3),
        marginTop: verticalScale(3),
    },
    page: {
        flex: 1,
    },
    sendButton: {
        width: scale(38),
        height: scale(38),
        borderRadius: scale(14),
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default HarborChatChannelPage;
