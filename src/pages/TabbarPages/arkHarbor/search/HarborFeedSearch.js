import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, {
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale } from 'react-native-size-matters';
import { scheduleOnRN } from 'react-native-worklets';

import Text from '../../../../components/AppText';
import TextInput from '../../../../components/AppTextInput';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme } from '../../../../components/ThemeContext';
import searchFieldStyles, {
    SEARCH_FIELD_CLEAR_ICON_SIZE,
    SEARCH_FIELD_ICON_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
    SEARCH_FIELD_MIN_HEIGHT,
    TOP_SEGMENT_SEARCH_GAP,
} from '../../../../components/searchFieldStyles';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborHeaderAction, { HEADER_ACTION_SIZE } from '../components/HarborHeaderAction';
import HarborSearchPage from '../HarborSearchPage';
import useHarborSearchBar, { useSearchMargins } from './useHarborSearchBar';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const CLOSE_SPACE = HEADER_ACTION_SIZE + scale(6);
const FIELD_HEIGHT = SEARCH_FIELD_MIN_HEIGHT;
const ICON_LEFT = searchFieldStyles.field.paddingHorizontal;

function SearchPrompt({ placeholder, onLayout, style }) {
    const { theme } = useTheme();
    const color = theme.harborSearch.foreground;
    return (
        <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onLayout={onLayout}
            style={[styles.prompt, style]}>
            <PhosphorFeatureIcon name="search" weight="regular" size={SEARCH_FIELD_ICON_SIZE} color={color} />
            {placeholder ? (
                <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                    style={[searchFieldStyles.typography, { color }]}>
                    {placeholder}
                </Text>
            ) : null}
        </Animated.View>
    );
}

// 搜尋入口一直佔用相同高度，開關搜尋時不改動 FlashList 的捲動位置。
export function HarborSearchEntry({ onPress, hidden }) {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const margins = useSearchMargins();
    const labelX = useRef(0);
    const placeholder = t('搜尋 Harbor');
    return (
        <View style={[margins, styles.entry, hidden && styles.hidden]}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={placeholder}
                onPress={() => onPress(labelX.current)}
                style={[styles.pill, styles.center, { backgroundColor: theme.harborSearch.background }]}>
                <SearchPrompt
                    placeholder={placeholder}
                    onLayout={event => { labelX.current = event.nativeEvent.layout.x; }}
                />
            </ScalePressable>
        </View>
    );
}

export default function HarborFeedSearch({ navigation, origin, toolbarHeight, onClose, onTopicPress, style }) {
    const { theme } = useTheme();
    const { t } = useTranslation(['harbor', 'common']);
    const isFocused = useIsFocused();
    const reducedMotion = useAppReducedMotion();
    const margins = useSearchMargins();
    const insets = useSafeAreaInsets();
    const top = (toolbarHeight + insets.top - FIELD_HEIGHT) / 2;
    const progress = useSharedValue(reducedMotion ? 1 : 0);
    const closing = useRef(false);
    const dismiss = useCallback(() => {
        if (closing.current) {
            return;
        }
        closing.current = true;
        if (reducedMotion) {
            onClose();
            return;
        }
        progress.set(withTiming(0, { duration: 180, easing: EASE_OUT }, finished => {
            if (finished) {
                scheduleOnRN(onClose);
            }
        }));
    }, [onClose, progress, reducedMotion]);
    const searchBar = useHarborSearchBar({ navigation, native: false, onCancel: dismiss });
    const { close, fallbackProps, fallbackRef } = searchBar;
    const { value, placeholder, onChangeText, onFocus, onBlur, onSubmitEditing } = fallbackProps;

    useLayoutEffect(() => {
        if (!closing.current) {
            progress.set(reducedMotion ? 1 : withTiming(1, { duration: 220, easing: EASE_OUT }));
        }
    }, [progress, reducedMotion]);
    useEffect(() => {
        if (!isFocused) {
            return;
        }
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            close();
            return true;
        });
        return () => subscription.remove();
    }, [close, isFocused]);

    // 同一個進度控制搜尋框、提示字和結果，快速關閉時可由中途折返。
    const fade = useAnimatedStyle(() => ({ opacity: progress.get() }));
    const rowMotion = useAnimatedStyle(() => ({
        transform: [{ translateY: (origin.top - top) * (1 - progress.get()) }],
    }));
    const pillMotion = useAnimatedStyle(() => ({ right: CLOSE_SPACE * progress.get() }));
    const promptMotion = useAnimatedStyle(() => ({
        transform: [{ translateX: (origin.labelX - ICON_LEFT) * (1 - progress.get()) }],
    }));
    const inputMotion = useAnimatedStyle(() => ({
        opacity: Math.max(0, progress.get() * 4 - 3),
    }));
    const closeMotion = useAnimatedStyle(() => ({
        opacity: progress.get(),
        transform: [{ scale: 0.9 + progress.get() * 0.1 }],
    }));

    return (
        <View style={[StyleSheet.absoluteFill, styles.overlay, style]}>
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.harbor_bg_color }, fade]} />
            <Animated.View style={[styles.results, { marginTop: toolbarHeight }, fade]}>
                <HarborSearchPage navigation={navigation} searchBar={searchBar} onTopicPress={onTopicPress} />
            </Animated.View>
            <Animated.View style={[styles.row, margins, { top }, rowMotion]}>
                <Animated.View
                    style={[StyleSheet.absoluteFill, styles.pill, { backgroundColor: theme.harborSearch.background }, pillMotion]}
                />
                <SearchPrompt placeholder={value ? '' : placeholder} style={[styles.floatingPrompt, promptMotion]} />
                <Animated.View style={[searchFieldStyles.field, styles.inputRow, inputMotion]}>
                    <View style={styles.iconSpace} />
                    <TextInput
                        ref={fallbackRef}
                        autoFocus
                        value={value}
                        onChangeText={onChangeText}
                        onSubmitEditing={onSubmitEditing}
                        onFocus={onFocus}
                        onBlur={onBlur}
                        maxLength={100}
                        autoCapitalize="none"
                        autoCorrect={false}
                        accessibilityLabel={placeholder}
                        maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                        style={[searchFieldStyles.text, searchFieldStyles.input, { color: theme.black.main }]}
                        selectionColor={theme.themeColor}
                        returnKeyType="search"
                        clearButtonMode="never"
                    />
                    {value ? (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('清除搜尋', { ns: 'common' })}
                            onPress={() => onChangeText('')}
                            style={searchFieldStyles.clearButton}>
                            <PhosphorFeatureIcon
                                name="x-circle"
                                weight="fill"
                                size={SEARCH_FIELD_CLEAR_ICON_SIZE}
                                color={theme.black.third}
                            />
                        </ScalePressable>
                    ) : null}
                </Animated.View>
                <Animated.View style={[styles.close, closeMotion]}>
                    <HarborHeaderAction label={t('關閉')} icon="x" iconWeight="regular" onPress={close} />
                </Animated.View>
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    entry: {
        marginBottom: TOP_SEGMENT_SEARCH_GAP,
    },
    hidden: {
        opacity: 0,
    },
    pill: {
        height: FIELD_HEIGHT,
        borderRadius: FIELD_HEIGHT / 2,
    },
    center: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    prompt: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: searchFieldStyles.field.gap,
    },
    overlay: {
        zIndex: 11,
    },
    results: {
        flex: 1,
    },
    row: {
        position: 'absolute',
        left: 0,
        right: 0,
        height: FIELD_HEIGHT,
        justifyContent: 'center',
    },
    floatingPrompt: {
        position: 'absolute',
        left: ICON_LEFT,
    },
    inputRow: {
        marginRight: CLOSE_SPACE,
    },
    iconSpace: {
        width: SEARCH_FIELD_ICON_SIZE,
    },
    close: {
        position: 'absolute',
        right: 0,
    },
});
