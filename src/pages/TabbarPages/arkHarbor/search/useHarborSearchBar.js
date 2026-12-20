import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale } from 'react-native-size-matters';

import { nativeSearchBarOptions } from '../../../../components/nativeSearchBarOptions';
import { useTheme } from '../../../../components/ThemeContext';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import { harborTopicRowInsets } from '../components/HarborTopicCard';

export function useSearchMargins() {
    const insets = useSafeAreaInsets();
    const { isCompact, isExpanded } = useWindowSizeClass();
    const margin = isCompact ? harborTopicRowInsets.paddingHorizontal : scale(6);
    return {
        marginLeft: Math.max(insets.left, margin),
        marginRight: isExpanded ? margin : Math.max(insets.right, margin),
    };
}

// 只有獨立搜尋頁會使用 Native Stack 搜尋列，論壇首頁自行處理轉場。
export default function useHarborSearchBar({ navigation, native, onCancel, initialQuery = '' }) {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const nativeRef = useRef(null);
    const fallbackRef = useRef(null);
    const events = useRef(null);
    const text = useRef(initialQuery);
    const [fallbackText, setFallbackText] = useState(initialQuery);
    const placeholder = t('搜尋 Harbor');

    const change = useCallback(value => {
        text.current = value;
        if (!native) {
            setFallbackText(value);
        }
        events.current?.change(value);
    }, [native]);

    const setText = useCallback(value => {
        text.current = value;
        if (native) {
            nativeRef.current?.setText(value);
        } else {
            setFallbackText(value);
        }
    }, [native]);

    const focus = useCallback(() => events.current?.focus(), []);

    const cancel = useCallback(() => {
        text.current = '';
        setFallbackText('');
        onCancel?.();
    }, [onCancel]);

    const submit = useCallback(event => {
        events.current?.submit(event?.nativeEvent?.text ?? text.current);
    }, []);

    useLayoutEffect(() => {
        if (!native) {
            return;
        }
        navigation.setOptions({
            headerSearchBarOptions: nativeSearchBarOptions(theme, {
                ref: nativeRef,
                placeholder,
                placement: 'stacked',
                onFocus: focus,
                onBlur: () => events.current?.blur(),
                onChangeText: event => change(event.nativeEvent.text ?? ''),
                onCancelButtonPress: cancel,
                onSearchButtonPress: submit,
            }),
        });
        return () => {
            navigation.setOptions({ headerSearchBarOptions: undefined });
        };
    }, [cancel, change, focus, native, navigation, placeholder, submit, theme]);

    const dismiss = useCallback(() => {
        Keyboard.dismiss();
        nativeRef.current?.blur();
    }, []);
    const close = useCallback(() => {
        nativeRef.current?.cancelSearch();
        fallbackRef.current?.blur();
        cancel();
    }, [cancel]);

    return {
        events, text, nativeRef, fallbackRef, setText, dismiss, close,
        fallbackProps: {
            value: fallbackText,
            placeholder,
            onFocus: focus,
            onBlur: () => events.current?.blur(),
            onChangeText: change,
            onSubmitEditing: submit,
            onCancel: cancel,
        },
    };
}
