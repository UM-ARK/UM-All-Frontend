import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
    ActivityIndicator,
    Platform,
    Share,
    StyleSheet,
    View,
} from 'react-native';

import * as Clipboard from 'expo-clipboard';
import {FlashList} from '@shopify/flash-list';
import {Image} from 'expo-image';
import Ionicons from '@react-native-vector-icons/ionicons';
import ActionSheet from './ControlledActionSheet';
import Toast from 'react-native-simple-toast';
import {useTranslation} from 'react-i18next';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {useHarborSession} from '../contexts/HarborSessionContext';
import {
    getHarborAppShareMessage,
    getRecentAppShareChannels,
    getSystemAppSharePayload,
} from '../utils/appShare';
import {sendHarborChatMessage} from '../utils/harbor/harborApi';
import {
    getHarborChannelErrorNotice,
    getHarborChatAccessReason,
    getHarborChatFailureReason,
    getHarborChatNotice,
} from '../utils/harbor/harborChat';
import {logToFirebase} from '../utils/firebaseAnalytics';
import {trigger} from '../utils/trigger';
import Text from './AppText';
import AnimatedActionIcon from './AnimatedActionIcon';
import ScalePressable from './ScalePressable';
import {uiStyle, useTheme} from './ThemeContext';

const getShareEventParams = sharePayload => {
    const contentType =
        sharePayload?.contentType ||
        (sharePayload?.teamInviteSource ? 'team_schedule_invite' : 'other');
    return {
        content_type: contentType,
        source:
            sharePayload?.teamInviteSource ||
            sharePayload?.source ||
            contentType ||
            'other',
    };
};

const AppShareAvatar = ({channel, selected, onPress}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('common');
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFailed(false);
    }, [channel.avatarUrl]);

    return (
        <ScalePressable
            accessibilityLabel={channel.title}
            accessibilityRole="button"
            accessibilityState={{selected}}
            onPress={() => {
                trigger();
                onPress(channel);
            }}
            style={styles.chatItem}>
            <View
                style={[
                    styles.avatarRing,
                    {
                        borderColor: selected
                            ? theme.themeColor
                            : theme.themeColorUltraLight,
                    },
                ]}>
                {channel.avatarUrl && !failed ? (
                    <Image
                        contentFit="cover"
                        onError={() => setFailed(true)}
                        placeholder={theme.imagePlaceholder}
                        source={{uri: channel.avatarUrl}}
                        style={styles.avatar}
                    />
                ) : (
                    <View
                        style={[
                            styles.avatar,
                            styles.avatarFallback,
                            {backgroundColor: theme.tonal.primary15},
                        ]}>
                        <Ionicons
                            color={theme.themeColor}
                            name="person"
                            size={scale(24)}
                        />
                    </View>
                )}
                {selected ? (
                    <View
                        style={[
                            styles.selectedBadge,
                            {backgroundColor: theme.themeColor},
                        ]}>
                        <Ionicons
                            color={theme.trueWhite}
                            name="checkmark"
                            size={scale(12)}
                        />
                    </View>
                ) : null}
            </View>
            <Text
                numberOfLines={1}
                style={[styles.chatName, {color: theme.black.second}]}>
                {channel.title || t('聊天')}
            </Text>
        </ScalePressable>
    );
};

const AppShareSheet = ({visible, payload, onClose}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('common');
    const insets = useSafeAreaInsets();
    const sheetRef = useRef(null);
    const pendingCloseActionRef = useRef(null);
    const shareSheetOpenPayloadRef = useRef(null);
    const {status, user, chatChannels, refreshChatChannels} = useHarborSession();
    const accessReason = getHarborChatAccessReason(user);
    const [selectedChannelId, setSelectedChannelId] = useState(null);
    const [isLoadingChats, setIsLoadingChats] = useState(false);
    const [chatLoadError, setChatLoadError] = useState('');
    const [isSending, setIsSending] = useState(false);

    const recentChannels = useMemo(
        () => getRecentAppShareChannels(chatChannels),
        [chatChannels],
    );
    const selectedChannel = useMemo(
        () => recentChannels.find(channel => channel.id === selectedChannelId),
        [recentChannels, selectedChannelId],
    );
    // 只用來判斷「開啟時是否已有最近聊天」，避免頻道列表更新時重跑整個開啟流程
    const recentChannelsLengthRef = useRef(recentChannels.length);
    recentChannelsLengthRef.current = recentChannels.length;

    useEffect(() => {
        if (!visible) {
            return;
        }
        setSelectedChannelId(null);
        setChatLoadError('');
        setIsSending(false);
        if (status !== 'signedIn' || accessReason) {
            return;
        }
        setIsLoadingChats(recentChannelsLengthRef.current === 0);
        refreshChatChannels({force: false})
            .catch(error => setChatLoadError(
                getHarborChatNotice(t, getHarborChatFailureReason(error), error) ||
                    t('無法載入最近聊天'),
            ))
            .finally(() => setIsLoadingChats(false));
    }, [accessReason, refreshChatChannels, status, t, visible]);

    useEffect(() => {
        if (!visible) {
            shareSheetOpenPayloadRef.current = null;
            return;
        }
        if (shareSheetOpenPayloadRef.current === payload) {
            return;
        }
        shareSheetOpenPayloadRef.current = payload;
        logToFirebase('share_sheet_open', {
            content_type: payload?.contentType || 'other',
            source:
                payload?.teamInviteSource ||
                payload?.source ||
                payload?.contentType ||
                'other',
        });
    }, [payload, visible]);

    const hideSheet = useCallback(afterClose => {
        pendingCloseActionRef.current =
            typeof afterClose === 'function' ? afterClose : null;
        sheetRef.current?.hide();
    }, []);

    const handleSystemShare = useCallback(() => {
        if (!payload) {
            return;
        }
        trigger();
        const sharePayload = payload;
        hideSheet(() => {
            Share.share(
                getSystemAppSharePayload(sharePayload, Platform.OS),
            ).then(result => {
                // Android 沒有可靠的 dismissedAction，取消也會回 sharedAction
                if (Platform.OS !== 'ios') {
                    logToFirebase('share', {
                        method: 'system',
                        ...getShareEventParams(sharePayload),
                        outcome: 'attempted',
                    });
                    return;
                }
                if (result?.action === Share.sharedAction) {
                    logToFirebase('share', {
                        method: 'system',
                        ...getShareEventParams(sharePayload),
                        outcome: 'success',
                    });
                } else if (result?.action === Share.dismissedAction) {
                    logToFirebase('share', {
                        method: 'system',
                        ...getShareEventParams(sharePayload),
                        outcome: 'cancel',
                    });
                }
            }).catch(() => {
                logToFirebase('share', {
                    method: 'system',
                    ...getShareEventParams(sharePayload),
                    outcome: 'failure',
                });
                Toast.show(t('分享失敗，請稍後再試'));
            });
            if (sharePayload.teamInviteSource) {
                logToFirebase('team_schedule_invite_system_share_open', {
                    source: sharePayload.teamInviteSource,
                });
            }
        });
    }, [hideSheet, payload, t]);

    const handleCopyLink = useCallback(async () => {
        if (!payload?.url) {
            return;
        }
        trigger();
        try {
            if (!await Clipboard.setStringAsync(payload.url)) {
                logToFirebase('share', {
                    method: 'copy_link',
                    ...getShareEventParams(payload),
                    outcome: 'failure',
                });
                Toast.show(t('分享失敗，請稍後再試'));
                return;
            }
            if (payload.teamInviteSource) {
                logToFirebase('team_schedule_invite_link_copy', {
                    source: payload.teamInviteSource,
                });
            }
            logToFirebase('share', {
                method: 'copy_link',
                ...getShareEventParams(payload),
                outcome: 'success',
            });
            Toast.show(t('已複製連結'));
            hideSheet();
        } catch {
            logToFirebase('share', {
                method: 'copy_link',
                ...getShareEventParams(payload),
                outcome: 'failure',
            });
            Toast.show(t('分享失敗，請稍後再試'));
        }
    }, [hideSheet, payload, t]);

    const handleSend = useCallback(async () => {
        const message = getHarborAppShareMessage(payload);
        if (!message || !selectedChannel || isSending) {
            return;
        }
        trigger();
        setIsSending(true);
        try {
            await sendHarborChatMessage(selectedChannel.id, message);
            logToFirebase('share', {
                method: 'harbor_chat',
                ...getShareEventParams(payload),
                outcome: 'success',
            });
            Toast.show(t('已傳送給 {{name}}', {name: selectedChannel.title}));
            hideSheet();
        } catch (error) {
            logToFirebase('share', {
                method: 'harbor_chat',
                ...getShareEventParams(payload),
                outcome: 'failure',
            });
            Toast.show(getHarborChannelErrorNotice(t, error) || t('傳送失敗，請稍後再試'));
        } finally {
            setIsSending(false);
        }
    }, [hideSheet, isSending, payload, selectedChannel, t]);

    return (
        <ActionSheet
            ref={sheetRef}
            visible={visible}
            gestureEnabled
            onClose={() => {
                onClose?.();
                const pendingAction = pendingCloseActionRef.current;
                pendingCloseActionRef.current = null;
                if (pendingAction) {
                    requestAnimationFrame(pendingAction);
                }
            }}
            containerStyle={{
                backgroundColor: theme.bg_color,
                borderTopLeftRadius: scale(18),
                borderTopRightRadius: scale(18),
            }}>
            <View
                style={[
                    styles.sheet,
                    {
                        paddingBottom:
                            verticalScale(14) +
                            Math.max(insets.bottom, verticalScale(8)),
                    },
                ]}>
                <View style={styles.header}>
                    <Text style={[styles.title, {color: theme.black.main}]}>
                        {t('分享至')}
                    </Text>
                    <ScalePressable
                        accessibilityLabel={t('關閉')}
                        accessibilityRole="button"
                        hitSlop={scale(8)}
                        onPress={() => {
                            trigger();
                            hideSheet();
                        }}
                        style={styles.closeButton}>
                        <Ionicons
                            color={theme.black.second}
                            name="close"
                            size={scale(22)}
                        />
                    </ScalePressable>
                </View>

                <Text style={[styles.sectionTitle, {color: theme.black.main}]}>
                    {t('最近聊天')}
                </Text>
                {status !== 'signedIn' ? (
                    <Text style={[styles.stateText, {color: theme.black.third}]}>
                        {t('登入 Harbor 後可直接分享給最近聊天')}
                    </Text>
                ) : accessReason ? (
                    <Text style={[styles.stateText, {color: theme.black.third}]}>
                        {getHarborChatNotice(t, accessReason)}
                    </Text>
                ) : isLoadingChats && recentChannels.length === 0 ? (
                    <View style={styles.loadingState}>
                        <ActivityIndicator color={theme.themeColor} size="small" />
                        <Text style={[styles.stateText, {color: theme.black.third}]}>
                            {t('正在載入最近聊天…')}
                        </Text>
                    </View>
                ) : recentChannels.length > 0 ? (
                    <FlashList
                        data={recentChannels}
                        horizontal
                        keyExtractor={channel => String(channel.id)}
                        renderItem={({item}) => (
                            <AppShareAvatar
                                channel={item}
                                onPress={channel => {
                                    setSelectedChannelId(current =>
                                        current === channel.id ? null : channel.id,
                                    );
                                }}
                                selected={item.id === selectedChannelId}
                            />
                        )}
                        showsHorizontalScrollIndicator={false}
                        style={styles.chatList}
                    />
                ) : (
                    <Text style={[styles.stateText, {color: theme.black.third}]}>
                        {chatLoadError || t('暫時沒有最近聊天')}
                    </Text>
                )}

                <View
                    style={[
                        styles.divider,
                        {backgroundColor: theme.themeColorUltraLight},
                    ]}
                />
                <View style={styles.actionRow}>
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={handleSystemShare}
                        style={styles.actionItem}>
                        <View
                            style={[
                                styles.actionIcon,
                                {backgroundColor: theme.tonal.primary15},
                            ]}>
                            <AnimatedActionIcon
                                color={theme.themeColor}
                                name="share"
                                size={scale(23)}
                            />
                        </View>
                        <Text style={[styles.actionText, {color: theme.black.second}]}>
                            {t('系統分享')}
                        </Text>
                    </ScalePressable>
                    {payload?.url ? (
                        <ScalePressable
                            accessibilityRole="button"
                            onPress={handleCopyLink}
                            style={styles.actionItem}>
                            <View
                                style={[
                                    styles.actionIcon,
                                    {backgroundColor: theme.tonal.primary15},
                                ]}>
                                <AnimatedActionIcon
                                    color={theme.themeColor}
                                    name="link"
                                    size={scale(23)}
                                />
                            </View>
                            <Text style={[styles.actionText, {color: theme.black.second}]}>
                                {t('複製連結')}
                            </Text>
                        </ScalePressable>
                    ) : null}
                </View>

                {selectedChannel ? (
                    <ScalePressable
                        accessibilityRole="button"
                        disabled={isSending}
                        onPress={handleSend}
                        style={[
                            styles.sendButton,
                            {
                                backgroundColor: theme.themeColor,
                            },
                            isSending && {opacity: 0.65},
                        ]}>
                        {isSending ? (
                            <ActivityIndicator color={theme.trueWhite} size="small" />
                        ) : (
                            <Text
                                numberOfLines={1}
                                style={[styles.sendText, {color: theme.trueWhite}]}>
                                {t('傳送給 {{name}}', {name: selectedChannel.title})}
                            </Text>
                        )}
                    </ScalePressable>
                ) : null}
            </View>
        </ActionSheet>
    );
};

const styles = StyleSheet.create({
    sheet: {paddingHorizontal: scale(18), paddingTop: verticalScale(8)},
    header: {alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between'},
    title: {...uiStyle.defaultText, fontSize: scale(19), fontWeight: '700'},
    closeButton: {alignItems: 'center', borderRadius: scale(18), height: scale(36), justifyContent: 'center', width: scale(36)},
    sectionTitle: {...uiStyle.defaultText, fontSize: scale(13), fontWeight: '700', marginTop: verticalScale(12)},
    chatList: {height: verticalScale(82), marginTop: verticalScale(10)},
    chatItem: {alignItems: 'center', marginRight: scale(12), width: scale(66)},
    avatarRing: {borderRadius: scale(29), borderWidth: scale(2), padding: scale(2)},
    avatar: {borderRadius: scale(25), height: scale(50), width: scale(50)},
    avatarFallback: {alignItems: 'center', justifyContent: 'center'},
    selectedBadge: {alignItems: 'center', borderRadius: scale(9), bottom: scale(-1), height: scale(18), justifyContent: 'center', position: 'absolute', right: scale(-1), width: scale(18)},
    chatName: {...uiStyle.defaultText, fontSize: scale(11), marginTop: verticalScale(5), textAlign: 'center', width: '100%'},
    loadingState: {alignItems: 'center', flexDirection: 'row', gap: scale(8)},
    stateText: {...uiStyle.defaultText, fontSize: scale(12), marginTop: verticalScale(12)},
    divider: {height: StyleSheet.hairlineWidth, marginTop: verticalScale(16)},
    actionRow: {flexDirection: 'row', gap: scale(18), marginTop: verticalScale(14)},
    actionItem: {alignItems: 'center', width: scale(68)},
    actionIcon: {alignItems: 'center', borderRadius: scale(25), height: scale(50), justifyContent: 'center', width: scale(50)},
    actionText: {...uiStyle.defaultText, fontSize: scale(11), marginTop: verticalScale(5), textAlign: 'center'},
    sendButton: {alignItems: 'center', borderRadius: scale(11), justifyContent: 'center', marginTop: verticalScale(16), minHeight: verticalScale(44), paddingHorizontal: scale(14)},
    sendText: {...uiStyle.defaultText, fontSize: scale(13), fontWeight: '700'},
});

export default AppShareSheet;
