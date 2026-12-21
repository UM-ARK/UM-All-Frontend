import React, { useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, View } from 'react-native';

import { useTranslation } from 'react-i18next';
import { useSharedValue } from 'react-native-reanimated';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import TextInput from '../../../../components/AppTextInput';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborBubbleGlass from '../topicDetail/HarborBubbleGlass';
import HarborComposerImageGrid from './HarborComposerImageGrid';
import HarborReplyTarget from './HarborReplyTarget';

export const ReplyInputRow = ({
    canReply, placeholder, onActivate, onJumpToComments, inputRef, raw, setRaw,
    autoFocus, onAddImages, imageLimitReached, onSubmit, busy, disabled, loading, onFocusChange,
    target, onClearTarget, onTyping,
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
                {target ? (
                    <HarborReplyTarget
                        username={target.username}
                        postNumber={target.postNumber}
                        preview={target.preview}
                        disabled={busy}
                        onClear={onClearTarget}
                    />
                ) : null}
                <View style={styles.inputRow}>
                    {inputRef ? (
                        <TextInput
                            ref={inputRef}
                            accessibilityLabel={placeholder}
                            autoFocus={autoFocus}
                            multiline
                            scrollEnabled
                            editable={canReply && !busy}
                            value={raw}
                            onChange={onTyping}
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
                    {onJumpToComments ? (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('看回覆')}
                            onPress={() => {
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
                    ) : null}
                </View>
            </View>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={t('傳送')}
                accessibilityState={{ busy: Boolean(busy), disabled: sendDisabled }}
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

const HarborReplyFields = ({
    autoFocus, canReply, composer, imagesState: images, inputRef, onAddImages,
    onClearTarget, onEditing, onJumpToComments, placeholder, submit, target,
}) => {
    const { t } = useTranslation('harbor');
    const { theme } = useTheme();
    const { raw, setRaw } = composer;
    const publishRestriction = canReply
        ? composer.publishRestriction
        : t('你目前沒有權限回覆這個話題。');
    const [focused, setFocused] = useState(false);
    const dragState = useSharedValue(null);
    const [draggedImage, setDraggedImage] = useState(null);
    const busy = submit.isSubmitDisabled;
    const hasContent = Boolean(raw.trim() || images.images.length);
    const length = raw.trim().length;
    const tooShort = length < composer.minimumPostLength && images.images.length === 0;
    const showLimit = focused && hasContent &&
        (tooShort || (composer.maximumPostLength && length >= composer.maximumPostLength * 0.9));
    return (
        <View pointerEvents="box-none">
            {images.images.length > 0 ? (
                <HarborComposerImageGrid
                    compact
                    dragState={dragState}
                    images={images.images}
                    isDraggingImage={draggedImage != null}
                    isSubmitting={busy}
                    handleMoveImage={images.handleMoveImage}
                    handleRemoveImage={images.handleRemoveImage}
                    handleRetryImage={images.handleRetryImage}
                    onDraggedImageChange={setDraggedImage}
                />
            ) : null}
            {publishRestriction || showLimit ? (
                <View style={styles.panel}>
                    <HarborBubbleGlass />
                    <Text style={[styles.note, { color: theme.black.third }]}>
                        {publishRestriction || (tooShort
                            ? t('回覆至少需要 {{count}} 個字。', { count: composer.minimumPostLength })
                            : length + ' / ' + composer.maximumPostLength)}
                    </Text>
                    {focused ? (
                        <ScalePressable
                            accessibilityRole="button"
                            onPress={() => {
                                Keyboard.dismiss();
                            }}
                            style={styles.circle}>
                            <PhosphorFeatureIcon name="caret-down" size={scale(16)} color={theme.black.third} weight="regular" />
                        </ScalePressable>
                    ) : null}
                </View>
            ) : null}
            <ReplyInputRow
                autoFocus={autoFocus}
                canReply={canReply}
                target={target}
                onClearTarget={onClearTarget}
                placeholder={target ? t('說點什麼...') : placeholder}
                onJumpToComments={onJumpToComments}
                inputRef={inputRef}
                raw={raw}
                setRaw={setRaw}
                onTyping={composer.onTyping}
                onAddImages={onAddImages || images.handleAddImages}
                imageLimitReached={images.hasReachedImageLimit || draggedImage != null}
                onSubmit={submit.handleSubmit}
                busy={busy}
                disabled={busy || draggedImage != null || Boolean(publishRestriction) || !hasContent || !submit.isPostLengthValid}
                onFocusChange={value => {
                    setFocused(value);
                    onEditing?.(value);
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
        flex: 1, minWidth: 0, borderRadius: scale(20), paddingLeft: scale(13),
    },
    inputRow: {
        flexDirection: 'row', alignItems: 'flex-end', minHeight: scale(37),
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
        borderRadius: scale(16), paddingLeft: scale(12), paddingRight: scale(8), minHeight: scale(32),
    },
    note: { ...uiStyle.defaultText, flex: 1, fontSize: scale(11) },
});

export default HarborReplyFields;
