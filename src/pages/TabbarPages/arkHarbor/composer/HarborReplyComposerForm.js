import React, {useCallback, useRef} from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    View,
} from 'react-native';

import {KeyboardStickyView, useKeyboardState} from 'react-native-keyboard-controller';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborReplyFields from './HarborReplyFields';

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
    onClearTarget,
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
    const keyboardVisible = useKeyboardState(state => state.isVisible);
    const {handleAddImages} = imagesState;
    const postNumber = Number(route.params?.replyToPostNumber);
    const target = postNumber > 0 ? {
        postNumber,
        username: route.params?.replyToUsername,
        preview: route.params?.replyPreview,
    } : null;

    const addImages = useCallback(async () => {
        await handleAddImages();
        requestAnimationFrame(() => inputRef.current?.focus());
    }, [handleAddImages]);

    return (
        <View style={styles.page}>
            <Pressable
                accessibilityLabel={t('取消')}
                accessibilityRole="button"
                disabled={submit.isSubmitting}
                onPress={onClose}
                style={[
                    StyleSheet.absoluteFill,
                    styles.backdrop,
                    {backgroundColor: theme.trueBlack},
                ]}
            />
            <KeyboardStickyView style={styles.stickyView}>
                <View style={[
                    styles.replyBar,
                    {paddingBottom: keyboardVisible ? scale(6) : Math.max(insets.bottom, scale(9))},
                ]}>
                    {pendingPostCount > 0 ? (
                        <ScalePressable
                            accessibilityLabel={t('查看 {{count}} 項審核中的內容', {
                                count: pendingPostCount,
                            })}
                            accessibilityRole="button"
                            disabled={submit.isSubmitting}
                            onPress={onOpenPendingPosts}
                            style={[styles.pendingButton, {backgroundColor: theme.white}]}>
                            <PhosphorFeatureIcon
                                name="clock"
                                size={scale(16)}
                                color={theme.secondThemeColor}
                            />
                            <Text style={[styles.pendingButtonText, {color: theme.secondThemeColor}]}>
                                {t('{{count}} 項審核中', {count: pendingPostCount})}
                            </Text>
                        </ScalePressable>
                    ) : null}
                    <HarborReplyFields
                        autoFocus
                        canReply
                        composer={composer}
                        imagesState={imagesState}
                        inputRef={inputRef}
                        onAddImages={addImages}
                        onClearTarget={onClearTarget}
                        placeholder={route.params?.isFirstDiscussion
                            ? t('說點什麼，發起討論…')
                            : t('回覆主帖…')}
                        submit={submit}
                        target={target}
                    />
                </View>
            </KeyboardStickyView>
        </View>
    );
};


const styles = StyleSheet.create({
    backdrop: {
        opacity: 0.32,
    },
    replyBar: {
        paddingHorizontal: scale(10),
        paddingTop: verticalScale(6),
    },
    page: {
        flex: 1,
    },
    pendingButton: {
        alignItems: 'center',
        alignSelf: 'flex-start',
        borderRadius: scale(16),
        flexDirection: 'row',
        gap: scale(4),
        marginBottom: scale(6),
        minHeight: scale(32),
        paddingHorizontal: scale(8),
    },
    pendingButtonText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '700',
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
});

export default HarborReplyComposerForm;
