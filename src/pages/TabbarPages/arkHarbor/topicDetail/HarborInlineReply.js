import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, ScrollView, StyleSheet, View } from 'react-native';

import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import TextInput from '../../../../components/AppTextInput';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { trigger } from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborComposerImageGrid from '../composer/HarborComposerImageGrid';
import HarborReplyQuote, { HarborQuotePicker } from '../composer/HarborReplyQuote';
import { useHarborComposer } from '../composer/useHarborComposer';
import { useHarborComposerImages } from '../composer/useHarborComposerImages';
import { useHarborComposerSubmit } from '../composer/useHarborComposerSubmit';
import { useHarborDraft } from '../composer/useHarborDraft';
import { bubbleReplyParams } from './harborBubbleLayout';
import HarborBubbleGlass from './HarborBubbleGlass';

export const ReplyInputRow = ({
    canReply, placeholder, onActivate, onJumpToComments, inputRef, raw, setRaw,
    onAddImages, imageLimitReached, onSubmit, busy, disabled, loading, onFocusChange,
}) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const sendDisabled = !canReply || disabled || !onSubmit;
    const imageDisabled = !canReply || busy || loading || imageLimitReached;
    return (
        <View pointerEvents="box-none" style={styles.row}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={t('新增圖片')}
                disabled={imageDisabled}
                onPress={() => onAddImages ? onAddImages() : onActivate(true)}
                style={styles.circle}>
                <HarborBubbleGlass />
                <PhosphorFeatureIcon
                    name="image"
                    size={scale(21)}
                    weight="regular"
                    color={imageDisabled ? theme.black.third : theme.black.main}
                />
            </ScalePressable>
            <View style={styles.field}>
                <HarborBubbleGlass />
                {inputRef ? (
                    <TextInput
                        ref={inputRef}
                        accessibilityLabel={placeholder}
                        multiline
                        scrollEnabled
                        editable={canReply && !busy}
                        value={raw}
                        onChangeText={setRaw}
                        onFocus={() => onFocusChange(true)}
                        onBlur={() => onFocusChange(false)}
                        placeholder={placeholder}
                        placeholderTextColor={theme.black.third}
                        style={[styles.text, { color: theme.black.main }]}
                    />
                ) : (
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={placeholder}
                        disabled={!canReply || loading}
                        onPress={() => onActivate(false)}
                        style={styles.start}>
                        {loading ? <ActivityIndicator color={theme.themeColor} /> : (
                            <Text numberOfLines={1} style={[styles.placeholder, { color: theme.black.third }]}>
                                {placeholder}
                            </Text>
                        )}
                    </ScalePressable>
                )}
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('看回覆')}
                    onPress={() => {
                        trigger();
                        Keyboard.dismiss();
                        onJumpToComments();
                    }}
                    style={styles.circle}>
                    <PhosphorFeatureIcon
                        name="message-circle"
                        size={scale(19)}
                        weight="regular"
                        color={theme.black.third}
                    />
                </ScalePressable>
            </View>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={t('傳送')}
                accessibilityState={{ disabled: sendDisabled }}
                disabled={sendDisabled}
                onPress={onSubmit}
                style={styles.circle}>
                <HarborBubbleGlass tintColor={sendDisabled ? undefined : theme.themeColor} />
                {busy ? (
                    <ActivityIndicator size="small" color={theme.themeColor} />
                ) : (
                    <PhosphorFeatureIcon
                        name="paper-plane-tilt"
                        size={scale(20)}
                        weight="regular"
                        color={sendDisabled ? theme.black.third : theme.trueWhite}
                    />
                )}
            </ScalePressable>
        </View>
    );
};

const HarborInlineReply = ({
    request, navigation, posts, onFinish, onJumpToComments, placeholder,
    canReply, onEditing, onBusy,
}) => {
    const { t } = useTranslation('harbor');
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const inputRef = useRef(null);
    const handledRequest = useRef(null);
    const [choosing, setChoosing] = useState(false);
    const [target, setTarget] = useState(request.target);
    const [focused, setFocused] = useState(false);
    const initial = useRef(request).current;
    const initialRoute = useMemo(() => ({ params: initial.params }), [initial]);
    const composer = useHarborComposer({ route: initialRoute, t });
    const { raw, setRaw, loadError, isLoading, sessionStatus } = composer;
    const images = useHarborComposerImages({
        composerSettings: composer.composerSettings, isEdit: false, raw, t,
    });
    const { handleAddImages } = images;
    const initialPosts = useRef(posts).current;
    const restoreReplyTarget = useCallback(data => {
        if (initial.target) {
            return initial.target;
        }
        const number = Number(data.reply_to_post_number);
        if (!(number > 0)) {
            return null;
        }
        const post = initialPosts.find(item => Number(item.post_number) === number);
        const restored = post
            ? bubbleReplyParams(post)
            : { postNumber: number, username: '#' + number, text: '' };
        setTarget(restored);
        return restored;
    }, [initial, initialPosts]);
    const route = useMemo(() => ({
        params: {
            ...initial.params,
            replyToPostNumber: target?.postNumber,
            replyToUsername: target?.username,
            bubbleReply: target,
        },
    }), [initial, target]);
    const draft = useHarborDraft({
        ...composer,
        navigation,
        route: initialRoute,
        inlineReplyParams: route.params,
        restoreReplyTarget,
        images: images.images,
        restoreDraftImages: images.restoreDraftImages,
        isComposerLoading: isLoading,
        isEditingBlocked: Boolean(loadError),
        tags: composer.allTags,
        t,
    });
    const { isDraftLoading, selectedQuote, setSelectedQuote } = draft;
    const submit = useHarborComposerSubmit({
        ...composer,
        ...images,
        route,
        selectedQuote,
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
    useEffect(() => {
        logToFirebase('harbor_composer_open', {
            mode: 'reply',
            source: 'composer_entry',
            context: 'topic_reply',
            is_first_discussion: 0,
        });
    }, []);
    useEffect(() => {
        if (!ready || handledRequest.current === request) {
            return;
        }
        handledRequest.current = request;
        // 首次點圖片時先恢復草稿，按已有附件數量限制相簿可選張數。
        if (request.pickImages) {
            if (canReply) {
                handleAddImages();
            }
            return;
        }
        if (request !== initial) {
            setSelectedQuote('');
            setTarget(request.target);
        }
        const pick = Boolean(request.target?.selectQuote && request.target.text);
        setChoosing(pick);
        if (pick) {
            Keyboard.dismiss();
        } else {
            focus();
        }
    }, [ready, request, initial, setSelectedQuote, focus, canReply, handleAddImages]);
    useEffect(() => {
        onBusy(busy);
        return () => onBusy(false);
    }, [busy, onBusy]);

    const closePicker = () => {
        setChoosing(false);
        focus();
    };
    const hasContent = Boolean(raw.trim() || images.images.length);
    const length = raw.trim().length;
    const tooShort = length < composer.minimumPostLength && images.images.length === 0;
    const showLimit = focused && hasContent &&
        (tooShort || (composer.maximumPostLength && length + submit.quoteLength >= composer.maximumPostLength * 0.9));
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
    return (
        <View pointerEvents="box-none">
            {choosing && target?.text ? (
                <Modal
                    transparent
                    visible
                    animationType={reducedMotion ? 'none' : 'fade'}
                    onRequestClose={closePicker}>
                    <HarborQuotePicker
                        text={target.text}
                        selectedQuote={selectedQuote}
                        onClose={closePicker}
                        onSelect={value => {
                            setSelectedQuote(value);
                            closePicker();
                        }}
                    />
                </Modal>
            ) : null}
            {target ? (
                <View style={[styles.quote, { backgroundColor: theme.white }]}>
                    <View style={styles.quoteBody}>
                    {target.text ? (
                        <HarborReplyQuote
                            target={target}
                            selectedQuote={selectedQuote}
                            onOpen={() => {
                                trigger();
                                Keyboard.dismiss();
                                setChoosing(true);
                            }}
                            onClear={() => {
                                trigger();
                                if (!selectedQuote) {
                                    setTarget(null);
                                }
                                setSelectedQuote('');
                                focus();
                            }}
                        />
                    ) : (
                        <Text style={[styles.note, { color: theme.black.third }]}>
                            {t('回覆')} {target.username}
                        </Text>
                    )}
                    </View>
                    {!selectedQuote ? (
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('取消回覆')}
                        disabled={busy}
                        onPress={() => {
                            trigger();
                            setSelectedQuote('');
                            setTarget(null);
                        }}
                        style={styles.circle}>
                        <PhosphorFeatureIcon name="x" size={scale(16)} color={theme.black.third} weight="regular" />
                    </ScalePressable>
                    ) : null}
                </View>
            ) : null}
            {images.images.length > 0 ? (
                <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    style={[styles.images, { backgroundColor: theme.white }]}>
                    <HarborComposerImageGrid
                        images={images.images}
                        isSubmitting={busy}
                        handleMoveImage={images.handleMoveImage}
                        handleRemoveImage={images.handleRemoveImage}
                        handleRetryImage={images.handleRetryImage}
                    />
                </ScrollView>
            ) : null}
            {showLimit ? (
                <View style={styles.panel}>
                    <HarborBubbleGlass />
                    <Text style={[styles.note, { color: theme.black.third }]}>
                        {tooShort
                            ? t('回覆至少需要 {{count}} 個字。', { count: composer.minimumPostLength })
                            : (length + submit.quoteLength) + ' / ' + composer.maximumPostLength}
                    </Text>
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={() => {
                            trigger();
                            Keyboard.dismiss();
                            onEditing(false);
                        }}
                        style={styles.circle}>
                        <PhosphorFeatureIcon name="caret-down" size={scale(16)} color={theme.black.third} weight="regular" />
                    </ScalePressable>
                </View>
            ) : null}
            <ReplyInputRow
                canReply={canReply}
                placeholder={target ? t('說點什麼...') : placeholder}
                onJumpToComments={onJumpToComments}
                inputRef={inputRef}
                raw={raw}
                setRaw={setRaw}
                onAddImages={handleAddImages}
                imageLimitReached={images.hasReachedImageLimit}
                onSubmit={submit.handleSubmit}
                busy={busy}
                disabled={busy || !hasContent || !submit.isPostLengthValid}
                onFocusChange={value => {
                    setFocused(value);
                    onEditing(value);
                }}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'flex-end', gap: scale(8) },
    circle: {
        width: scale(37), height: scale(37), borderRadius: scale(19),
        alignItems: 'center', justifyContent: 'center',
    },
    field: {
        flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-end',
        borderRadius: scale(20), paddingLeft: scale(13), minHeight: scale(37),
    },
    start: { flex: 1, minWidth: 0, minHeight: scale(37), justifyContent: 'center' },
    text: {
        ...uiStyle.defaultText,
        flex: 1, minWidth: 0, fontSize: scale(14), lineHeight: scale(19),
        paddingHorizontal: 0, paddingVertical: scale(9), minHeight: scale(37),
        maxHeight: verticalScale(90),
    },
    placeholder: { ...uiStyle.defaultText, fontSize: scale(14) },
    panel: {
        flexDirection: 'row', alignItems: 'center', marginBottom: scale(5),
        borderRadius: scale(16), paddingLeft: scale(12), paddingRight: scale(3),
    },
    quote: { flexDirection: 'row', alignItems: 'center', marginBottom: scale(5), borderRadius: scale(15) },
    quoteBody: { flex: 1, minWidth: 0, paddingTop: scale(6), paddingLeft: scale(7) },
    images: { maxHeight: verticalScale(126), borderRadius: scale(14), marginBottom: scale(5) },
    note: { ...uiStyle.defaultText, flex: 1, fontSize: scale(11) },
});

export default HarborInlineReply;
