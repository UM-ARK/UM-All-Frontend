import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {Alert, AppState} from 'react-native';

import {usePreventRemove} from '@react-navigation/native';
import Toast from 'react-native-simple-toast';

import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {logHarborOperation} from '../../../../utils/harbor/harborAnalytics';
import {
    deleteHarborComposerDraft,
    getHarborComposerDraftKey,
    getHarborDraftAccountId,
    getHarborDraftAction,
    getHarborDraftMode,
    hasHarborEditDraftConflict,
    loadHarborComposerDraft,
    saveLocalHarborDraft,
} from '../../../../utils/harbor/harborDrafts';
import {deleteHarborDraftImageFiles} from '../../../../utils/harbor/harborDraftImages';
import {buildHarborComposerRaw} from '../harborComposerText';
import {prepareHarborEditBody} from './harborProEditorUtils';
import {useHarborComposerTiming} from './useHarborComposerTiming';

const AUTOSAVE_DELAY = 1200;

const getRestoredTags = (draftTags, availableTags) => {
    if (!Array.isArray(draftTags)) {
        return [];
    }
    return draftTags
        .map(draftTag => {
            const name =
                typeof draftTag === 'string'
                    ? draftTag.trim()
                    : String(draftTag?.name || '').trim();
            if (!name) {
                return null;
            }
            const id =
                typeof draftTag === 'object'
                    ? Number(draftTag?.id)
                    : null;
            return (
                availableTags.find(
                    tag =>
                        (Number.isInteger(id) &&
                            id > 0 &&
                            Number(tag.id) === id) ||
                        tag.name === name,
                ) || null
            );
        })
        .filter(Boolean);
};

const getDraftImages = images =>
    images.map(image => ({
        id: image.id,
        inlineUrl: image.inlineUrl,
        localUri: image.localUri,
        remoteUrl: image.remoteUrl,
        fileName: image.fileName,
        mimeType: image.mimeType,
        fileSize: image.fileSize,
        uploadId: image.uploadId,
        shortUrl: image.shortUrl,
        markdown: image.markdown,
        isNew: image.isNew,
        status: image.status,
    }));

export function useHarborDraft({
    categories,
    categoryId,
    editMetadata,
    images,
    initialEditImages,
    initialReplyDraft,
    inlineReplyParams,
    restoreReplyTarget,
    isComposerLoading,
    isEditingBlocked,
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
    tags,
    title,
    user,
}) {
    const accountId = getHarborDraftAccountId(user);
    const draftKey =
        route.params?.draftKey ||
        getHarborComposerDraftKey({
            mode,
            topicId: route.params?.topicId,
            arkEventId: route.params?.arkEventId,
            postId: route.params?.postId,
        });
    const loadControllerRef = useRef(null);
    const draftRef = useRef(null);
    const pendingWritesRef = useRef(0);
    const savedSignatureRef = useRef('');
    const restoredDraftLoggedRef = useRef(null);
    const draftSaveFailedRef = useRef(false);
    const autosaveTimerRef = useRef(null);
    const [autosaveRetry, setAutosaveRetry] = useState(0);
    const draftGenerationRef = useRef(0);
    const completedRef = useRef(false);
    const leavingRef = useRef(false);
    const [restoredSignature, setRestoredSignature] = useState(null);
    const isTopicDetailEdit =
        mode === 'edit' && route.params?.fromTopicDetail === true;
    const [isDraftLoading, setIsDraftLoading] = useState(
        sessionStatus === 'signedIn' && Boolean(draftKey),
    );
    const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
    // 同一話題切換回覆對象時只更新保存目標，不重新載入草稿覆蓋輸入。
    const replyParams = inlineReplyParams ?? route.params;
    const editParams = mode === 'edit' ? route.params : null;
    const [previewOnly, setPreviewOnly] = useState(Boolean(initialReplyDraft));
    const previewRef = useRef(null);
    const replyNumber = replyParams?.replyToPostNumber;
    useLayoutEffect(() => {
        if (!previewOnly || isDraftLoading || !hasRestoredDraft) {
            return;
        }
        // 以還原後的狀態為準，單純閱讀不應重寫圖片資料、更新時間或提示已保存。
        const preview = previewRef.current;
        if (!preview) {
            previewRef.current = {raw, images, replyNumber};
        } else if (
            raw !== preview.raw ||
            images !== preview.images ||
            replyNumber !== preview.replyNumber
        ) {
            previewRef.current = null;
            setPreviewOnly(false);
        }
    }, [hasRestoredDraft, images, isDraftLoading, previewOnly, raw, replyNumber]);

    const composedRaw = supportsImages
        ? buildHarborComposerRaw(raw, images)
        : raw;
    const originalTitle =
        editMetadata.originalTitle ||
        editMetadata.original_title ||
        editMetadata.title ||
        route.params?.topicTitle ||
        '';
    const originalCategoryValue =
        editMetadata.categoryId ??
        editMetadata.category_id ??
        route.params?.categoryId;
    const originalCategoryId = Number.isInteger(Number(originalCategoryValue)) &&
        Number(originalCategoryValue) > 0
        ? Number(originalCategoryValue)
        : null;
    const selectedCategoryId = categoryId == null
        ? null
        : Number(categoryId);
    const originalTags = Array.isArray(editMetadata.tags)
        ? editMetadata.tags
        : Array.isArray(route.params?.tags)
            ? route.params.tags
            : [];
    const originalTagNames = originalTags
        .map(tag => String(tag?.name || tag || '').trim())
        .filter(Boolean)
        .sort()
        .join('\n');
    const selectedTagNames = selectedTags
        .map(tag => String(tag?.name || '').trim())
        .filter(Boolean)
        .sort()
        .join('\n');
    const editorReady = sessionStatus === 'signedIn' &&
        !isEditingBlocked && !isComposerLoading && !isDraftLoading;
    const isReady = !previewOnly && editorReady;
    const timing = useHarborComposerTiming({
        accountId,
        draftKey,
        enabled: editorReady && mode !== 'edit',
    });
    // 比較時沿用編輯器的拆圖及換行規則，提交及衝突判定仍保留伺服器原文。
    const initialBody = useMemo(() => {
        if (mode !== 'edit') {
            return '';
        }
        const body = prepareHarborEditBody(
            String(editMetadata.raw ?? originalText ?? ''),
            editMetadata,
            editParams,
        );
        return buildHarborComposerRaw(body.text, body.images);
    }, [editMetadata, mode, originalText, editParams]);
    const hasDraftContent = !isReady
        ? false
        : mode === 'edit'
        ? composedRaw.trim() !== initialBody ||
            images.some(image => !image.shortUrl && !image.inlineUrl) ||
            (isEditingFirstPost &&
                (title.trim() !== String(originalTitle).trim() ||
                    selectedCategoryId !== originalCategoryId ||
                    selectedTagNames !== originalTagNames))
        : Boolean(
            raw.trim() ||
            images.length > 0 ||
            (mode === 'newTopic' && title.trim()),
        );

    const buildDraftRecord = useCallback(() => {
        const now = Date.now();
        const data = {
            reply: composedRaw,
            action: getHarborDraftAction(mode),
            archetypeId: 'regular',
            appText: raw,
            appImages:
                supportsImages || mode === 'edit'
                    ? getDraftImages(images.filter(image => !image.inlineUrl || raw.includes(image.inlineUrl)))
                    : [],
            appImageEditMode: mode === 'edit' ? 'grid' : undefined,
            appContext: {
                arkEventId: route.params?.arkEventId,
                topicId: Number(route.params?.topicId) || null,
                topicTitle: route.params?.topicTitle || '',
                postNumber: Number(route.params?.postNumber) || null,
                replyToPostNumber:
                    Number(replyParams?.replyToPostNumber) || null,
            },
        };
        if (mode === 'newTopic') {
            data.title = title;
            data.categoryId = categoryId;
            data.tags = selectedTags.map(tag => ({
                ...(tag.id == null ? {} : {id: tag.id}),
                name: tag.name,
            }));
        }
        if (mode === 'reply') {
            data.categoryId = categoryId;
            if (replyParams?.replyToPostNumber) {
                data.reply_to_post_number = Number(
                    replyParams.replyToPostNumber,
                );
            }
        }
        if (mode === 'edit') {
            data.postId = Number(route.params?.postId);
            data.original_text = originalText;
            if (isEditingFirstPost) {
                data.title = title;
                data.original_title = originalTitle;
                data.original_category_id = originalCategoryId;
                data.original_tags = originalTagNames
                    ? originalTagNames.split('\n')
                    : [];
                data.categoryId = categoryId;
                data.tags = selectedTags.map(tag => ({
                    ...(tag.id == null ? {} : {id: tag.id}),
                    name: tag.name,
                }));
            }
        }
        return {
            draftKey,
            sequence: draftRef.current?.sequence || 0,
            mode,
            data,
            createdAt: draftRef.current?.createdAt || now,
            updatedAt: now,
            syncStatus: 'local',
        };
    }, [
        replyParams,
        categoryId,
        composedRaw,
        draftKey,
        images,
        isEditingFirstPost,
        mode,
        originalText,
        originalCategoryId,
        originalTagNames,
        originalTitle,
        raw,
        route.params,
        selectedTags,
        supportsImages,
        title,
    ]);

    const editSignature = mode === 'edit' && hasRestoredDraft && hasDraftContent
        ? JSON.stringify(buildDraftRecord().data)
        : null;
    useEffect(() => {
        if (isReady && hasRestoredDraft && mode === 'edit' && restoredSignature === null) {
            const signature = editSignature || '';
            savedSignatureRef.current = signature;
            setRestoredSignature(signature);
        }
    }, [editSignature, hasRestoredDraft, isReady, mode, restoredSignature]);

    const saveCurrentDraft = useCallback(async () => {
        if (
            completedRef.current ||
            !hasDraftContent
        ) {
            return null;
        }
        if (!accountId || !draftKey) {
            throw new Error('Missing Harbor draft identity');
        }
        const record = buildDraftRecord();
        const signature = JSON.stringify(record.data);
        if (
            pendingWritesRef.current === 0 &&
            signature === savedSignatureRef.current &&
            draftRef.current
        ) {
            return draftRef.current;
        }
        // 開啟時間會隨閱讀增加，不納入草稿內容的變更判斷。
        if (mode !== 'edit') {
            record.data.appTiming = timing.snapshot();
        }
        pendingWritesRef.current += 1;
        try {
            const localDraft = await saveLocalHarborDraft(accountId, record, () => {
                logToFirebase('harbor_draft', {action: 'first_save', mode});
            });
            draftSaveFailedRef.current = false;
            draftRef.current = localDraft;
            draftGenerationRef.current += 1;
            savedSignatureRef.current = signature;
            return localDraft;
        } catch (error) {
            if (!draftSaveFailedRef.current) {
                draftSaveFailedRef.current = true;
                logHarborOperation('draft_save', 'failure', {mode, error, stage: 'local_storage'});
            }
            throw error;
        } finally {
            pendingWritesRef.current -= 1;
        }
    }, [
        accountId,
        buildDraftRecord,
        draftKey,
        hasDraftContent,
        mode,
        timing,
    ]);

    const discardCurrentDraft = useCallback(async () => {
        if (accountId && draftKey) {
            pendingWritesRef.current += 1;
            try {
                await deleteHarborComposerDraft(accountId, draftKey);
            } finally {
                pendingWritesRef.current -= 1;
            }
        }
        draftGenerationRef.current += 1;
        savedSignatureRef.current = '';
        const imagesToDelete = [
            ...(Array.isArray(draftRef.current?.data?.appImages)
                ? draftRef.current.data.appImages
                : []),
            ...(supportsImages || mode === 'edit'
                ? getDraftImages(images)
                : []),
        ];
        draftRef.current = {
            sequence: 0,
            createdAt: Date.now(),
            syncStatus: 'local',
        };
        deleteHarborDraftImageFiles(imagesToDelete);
    }, [accountId, draftKey, images, mode, supportsImages]);

    useEffect(() => {
        if (
            sessionStatus !== 'signedIn' ||
            !draftKey ||
            isEditingBlocked
        ) {
            setIsDraftLoading(false);
            return;
        }

        // Composer 尚未就緒時維持 loading，避免中間露出空白表單造成閃爍
        if (isComposerLoading) {
            setIsDraftLoading(true);
            return;
        }

        loadControllerRef.current?.abort();
        const controller = new AbortController();
        loadControllerRef.current = controller;
        setIsDraftLoading(true);
        setRestoredSignature(null);
        setHasRestoredDraft(false);

        const draftRequest = initialReplyDraft?.draftKey === draftKey && !draftRef.current
            ? Promise.resolve(initialReplyDraft)
            : loadHarborComposerDraft(accountId, draftKey);
        draftRequest
            .then(draft => {
                if (
                    controller.signal.aborted ||
                    !draft ||
                    getHarborDraftMode(draft.data, draft.mode) !== mode
                ) {
                    return;
                }
                const {appTiming, ...data} = draft.data;
                draftRef.current = draft;
                savedSignatureRef.current = JSON.stringify(data);
                const restoreDraft = () => {
                    timing.restore(appTiming);
                    // 舊草稿只恢復回覆對象及使用者編寫的內容。
                    restoreReplyTarget?.(data);
                    const draftText =
                        typeof data.appText === 'string'
                            ? data.appText
                            : String(data.reply || '');
                    const draftImages = Array.isArray(data.appImages)
                        ? data.appImages
                        : [];
                    if (mode === 'edit' && !draftImages.some(image => image.inlineUrl)) {
                        // 舊草稿可能把正文已有的圖片同時記成文末附件。
                        const attachments = draftImages.filter(image =>
                            image.shortUrl && !draftText.includes(image.shortUrl),
                        );
                        const fullText = data.appImageEditMode === 'grid' && attachments.length
                            ? buildHarborComposerRaw(draftText, attachments)
                            : draftText;
                        const body = prepareHarborEditBody(
                            fullText,
                            editMetadata,
                            editParams,
                            {existingImages: [...initialEditImages, ...draftImages]},
                        );
                        setRequiresWebImageEditing(body.inline);
                        setRaw(body.text);
                        restoreDraftImages([
                            ...body.images,
                            ...draftImages.filter(image => !image.shortUrl),
                        ]);
                    } else {
                        if (mode === 'edit') {
                            setRequiresWebImageEditing(true);
                        }
                        setRaw(draftText);
                        restoreDraftImages(mode === 'edit'
                            ? [
                                ...draftImages.map(image =>
                                    !image.inlineUrl && image.shortUrl && draftText.includes(image.shortUrl)
                                        ? {...image, inlineUrl: image.shortUrl}
                                        : image,
                                ),
                                ...initialEditImages.filter(image =>
                                    image.inlineUrl && draftText.includes(image.inlineUrl) &&
                                    !draftImages.some(item => item.inlineUrl === image.inlineUrl || item.shortUrl === image.inlineUrl),
                                ),
                            ]
                            : draftImages);
                    }
                    if (
                        (mode === 'newTopic' || isEditingFirstPost) &&
                        typeof data.title === 'string'
                    ) {
                        setTitle(data.title);
                    }
                    if (
                        (mode === 'newTopic' || isEditingFirstPost) &&
                        data.categoryId != null
                    ) {
                        const restoredCategoryId = Number(data.categoryId);
                        if (
                            categories.some(
                                category =>
                                    Number(category.id) ===
                                    restoredCategoryId,
                            )
                        ) {
                            setCategoryId(restoredCategoryId);
                        }
                    } else if (
                        (mode === 'newTopic' || isEditingFirstPost) &&
                        data.categoryId == null &&
                        !requiresCategory
                    ) {
                        setCategoryId(null);
                    }
                    if (mode === 'newTopic' || isEditingFirstPost) {
                        const draftCategory = categories.find(
                            category =>
                                Number(category.id) ===
                                Number(data.categoryId),
                        );
                        const allowedTagNames = new Set(
                            Array.isArray(draftCategory?.allowedTags)
                                ? draftCategory.allowedTags
                                : [],
                        );
                        const availableTags =
                            allowedTagNames.size > 0
                                ? tags.filter(tag =>
                                    allowedTagNames.has(tag.name),
                                )
                                : tags;
                        setSelectedTags(
                            getRestoredTags(data.tags, availableTags),
                        );
                    }
                    setHasRestoredDraft(true);
                    if (restoredDraftLoggedRef.current !== draftKey) {
                        restoredDraftLoggedRef.current = draftKey;
                        logToFirebase('harbor_draft', {action: 'resume', mode});
                    }
                };
                if (
                    isTopicDetailEdit &&
                    hasHarborEditDraftConflict(data, originalText, {
                        title: originalTitle,
                        categoryId: originalCategoryId,
                        tags: originalTagNames
                            ? originalTagNames.split('\n')
                            : [],
                    })
                ) {
                    return new Promise((resolve, reject) => {
                        Alert.alert(
                            t('Web 端帖子已有更新'),
                            t('此帖子在 App 草稿保存後已於 Web 端更新。若以 Web 為準，App 草稿修改將被覆蓋，包括圖片位置與排序。'),
                            [
                                {
                                    text: t('保留 App 草稿'),
                                    onPress: () => {
                                        restoreDraft();
                                        resolve();
                                    },
                                },
                                {
                                    text: t('以 Web 為準'),
                                    style: 'destructive',
                                    onPress: async () => {
                                        try {
                                            const deleted =
                                                await deleteHarborComposerDraft(
                                                    accountId,
                                                    draftKey,
                                                );
                                            if (!deleted) {
                                                throw new Error(
                                                    'Harbor draft deletion failed',
                                                );
                                            }
                                            draftGenerationRef.current += 1;
                                            savedSignatureRef.current = '';
                                            draftRef.current = {
                                                sequence: 0,
                                                createdAt: Date.now(),
                                                syncStatus: 'local',
                                            };
                                            resolve();
                                        } catch (error) {
                                            reject(error);
                                        }
                                    },
                                },
                            ],
                            {cancelable: false},
                        );
                    });
                }
                restoreDraft();
            })
            .catch(error => {
                if (!controller.signal.aborted) {
                    logHarborOperation('draft_load', 'failure', {mode, error, stage: 'restore'});
                    Toast.show(t('草稿載入失敗，請稍後再試。'));
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setIsDraftLoading(false);
                    loadControllerRef.current = null;
                }
            });

        return () => controller.abort();
    }, [
        accountId,
        categories,
        draftKey,
        editMetadata,
        initialEditImages,
        initialReplyDraft,
        editParams,
        isComposerLoading,
        isEditingBlocked,
        isEditingFirstPost,
        isTopicDetailEdit,
        mode,
        originalCategoryId,
        originalText,
        originalTagNames,
        originalTitle,
        requiresCategory,
        restoreDraftImages,
        restoreReplyTarget,
        sessionStatus,
        setCategoryId,
        setRaw,
        setRequiresWebImageEditing,
        setSelectedTags,
        setTitle,
        t,
        tags,
        timing,
    ]);

    useEffect(() => {
        clearTimeout(autosaveTimerRef.current);
        if (
            !isReady ||
            completedRef.current
        ) {
            return;
        }
        if (!hasDraftContent) {
            if (draftRef.current?.data || pendingWritesRef.current > 0) {
                autosaveTimerRef.current = setTimeout(() => {
                    discardCurrentDraft().catch(() => null);
                }, AUTOSAVE_DELAY);
            }
            return () => {
                clearTimeout(autosaveTimerRef.current);
            };
        }
        autosaveTimerRef.current = setTimeout(() => {
            saveCurrentDraft().catch(() => null);
        }, AUTOSAVE_DELAY);
        return () => {
            clearTimeout(autosaveTimerRef.current);
        };
    }, [
        autosaveRetry,
        categoryId,
        discardCurrentDraft,
        hasDraftContent,
        images,
        isReady,
        raw,
        saveCurrentDraft,
        selectedTags,
        title,
    ]);

    useEffect(() => {
        const subscription = AppState.addEventListener(
            'change',
            nextState => {
                if (
                    nextState !== 'active' &&
                    hasDraftContent &&
                    !completedRef.current
                ) {
                    clearTimeout(autosaveTimerRef.current);
                    saveCurrentDraft().catch(() => null);
                }
            },
        );
        return () => subscription.remove();
    }, [hasDraftContent, saveCurrentDraft]);

    // 詳情頁返回和分欄換帖都會卸載回覆欄。先將最後一次變更排入本機儲存，
    // 讓草稿箱重新取得焦點時讀到最新內容，毋須中斷原生返回動畫。
    const flushInlineDraftRef = useRef(null);
    useLayoutEffect(() => {
        if (!inlineReplyParams || !isReady) {
            flushInlineDraftRef.current = null;
            return;
        }
        flushInlineDraftRef.current = async () => {
            try {
                if (hasDraftContent) {
                    const saved = await saveCurrentDraft();
                    if (saved?.data && !navigation.isFocused()) {
                        Toast.show(t('草稿已自動保存。'));
                    }
                } else if (draftRef.current?.data || pendingWritesRef.current > 0) {
                    await discardCurrentDraft();
                }
            } catch {
                Toast.show(t('草稿保存失敗，請稍後再試。'));
            }
        };
    }, [discardCurrentDraft, hasDraftContent, inlineReplyParams, isReady, navigation, saveCurrentDraft, t]);
    useLayoutEffect(() => () => {
        if (flushInlineDraftRef.current && !completedRef.current) {
            clearTimeout(autosaveTimerRef.current);
            flushInlineDraftRef.current();
        }
    }, []);

    // 只有獨立編輯頁需要攔截返回，等候保存或確認修改。
    usePreventRemove(
        !inlineReplyParams && isReady && (hasDraftContent || Boolean(draftRef.current?.data)),
        ({data}) => {
            const unchangedRestoredEdit = editSignature != null &&
                editSignature === restoredSignature &&
                savedSignatureRef.current === restoredSignature;
            if (completedRef.current || unchangedRestoredEdit) {
                navigation.dispatch(data.action);
                return;
            }
            if (leavingRef.current) {
                return;
            }
            if (!hasDraftContent) {
                if (!draftRef.current?.data) {
                    navigation.dispatch(data.action);
                    return;
                }
                leavingRef.current = true;
                clearTimeout(autosaveTimerRef.current);
                discardCurrentDraft()
                    .then(() => {
                        navigation.dispatch(data.action);
                    })
                    .catch(() => {
                        leavingRef.current = false;
                        setAutosaveRetry(count => count + 1);
                        Toast.show(
                            t('草稿保存失敗，請稍後再試。'),
                        );
                    });
                return;
            }
            leavingRef.current = true;
            const saveAndLeave = () => {
                clearTimeout(autosaveTimerRef.current);
                return saveCurrentDraft()
                    .then(saved => {
                        if (!saved?.data) {
                            throw new Error('Harbor draft not saved');
                        }
                        Toast.show(t('草稿已自動保存。'));
                        navigation.dispatch(data.action);
                    })
                    .catch(() => {
                        leavingRef.current = false;
                        setAutosaveRetry(count => count + 1);
                        Toast.show(
                            t('草稿保存失敗，請稍後再試。'),
                        );
                    });
            };
            if (isTopicDetailEdit) {
                Alert.alert(
                    t('尚未上傳修改'),
                    t('修改將保存為 App 草稿。若帖子之後在 Web 端更新，下次進入編輯時可能需要覆蓋 App 草稿並以 Web 版本為準。建議即時上傳修改。'),
                    [
                        {
                            text: t('繼續編輯'),
                            style: 'cancel',
                            onPress: () => {
                                leavingRef.current = false;
                            },
                        },
                        {
                            text: t('保存草稿並退出'),
                            onPress: () => {
                                saveAndLeave();
                            },
                        },
                    ],
                    {
                        cancelable: true,
                        onDismiss: () => {
                            leavingRef.current = false;
                        },
                    },
                );
                return;
            }
            saveAndLeave();
        },
    );

    const clearDraftAfterPublish = useCallback(async () => {
        completedRef.current = true;
        clearTimeout(autosaveTimerRef.current);
        await discardCurrentDraft();
    }, [discardCurrentDraft]);

    const discardDraftAndExit = useCallback(async () => {
        completedRef.current = true;
        clearTimeout(autosaveTimerRef.current);
        try {
            await discardCurrentDraft();
            navigation.goBack();
        } catch (error) {
            completedRef.current = false;
            throw error;
        }
    }, [discardCurrentDraft, navigation]);

    return useMemo(
        () => ({
            clearDraftAfterPublish,
            discardDraftAndExit,
            draftKey,
            hasDraftContent,
            hasRestoredDraft,
            isDraftLoading,
            timing,
        }),
        [
            clearDraftAfterPublish,
            discardDraftAndExit,
            draftKey,
            hasDraftContent,
            hasRestoredDraft,
            isDraftLoading,
            timing,
        ],
    );
}
