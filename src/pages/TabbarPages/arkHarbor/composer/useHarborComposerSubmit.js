import {getReplyContext} from '../../../../utils/eventDiscussionId';
import {
    useCallback,
    useRef,
    useState,
} from 'react';
import {Alert} from 'react-native';

import Toast from 'react-native-simple-toast';

import {logHarborOperation} from '../../../../utils/harbor/harborAnalytics';
import {
    createHarborPost,
    submitHarborAnonymousWikiRevision,
    updateHarborPost,
} from '../../../../utils/harbor/harborApi';
import {loadHarborCredentials} from '../../../../utils/harbor/harborAuthStorage';
import {
    ensureUmEventDiscussion,
    publishUmEventReply,
    shouldEnsureUmEventDiscussion,
} from '../../../../utils/umEventDiscussion';
import {publishHarborTopicUpdate} from '../../../../utils/harbor/harborTopicUpdates';
import {trigger} from '../../../../utils/trigger';
import {
    buildHarborComposerRaw,
    getHarborComposerResult,
} from '../harborComposerText';
import {buildHarborQuoteRaw} from '../topicDetail/harborBubbleQuotes';
import {getComposerErrorMessage} from './harborComposerErrors';

export function useHarborComposerSubmit({
    areSelectedTagsAllowed,
    baseUpdatedAt,
    categoryId,
    editMetadata,
    editReason,
    hasUnreadyImages,
    images,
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
    onLogin,
    onPending,
    onPublished,
    onReloadLatest,
    onSuccess,
    originalText,
    postVersion,
    publishRestriction,
    raw,
    rawOnly,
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
}) {
    const submittingRef = useRef(false);
    const [submitError, setSubmitError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const context = isEdit
        ? 'edit'
        : isReply
            ? getReplyContext(route.params?.arkEventId)
            : 'new_topic';
    const isFirstDiscussion = Boolean(route.params?.isFirstDiscussion);
    const composedRaw = supportsImages
        ? buildHarborComposerRaw(raw, images)
        : raw;
    // 選句獨立於正文和圖片。引文佔用發帖上限，但不抵銷回覆最低字數。
    const quoteRaw = isReply && selectedQuote
        ? buildHarborQuoteRaw({
            topicId: route.params?.topicId,
            postNumber: route.params?.replyToPostNumber,
            username: route.params?.bubbleReply?.username,
            text: selectedQuote,
        })
        : '';
    const quotePrefix = quoteRaw ? `${quoteRaw}\n\n` : '';
    const quoteInvalid = Boolean(isReply && selectedQuote && !quoteRaw);
    const rawLength = composedRaw.trim().length;
    const isPostLengthValid =
        !quoteInvalid &&
        (rawLength >= minimumPostLength ||
            (supportsImages && images.length > 0)) &&
        (maximumPostLength == null || rawLength + quotePrefix.length <= maximumPostLength);
    const isSubmitDisabled =
        isSubmitting ||
        isPreparingImages ||
        isUploadingImages;

    const validateForm = useCallback(({
        beforeUpload = false,
        contentRaw = composedRaw,
        unreadyImages = hasUnreadyImages,
    } = {}) => {
        const contentLength = contentRaw.trim().length;
        if (publishRestriction) {
            return publishRestriction;
        }
        if (quoteInvalid) {
            return t('無法引用這句話，請取消引用後再試。');
        }
        if (supportsImages && unreadyImages && !beforeUpload) {
            return t('請等待圖片上傳完成，或移除上傳失敗的圖片。');
        }
        if (
            (isNewTopic || isEditingFirstPost) &&
            titleLength < minimumTitleLength
        ) {
            return t('話題標題至少需要 {{count}} 個字。', {
                count: minimumTitleLength,
            });
        }
        if (
            (isNewTopic || isEditingFirstPost) &&
            maximumTitleLength != null &&
            titleLength > maximumTitleLength
        ) {
            return t('話題標題最多只能有 {{count}} 個字。', {
                count: maximumTitleLength,
            });
        }
        if (
            (isNewTopic || isEditingFirstPost) &&
            requiresCategory &&
            categoryId == null
        ) {
            return t('請選擇話題分類。');
        }
        if (
            (isNewTopic || isEditingFirstPost) &&
            selectedTags.length < minimumTagCount
        ) {
            return t('此分類至少需要 {{count}} 個標籤。', {
                count: minimumTagCount,
            });
        }
        if (
            (isNewTopic || isEditingFirstPost) &&
            !areSelectedTagsAllowed
        ) {
            return t('此分類不接受已選擇的部分標籤，請重新選擇。');
        }
        if (
            (isNewTopic || isEditingFirstPost) &&
            maximumTagCount != null &&
            selectedTags.length > maximumTagCount
        ) {
            return t('每個話題最多只能選擇 {{count}} 個標籤。', {
                count: maximumTagCount,
            });
        }
        if (
            contentLength < minimumPostLength &&
            !(beforeUpload && supportsImages && images.length > 0)
        ) {
            return isReply
                ? t('回覆至少需要 {{count}} 個字。', {
                    count: minimumPostLength,
                })
                : t('正文至少需要 {{count}} 個字。', {
                    count: minimumPostLength,
                });
        }
        if (
            maximumPostLength != null &&
            contentLength + quotePrefix.length > maximumPostLength
        ) {
            return isReply
                ? t('回覆最多只能有 {{count}} 個字。', {
                    count: maximumPostLength,
                })
                : t('正文最多只能有 {{count}} 個字。', {
                    count: maximumPostLength,
                });
        }
        return '';
    }, [
        areSelectedTagsAllowed,
        categoryId,
        composedRaw,
        hasUnreadyImages,
        images.length,
        isEditingFirstPost,
        isNewTopic,
        isReply,
        maximumPostLength,
        maximumTagCount,
        maximumTitleLength,
        minimumPostLength,
        minimumTagCount,
        minimumTitleLength,
        publishRestriction,
        quoteInvalid,
        quotePrefix.length,
        requiresCategory,
        selectedTags.length,
        supportsImages,
        t,
        titleLength,
    ]);

    const handleSubmit = useCallback(async () => {
        trigger();
        if (submittingRef.current) {
            return;
        }
        if (sessionStatus !== 'signedIn') {
            await onLogin();
            return;
        }

        const validationError = validateForm({beforeUpload: true});
        if (validationError) {
            logHarborOperation('composer_submit', 'blocked', {mode, stage: 'validation', context, isFirstDiscussion});
            setSubmitError(validationError);
            Toast.show(validationError);
            return;
        }

        submittingRef.current = true;
        setIsSubmitting(true);
        setSubmitError('');

        let stage = 'image_upload';
        let submitted = false;
        try {
            const submissionImages =
                supportsImages && hasUnreadyImages
                    ? (await uploadImages(images)).filter(item =>
                        images.some(image => image.id === item.id),
                    )
                    : images;
            const stillUnready =
                supportsImages &&
                submissionImages.some(
                    image => image.status !== 'uploaded',
                );
            if (stillUnready) {
                logHarborOperation('composer_submit', 'failure', {mode, stage, context, isFirstDiscussion});
                const uploadError = t(
                    '部分圖片上傳失敗，請重試或移除後再發布。',
                );
                setSubmitError(uploadError);
                Toast.show(uploadError);
                return;
            }
            const submissionRaw = supportsImages
                ? buildHarborComposerRaw(raw, submissionImages)
                : raw;
            if (submissionRaw.includes('ark-local://')) {
                const message = t('圖片檔案已遺失，請重新選擇。');
                setSubmitError(message);
                Toast.show(message);
                return;
            }
            const finalValidationError = validateForm({
                contentRaw: submissionRaw,
                unreadyImages: false,
            });
            if (finalValidationError) {
                logHarborOperation('composer_submit', 'blocked', {mode, stage: 'validation', context, isFirstDiscussion});
                setSubmitError(finalValidationError);
                Toast.show(finalValidationError);
                return;
            }
            stage = 'submit';
            // 活動討論：送出時向後端確認話題仍在。已刪／過期 ID 會重建，
            // 不能只信路由上的 topicId（詳情頁可能仍拿著已刪話題）。
            const routeTopicId = Number(route.params?.topicId);
            const lazyArkEventId = shouldEnsureUmEventDiscussion({
                isEdit,
                isNewTopic,
                arkEventId: route.params?.arkEventId,
            })
                ? route.params.arkEventId
                : null;
            let ensuredTopicId = null;
            if (lazyArkEventId) {
                stage = 'ensure_discussion';
                const credentials = await loadHarborCredentials().catch(
                    () => null,
                );
                const ensured = await ensureUmEventDiscussion({
                    arkEventId: lazyArkEventId,
                    userApiKey: credentials?.userApiKey,
                    clientId: credentials?.clientId,
                });
                ensuredTopicId = Number(ensured?.discussion?.topic_id);
            }
            stage = 'submit';
            const result = isEdit
                ? isAnonymousEdit
                    ? await submitHarborAnonymousWikiRevision(
                        route.params?.postId,
                        {
                            raw: submissionRaw,
                            version: postVersion,
                            baseUpdatedAt,
                        },
                    )
                    : await updateHarborPost(route.params?.postId, {
                        raw: submissionRaw,
                        originalText,
                        topicId: Number(
                            editMetadata.topicId ??
                            editMetadata.topic_id ??
                            route.params?.topicId,
                        ),
                        originalTitle:
                            editMetadata.originalTitle ||
                            editMetadata.original_title ||
                            editMetadata.title ||
                            route.params?.topicTitle,
                        ...(isEditingFirstPost
                            ? {
                                title: title.trim(),
                                categoryId,
                                originalCategoryId:
                                    editMetadata.categoryId ??
                                    editMetadata.category_id ??
                                    route.params?.categoryId,
                                tags: selectedTags,
                                originalTags:
                                    editMetadata.tags ||
                                    route.params?.tags ||
                                    [],
                            }
                            : {}),
                        editReason,
                        version: postVersion,
                        rawOnly,
                    })
                : await createHarborPost({
                    raw: quotePrefix + submissionRaw,
                    ...(isNewTopic
                        ? {
                            title: title.trim(),
                            categoryId,
                            tags: selectedTags,
                        }
                        : {
                            topicId: ensuredTopicId || routeTopicId,
                            ...(route.params?.replyToPostNumber
                                ? {
                                    replyToPostNumber: Number(
                                        route.params.replyToPostNumber,
                                    ),
                                }
                                : {}),
                        }),
                });
            const composerResult = getHarborComposerResult(result);
            const anonymousPending =
                isAnonymousEdit &&
                (result?.pending_review === true ||
                    result?.pending === true ||
                    result?.data?.pending_review === true);
            if (composerResult.pending || anonymousPending) {
                submitted = true;
                logHarborOperation('composer_submit', 'pending_review', {mode, stage, context, isFirstDiscussion});
                await onPublished();
                trigger('success');
                Toast.show(
                    t('內容已送交審核，通過後會顯示在 Harbor。'),
                );
                onPending();
                return;
            }
            const resultTopicId =
                composerResult.topicId ??
                ensuredTopicId ??
                Number(
                    editMetadata.topicId ??
                    editMetadata.topic_id ??
                    route.params?.topicId,
                );
            const resultPostNumber =
                composerResult.postNumber ??
                Number(
                    editMetadata.postNumber ??
                    editMetadata.post_number ??
                    route.params?.postNumber,
                );
            if (
                !Number.isInteger(resultTopicId) ||
                resultTopicId <= 0 ||
                !Number.isInteger(resultPostNumber) ||
                resultPostNumber <= 0
            ) {
                const resultError = new Error(
                    'Invalid Harbor post result',
                );
                resultError.code = 'INVALID_HARBOR_POST_RESULT';
                throw resultError;
            }

            submitted = true;
            logHarborOperation('composer_submit', 'success', {mode, stage, context, isFirstDiscussion});
            if (isReply) {
                const data = result?.data || result;
                publishUmEventReply({
                    arkEventId: lazyArkEventId,
                    topicId: resultTopicId,
                    postNumber: resultPostNumber,
                    post: data?.post || data,
                });
            }
            publishHarborTopicUpdate(resultTopicId, {
                invalidateActivity: true,
                invalidateDetail: true,
                invalidateSearch: true,
                reloadLists: true,
            });
            await onPublished();
            trigger('success');
            Toast.show(
                isEdit
                    ? t('貼文已更新。')
                    : isReply
                        ? t('回覆已發布。')
                        : t('話題已建立。'),
            );
            onSuccess(resultTopicId, resultPostNumber);
        } catch (error) {
            if (error?.response?.status === 409) {
                logHarborOperation('composer_submit', 'conflict', {mode, stage, error, context, isFirstDiscussion});
                trigger('error');
                Alert.alert(
                    t('貼文已在其他地方更新'),
                    t('重新載入最新版本後再修改，可避免覆蓋他人內容。'),
                    [
                        {
                            text: t('留在此頁'),
                            style: 'cancel',
                            onPress: trigger,
                        },
                        {
                            text: t('重新載入最新版'),
                            onPress: () => {
                                trigger();
                                onReloadLatest?.();
                            },
                        },
                    ],
                );
                return;
            }
            if (error?.harborPostUpdated) {
                logHarborOperation('composer_submit', 'partial_success', {mode, stage, error, context, isFirstDiscussion});
                const partialResult = getHarborComposerResult(
                    error.harborUpdatedPost,
                );
                const resultTopicId =
                    partialResult.topicId ??
                    Number(
                        editMetadata.topicId ??
                        editMetadata.topic_id ??
                        route.params?.topicId,
                    );
                const resultPostNumber =
                    partialResult.postNumber ??
                    Number(
                        editMetadata.postNumber ??
                        editMetadata.post_number ??
                        route.params?.postNumber,
                    );
                publishHarborTopicUpdate(resultTopicId, {
                    invalidateActivity: true,
                    invalidateDetail: true,
                    invalidateSearch: true,
                    reloadLists: true,
                });
                await onPublished();
                trigger('warning');
                Toast.show(
                    t('貼文正文已更新，但部分話題資料更新失敗，請重新載入確認。'),
                );
                onSuccess(resultTopicId, resultPostNumber);
                return;
            }
            logHarborOperation(submitted ? 'composer_finalize' : 'composer_submit', 'failure', {
                mode,
                stage: submitted ? 'after_submit' : stage,
                error,
                context,
                isFirstDiscussion,
            });
            const message = getComposerErrorMessage(error, t);
            trigger('error');
            setSubmitError(message);
            Toast.show(message);
        } finally {
            submittingRef.current = false;
            setIsSubmitting(false);
        }
    }, [
        baseUpdatedAt,
        categoryId,
        context,
        editMetadata,
        editReason,
        hasUnreadyImages,
        images,
        isAnonymousEdit,
        isEdit,
        isEditingFirstPost,
        isFirstDiscussion,
        isNewTopic,
        isReply,
        mode,
        onLogin,
        onPending,
        onPublished,
        onReloadLatest,
        onSuccess,
        originalText,
        postVersion,
        quotePrefix,
        raw,
        rawOnly,
        route.params,
        selectedTags,
        sessionStatus,
        supportsImages,
        t,
        title,
        uploadImages,
        validateForm,
    ]);

    return {
        handleSubmit,
        isPostLengthValid,
        isSubmitDisabled,
        isSubmitting,
        quoteLength: quotePrefix.length,
        rawLength,
        submitError,
    };
}
