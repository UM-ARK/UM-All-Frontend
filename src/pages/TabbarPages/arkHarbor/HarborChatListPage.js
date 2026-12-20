import React, {useCallback, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
    ActivityIndicator,
    Alert,
    RefreshControl,
    StyleSheet,
    View,
} from 'react-native';

import {isLiquidGlassSupported} from '../../../utils/glassEffect';
import {useFocusEffect} from '@react-navigation/native';
import {useHeaderHeight} from '@react-navigation/elements';
import {FlashList} from '@shopify/flash-list';
import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {useHarborSession} from '../../../contexts/HarborSessionContext';
import {logHarborOperation} from '../../../utils/harbor/harborAnalytics';
import {splitArkAppLinkContent} from '../../../utils/appLinks';
import {getLocalHarborChatDraft} from '../../../utils/harbor/harborChatDrafts';
import {getHarborDraftAccountId} from '../../../utils/harbor/harborDrafts';
import {
    formatHarborChatListTime,
    getHarborChatAccessReason,
    getHarborChatFailureReason,
    getHarborChatNotice,
} from '../../../utils/harbor/harborChat';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import HarborHeaderAction from './components/HarborHeaderAction';
import HarborDirectMessageSettingsModal from './components/HarborDirectMessageSettingsModal';
import {ChatAvatar, getArkAppLinkCardContent} from './components/HarborChatContent';
import {HarborFullState} from './components/HarborListStates';

const HarborChatRow = ({channel, onPress, accountId, username}) => {
    const {theme} = useTheme();
    const {t, i18n} = useTranslation('harbor');
    const [savedDraft, setSavedDraft] = useState(null);
    useFocusEffect(
        useCallback(() => {
            let active = true;
            getLocalHarborChatDraft(accountId, channel.id).then(value => {
                if (active) {
                    setSavedDraft({accountId, channelId: channel.id, value: value.trim()});
                }
            }).catch(() => {
                if (active) {
                    setSavedDraft(null);
                }
            });
            return () => {
                active = false;
            };
        }, [accountId, channel.id]),
    );
    // FlashList 會重用列，草稿只可顯示在原帳號及原對話。
    const draft = savedDraft?.accountId === accountId && savedDraft?.channelId === channel.id
        ? savedDraft.value : '';
    const parts = splitArkAppLinkContent(channel.lastMessage);
    const link = parts.find(part => part.type === 'appLink');
    const card = link && getArkAppLinkCardContent(link.appLink, t);
    const preview = card
        ? link.title || parts.find(part => part.type === 'text')?.content || card.title
        : channel.lastMessage;
    const own = username && channel.lastMessageUsername === username;
    const unread = channel.unreadCount > 0;
    const unreadLabel = channel.unreadCount > 99 ? '99+' : String(channel.unreadCount);

    return (
        <ScalePressable
            accessibilityLabel={channel.title}
            accessibilityRole="button"
            pressOverlay={theme.pressOverlay}
            unstable_pressDelay={0}
            onPress={() => {
                onPress(channel);
            }}
            style={styles.row}>
            <ChatAvatar avatarUrl={channel.avatarUrl} isGroup={channel.isGroup} size={scale(50)} />
            <View
                style={[
                    styles.rowBody,
                    {borderBottomColor: theme.disabled},
                ]}>
                <View style={styles.rowMain}>
                    <Text
                        numberOfLines={1}
                        style={[styles.title, {color: theme.black.main}]}>
                        {channel.title}
                    </Text>
                    <Text
                        numberOfLines={1}
                        style={[styles.time, {color: unread ? theme.harborChat.accent : theme.black.third}]}>
                        {formatHarborChatListTime(
                            channel.lastMessageAt,
                            i18n.language,
                        )}
                    </Text>
                </View>
                <View style={styles.rowMain}>
                    {card && !draft ? (
                        <PhosphorFeatureIcon
                            color={theme.harborChat.accent}
                            name={card.icon}
                            size={scale(15)}
                            weight="regular"
                        />
                    ) : null}
                    <Text
                        numberOfLines={2}
                        style={[styles.preview, {color: unread ? theme.black.second : theme.black.third}]}>
                        {draft ? (
                            <Text style={{color: theme.harborChat.accent}}>{t('草稿：')}</Text>
                        ) : own ? t('你：') : null}
                        {draft || preview || t('尚未有訊息')}
                    </Text>
                    {unread ? (
                        <View
                            style={[
                                styles.unreadBadge,
                                {backgroundColor: theme.harborChat.action},
                            ]}>
                            <Text
                                style={[
                                    styles.unreadText,
                                    {color: theme.trueWhite},
                                ]}>
                                {unreadLabel}
                            </Text>
                        </View>
                    ) : null}
                </View>
            </View>
        </ScalePressable>
    );
};

const HarborChatListPage = ({navigation}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const {chatChannels, refreshChatChannels, refresh, user} = useHarborSession();
    const username = user?.username || '';
    const accountId = getHarborDraftAccountId(user);
    const accessReason = getHarborChatAccessReason(user);
    const startReason = getHarborChatAccessReason(user, true);
    const headerHeight = useHeaderHeight();
    const [isLoading, setIsLoading] = useState(chatChannels.length === 0);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const [isSettingsVisible, setIsSettingsVisible] = useState(false);
    const hasFocusedRef = useRef(false);

    const findSomeone = useCallback(() => {
        if (startReason === 'privacy') {
            setIsSettingsVisible(true);
            return;
        }
        if (startReason) {
            Alert.alert(t('暫時無法開始 Chat'), getHarborChatNotice(t, startReason));
            return;
        }
        navigation.navigate('HarborSearch', {resultTab: 'users'});
    }, [navigation, startReason, t]);

    const renderHeaderRight = useCallback(() => (
        <View style={styles.headerActions}>
            <HarborHeaderAction
                label={t('私訊設定')}
                icon="gear"
                onPress={() => setIsSettingsVisible(true)}
            />
            <HarborHeaderAction
                label={startReason ? t('Chat 使用規則') : t('找人聊天')}
                icon={startReason ? 'warning-circle' : 'plus'}
                primary
                tintColor={theme.harborChat.action}
                onPress={findSomeone}
            />
        </View>
    ), [findSomeone, startReason, t, theme.harborChat.action]);

    useLayoutEffect(() => {
        navigation.setOptions({
            headerTitle: t('私聊'),
            headerShadowVisible: false,
            headerRight: renderHeaderRight,
            headerRightBackgroundVisible: false,
            headerStyle: {
                backgroundColor: isLiquidGlassSupported ? 'transparent' : theme.harbor_bg_color,
            },
        });
    }, [navigation, renderHeaderRight, t, theme.harbor_bg_color]);

    const loadChannels = useCallback(async ({force = false, refresh = false} = {}) => {
        if (refresh) {
            setIsRefreshing(true);
        } else if (chatChannels.length === 0) {
            setIsLoading(true);
        }
        try {
            await refreshChatChannels({force: force || refresh});
            logHarborOperation('chat_list_load', 'success', {stage: refresh ? 'refresh' : 'initial'});
            setError(null);
        } catch (error) {
            logHarborOperation('chat_list_load', 'failure', {stage: refresh ? 'refresh' : 'initial', error});
            const reason = getHarborChatFailureReason(error);
            const message = getHarborChatNotice(t, reason, error) ||
                t('暫時無法取得 Chat，請檢查網絡後再試。');
            setError(message);
            if (refresh || chatChannels.length) {
                Alert.alert(t('無法載入 Chat'), message);
            }
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    }, [chatChannels.length, refreshChatChannels, t]);

    useFocusEffect(
        useCallback(() => {
            if (accessReason) {
                return;
            }
            const force = hasFocusedRef.current;
            hasFocusedRef.current = true;
            loadChannels({force});
        }, [accessReason, loadChannels]),
    );

    const openChannel = useCallback(
        channel => {
            navigation.navigate('HarborChatChannel', {
                channelId: channel.id,
                channelTitle: channel.title,
                channelAvatarUrl: channel.avatarUrl,
                channelUsers: channel.users,
                isGroup: channel.isGroup,
            });
        },
        [navigation],
    );

    const contentContainerStyle = useMemo(
        () => ({
            paddingTop: isLiquidGlassSupported ? headerHeight : 0,
        }),
        [headerHeight],
    );
    const settingsModal = (
        <HarborDirectMessageSettingsModal
            onClose={() => setIsSettingsVisible(false)}
            username={username}
            visible={isSettingsVisible}
        />
    );

    const refreshAccess = async () => {
        setIsRefreshing(true);
        try {
            const updated = await refresh({requireFresh: true});
            const reason = getHarborChatAccessReason(updated, true);
            if (reason) {
                Alert.alert(t('暫時無法開始 Chat'), getHarborChatNotice(t, reason));
            }
        } catch (requestError) {
            Alert.alert(
                t('無法載入 Chat'),
                getHarborChatNotice(t, getHarborChatFailureReason(requestError), requestError) ||
                    t('暫時無法取得 Chat，請檢查網絡後再試。'),
            );
        } finally {
            setIsRefreshing(false);
        }
    };

    if (accessReason || (startReason && !chatChannels.length && !isLoading && !error)) {
        const showSettings = startReason === 'privacy';
        return (
            <View
                style={[
                    styles.page,
                    {backgroundColor: theme.harbor_bg_color},
                    isLiquidGlassSupported && {paddingTop: headerHeight},
                ]}>
                <HarborFullState
                    actionDisabled={isRefreshing}
                    actionLabel={showSettings ? t('私訊設定') : t('更新權限')}
                    description={getHarborChatNotice(t, startReason)}
                    icon="message-circle"
                    onAction={showSettings ? findSomeone : refreshAccess}
                    title={t('暫時無法開始 Chat')}
                />
                {settingsModal}
            </View>
        );
    }

    if (isLoading && chatChannels.length === 0) {
        return (
            <View
                style={[
                    styles.center,
                    {backgroundColor: theme.harbor_bg_color},
                    isLiquidGlassSupported && {paddingTop: headerHeight},
                ]}>
                <ActivityIndicator color={theme.harborChat.accent} size="small" />
                {settingsModal}
            </View>
        );
    }

    if (error && chatChannels.length === 0) {
        return (
            <View
                style={[
                    styles.page,
                    {backgroundColor: theme.harbor_bg_color},
                    isLiquidGlassSupported && {paddingTop: headerHeight},
                ]}>
                <HarborFullState
                    actionLabel={t('重試')}
                    description={error}
                    icon="warning-circle"
                    onAction={loadChannels}
                    title={t('無法載入 Chat')}
                />
                {settingsModal}
            </View>
        );
    }

    return (
        <View style={[styles.page, {backgroundColor: theme.harbor_bg_color}]}>
            <FlashList
                contentContainerStyle={contentContainerStyle}
                data={chatChannels}
                keyExtractor={item => String(item.id)}
                ListEmptyComponent={
                    <HarborFullState
                        actionLabel={t('去找人聊聊')}
                        description={t('找到對方的 Harbor 個人資料，就可以開始 Chat。')}
                        icon="messages-square"
                        onAction={findSomeone}
                        title={t('暫時沒有聊天')}
                    />
                }
                refreshControl={
                    <RefreshControl
                        colors={[theme.harborChat.accent]}
                        onRefresh={() => loadChannels({refresh: true})}
                        progressViewOffset={
                            isLiquidGlassSupported ? headerHeight : undefined
                        }
                        refreshing={isRefreshing}
                        tintColor={theme.harborChat.accent}
                    />
                }
                renderItem={({item}) => (
                    <HarborChatRow
                        channel={item}
                        accountId={accountId}
                        username={username}
                        onPress={openChannel}
                    />
                )}
            />
            {settingsModal}
        </View>
    );
};

const styles = StyleSheet.create({
    center: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
    },
    page: {
        flex: 1,
    },
    preview: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(13),
        lineHeight: scale(18),
        marginRight: scale(8),
    },
    row: {
        paddingLeft: scale(13),
        flexDirection: 'row',
        alignItems: 'center',
    },
    rowBody: {
        flex: 1,
        minHeight: scale(78),
        gap: scale(4),
        borderBottomWidth: StyleSheet.hairlineWidth,
        justifyContent: 'center',
        marginLeft: scale(12),
        paddingRight: scale(14),
        paddingVertical: verticalScale(6),
    },
    rowMain: {
        gap: scale(4),
        flexDirection: 'row',
        alignItems: 'center',
    },
    time: {
        ...uiStyle.defaultText,
        flexShrink: 0,
        fontSize: scale(11),
        marginLeft: scale(8),
    },
    title: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(15),
        fontWeight: '620',
        lineHeight: scale(20),
    },
    unreadBadge: {
        minWidth: scale(18),
        height: scale(18),
        borderRadius: scale(9),
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(5),
    },
    unreadText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '700',
    },
});

export default HarborChatListPage;
