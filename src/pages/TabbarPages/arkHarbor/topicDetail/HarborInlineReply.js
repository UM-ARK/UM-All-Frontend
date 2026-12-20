import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { getReplyContext } from '../../../../utils/eventDiscussionId';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { trigger } from '../../../../utils/trigger';
import HarborReplyFields, { ReplyInputRow } from '../composer/HarborReplyFields';
import { useHarborComposer } from '../composer/useHarborComposer';
import { useHarborComposerImages } from '../composer/useHarborComposerImages';
import { useHarborComposerSubmit } from '../composer/useHarborComposerSubmit';
import { useHarborDraft } from '../composer/useHarborDraft';
import { bubbleReplyParams } from './harborBubbleLayout';


const HarborInlineReply = ({
    request, navigation, posts, onFinish, onJumpToComments, placeholder,
    canReply, onEditing, onBusy,
}) => {
    const { t } = useTranslation('harbor');
    const { theme } = useTheme();
    const inputRef = useRef(null);
    const handledRequest = useRef(null);
    const [target, setTarget] = useState(request.target);
    const initial = useRef(request).current;
    const initialRoute = useMemo(() => ({ params: initial.params }), [initial]);
    const composer = useHarborComposer({ route: initialRoute, t, inline: true });
    const { raw, loadError, isLoading, sessionStatus } = composer;
    const images = useHarborComposerImages({
        composerSettings: composer.composerSettings, isEdit: false, raw, t,
    });
    const { handleAddImages } = images;
    const hasContent = Boolean(raw.trim() || images.images.length);
    const hadContent = useRef(false);
    useEffect(() => {
        // 有草稿時，即使鍵盤收起，長文的閱讀工具列也不應蓋住回覆。
        if (hasContent || hadContent.current) {
            onEditing(hasContent || Boolean(inputRef.current?.isFocused()));
        }
        hadContent.current = hasContent;
    }, [hasContent, onEditing]);
    const initialPosts = useRef(posts).current;
    const restoreReplyTarget = useCallback(data => {
        const number = Number(data.reply_to_post_number ?? data.appContext?.replyToPostNumber);
        if (initial.target || !(number > 0)) {
            return;
        }
        const post = initialPosts.find(item => Number(item.post_number) === number);
        const restored = post
            ? bubbleReplyParams(post)
            : { postNumber: number, username: '' };
        setTarget(restored);
    }, [initial, initialPosts]);
    const route = useMemo(() => ({
        params: {
            ...initial.params,
            replyToPostNumber: target?.postNumber,
            replyToUsername: target?.username,
        },
    }), [initial, target]);
    const draft = useHarborDraft({
        ...composer,
        navigation,
        route: initialRoute,
        initialReplyDraft: initial.draft,
        inlineReplyParams: route.params,
        restoreReplyTarget,
        images: images.images,
        restoreDraftImages: images.restoreDraftImages,
        isComposerLoading: isLoading,
        isEditingBlocked: Boolean(loadError),
        tags: composer.allTags,
        t,
    });
    const { isDraftLoading } = draft;
    const submit = useHarborComposerSubmit({
        ...composer,
        ...images,
        route,
        onPublished: draft.clearDraftAfterPublish,
        onSuccess: onFinish,
        onPending: () => onFinish(),
        onLogin: composer.login,
        t,
    });
    const ready = sessionStatus === 'signedIn' && !isLoading && !isDraftLoading && !loadError;
    const busy = submit.isSubmitDisabled;
    const focus = useCallback(() => {
        onEditing(true);
        requestAnimationFrame(() => inputRef.current?.focus());
    }, [onEditing]);
    const openLogged = useRef(false);
    const logOpen = useCallback(() => {
        if (openLogged.current) {
            return;
        }
        openLogged.current = true;
        logToFirebase('harbor_composer_open', {
            mode: 'reply',
            source: initial.params.fromDraftBox ? 'draft_box' : 'composer_entry',
            context: getReplyContext(initial.params.arkEventId),
            is_first_discussion: initial.params.isFirstDiscussion ? 1 : 0,
        });
    }, [initial]);
    useEffect(() => {
        if (!ready || handledRequest.current === request) {
            return;
        }
        handledRequest.current = request;
        if (request.draft) {
            return;
        }
        logOpen();
        // 首次點圖片時先恢復草稿，按已有附件數量限制相簿可選張數。
        if (request.pickImages) {
            if (canReply) {
                handleAddImages();
            }
            return;
        }
        if (request !== initial) {
            setTarget(request.target);
        }
        focus();
    }, [ready, request, initial, focus, canReply, handleAddImages, logOpen]);
    useEffect(() => {
        onBusy(busy);
        return () => onBusy(false);
    }, [busy, onBusy]);

    if (loadError) {
        return (
            <ScalePressable
                accessibilityRole="button"
                disabled={composer.isRetryBlocked}
                onPress={() => {
                    trigger();
                    composer.loadComposerData({ forceRefresh: true });
                }}
                style={[styles.panel, { backgroundColor: theme.white }]}>
                <Text style={[styles.note, { color: theme.unread }]}>{loadError} · {t('重試')}</Text>
            </ScalePressable>
        );
    }
    if (!ready) {
        return <ReplyInputRow loading placeholder={placeholder} onJumpToComments={onJumpToComments} />;
    }
    const loadedTarget = target && !target.username
        ? posts.find(item => Number(item.post_number) === target.postNumber)
        : null;
    return (
        <HarborReplyFields
            canReply={canReply}
            composer={composer}
            imagesState={images}
            inputRef={inputRef}
            onClearTarget={() => {
                trigger();
                setTarget(null);
            }}
            onEditing={focused => {
                if (focused) {
                    logOpen();
                }
                onEditing(focused || hasContent);
            }}
            onJumpToComments={onJumpToComments}
            placeholder={placeholder}
            submit={submit}
            target={loadedTarget ? bubbleReplyParams(loadedTarget) : target}
        />
    );
};

const styles = StyleSheet.create({
    panel: {
        marginBottom: scale(5), borderRadius: scale(16), padding: scale(12),
    },
    note: { ...uiStyle.defaultText, fontSize: scale(11) },
});

export default HarborInlineReply;
