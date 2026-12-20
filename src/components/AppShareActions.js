import React, {memo, useMemo} from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';

import {PaperPlaneTilt} from 'phosphor-react-native/src/icons/PaperPlaneTilt';
import {useTranslation} from 'react-i18next';
import {scale} from 'react-native-size-matters';

import {getArkAppLinkCardContent} from '../pages/TabbarPages/arkHarbor/components/HarborChatContent';
import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import {parseArkAppLink} from '../utils/appLinks';
import AnimatedActionIcon from './AnimatedActionIcon';
import Text from './AppText';
import TextInput from './AppTextInput';
import ScalePressable from './ScalePressable';
import {uiStyle, useTheme} from './ThemeContext';

const SharePreview = memo(({payload}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const card = useMemo(() => {
        const link = parseArkAppLink(payload.url);
        return link && getArkAppLinkCardContent(link, t);
    }, [payload.url, t]);
    const tone = payload.contentType.startsWith('um_') ? theme.featureIconTones.orange : theme.featureIconTones.blue;
    return (
        <View style={[styles.preview, {backgroundColor: theme.white}]}>
            <View style={[styles.previewIcon, {backgroundColor: tone.background}]}>
                <PhosphorFeatureIcon name={card?.icon || 'link'} size={scale(22)} color={tone.foreground} />
            </View>
            <View style={styles.details}>
                <Text numberOfLines={1} style={[styles.caption, {color: tone.foreground}]}>
                    {card?.label || 'ARK ALL'}
                </Text>
                <Text numberOfLines={2} style={[styles.subject, {color: theme.black.main}]}>
                    {payload.title || card?.title || payload.message}
                </Text>
                {payload.summary ? (
                    <Text numberOfLines={2} style={[styles.caption, {color: theme.black.second}]}>
                        {payload.summary}
                    </Text>
                ) : null}
            </View>
        </View>
    );
});

const ActionRow = ({icon, title, detail, onPress, separated}) => {
    const {theme} = useTheme();
    return (
        <ScalePressable accessibilityRole="button" onPress={onPress} style={styles.row}>
            {icon === 'globe' ? (
                <PhosphorFeatureIcon name={icon} size={scale(22)} color={theme.themeColor} />
            ) : (
                <AnimatedActionIcon name={icon} size={scale(22)} color={theme.themeColor} />
            )}
            <View style={[styles.rowBody, separated && styles.separator, {borderColor: theme.featuresScreen.divider}]}>
                <Text style={[styles.label, {color: theme.black.main}]}>{title}</Text>
                {detail ? <Text style={[styles.caption, {color: theme.black.third}]}>{detail}</Text> : null}
            </View>
        </ScalePressable>
    );
};

const AppShareActions = ({payload, count, commentRef, sending, onCopy, onShare, onSend, showPreview}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('common');
    const original = payload.originalUrl;
    return (
        <View style={styles.actions}>
            {showPreview || count > 0 ? <SharePreview payload={payload} /> : null}
            {count > 0 ? (
                <View style={styles.compose}>
                    <TextInput
                        defaultValue={commentRef.current}
                        editable={!sending}
                        maxLength={500}
                        onChangeText={text => { commentRef.current = text; }}
                        placeholder={t('加入留言⋯')}
                        placeholderTextColor={theme.black.third}
                        returnKeyType="done"
                        selectionColor={theme.themeColor}
                        style={[styles.comment, {backgroundColor: theme.white, color: theme.black.main}]}
                    />
                    <ScalePressable
                        accessibilityLabel={t('傳送給 {{count}} 人', {count})}
                        accessibilityRole="button"
                        accessibilityState={{busy: sending, disabled: sending}}
                        disabled={sending}
                        onPress={onSend}
                        style={[styles.send, {backgroundColor: theme.themeColor}]}>
                        {sending ? <ActivityIndicator color={theme.trueWhite} /> : (
                            <PaperPlaneTilt size={scale(22)} weight="fill" color={theme.trueWhite} />
                        )}
                        <View style={[styles.badge, {backgroundColor: theme.themeColor, borderColor: theme.bg_color}]}>
                            <Text style={[styles.count, {color: theme.trueWhite}]}>{count}</Text>
                        </View>
                    </ScalePressable>
                </View>
            ) : (
                <View style={[styles.group, {backgroundColor: theme.white}]}>
                    {payload.url ? (
                        <ActionRow
                            icon="link"
                            title={original ? t('複製 ARK 連結') : t('複製連結')}
                            detail={original ? 'umall.one' : null}
                            onPress={() => onCopy(false)}
                        />
                    ) : null}
                    {original ? (
                        <ActionRow icon="globe" title={t('複製原文連結')} detail="um.edu.mo" onPress={() => onCopy(true)} separated />
                    ) : null}
                    <ActionRow icon="share" title={t('系統分享')} onPress={onShare} separated={Boolean(payload.url)} />
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    actions: {gap: scale(10), marginTop: scale(10)},
    group: {borderRadius: scale(17), overflow: 'hidden'},
    row: {alignItems: 'center', flexDirection: 'row', gap: scale(13), paddingLeft: scale(14)},
    rowBody: {alignItems: 'center', flex: 1, flexDirection: 'row', gap: scale(8), minHeight: scale(47), paddingRight: scale(14)},
    separator: {borderTopWidth: StyleSheet.hairlineWidth},
    label: {...uiStyle.defaultText, flex: 1, fontSize: scale(15)},
    caption: {...uiStyle.defaultText, fontSize: scale(12)},
    preview: {alignItems: 'center', borderRadius: scale(16), flexDirection: 'row', gap: scale(10), padding: scale(10)},
    previewIcon: {alignItems: 'center', borderRadius: scale(11), height: scale(38), justifyContent: 'center', width: scale(38)},
    details: {flex: 1, gap: scale(2)},
    subject: {...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600'},
    compose: {alignItems: 'center', flexDirection: 'row', gap: scale(10)},
    comment: {...uiStyle.defaultText, borderRadius: scale(22), flex: 1, fontSize: scale(15), minHeight: scale(44), paddingHorizontal: scale(15), paddingVertical: scale(9)},
    send: {alignItems: 'center', borderRadius: scale(22), height: scale(44), justifyContent: 'center', width: scale(44)},
    badge: {alignItems: 'center', borderRadius: scale(12), borderWidth: scale(2), minWidth: scale(22), paddingHorizontal: scale(4), position: 'absolute', right: scale(-4), top: scale(-6)},
    count: {...uiStyle.defaultText, fontSize: scale(11), fontWeight: '700', lineHeight: scale(18)},
});

export default memo(AppShareActions);
