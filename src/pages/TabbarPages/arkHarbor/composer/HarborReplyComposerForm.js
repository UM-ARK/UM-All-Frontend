import React, {useCallback, useRef} from 'react';
import {
    Pressable,
    ScrollView,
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
import {HarborFullState} from '../components/HarborListStates';
import HarborReplyFields from './HarborReplyFields';

export const HarborReplyComposerState = ({onClose, ...state}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const insets = useSafeAreaInsets();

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
            <ScrollView
                style={[
                    styles.stateSheet,
                    {bottom: Math.max(insets.bottom, verticalScale(16))},
                ]}
                contentInsetAdjustmentBehavior="never">
                <HarborFullState bubble compact {...state} />
            </ScrollView>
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
    stateSheet: {
        left: 0,
        maxHeight: '80%',
        position: 'absolute',
        right: 0,
    },
    stickyView: {
        bottom: 0,
        left: 0,
        position: 'absolute',
        right: 0,
    },
});

export default HarborReplyComposerForm;
