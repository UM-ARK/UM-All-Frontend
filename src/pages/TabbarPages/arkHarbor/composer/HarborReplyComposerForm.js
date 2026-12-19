import React, {useCallback, useRef, useState} from 'react';
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';

import {KeyboardStickyView} from 'react-native-keyboard-controller';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import TextInput from '../../../../components/AppTextInput';
import {useTheme} from '../../../../components/ThemeContext';
import {trigger} from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborComposerImageGrid from './HarborComposerImageGrid';
import {MAX_IMAGES_PER_POST} from './harborComposerImages';
import HarborReplyQuote, {HarborQuotePicker} from './HarborReplyQuote';

export const HarborReplyComposerState = ({
    actionLabel,
    description,
    icon,
    isLoading,
    onAction,
    onClose,
    title,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const insets = useSafeAreaInsets();

    return (
        <View style={styles.page}>
            {onClose ? (
                <Pressable
                    accessibilityLabel={t('取消')}
                    accessibilityRole="button"
                    onPress={onClose}
                    style={[
                        StyleSheet.absoluteFill,
                        styles.backdrop,
                        {backgroundColor: theme.trueBlack},
                    ]}
                />
            ) : (
                <View
                    pointerEvents="none"
                    style={[
                        StyleSheet.absoluteFill,
                        styles.backdrop,
                        {backgroundColor: theme.trueBlack},
                    ]}
                />
            )}
            <View
                style={[
                    styles.stateSheet,
                    {
                        backgroundColor: theme.white,
                        paddingBottom: Math.max(
                            insets.bottom,
                            verticalScale(16),
                        ),
                    },
                ]}>
                {isLoading ? (
                    <ActivityIndicator
                        size="small"
                        color={theme.themeColor}
                    />
                ) : (
                    <PhosphorFeatureIcon
                        name={icon}
                        size={scale(28)}
                        color={theme.themeColor}
                    />
                )}
                {title ? (
                    <Text
                        style={[
                            styles.stateTitle,
                            {color: theme.black.main},
                        ]}>
                        {title}
                    </Text>
                ) : null}
                <Text
                    style={[
                        styles.stateDescription,
                        {color: theme.black.third},
                    ]}>
                    {description}
                </Text>
                {onAction ? (
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={onAction}
                        style={[
                            styles.stateAction,
                            {
                                backgroundColor: theme.themeColor,
                            },
                        ]}>
                        <Text
                            style={[
                                styles.stateActionText,
                                {color: theme.trueWhite},
                            ]}>
                            {actionLabel}
                        </Text>
                    </ScalePressable>
                ) : null}
            </View>
        </View>
    );
};

const HarborReplyComposerForm = ({
    composer,
    imagesState,
    onClose,
    onOpenPendingPosts,
    pendingPostCount,
    route,
    submit,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const insets = useSafeAreaInsets();
    const inputRef = useRef(null);
    const {
        bubbleReply,
        maximumPostLength,
        raw,
        selectedQuote,
        setRaw,
        setSelectedQuote,
        visibleTextLength,
    } = composer;
    const {
        handleAddImages,
        handleMoveImage,
        handleRemoveImage,
        handleRetryImage,
        hasReachedImageLimit,
        images,
        isPreparingImages,
        isUploadingImages,
    } = imagesState;
    const {
        handleSubmit,
        isPostLengthValid,
        isSubmitDisabled,
        isSubmitting,
        submitError,
    } = submit;
    const [choosingQuote, setChoosingQuote] = useState(
        Boolean(bubbleReply?.selectQuote && !submitError),
    );
    const replyToUsername = String(
        route.params?.replyToUsername || '',
    ).trim();
    const replyTarget = replyToUsername
        ? `${t('回覆')} @${replyToUsername}`
        : route.params?.isFirstDiscussion
            ? t('說點什麼，發起討論…')
            : t('回覆這個話題');
    const sendDisabled = isSubmitDisabled || !isPostLengthValid;

    const addImages = useCallback(async () => {
        await handleAddImages();
        requestAnimationFrame(() => inputRef.current?.focus());
    }, [handleAddImages]);

    if (bubbleReply && choosingQuote) {
        return (
            <HarborQuotePicker
                text={bubbleReply.text}
                selectedQuote={selectedQuote}
                onClose={() => {
                    trigger();
                    setChoosingQuote(false);
                }}
                onSelect={sentence => {
                    setSelectedQuote(sentence);
                    setChoosingQuote(false);
                }}
            />
        );
    }

    return (
        <View style={styles.page}>
            <Pressable
                accessibilityLabel={t('取消')}
                accessibilityRole="button"
                onPress={onClose}
                style={[
                    StyleSheet.absoluteFill,
                    styles.backdrop,
                    {backgroundColor: theme.trueBlack},
                ]}
            />
            <KeyboardStickyView style={styles.stickyView}>
                <View
                    style={[
                        styles.sheet,
                        {
                            backgroundColor: theme.white,
                            paddingBottom: Math.max(
                                insets.bottom,
                                verticalScale(8),
                            ),
                        },
                    ]}>
                    {bubbleReply ? (
                        <HarborReplyQuote
                            target={bubbleReply}
                            selectedQuote={selectedQuote}
                            onOpen={() => {
                                trigger();
                                inputRef.current?.blur();
                                setChoosingQuote(true);
                            }}
                            onClear={() => {
                                trigger();
                                setSelectedQuote('');
                                inputRef.current?.focus();
                            }}
                        />
                    ) : null}
                    <TextInput
                        ref={inputRef}
                        accessibilityLabel={replyTarget}
                        autoCapitalize="sentences"
                        autoFocus
                        multiline
                        onChangeText={setRaw}
                        placeholder={bubbleReply ? t('說點什麼...') : replyTarget}
                        placeholderTextColor={theme.black.third}
                        scrollEnabled
                        style={[
                            styles.input,
                            {
                                backgroundColor: theme.bg_color,
                                color: theme.black.main,
                            },
                        ]}
                        textAlignVertical="top"
                        value={raw}
                    />

                    {images.length > 0 ? (
                        <ScrollView
                            contentContainerStyle={styles.imageGridContent}
                            nestedScrollEnabled
                            showsVerticalScrollIndicator={false}
                            style={styles.imageGrid}>
                            <HarborComposerImageGrid
                                handleMoveImage={handleMoveImage}
                                handleRemoveImage={handleRemoveImage}
                                handleRetryImage={handleRetryImage}
                                images={images}
                            />
                        </ScrollView>
                    ) : null}

                    {submitError ? (
                        <Text
                            style={[
                                styles.submitError,
                                {color: theme.unread},
                            ]}>
                            {submitError}
                        </Text>
                    ) : null}

                    <View style={styles.toolbar}>
                        <ScalePressable
                            accessibilityLabel={t('新增圖片')}
                            accessibilityRole="button"
                            accessibilityState={{
                                disabled:
                                    isPreparingImages ||
                                    isUploadingImages ||
                                    hasReachedImageLimit,
                            }}
                            disabled={
                                isPreparingImages ||
                                isUploadingImages ||
                                hasReachedImageLimit
                            }
                            onPress={addImages}
                            style={styles.imageButton}>
                            {isPreparingImages ? (
                                <ActivityIndicator
                                    size="small"
                                    color={theme.themeColor}
                                />
                            ) : (
                                <PhosphorFeatureIcon
                                    name="image"
                                    size={scale(22)}
                                    color={
                                        hasReachedImageLimit
                                            ? theme.disabled
                                            : theme.themeColor
                                    }
                                />
                            )}
                            {images.length > 0 ? (
                                <Text
                                    style={[
                                        styles.imageCount,
                                        {color: theme.themeColor},
                                    ]}>
                                    {`${images.length}/${MAX_IMAGES_PER_POST}`}
                                </Text>
                            ) : null}
                        </ScalePressable>
                        {pendingPostCount > 0 ? (
                            <Pressable
                                accessibilityLabel={t('查看 {{count}} 項審核中的內容', {
                                    count: pendingPostCount,
                                })}
                                accessibilityRole="button"
                                onPress={onOpenPendingPosts}
                                style={({pressed}) => [
                                    styles.pendingButton,
                                    {
                                        backgroundColor: pressed
                                            ? theme.tonal.secondary30
                                            : theme.tonal.secondary15,
                                    },
                                ]}>
                                <PhosphorFeatureIcon
                                    name="clock"
                                    size={scale(16)}
                                    color={theme.secondThemeColor}
                                />
                                <Text
                                    style={[
                                        styles.pendingButtonText,
                                        {color: theme.secondThemeColor},
                                    ]}>
                                    {t('{{count}} 項審核中', {
                                        count: pendingPostCount,
                                    })}
                                </Text>
                            </Pressable>
                        ) : null}
                        {maximumPostLength != null &&
                        visibleTextLength > maximumPostLength ? (
                            <Text
                                style={[
                                    styles.counter,
                                    {color: theme.unread},
                                ]}>
                                {`${visibleTextLength}/${maximumPostLength}`}
                            </Text>
                        ) : null}
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityState={{
                                disabled: isSubmitDisabled,
                            }}
                            disabled={isSubmitDisabled}
                            onPress={handleSubmit}
                            style={[
                                styles.sendButton,
                                {
                                    backgroundColor: sendDisabled
                                        ? theme.disabled
                                        : theme.themeColor,
                                },
                            ]}>
                            {isSubmitting ? (
                                <ActivityIndicator
                                    size="small"
                                    color={theme.trueWhite}
                                />
                            ) : (
                                <PhosphorFeatureIcon
                                    name="paper-plane-tilt"
                                    size={scale(14)}
                                    color={theme.trueWhite}
                                />
                            )}
                            <Text
                                style={[
                                    styles.sendText,
                                    {color: theme.trueWhite},
                                ]}>
                                {isUploadingImages
                                    ? t('正在上傳圖片…')
                                    : isSubmitting
                                        ? t('正在提交…')
                                        : t('發布')}
                            </Text>
                        </ScalePressable>
                    </View>
                </View>
            </KeyboardStickyView>
        </View>
    );
};

// 同心圓角：R_inner = R_outer − padding
const REPLY_SHEET_RADIUS = scale(24);
const REPLY_SHEET_PADDING = scale(10);
const REPLY_INPUT_RADIUS = REPLY_SHEET_RADIUS - REPLY_SHEET_PADDING;

const styles = StyleSheet.create({
    backdrop: {
        opacity: 0.32,
    },
    counter: {
        fontSize: scale(10),
        marginLeft: scale(8),
    },
    imageButton: {
        alignItems: 'center',
        borderRadius: scale(10),
        flexDirection: 'row',
        minHeight: scale(32),
        paddingHorizontal: scale(6),
    },
    imageCount: {
        fontSize: scale(10),
        fontWeight: '600',
        marginLeft: scale(4),
    },
    imageGrid: {
        marginTop: verticalScale(9),
        maxHeight: verticalScale(210),
    },
    imageGridContent: {
        paddingVertical: scale(1),
    },
    input: {
        borderRadius: REPLY_INPUT_RADIUS,
        fontSize: scale(15),
        lineHeight: scale(21),
        maxHeight: verticalScale(118),
        minHeight: verticalScale(64),
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(8),
    },
    page: {
        flex: 1,
    },
    pendingButton: {
        alignItems: 'center',
        borderRadius: scale(10),
        flexDirection: 'row',
        gap: scale(4),
        marginLeft: scale(4),
        minHeight: scale(32),
        paddingHorizontal: scale(8),
    },
    pendingButtonText: {
        fontSize: scale(10),
        fontWeight: '700',
    },
    sendButton: {
        alignItems: 'center',
        borderRadius: scale(14),
        flexDirection: 'row',
        gap: scale(4),
        justifyContent: 'center',
        marginLeft: 'auto',
        minHeight: scale(30),
        paddingHorizontal: scale(10),
    },
    sendText: {
        fontSize: scale(11),
        fontWeight: '700',
    },
    sheet: {
        borderTopLeftRadius: REPLY_SHEET_RADIUS,
        borderTopRightRadius: REPLY_SHEET_RADIUS,
        paddingBottom: verticalScale(8),
        paddingHorizontal: REPLY_SHEET_PADDING,
        paddingTop: REPLY_SHEET_PADDING,
    },
    stateAction: {
        alignItems: 'center',
        borderRadius: scale(18),
        marginTop: verticalScale(14),
        minHeight: scale(38),
        paddingHorizontal: scale(22),
        paddingVertical: verticalScale(9),
    },
    stateActionText: {
        fontSize: scale(13),
        fontWeight: '700',
    },
    stateDescription: {
        fontSize: scale(12),
        lineHeight: scale(18),
        marginTop: verticalScale(7),
        textAlign: 'center',
    },
    stateSheet: {
        alignItems: 'center',
        borderTopLeftRadius: scale(22),
        borderTopRightRadius: scale(22),
        bottom: 0,
        left: 0,
        paddingHorizontal: scale(28),
        paddingTop: verticalScale(22),
        position: 'absolute',
        right: 0,
    },
    stateTitle: {
        fontSize: scale(16),
        fontWeight: '700',
        marginTop: verticalScale(9),
        textAlign: 'center',
    },
    stickyView: {
        bottom: 0,
        left: 0,
        position: 'absolute',
        right: 0,
    },
    submitError: {
        fontSize: scale(10),
        lineHeight: scale(14),
        marginTop: verticalScale(7),
        textAlign: 'center',
    },
    toolbar: {
        alignItems: 'center',
        flexDirection: 'row',
        marginTop: verticalScale(4),
        minHeight: scale(32),
    },
});

export default HarborReplyComposerForm;
