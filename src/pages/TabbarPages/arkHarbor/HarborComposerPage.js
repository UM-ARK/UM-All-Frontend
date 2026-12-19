import {getReplyContext} from '../../../utils/eventDiscussionId';
import React, {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    Alert,
    Keyboard,
    StyleSheet,
    View,
} from 'react-native';

import Toast from 'react-native-simple-toast';
import {useFocusEffect} from '@react-navigation/native';
import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import {useTheme} from '../../../components/ThemeContext';
import {navigateAfterDismissingModals} from '../../../navigation/modalNavigation';
import {openLink} from '../../../utils/browser';
import {
    deleteHarborPost,
    fetchHarborPendingPosts,
} from '../../../utils/harbor/harborApi';
import {publishHarborTopicUpdate} from '../../../utils/harbor/harborTopicUpdates';
import {logToFirebase} from '../../../utils/firebaseAnalytics';
import {logHarborOperation} from '../../../utils/harbor/harborAnalytics';
import {showHarborComposerTopicResult} from '../../../utils/harbor/harborNavigation';
import {
    ARK_HARBOR_NEW_TOPIC,
    ARK_HARBOR_TOPIC_URL,
    MARKDOWN_BASIC_SYNTAX_URL,
} from '../../../utils/pathMap';
import {trigger} from '../../../utils/trigger';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import HarborComposerForm from './composer/HarborComposerForm';
import HarborProEditorForm from './composer/HarborProEditorForm';
import HarborReplyComposerForm, {
    HarborReplyComposerState,
} from './composer/HarborReplyComposerForm';
import {shouldUseHarborProEditor} from './composer/harborProEditorUtils';
import {useHarborComposer} from './composer/useHarborComposer';
import {useHarborDraft} from './composer/useHarborDraft';
import {useHarborComposerImages} from './composer/useHarborComposerImages';
import {useHarborComposerSubmit} from './composer/useHarborComposerSubmit';

const HarborComposerPage = ({route, navigation}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const categorySheetRef = useRef(null);
    const tagSheetRef = useRef(null);
    const deletingRef = useRef(false);
    const composerOpenLoggedRef = useRef(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [pendingPostCount, setPendingPostCount] = useState(0);
    const [forceProEditor, setForceProEditor] = useState(false);
    const [editReason, setEditReason] = useState('');
    const [isAnonymousEdit, setIsAnonymousEdit] = useState(false);
    const {
        allTags,
        areSelectedTagsAllowed,
        categories,
        categoryId,
        composerSettings,
        editMetadata,
        initialEditImages,
        isEdit,
        isEditingFirstPost,
        isLoading,
        isNewTopic,
        isReply,
        isRetryBlocked,
        isTagCountValid,
        isTitleLengthValid,
        loadComposerData,
        loadError,
        login,
        maximumPostLength,
        maximumTagCount,
        maximumTitleLength,
        minimumPostLength,
        minimumTagCount,
        minimumTitleLength,
        mode,
        originalText,
        publishRestriction,
        raw,
        requiresWebImageEditing,
        requiresCategory,
        routePostNumber,
        selectedCategory,
        selectedTagNames,
        selectedTags,
        sessionStatus,
        setCategoryId,
        setLoadError,
        setRequiresWebImageEditing,
        setRaw,
        setSelectedTags,
        setTitle,
        supportsImages,
        tags,
        title,
        titleLength,
        user,
        visibleTextLength,
    } = useHarborComposer({route, t});

    const context = isEdit
        ? 'edit'
        : isReply
            ? getReplyContext(route.params?.arkEventId)
            : 'new_topic';
    const isFirstDiscussion = Boolean(route.params?.isFirstDiscussion);

    useFocusEffect(
        useCallback(() => {
            if (composerOpenLoggedRef.current) {
                return;
            }
            composerOpenLoggedRef.current = true;
            logToFirebase('harbor_composer_open', {
                mode,
                source: route.params?.fromDraftBox ? 'draft_box' : 'composer_entry',
                context,
                is_first_discussion: isFirstDiscussion ? 1 : 0,
            });
        }, [context, isFirstDiscussion, mode, route.params?.fromDraftBox]),
    );

    const {
        images,
        hasReachedImageLimit,
        hasUnreadyImages,
        handleAddImages,
        handleMoveImage,
        handleRemoveImage,
        handleRetryImage,
        isPreparingImages,
        isUploadingImages,
        restoreDraftImages,
        uploadImages,
    } = useHarborComposerImages({composerSettings, isEdit, raw, t});

    useFocusEffect(
        useCallback(() => {
            if (
                sessionStatus !== 'signedIn' ||
                (!isNewTopic && !isReply) ||
                !user?.username
            ) {
                setPendingPostCount(0);
                return undefined;
            }
            const controller = new AbortController();
            fetchHarborPendingPosts(user.username, {
                signal: controller.signal,
            })
                .then(pendingPosts => {
                    if (!controller.signal.aborted) {
                        setPendingPostCount(pendingPosts.length);
                    }
                })
                .catch(() => null);
            return () => {
                controller.abort();
            };
        }, [isNewTopic, isReply, sessionStatus, user?.username]),
    );

    useEffect(() => {
        if (isEdit && !isLoading) {
            restoreDraftImages(initialEditImages);
        }
    }, [initialEditImages, isEdit, isLoading, restoreDraftImages]);

    const {
        bubbleReply,
        clearDraftAfterPublish,
        discardDraftAndExit,
        hasDraftContent,
        hasRestoredDraft,
        isDraftLoading,
        selectedQuote,
        setSelectedQuote,
    } = useHarborDraft({
        categories,
        categoryId,
        editMetadata,
        images,
        initialEditImages,
        isComposerLoading: isLoading,
        isEditingBlocked: Boolean(loadError),
        isEditingFirstPost,
        mode,
        navigation,
        originalText,
        raw,
        requiresCategory,
        restoreDraftImages,
        route,
        selectedTags,
        sessionStatus,
        setCategoryId,
        setRaw,
        setRequiresWebImageEditing,
        setSelectedTags,
        setTitle,
        supportsImages,
        t,
        tags: allTags,
        title,
        user,
    });

    const handleDiscard = useCallback(() => {
        trigger();
        Alert.alert(
            t('捨棄這次修改？'),
            t('這次修改不會保存。'),
            [
                {
                    text: t('取消'),
                    style: 'cancel',
                    onPress: trigger,
                },
                {
                    text: t('捨棄'),
                    style: 'destructive',
                    onPress: async () => {
                        trigger();
                        try {
                            await discardDraftAndExit();
                            logToFirebase('harbor_draft', {action: 'discard', mode});
                            Toast.show(t('草稿已放棄。'));
                        } catch (error) {
                            logHarborOperation('draft_discard', 'failure', {mode, error, stage: 'local_storage'});
                            Toast.show(
                                t('草稿放棄失敗，請稍後再試。'),
                            );
                        }
                    },
                },
            ],
        );
    }, [discardDraftAndExit, mode, t]);

    const handleOpenWebComposer = useCallback(() => {
        trigger();
        const topicId = Number(
            editMetadata.topicId ??
            editMetadata.topic_id ??
            route.params?.topicId,
        );
        const postNumber = Number(
            editMetadata.postNumber ??
            editMetadata.post_number ??
            route.params?.postNumber,
        );
        openLink({
            URL:
                isEdit && Number.isInteger(topicId) && topicId > 0
                    ? ARK_HARBOR_TOPIC_URL(topicId, postNumber)
                    : ARK_HARBOR_NEW_TOPIC,
            mode: 'fullScreen',
        });
    }, [
        editMetadata.postNumber,
        editMetadata.post_number,
        editMetadata.topicId,
        editMetadata.topic_id,
        isEdit,
        route.params?.postNumber,
        route.params?.topicId,
    ]);

    const handleOpenMarkdownGuide = useCallback(() => {
        trigger();
        openLink({
            URL: MARKDOWN_BASIC_SYNTAX_URL,
            mode: 'fullScreen',
        });
    }, []);

    const handleOpenPendingPosts = useCallback(() => {
        trigger();
        navigateAfterDismissingModals(navigation, 'HarborPendingPosts');
    }, [navigation]);

    // 點擊回覆／編輯上下文：從話題詳情進入則返回；從草稿箱進入則跳到對應樓層
    const handlePressContext = useCallback(() => {
        trigger();
        if (!route.params?.fromDraftBox) {
            if (navigation.canGoBack()) {
                navigation.goBack();
            }
            return;
        }

        const topicId = Number(route.params?.topicId);
        if (!Number.isInteger(topicId) || topicId <= 0) {
            return;
        }

        const targetPostNumber = isEdit
            ? Number(
                editMetadata.postNumber ??
                editMetadata.post_number ??
                routePostNumber,
            )
            : Number(route.params?.replyToPostNumber);

        navigation.navigate('HarborTopicDetail', {
            topicId,
            topicTitle: route.params?.topicTitle || title,
            ...(Number.isInteger(targetPostNumber) &&
            targetPostNumber > 0
                ? {postNumber: targetPostNumber}
                : null),
        });
    }, [
        editMetadata.postNumber,
        editMetadata.post_number,
        isEdit,
        navigation,
        route.params?.fromDraftBox,
        route.params?.replyToPostNumber,
        route.params?.topicId,
        route.params?.topicTitle,
        routePostNumber,
        title,
    ]);

    const handleLogin = useCallback(async () => {
        trigger();
        setLoadError('');
        try {
            await login({
                routeName: 'HarborComposer',
                params: route.params,
            });
        } catch {
            const message = t('Harbor 登入失敗，請稍後再試。');
            setLoadError(message);
            Toast.show(message);
        }
    }, [login, route.params, setLoadError, t]);

    const showTopicResult = useCallback(
        (resultTopicId, resultPostNumber) => {
            const params = {
                topicId: resultTopicId,
                topicTitle: title || route.params?.topicTitle,
                postNumber: resultPostNumber,
                // 活動討論 Composer 建話題後，帶回關聯以顯示快照收合。
                ...(route.params?.arkEventId
                    ? {
                        fromUmEvent: true,
                        arkEventId: route.params.arkEventId,
                    }
                    : null),
            };
            const resultParams = {
                ...params,
                composerRefreshAt: Date.now(),
            };
            showHarborComposerTopicResult(navigation, {
                isNewTopic,
                isReply,
                params,
                resultParams,
            });
        },
        [
            isNewTopic,
            isReply,
            navigation,
            route.params?.arkEventId,
            route.params?.topicTitle,
            title,
        ],
    );

    const handlePending = useCallback(() => {
        navigation.goBack();
    }, [navigation]);

    const handleDeletePost = useCallback(() => {
        trigger();
        const postNumber = Number(
            editMetadata.postNumber ??
            editMetadata.post_number ??
            route.params?.postNumber,
        );
        const topicId = Number(
            editMetadata.topicId ??
            editMetadata.topic_id ??
            route.params?.topicId,
        );
        const isFirstPost = postNumber === 1;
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
                    onPress: trigger,
                },
                {
                    text: t('刪除'),
                    style: 'destructive',
                    onPress: async () => {
                        trigger();
                        if (deletingRef.current) {
                            return;
                        }
                        deletingRef.current = true;
                        setIsDeleting(true);
                        try {
                            await deleteHarborPost(route.params?.postId);
                            publishHarborTopicUpdate(topicId, {
                                invalidateActivity: true,
                                invalidateSearch: true,
                                reloadLists: true,
                                ...(isFirstPost
                                    ? {
                                        removeDetail: true,
                                        removeFromLists: true,
                                    }
                                    : {invalidateDetail: true}),
                            });
                            await clearDraftAfterPublish().catch(() => null);
                            Toast.show(
                                isFirstPost
                                    ? t('話題已刪除')
                                    : t('帖子已刪除'),
                            );
                            if (isFirstPost) {
                                if (
                                    !route.params?.fromDraftBox &&
                                    typeof navigation.pop === 'function'
                                ) {
                                    navigation.pop(2);
                                } else {
                                    navigation.goBack();
                                }
                                return;
                            }
                            const params = {
                                topicId,
                                topicTitle:
                                    title || route.params?.topicTitle,
                                postNumber: Math.max(postNumber - 1, 1),
                                composerRefreshAt: Date.now(),
                            };
                            if (route.params?.fromDraftBox) {
                                navigation.replace(
                                    'HarborTopicDetail',
                                    params,
                                );
                            } else {
                                navigation.popTo(
                                    'HarborTopicDetail',
                                    params,
                                    {merge: true},
                                );
                            }
                        } catch (error) {
                            const serverErrors =
                                error?.response?.data?.errors;
                            const serverMessage = Array.isArray(serverErrors)
                                ? serverErrors.join(' ')
                                : serverErrors ||
                                error?.response?.data?.error;
                            Toast.show(
                                serverMessage ||
                                (error?.response?.status === 403
                                    ? t(
                                        '你目前沒有權限刪除這篇帖子。',
                                    )
                                    : t('刪除失敗，請稍後再試。')),
                            );
                        } finally {
                            deletingRef.current = false;
                            setIsDeleting(false);
                        }
                    },
                },
            ],
        );
    }, [
        clearDraftAfterPublish,
        editMetadata.postNumber,
        editMetadata.post_number,
        editMetadata.topicId,
        editMetadata.topic_id,
        navigation,
        route.params?.fromDraftBox,
        route.params?.postId,
        route.params?.postNumber,
        route.params?.topicId,
        route.params?.topicTitle,
        t,
        title,
    ]);

    const handleReloadLatest = useCallback(() => {
        trigger();
        loadComposerData({forceRefresh: true});
    }, [loadComposerData]);

    const handleSwitchToProEditor = useCallback(() => {
        trigger();
        // 輕量編輯器的附件原本排在文末，切換後也要看得到。
        const attachments = images.filter(image => !image.inlineUrl);
        if (attachments.length) {
            const next = images.map(image => image.inlineUrl ? image : {
                ...image,
                inlineUrl: image.shortUrl || `ark-local://${image.id}`,
            });
            const lines = next.filter(image => attachments.some(item => item.id === image.id))
                .map(image => image.markdown || `![圖片](${image.inlineUrl})`);
            setRaw([raw, ...lines].filter(Boolean).join('\n\n'));
            restoreDraftImages(next);
        }
        setForceProEditor(true);
    }, [images, raw, restoreDraftImages, setRaw]);

    const proEditorCanEditTopic = Boolean(
        route.params?.canEditTopic ??
        editMetadata.canEditTopic ??
        editMetadata.can_edit_topic ??
        editMetadata.canEdit,
    );
    const proEditorIsEncyclopedia = Boolean(
        route.params?.isEncyclopediaFirstPost ||
        route.params?.isWikiPost ||
        editMetadata.isEncyclopedia ||
        editMetadata.wiki,
    );
    const proEditorRawOnly = Boolean(
        isEdit &&
        (isAnonymousEdit ||
            (!proEditorCanEditTopic && proEditorIsEncyclopedia)),
    );
    const autoProEditor =
        isEdit &&
        !isLoading &&
        (requiresWebImageEditing ||
            shouldUseHarborProEditor({
                mode,
                isEdit,
                isEncyclopediaFirstPost:
                    route.params?.isEncyclopediaFirstPost ??
                    editMetadata.isEncyclopedia,
                isWikiPost: route.params?.isWikiPost ?? editMetadata.wiki,
                raw,
            }));
    const useProEditor = !isReply && (
        forceProEditor || autoProEditor || images.some(image => image.inlineUrl)
    );
    // 已內嵌於正文的圖片不再於送出時重複附加到末尾，保持行內位置。
    const submitImages = useProEditor
        ? images.filter(
            image => image.inlineUrl
                ? raw.includes(image.inlineUrl + ')')
                : !(image?.shortUrl && raw.includes(image.shortUrl)),
        )
        : images;

    const {
        handleSubmit,
        isPostLengthValid,
        isSubmitDisabled,
        isSubmitting,
        quoteLength,
        rawLength,
        submitError,
    } = useHarborComposerSubmit({
        areSelectedTagsAllowed,
        baseUpdatedAt: editMetadata.updatedAt ?? editMetadata.updated_at ?? null,
        categoryId,
        editMetadata,
        editReason,
        hasUnreadyImages,
        images: submitImages,
        isAnonymousEdit,
        isEdit,
        isEditingFirstPost,
        isNewTopic,
        isPreparingImages,
        isReply,
        isUploadingImages,
        maximumPostLength,
        maximumTagCount,
        maximumTitleLength,
        minimumPostLength,
        minimumTagCount,
        minimumTitleLength,
        mode,
        onLogin: handleLogin,
        onPending: handlePending,
        onPublished: clearDraftAfterPublish,
        onReloadLatest: handleReloadLatest,
        onSuccess: showTopicResult,
        originalText,
        postVersion: editMetadata.version ?? editMetadata.post_version ?? null,
        publishRestriction,
        raw,
        rawOnly: proEditorRawOnly,
        requiresCategory,
        route,
        selectedQuote,
        selectedTags,
        sessionStatus,
        supportsImages,
        t,
        title,
        titleLength,
        uploadImages,
    });

    useEffect(() => {
        const canShowHeaderActions =
            sessionStatus === 'signedIn' &&
            !isLoading &&
            !isDraftLoading &&
            !loadError &&
            !isReply;
        const shouldShowDiscard =
            canShowHeaderActions && hasDraftContent;
        const isPublishDisabled =
            isSubmitDisabled || isDeleting || (isEdit && !hasDraftContent);
        navigation.setOptions({
            headerTitle: isNewTopic
                ? t('發佈話題')
                : isReply
                    ? route.params?.isFirstDiscussion
                        ? t('發起討論')
                        : t('回覆話題')
                    : t('編輯貼文'),
            headerRight: canShowHeaderActions
                ? () => (
                    <View style={styles.headerRightRow}>
                        {shouldShowDiscard ? (
                            <ScalePressable
                                accessibilityLabel={t('捨棄這次修改')}
                                accessibilityRole="button"
                                hitSlop={scale(8)}
                                onPress={handleDiscard}
                                style={styles.headerActionButton}>
                                <Text
                                    style={[
                                        styles.headerActionText,
                                        {color: theme.unread},
                                    ]}>
                                    {t('捨棄')}
                                </Text>
                            </ScalePressable>
                        ) : null}
                        <ScalePressable
                            accessibilityLabel={t('發佈')}
                            accessibilityRole="button"
                            accessibilityState={{
                                disabled: isPublishDisabled,
                            }}
                            disabled={isPublishDisabled}
                            hitSlop={scale(8)}
                            onPress={handleSubmit}
                            style={styles.headerActionButton}>
                            {isSubmitting ? (
                                <ActivityIndicator
                                    size="small"
                                    color={theme.themeColor}
                                />
                            ) : (
                                <Text
                                    style={[
                                        styles.headerActionText,
                                        {
                                            color: isPublishDisabled
                                                ? theme.black.third
                                                : theme.themeColor,
                                        },
                                    ]}>
                                    {t('發佈')}
                                </Text>
                            )}
                        </ScalePressable>
                    </View>
                )
                : undefined,
        });
    }, [
        handleDiscard,
        handleSubmit,
        hasDraftContent,
        isDeleting,
        isDraftLoading,
        isEdit,
        isLoading,
        isNewTopic,
        isReply,
        isSubmitDisabled,
        isSubmitting,
        loadError,
        navigation,
        route.params?.isFirstDiscussion,
        sessionStatus,
        t,
        theme.black.third,
        theme.themeColor,
        theme.unread,
    ]);

    const handleSelectCategory = useCallback(item => {
        setCategoryId(Number(item.id));
        categorySheetRef.current?.close();
    }, [setCategoryId]);

    const openCategorySheet = useCallback(() => {
        trigger();
        Keyboard.dismiss();
        categorySheetRef.current?.expand();
    }, []);

    const openTagSheet = useCallback(() => {
        trigger();
        Keyboard.dismiss();
        tagSheetRef.current?.expand();
    }, []);

    const closeReplyComposer = useCallback(() => {
        trigger();
        Keyboard.dismiss();
        navigation.goBack();
    }, [navigation]);

    if (
        sessionStatus === 'restoring' ||
        sessionStatus === 'authorizing'
    ) {
        if (isReply) {
            return (
                <HarborReplyComposerState
                    description={t('正在確認 Harbor 登入狀態…')}
                    isLoading
                    onClose={closeReplyComposer}
                />
            );
        }
        return (
            <View
                style={[
                    styles.centeredState,
                    {backgroundColor: theme.bg_color},
                ]}>
                <ActivityIndicator size="large" color={theme.themeColor} />
                <Text
                    style={[
                        styles.stateDescription,
                        {color: theme.black.third},
                    ]}>
                    {t('正在確認 Harbor 登入狀態…')}
                </Text>
            </View>
        );
    }

    if (sessionStatus !== 'signedIn') {
        if (isReply) {
            return (
                <HarborReplyComposerState
                    actionLabel={t('登入 Harbor')}
                    description={
                        loadError ||
                        t('登入後可建立話題、回覆及編輯自己的貼文。')
                    }
                    icon="account-lock-outline"
                    onAction={handleLogin}
                    onClose={closeReplyComposer}
                    title={t('登入後即可發帖與編輯')}
                />
            );
        }
        return (
            <View
                style={[
                    styles.centeredState,
                    {backgroundColor: theme.bg_color},
                ]}>
                <PhosphorFeatureIcon
                    name="lock"
                    size={scale(42)}
                    color={theme.themeColor}
                />
                <Text
                    style={[
                        styles.stateTitle,
                        {color: theme.black.main},
                    ]}>
                    {t('登入後即可發帖與編輯')}
                </Text>
                <Text
                    style={[
                        styles.stateDescription,
                        {color: theme.black.third},
                    ]}>
                    {t('登入後可建立話題、回覆及編輯自己的貼文。')}
                </Text>
                {loadError ? (
                    <Text
                        style={[
                            styles.inlineErrorText,
                            {color: theme.unread},
                        ]}>
                        {loadError}
                    </Text>
                ) : null}
                <ScalePressable
                    accessibilityRole="button"
                    onPress={handleLogin}
                    style={[
                        styles.primaryButton,
                        {
                            backgroundColor: theme.themeColor,
                        },
                    ]}>
                    <Text
                        style={[
                            styles.primaryButtonText,
                            {color: theme.trueWhite},
                        ]}>
                        {t('登入 Harbor')}
                    </Text>
                </ScalePressable>
            </View>
        );
    }

    if (isLoading || isDraftLoading) {
        if (isReply) {
            return (
                <HarborReplyComposerState
                    description={t('正在準備編輯器…')}
                    isLoading
                    onClose={closeReplyComposer}
                />
            );
        }
        return (
            <View
                style={[
                    styles.centeredState,
                    {backgroundColor: theme.bg_color},
                ]}>
                <ActivityIndicator size="large" color={theme.themeColor} />
                <Text
                    style={[
                        styles.stateDescription,
                        {color: theme.black.third},
                    ]}>
                    {isEdit
                        ? t('正在載入貼文…')
                        : t('正在準備編輯器…')}
                </Text>
            </View>
        );
    }

    if (loadError) {
        if (isReply) {
            return (
                <HarborReplyComposerState
                    actionLabel={t('重試')}
                    description={loadError}
                    icon="warning-circle"
                    onAction={() => {
                        trigger();
                        loadComposerData();
                    }}
                    onClose={closeReplyComposer}
                    title={t('編輯器載入失敗')}
                />
            );
        }
        return (
            <View
                style={[
                    styles.centeredState,
                    {backgroundColor: theme.bg_color},
                ]}>
                <PhosphorFeatureIcon
                    name="warning-circle"
                    size={scale(42)}
                    color={theme.unread}
                />
                <Text
                    style={[
                        styles.stateTitle,
                        {color: theme.black.main},
                    ]}>
                    {t('編輯器載入失敗')}
                </Text>
                <Text
                    style={[
                        styles.stateDescription,
                        {color: theme.black.third},
                    ]}>
                    {loadError}
                </Text>
                <ScalePressable
                    accessibilityRole="button"
                    disabled={isRetryBlocked}
                    onPress={() => {
                        trigger();
                        loadComposerData();
                    }}
                    style={[
                        styles.secondaryButton,
                        {
                            backgroundColor: theme.tonal.primary15,
                            opacity: isRetryBlocked ? 0.5 : 1,
                        },
                    ]}>
                    <Text
                        style={[
                            styles.secondaryButtonText,
                            {color: theme.themeColor},
                        ]}>
                        {t('重試')}
                    </Text>
                </ScalePressable>
            </View>
        );
    }

    if (isReply && isSubmitting) {
        return (
            <HarborReplyComposerState
                description={
                    route.params?.arkEventId
                        ? t('正在發布，即將前往討論…')
                        : t('正在提交…')
                }
                isLoading
            />
        );
    }

    if (isReply) {
        return (
            <HarborReplyComposerForm
                composer={{
                    bubbleReply,
                    composerSettings,
                    maximumPostLength,
                    raw,
                    selectedQuote,
                    setRaw,
                    setSelectedQuote,
                    visibleTextLength: visibleTextLength + quoteLength,
                }}
                imagesState={{
                    handleAddImages,
                    handleMoveImage,
                    handleRemoveImage,
                    handleRetryImage,
                    hasReachedImageLimit,
                    images,
                    isPreparingImages,
                    isUploadingImages,
                }}
                onClose={closeReplyComposer}
                onOpenPendingPosts={handleOpenPendingPosts}
                pendingPostCount={pendingPostCount}
                route={route}
                submit={{
                    handleSubmit,
                    isPostLengthValid,
                    isSubmitDisabled,
                    isSubmitting,
                    submitError,
                }}
            />
        );
    }

    if (useProEditor) {
        return (
            <HarborProEditorForm
                categorySheetRef={categorySheetRef}
                composer={{
                    categories,
                    categoryId,
                    composerSettings,
                    editMetadata,
                    isEdit,
                    isEditingFirstPost,
                    isNewTopic,
                    isReply,
                    isTagCountValid,
                    maximumPostLength,
                    maximumTagCount,
                    maximumTitleLength,
                    raw,
                    routePostNumber,
                    selectedCategory,
                    selectedTagNames,
                    selectedTags,
                    setRaw,
                    setSelectedTags,
                    setTitle,
                    supportsImages,
                    tags,
                    title,
                    titleLength,
                    visibleTextLength,
                }}
                imagesState={{
                    handleAddImages,
                    handleMoveImage,
                    handleRemoveImage,
                    handleRetryImage,
                    hasReachedImageLimit,
                    images,
                    isPreparingImages,
                    isUploadingImages,
                }}
                onOpenCategorySheet={openCategorySheet}
                onOpenMarkdownGuide={handleOpenMarkdownGuide}
                onOpenTagSheet={openTagSheet}
                onSelectCategory={handleSelectCategory}
                proEditor={{
                    editReason,
                    isAnonymousEdit,
                    setEditReason,
                    setIsAnonymousEdit,
                }}
                route={route}
                submit={{
                    isSubmitDisabled,
                    isSubmitting,
                    submitError,
                }}
                tagSheetRef={tagSheetRef}
            />
        );
    }

    return (
        <HarborComposerForm
            autoOpenCategoryPicker={
                isNewTopic && !hasRestoredDraft && !route.params?.fromDraftBox
            }
            categorySheetRef={categorySheetRef}
            composer={{
                categories,
                categoryId,
                composerSettings,
                editMetadata,
                isEdit,
                isEditingFirstPost,
                isNewTopic,
                isReply,
                isTagCountValid,
                isTitleLengthValid,
                maximumPostLength,
                maximumTagCount,
                maximumTitleLength,
                raw,
                routePostNumber,
                selectedCategory,
                selectedTagNames,
                selectedTags,
                setRaw,
                setSelectedTags,
                setTitle,
                supportsImages,
                tags,
                title,
                titleLength,
                visibleTextLength,
            }}
            imagesState={{
                handleAddImages,
                handleMoveImage,
                handleRemoveImage,
                handleRetryImage,
                hasReachedImageLimit,
                images,
                isPreparingImages,
                isUploadingImages,
            }}
            onOpenCategorySheet={openCategorySheet}
            onOpenMarkdownGuide={handleOpenMarkdownGuide}
            onOpenPendingPosts={handleOpenPendingPosts}
            onOpenTagSheet={openTagSheet}
            onOpenWebComposer={handleOpenWebComposer}
            onPressContext={handlePressContext}
            onPressDelete={handleDeletePost}
            onSelectCategory={handleSelectCategory}
            onSwitchToProEditor={handleSwitchToProEditor}
            route={route}
            pendingPostCount={pendingPostCount}
            submit={{
                isDeleting,
                isSubmitting,
                rawLength,
                submitError,
            }}
            tagSheetRef={tagSheetRef}
        />
    );
};

const styles = StyleSheet.create({
    centeredState: {
        alignItems: 'center',
        flex: 1,
        justifyContent: 'center',
        paddingHorizontal: scale(28),
    },
    headerActionButton: {
        paddingHorizontal: scale(6),
        paddingVertical: verticalScale(6),
    },
    headerActionText: {
        fontSize: scale(14),
        fontWeight: '600',
    },
    headerRightRow: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: scale(2),
    },
    inlineErrorText: {
        flex: 1,
        fontSize: scale(12),
        lineHeight: scale(18),
        textAlign: 'center',
    },
    primaryButton: {
        borderRadius: scale(12),
        marginTop: verticalScale(20),
        paddingHorizontal: scale(26),
        paddingVertical: verticalScale(12),
    },
    primaryButtonText: {
        fontSize: scale(14),
        fontWeight: '700',
    },
    secondaryButton: {
        borderRadius: scale(12),
        marginTop: verticalScale(16),
        paddingHorizontal: scale(24),
        paddingVertical: verticalScale(11),
    },
    secondaryButtonText: {
        fontSize: scale(14),
        fontWeight: '600',
    },
    stateDescription: {
        fontSize: scale(13),
        lineHeight: scale(20),
        marginTop: verticalScale(10),
        textAlign: 'center',
    },
    stateTitle: {
        fontSize: scale(18),
        fontWeight: '700',
        marginTop: verticalScale(14),
        textAlign: 'center',
    },
});

export default HarborComposerPage;
