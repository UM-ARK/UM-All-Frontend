import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
    ActivityIndicator,
    Keyboard,
    Platform,
    Share,
    StyleSheet,
    View,
} from 'react-native';

import * as Clipboard from 'expo-clipboard';
import {FlashList} from '@shopify/flash-list';
import {ChatAvatar} from '../pages/TabbarPages/arkHarbor/components/HarborChatContent';
import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import ActionSheet, {ScrollView as SheetScrollView} from './ControlledActionSheet';
import Toast from 'react-native-simple-toast';
import {useTranslation} from 'react-i18next';
import {scale, verticalScale} from 'react-native-size-matters';
import {useAppReducedMotion} from '../contexts/ReducedMotionContext';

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
import AppShareActions from './AppShareActions';
import ScalePressable from './ScalePressable';
import {TOP_TAB_STRIP_MAX_WIDTH} from '../utils/windowSizeClass';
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

const COLUMNS = 4;
const ROW_HEIGHT = scale(91);
const channelKey = channel => String(channel.id);

const AppShareAvatar = React.memo(({channel, selected, onPress}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('common');
    return (
        <ScalePressable
            accessibilityLabel={channel.title || t('聊天')}
            accessibilityRole="button"
            accessibilityState={{selected}}
            onPress={() => onPress(channel.id)}
            style={styles.chatItem}>
            <View style={[styles.avatarRing, selected && {borderColor: theme.themeColor, borderWidth: scale(2)}]}>
                <ChatAvatar avatarUrl={channel.avatarUrl} size={scale(selected ? 50 : 58)} />
                {selected ? (
                    <View style={[styles.selectedBadge, {backgroundColor: theme.themeColor, borderColor: theme.bg_color}]}>
                        <PhosphorFeatureIcon weight="bold" color={theme.trueWhite} name="check" size={scale(13)} />
                    </View>
                ) : null}
            </View>
            <Text
                numberOfLines={1}
                style={[styles.chatName, {color: selected ? theme.themeColor : theme.black.main}]}>
                {channel.title || t('聊天')}
            </Text>
        </ScalePressable>
    );
});

const AppShareSheet = ({visible, payload, onClose}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('common');
    const reducedMotion = useAppReducedMotion();
    const sheetRef = useRef(null);
    const pendingCloseActionRef = useRef(null);
    const shareSheetOpenPayloadRef = useRef(null);
    const {status, user, chatChannels, refreshChatChannels, sessionGeneration} = useHarborSession();
    const sessionRef = useRef(sessionGeneration);
    sessionRef.current = sessionGeneration;
    const accessReason = getHarborChatAccessReason(user);
    const canSend = visible && Boolean(payload?.url) && status === 'signedIn' && !accessReason;
    const [selectedIds, setSelectedIds] = useState([]);
    const [expanded, setExpanded] = useState(false);
    const commentRef = useRef('');
    const sendingRef = useRef(false);
    const [isLoadingChats, setIsLoadingChats] = useState(true);
    const [chatLoadError, setChatLoadError] = useState('');
    const [isSending, setIsSending] = useState(false);

    const recentChannels = useMemo(
        () => canSend ? getRecentAppShareChannels(chatChannels, 20) : [],
        [canSend, chatChannels],
    );
    const selectedChannels = useMemo(
        () => recentChannels.filter(channel => selectedIds.includes(channel.id)),
        [recentChannels, selectedIds],
    );
    const toggleChannel = useCallback(id => {
        if (sendingRef.current) {
            return;
        }
        setSelectedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
    }, []);
    const renderChannel = useCallback(({item}) => (
        <AppShareAvatar channel={item} selected={selectedIds.includes(item.id)} onPress={toggleChannel} />
    ), [selectedIds, toggleChannel]);
    const rowCount = Math.ceil(recentChannels.length / COLUMNS);
    const count = selectedChannels.length;

    // 只用來判斷「開啟時是否已有最近聊天」，避免頻道列表更新時重跑整個開啟流程
    const recentChannelsLengthRef = useRef(recentChannels.length);
    recentChannelsLengthRef.current = recentChannels.length;

    useEffect(() => {
        if (!visible) {
            setIsLoadingChats(true);
            setChatLoadError('');
            return;
        }
        setSelectedIds([]);
        setExpanded(false);
        commentRef.current = '';
    }, [visible, payload, sessionGeneration]);

    useEffect(() => {
        if (!canSend) {
            return;
        }
        let active = true;
        setChatLoadError('');
        setIsLoadingChats(recentChannelsLengthRef.current === 0);
        refreshChatChannels({force: false})
            .catch(error => {
                if (active) {
                    setChatLoadError(getHarborChatNotice(t, getHarborChatFailureReason(error), error) ||
                        t('無法載入最近聊天'));
                }
            })
            .finally(() => {
                if (active) {
                    setIsLoadingChats(false);
                }
            });
        return () => { active = false; };
    }, [canSend, refreshChatChannels, sessionGeneration, t]);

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

    // 呈現分享的頁面被移除時，停止後續逐人傳送及等待中的系統分享。
    useEffect(() => () => {
        shareSheetOpenPayloadRef.current = null;
        pendingCloseActionRef.current = null;
    }, []);

    const hideSheet = useCallback(afterClose => {
        pendingCloseActionRef.current =
            typeof afterClose === 'function' ? afterClose : null;
        sheetRef.current?.hide();
    }, []);

    const handleSystemShare = useCallback(() => {
        if (!payload) {
            return;
        }
        const sharePayload = payload;
        hideSheet(() => {
            Share.share(
                getSystemAppSharePayload(sharePayload, Platform.OS),
                {subject: sharePayload.title, dialogTitle: sharePayload.title},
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

    const handleCopyLink = useCallback(async original => {
        const url = original ? payload?.originalUrl : payload?.url;
        if (!url) {
            return;
        }
        const method = original ? 'copy_original_link' : 'copy_link';
        try {
            if (!await Clipboard.setStringAsync(url)) {
                throw new Error('Clipboard unavailable');
            }
            if (payload.teamInviteSource) {
                logToFirebase('team_schedule_invite_link_copy', {
                    source: payload.teamInviteSource,
                });
            }
            logToFirebase('share', {
                method,
                ...getShareEventParams(payload),
                outcome: 'success',
            });
            Toast.show(original ? t('已複製原文連結') : t('已複製連結'));
            hideSheet();
        } catch {
            logToFirebase('share', {
                method,
                ...getShareEventParams(payload),
                outcome: 'failure',
            });
            Toast.show(t('分享失敗，請稍後再試'));
        }
    }, [hideSheet, payload, t]);

    const handleSend = useCallback(async () => {
        const message = getHarborAppShareMessage(payload, commentRef.current);
        if (!message || !count || sendingRef.current) {
            return;
        }
        sendingRef.current = true;
        Keyboard.dismiss();
        setIsSending(true);
        const pending = new Set(selectedChannels.map(channel => channel.id));
        let firstError;
        try {
            // 依次傳送。遇到限流或登入失效便保留其餘對象，避免再發出無效請求。
            for (const channel of selectedChannels) {
                if (sessionRef.current !== sessionGeneration || shareSheetOpenPayloadRef.current !== payload) {
                    return;
                }
                try {
                    await sendHarborChatMessage(channel.id, message);
                    pending.delete(channel.id);
                } catch (error) {
                    firstError ??= error;
                    if (['rate', 'login', 'network'].includes(getHarborChatFailureReason(error))) {
                        break;
                    }
                }
            }
            if (sessionRef.current !== sessionGeneration || shareSheetOpenPayloadRef.current !== payload) {
                return;
            }
            const outcome = !pending.size ? 'success' : pending.size === count ? 'failure' : 'partial';
            if (count > 1) {
                trigger(outcome === 'success' ? 'success' : outcome === 'partial' ? 'warning' : 'error');
            }
            logToFirebase('share', {
                method: 'harbor_chat',
                ...getShareEventParams(payload),
                outcome,
            });
            if (pending.size) {
                setSelectedIds([...pending]);
                Toast.show(pending.size < count
                    ? t('有 {{count}} 人未能確認送達，已保留選取', {count: pending.size})
                    : getHarborChannelErrorNotice(t, firstError) || t('傳送失敗，請稍後再試'));
                return;
            }
            Toast.show(count === 1
                ? t('已傳送給 {{name}}', {name: selectedChannels[0].title})
                : t('已傳送給 {{count}} 人', {count}));
            hideSheet();
        } finally {
            sendingRef.current = false;
            setIsSending(false);
        }
    }, [count, hideSheet, payload, selectedChannels, sessionGeneration, t]);

    const canExpand = rowCount > 2;
    const hasChats = rowCount > 0;
    const subtitle = count
        ? selectedChannels.map(channel => channel.title).join('、')
        : hasChats && payload?.title;
    const loading = canSend && !hasChats && isLoadingChats;

    return (
        <ActionSheet
            ref={sheetRef}
            visible={visible}
            gestureEnabled
            animated={!reducedMotion}
            keyboardHandlerEnabled
            useBottomSafeAreaPadding
            closable={!isSending}
            disableDragBeyondMinimumSnapPoint={isSending}
            CustomHeaderComponent={canExpand ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={expanded ? t('收起最近聊天') : t('展開最近聊天')}
                    accessibilityState={{expanded}}
                    style={styles.handle}
                    disabled={isSending}
                    onPress={() => setExpanded(value => !value)}>
                    <View style={[styles.indicator, {backgroundColor: theme.black.third}]} />
                </ScalePressable>
            ) : undefined}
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
            <View style={styles.sheet}>
                <View style={styles.header}>
                    <Text numberOfLines={1} style={[styles.title, {color: theme.black.main}]}>
                        {count ? t('已選 {{count}} 人', {count}) : t('分享')}
                    </Text>
                    {subtitle ? (
                        <Text numberOfLines={count ? 1 : 2} style={[styles.subtitle, {color: theme.black.third}]}>{subtitle}</Text>
                    ) : null}
                    {hasChats && !count && payload?.summary ? (
                        <Text numberOfLines={1} style={[styles.subtitle, {color: theme.black.third}]}>{payload.summary}</Text>
                    ) : null}
                    <ScalePressable
                        accessibilityLabel={t('關閉')}
                        accessibilityRole="button"
                        disabled={isSending}
                        hitSlop={scale(6)}
                        onPress={() => hideSheet()}
                        style={[styles.closeButton, {backgroundColor: theme.white}]}>
                        <PhosphorFeatureIcon weight="regular" color={theme.black.main} name="x" size={scale(20)} />
                    </ScalePressable>
                </View>

                {hasChats ? (
                    <View
                        pointerEvents={isSending ? 'none' : 'auto'}
                        style={[styles.grid, {height: ROW_HEIGHT * Math.min(expanded ? 4 : 2, rowCount)}]}>
                        <FlashList
                            data={recentChannels}
                            extraData={selectedIds}
                            keyExtractor={channelKey}
                            numColumns={COLUMNS}
                            renderItem={renderChannel}
                            renderScrollComponent={SheetScrollView}
                            keyboardShouldPersistTaps="handled"
                            keyboardDismissMode="on-drag"
                        />
                    </View>
                ) : payload?.url ? (
                    <View style={styles.state}>
                        {loading ? <ActivityIndicator color={theme.themeColor} size="small" /> : null}
                        <Text style={[styles.stateText, {color: theme.black.third}]}>
                            {status !== 'signedIn' ? t('登入 Harbor 後可直接分享給最近聊天')
                                : accessReason ? getHarborChatNotice(t, accessReason)
                                    : loading ? t('正在載入最近聊天…')
                                        : chatLoadError || t('暫時沒有最近聊天')}
                        </Text>
                    </View>
                ) : null}
                {payload ? (
                    <AppShareActions
                        payload={payload}
                        count={count}
                        commentRef={commentRef}
                        sending={isSending}
                        onCopy={handleCopyLink}
                        onShare={handleSystemShare}
                        onSend={handleSend}
                        showPreview={!hasChats && !loading}
                    />
                ) : null}
            </View>
        </ActionSheet>
    );
};

const styles = StyleSheet.create({
    sheet: {alignSelf: 'center', flexShrink: 1, maxWidth: TOP_TAB_STRIP_MAX_WIDTH, paddingBottom: verticalScale(12), paddingHorizontal: scale(16), width: '100%'},
    handle: {alignItems: 'center', height: scale(21), justifyContent: 'center'},
    indicator: {borderRadius: scale(3), height: scale(4), width: scale(34)},
    header: {alignItems: 'center', justifyContent: 'center', marginBottom: scale(9), minHeight: scale(40), paddingHorizontal: scale(42)},
    title: {...uiStyle.defaultText, fontSize: scale(17), fontWeight: '700'},
    subtitle: {...uiStyle.defaultText, fontSize: scale(12), marginTop: scale(1)},
    closeButton: {alignItems: 'center', borderRadius: scale(18), height: scale(36), justifyContent: 'center', position: 'absolute', right: 0, width: scale(36)},
    grid: {flexShrink: 1, marginHorizontal: scale(-4)},
    chatItem: {alignItems: 'center', height: ROW_HEIGHT, justifyContent: 'center', paddingHorizontal: scale(3)},
    avatarRing: {alignItems: 'center', borderRadius: scale(30), height: scale(60), justifyContent: 'center', width: scale(60)},
    selectedBadge: {alignItems: 'center', borderRadius: scale(11), borderWidth: scale(2), bottom: scale(-2), height: scale(22), justifyContent: 'center', position: 'absolute', right: scale(-2), width: scale(22)},
    chatName: {...uiStyle.defaultText, fontSize: scale(12), marginTop: scale(5), textAlign: 'center', width: '100%'},
    state: {alignItems: 'center', flexDirection: 'row', gap: scale(8), justifyContent: 'center'},
    stateText: {...uiStyle.defaultText, flexShrink: 1, fontSize: scale(13), textAlign: 'center'},
});

export default AppShareSheet;
