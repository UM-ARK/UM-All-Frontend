/**
 * Owner 邀請管理 Sheet：分享、開啟／關閉、更換連結
 */
import React, {memo, useEffect, useRef, useState} from 'react';
import {
    Alert,
    StyleSheet,
    View,
} from 'react-native';

import {useTranslation} from 'react-i18next';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import Text from '../../../components/AppText';
import ActionSheet from '../../../components/ControlledActionSheet';
import SheetActionButton from '../../../components/SheetActionButton';
import AnimatedActionIcon from '../../../components/AnimatedActionIcon';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {useAppShare} from '../../../contexts/AppShareContext';
import {logToFirebase} from '../../../utils/firebaseAnalytics';
import {
    rotateInviteLink,
    updateInviteLink,
} from '../../../utils/scheduling/schedulingApi';
import {normalizeSchedulingError} from '../../../utils/scheduling/schedulingErrors';
import {buildTeamInviteShareMessage} from '../../../utils/scheduling/teamInviteLink';
import {trigger} from '../../../utils/trigger';

/**
 * 從 invite API 回應取出 shareUrl／status（契約：{ inviteLink: { shareUrl, status, ... } }）
 * @param {object} data
 */
function pickInvitePayload(data) {
    const nested = data?.inviteLink || data;
    return {
        url: nested?.shareUrl || null,
        status: nested?.status || null,
    };
}

/**
 * @param {object} props
 * @param {boolean} props.visible
 * @param {() => void} props.onClose
 * @param {string} props.eventId
 * @param {string} [props.eventTitle]
 * @param {string} [props.eventStatus] active／closed；活動關閉時邀請操作不可用
 * @param {object|null} [props.initialInviteLink] detail 已帶入時避免再請求
 * @param {(inviteLink: object) => void} [props.onInviteChange]
 */
const InviteManagementSheet = ({
    visible,
    onClose,
    eventId,
    eventTitle = '',
    eventStatus = 'active',
    initialInviteLink = null,
    onInviteChange,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('my');
    const insets = useSafeAreaInsets();
    const {openShare} = useAppShare();
    const sheetRef = useRef(null);
    const pendingShareRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const [inviteUrl, setInviteUrl] = useState(null);
    const [inviteStatus, setInviteStatus] = useState(null);
    const [errorMessage, setErrorMessage] = useState(null);

    // 活動關閉時邀請連結即使仍 open，也無法加入
    const eventClosed = eventStatus === 'closed';
    const actionsDisabled = busy || eventClosed;

    useEffect(() => {
        if (!visible) {
            return;
        }
        const picked = pickInvitePayload(initialInviteLink);
        setInviteUrl(picked.url);
        setInviteStatus(picked.status);
        setErrorMessage(
            picked.url && picked.status
                ? null
                : t('暫時無法取得邀請連結。'),
        );
    }, [initialInviteLink, t, visible]);

    const alertEventClosed = () => {
        Alert.alert(
            t('活動已關閉'),
            t('請先重新開啟活動後，再管理邀請連結。'),
        );
    };

    const handleShare = () => {
        if (eventClosed) {
            alertEventClosed();
            return;
        }
        const url = inviteUrl;
        if (!url) {
            Alert.alert(t('無法分享'), t('暫時無法取得邀請連結。'));
            return;
        }
        const message = buildTeamInviteShareMessage({
            title: eventTitle,
            url,
            hint: t(
                '請用瀏覽器開啟下方連結，或於組隊頁手動貼上即可加入。',
            ),
        });
        // 先收起邀請 Sheet，待 Modal 真正關閉後再開 AppShareSheet，避免兩個 ActionSheet 重疊
        pendingShareRef.current = () => {
            openShare({
                title: eventTitle || '',
                url,
                message,
                teamInviteSource: 'management_sheet',
            });
            logToFirebase('team_schedule_invite_share_open', {
                source: 'management_sheet',
            });
        };
        sheetRef.current?.hide();
    };

    const handleToggleStatus = async () => {
        if (eventClosed) {
            alertEventClosed();
            return;
        }
        const next = inviteStatus === 'open' ? 'closed' : 'open';
        const title =
            next === 'closed' ? t('關閉邀請？') : t('開啟邀請？');
        const message =
            next === 'closed'
                ? t('關閉後新成員無法加入，不影響現有成員。')
                : t('開啟後他人可透過邀請連結加入。');
        Alert.alert(title, message, [
            {text: t('取消'), style: 'cancel', onPress: () => trigger()},
            {
                text: t('確定'),
                onPress: async () => {
                    trigger();
                    setBusy(true);
                    try {
                        const data = await updateInviteLink(eventId, next);
                        const picked = pickInvitePayload(data);
                        setInviteStatus(picked.status || next);
                        if (picked.url) {
                            setInviteUrl(picked.url);
                        }
                        onInviteChange?.(data?.inviteLink || data);
                        logToFirebase('team_schedule_invite_status', {
                            status: picked.status || next,
                        });
                    } catch (requestError) {
                        const normalized =
                            normalizeSchedulingError(requestError);
                        Alert.alert(
                            t('操作失敗'),
                            normalized.message ||
                                t('暫時無法完成，請稍後再試。'),
                        );
                    } finally {
                        setBusy(false);
                    }
                },
            },
        ]);
    };

    const handleRotate = () => {
        if (eventClosed) {
            alertEventClosed();
            return;
        }
        Alert.alert(
            t('更換邀請連結？'),
            t('舊連結會立即失效，已分享的連結將無法再使用。'),
            [
                {text: t('取消'), style: 'cancel', onPress: () => trigger()},
                {
                    text: t('更換連結'),
                    style: 'destructive',
                    onPress: async () => {
                        trigger();
                        setBusy(true);
                        try {
                            const data = await rotateInviteLink(eventId);
                            const picked = pickInvitePayload(data);
                            setInviteUrl(picked.url);
                            setInviteStatus(picked.status || inviteStatus);
                            onInviteChange?.(data?.inviteLink || data);
                            logToFirebase('team_schedule_invite_rotate', {});
                        } catch (requestError) {
                            const normalized =
                                normalizeSchedulingError(requestError);
                            Alert.alert(
                                t('操作失敗'),
                                normalized.message ||
                                    t('暫時無法完成，請稍後再試。'),
                            );
                        } finally {
                            setBusy(false);
                        }
                    },
                },
            ],
        );
    };

    const isOpen = inviteStatus === 'open';
    let statusLabel = t('邀請已關閉');
    if (eventClosed) {
        statusLabel = t('活動已關閉');
    } else if (isOpen) {
        statusLabel = t('邀請開放中');
    }

    return (
        <ActionSheet
            ref={sheetRef}
            visible={visible}
            gestureEnabled
            containerStyle={{
                backgroundColor: theme.bg_color,
                borderTopLeftRadius: scale(16),
                borderTopRightRadius: scale(16),
            }}
            onClose={() => {
                onClose?.();
                const pendingShare = pendingShareRef.current;
                pendingShareRef.current = null;
                if (pendingShare) {
                    requestAnimationFrame(pendingShare);
                }
            }}>
            <View
                style={[
                    styles.sheet,
                    {
                        paddingBottom:
                            verticalScale(24) +
                            Math.max(insets.bottom, verticalScale(8)),
                    },
                ]}>
                <Text style={[styles.title, {color: theme.black.main}]}>
                    {t('邀請管理')}
                </Text>
                <Text style={[styles.hint, {color: theme.black.third}]}>
                    {t('邀請連結僅影響新成員加入，不影響現有成員。')}
                </Text>
                {errorMessage ? (
                    <Text style={[styles.error, {color: theme.unread}]}>
                        {errorMessage}
                    </Text>
                ) : (
                    <>
                        <Text
                            style={[
                                styles.status,
                                {color: theme.black.second},
                            ]}>
                            {t('目前狀態')}：{statusLabel}
                        </Text>
                        {eventClosed ? (
                            <Text
                                style={[
                                    styles.eventClosedHint,
                                    {color: theme.black.third},
                                ]}>
                                {t(
                                    '活動關閉期間無法加入；請先重新開啟活動後再管理邀請。',
                                )}
                            </Text>
                        ) : null}
                    </>
                )}

                <SheetActionButton
                    style={styles.action}
                    label={t('分享邀請')}
                    leadingIcon={<AnimatedActionIcon name="share" size={scale(17)} color={theme.trueWhite} />}
                    disabled={actionsDisabled}
                    onPress={handleShare}
                />
                <SheetActionButton
                    style={styles.action}
                    variant="tonal"
                    label={isOpen ? t('關閉邀請') : t('開啟邀請')}
                    disabled={actionsDisabled || !inviteStatus}
                    onPress={handleToggleStatus}
                />
                <SheetActionButton
                    style={styles.action}
                    variant="destructive"
                    label={t('更換邀請連結')}
                    disabled={actionsDisabled}
                    onPress={handleRotate}
                />
                <SheetActionButton
                    style={styles.action}
                    variant="text"
                    label={t('關閉')}
                    onPress={() => sheetRef.current?.hide()}
                />
            </View>
        </ActionSheet>
    );
};

const styles = StyleSheet.create({
    sheet: {
        paddingHorizontal: scale(16),
        paddingTop: verticalScale(12),
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(16),
        fontWeight: '700',
    },
    hint: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        lineHeight: verticalScale(18),
        marginTop: verticalScale(6),
    },
    error: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        marginTop: verticalScale(10),
    },
    status: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        marginTop: verticalScale(12),
        marginBottom: verticalScale(8),
    },
    eventClosedHint: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        lineHeight: verticalScale(18),
        marginBottom: verticalScale(8),
    },
    action: {
        marginTop: verticalScale(8),
    },
});

export default memo(InviteManagementSheet);
