import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { useTranslation } from 'react-i18next';

import { nativeSearchBarOptions } from '../../../../components/nativeSearchBarOptions';
import { useTheme } from '../../../../components/ThemeContext';

// 論壇由左上角按鈕展開搜尋列，獨立搜尋頁則一直顯示。
export default function useHarborSearchBar({ navigation, native, inlineActive, onCancel, initialQuery = '' }) {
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
            // iPad 展開分欄時，沿用原生搜尋框內的關鍵字。
            setFallbackText(text.current);
            return;
        }
        if (inlineActive === false) {
            return;
        }
        // 原生搜尋列由 Native Stack 掛載，等控制器接上後才聚焦一次。
        let focusFrame = null;
        const attachSearchBar = handle => {
            nativeRef.current = handle;
            if (!handle || focusFrame !== null) {
                return;
            }
            focusFrame = requestAnimationFrame(() => {
                nativeRef.current?.setText(text.current);
                nativeRef.current?.focus();
            });
        };
        navigation.setOptions({
            headerSearchBarOptions: nativeSearchBarOptions(theme, {
                ref: inlineActive ? attachSearchBar : nativeRef,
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
            if (focusFrame !== null) {
                cancelAnimationFrame(focusFrame);
            }
            navigation.setOptions({ headerSearchBarOptions: undefined });
        };
    }, [cancel, change, focus, inlineActive, native, navigation, placeholder, submit, theme]);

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
