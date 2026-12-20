import React, { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import * as Clipboard from 'expo-clipboard';
import { Check } from 'phosphor-react-native/src/icons/Check';
import { Copy } from 'phosphor-react-native/src/icons/Copy';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-simple-toast';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { preloadCourseLinkIndex } from '../../../../utils/harbor/harborCourseMentions';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import useArkLinkPreview from './useArkLinkPreview';

export function LinkCopyButton({ url, chat = false, inline = false }) {
    const { theme } = useTheme();
    const { t } = useTranslation('common');
    const [copied, setCopied] = useState(false);
    const timer = useRef(null);
    const pending = useRef(null);

    useEffect(() => () => {
        pending.current = null;
        clearTimeout(timer.current);
    }, []);

    const copy = async event => {
        event?.stopPropagation?.();
        if (pending.current) {return;}
        const request = {};
        pending.current = request;
        clearTimeout(timer.current);
        try {
            const success = await Clipboard.setStringAsync(url);
            if (pending.current !== request) {return;}
            if (!success) {throw new Error('Clipboard unavailable');}
            Toast.show(t('已複製連結'));
            setCopied(true);
            timer.current = setTimeout(() => setCopied(false), 1800);
        } catch {
            if (pending.current !== request) {return;}
            setCopied(false);
            Toast.show(t('未能複製連結，請再試一次。'));
        } finally {
            pending.current = null;
        }
    };

    const label = copied ? t('已複製連結') : t('複製連結');
    if (inline) {
        // 行內連結位於原生 Text 中，保留文字流及原有的點按範圍。
        return (
            <Text
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={copy}
                style={[styles.inlineCopy, { color: copied ? theme.successForeground : theme.themeColor }]}>
                {copied ? ' ✓' : ' 〔' + t('harbor:複製') + '〕'}
            </Text>
        );
    }

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={label}
            hitSlop={scale(5)}
            onPress={copy}
            style={[styles.copy, {
                backgroundColor: copied ? theme.tonal.success15 : chat ? theme.white : theme.tonal.primary15,
            }]}>
            {copied ? (
                <Check size={scale(16)} color={theme.successForeground} weight="bold" />
            ) : (
                <Copy size={scale(16)} color={chat ? theme.harborChat.accent : theme.themeColor} weight="regular" />
            )}
        </ScalePressable>
    );
}

// 點擊區分開，複製不會先跳頁，讀屏亦可分別選取兩項操作。
const ArkLinkCard = memo(({ part, onPressLink, variant = 'post' }) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const card = useArkLinkPreview(part);
    const { url, type } = part.appLink;
    const chat = variant === 'chat';
    const compact = variant !== 'post';
    const tone = type.startsWith('um') ? theme.featureIconTones.orange : theme.featureIconTones.blue;
    const accent = chat ? theme.harborChat.accent : tone.foreground;

    useEffect(() => {
        if (type === 'course') {preloadCourseLinkIndex();}
    }, [type, url]);

    if (!card) {return null;}
    const description = card.summary || part.fallbackDescription || card.description;
    return (
        <View style={[
            styles.card,
            chat ? styles.chat : styles.post,
            variant === 'reply' && styles.reply,
            !compact && theme.viewShadow,
            { backgroundColor: chat ? theme.harborChat.surface : compact ? theme.tonal.primary08 : theme.white },
        ]}>
            <ScalePressable
                accessibilityRole="link"
                accessibilityHint={t('在 ARK ALL 內開啟')}
                accessibilityLabel={[card.label, card.title, description].filter(Boolean).join('，')}
                onPress={event => {
                    event?.stopPropagation?.();
                    onPressLink(url);
                }}
                style={styles.open}>
                <View style={[styles.icon, { backgroundColor: chat ? theme.white : tone.background }]}>
                    <PhosphorFeatureIcon name={card.icon} color={accent} size={scale(21)} weight="duotone" />
                </View>
                <View style={styles.content}>
                    <Text numberOfLines={1} style={[styles.label, { color: accent }]}>
                        {card.label}
                    </Text>
                    <Text numberOfLines={3} style={[styles.title, compact && styles.compactTitle, { color: theme.black.main }]}>
                        {card.title}
                    </Text>
                    <Text numberOfLines={2} style={[styles.description, compact && styles.compactDescription, { color: theme.black.third }]}>
                        {description}
                    </Text>
                </View>
            </ScalePressable>
            <LinkCopyButton key={url} url={url} chat={chat} />
        </View>
    );
});

const styles = StyleSheet.create({
    card: { alignItems: 'center', borderRadius: scale(12), flexDirection: 'row', maxWidth: '100%', paddingRight: scale(8) },
    post: { marginVertical: verticalScale(8) },
    chat: { borderRadius: scale(9), width: scale(228) },
    reply: { marginVertical: verticalScale(4), width: scale(240) },
    open: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: scale(8), padding: scale(9) },
    icon: { alignItems: 'center', borderRadius: scale(10), height: scale(34), justifyContent: 'center', width: scale(34) },
    content: { flex: 1, minWidth: 0 },
    label: { ...uiStyle.defaultText, fontSize: scale(10), fontWeight: '600' },
    title: { ...uiStyle.defaultText, fontSize: scale(14), fontWeight: '700', marginTop: scale(2) },
    compactTitle: { fontSize: scale(13) },
    description: { ...uiStyle.defaultText, fontSize: scale(12), marginTop: scale(3) },
    compactDescription: { fontSize: scale(11) },
    inlineCopy: { ...uiStyle.defaultText, fontSize: scale(11), fontWeight: '600' },
    copy: { alignItems: 'center', borderRadius: scale(10), height: scale(34), justifyContent: 'center', width: scale(34) },
});

export default ArkLinkCard;
