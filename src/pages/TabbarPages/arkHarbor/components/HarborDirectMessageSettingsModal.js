import React, {useCallback, useEffect, useState} from 'react';
import {
    ActivityIndicator,
    Modal,
    Pressable,
    StyleSheet,
    Switch,
    View,
} from 'react-native';

import {useTranslation} from 'react-i18next';
import {scale, verticalScale} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import SheetActionButton from '../../../../components/SheetActionButton';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {useHarborSession} from '../../../../contexts/HarborSessionContext';
import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import {
    fetchHarborDirectMessagePreference,
    updateHarborDirectMessagePreference,
} from '../../../../utils/harbor/harborApi';
import {trigger} from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';

const HarborDirectMessageSettingsModal = ({onClose, username, visible}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const reducedMotion = useAppReducedMotion();
    const {patchChatPreference} = useHarborSession();
    const requestGeneration = React.useRef(0);
    const [savedPreference, setSavedPreference] = useState(null);
    const [pendingPreference, setPendingPreference] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [saveError, setSaveError] = useState(false);

    const loadPreference = useCallback(async () => {
        const generation = requestGeneration.current + 1;
        requestGeneration.current = generation;
        setIsLoading(true);
        setLoadError(false);
        setSaveError(false);
        setSavedPreference(null);
        setPendingPreference(null);
        try {
            const result = await fetchHarborDirectMessagePreference(username);
            if (requestGeneration.current !== generation) {
                return;
            }
            setSavedPreference(result);
            patchChatPreference(username, result);
            setPendingPreference(result);
        } catch {
            if (requestGeneration.current === generation) {
                setLoadError(true);
            }
        } finally {
            if (requestGeneration.current === generation) {
                setIsLoading(false);
            }
        }
    }, [patchChatPreference, username]);

    useEffect(() => {
        if (visible) {
            loadPreference();
        } else {
            requestGeneration.current += 1;
        }
    }, [loadPreference, visible]);

    const handleClose = () => {
        if (isSaving) {
            return;
        }
        trigger();
        requestGeneration.current += 1;
        onClose();
    };

    const handleSave = async () => {
        if (
            isLoading ||
            isSaving ||
            pendingPreference == null ||
            pendingPreference === savedPreference
        ) {
            return;
        }
        setIsSaving(true);
        setSaveError(false);
        try {
            await updateHarborDirectMessagePreference(
                username,
                pendingPreference,
            );
            setSavedPreference(pendingPreference);
            patchChatPreference(username, pendingPreference);
            onClose();
        } catch {
            setSaveError(true);
        } finally {
            setIsSaving(false);
        }
    };

    const canSave =
        !isLoading &&
        !isSaving &&
        !loadError &&
        pendingPreference != null &&
        pendingPreference !== savedPreference;

    return (
        <Modal
            animationType={reducedMotion ? 'none' : 'fade'}
            onRequestClose={handleClose}
            transparent
            visible={visible}>
            <View style={styles.modalPage}>
                <Pressable
                    accessibilityLabel={t('取消')}
                    accessibilityRole="button"
                    disabled={isSaving}
                    onPress={handleClose}
                    style={[
                        StyleSheet.absoluteFill,
                        styles.modalBackdrop,
                        {backgroundColor: theme.black.main},
                    ]}
                />
                <View
                    style={[
                        styles.settingsSheet,
                        {
                            backgroundColor: theme.white,
                            borderColor: theme.harborChat.surface,
                        },
                    ]}>
                    <View style={styles.settingsHeader}>
                        <View
                            style={[
                                styles.settingsIcon,
                                {backgroundColor: theme.harborChat.surface},
                            ]}>
                            <PhosphorFeatureIcon
                                color={theme.harborChat.accent}
                                name="message-circle"
                                size={scale(22)}
                            />
                        </View>
                        <Text
                            style={[
                                styles.settingsTitle,
                                {color: theme.black.main},
                            ]}>
                            {t('私訊設定')}
                        </Text>
                    </View>

                    {isLoading || (!loadError && pendingPreference == null) ? (
                        <View style={styles.settingsState}>
                            <ActivityIndicator
                                color={theme.harborChat.accent}
                                size="small"
                            />
                            <Text
                                style={[
                                    styles.settingsStateText,
                                    {color: theme.black.third},
                                ]}>
                                {t('正在載入私訊設定…')}
                            </Text>
                        </View>
                    ) : loadError ? (
                        <View style={styles.settingsState}>
                            <PhosphorFeatureIcon
                                color={theme.unread}
                                name="warning-circle"
                                size={scale(25)}
                            />
                            <Text
                                style={[
                                    styles.settingsStateText,
                                    {color: theme.black.third},
                                ]}>
                                {t('無法載入私訊設定，請檢查網絡後再試。')}
                            </Text>
                            <ScalePressable
                                accessibilityRole="button"
                                onPress={() => {
                                    trigger();
                                    loadPreference();
                                }}
                                style={[
                                    styles.retryButton,
                                    {backgroundColor: theme.harborChat.surface},
                                ]}>
                                <Text
                                    style={[
                                        styles.retryText,
                                        {color: theme.harborChat.accent},
                                    ]}>
                                    {t('重試')}
                                </Text>
                            </ScalePressable>
                        </View>
                    ) : (
                        <View style={styles.preferenceContent}>
                            <View style={styles.preferenceRow}>
                                <View style={styles.preferenceText}>
                                    <Text
                                        style={[
                                            styles.preferenceTitle,
                                            {color: theme.black.main},
                                        ]}>
                                        {t('允許其他使用者向我發送私人訊息')}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.preferenceDescription,
                                            {color: theme.black.third},
                                        ]}>
                                        {t(
                                            '關閉後，你和其他一般使用者將無法互相發起新對話。此開關不會改變你的 Chat 使用資格。',
                                        )}
                                    </Text>
                                </View>
                                <Switch
                                    accessibilityLabel={t(
                                        '允許其他使用者向我發送私人訊息',
                                    )}
                                    disabled={isSaving}
                                    ios_backgroundColor={theme.disabled}
                                    onValueChange={value => {
                                        trigger(value ? 'toggleOn' : 'toggleOff');
                                        setPendingPreference(value);
                                        setSaveError(false);
                                    }}
                                    thumbColor={
                                        pendingPreference
                                            ? theme.harborChat.accent
                                            : theme.black.third
                                    }
                                    trackColor={{
                                        false: theme.disabled,
                                        true: theme.harborChat.surface,
                                    }}
                                    value={Boolean(pendingPreference)}
                                />
                            </View>
                            <Text style={[styles.preferenceDescription, {color: theme.black.third}]}>
                                {t('Chat 只支援文字訊息。UMer 或 LV 1 以上的會員可發起對話。')}
                            </Text>
                            {saveError ? (
                                <Text
                                    style={[
                                        styles.saveError,
                                        {color: theme.unread},
                                    ]}>
                                    {t('無法儲存私訊設定，請稍後再試。')}
                                </Text>
                            ) : null}
                        </View>
                    )}

                    <View
                        style={[
                            styles.settingsActions,
                            {borderTopColor: theme.harborChat.surface},
                        ]}>
                        <SheetActionButton
                            style={{flex: 1}}
                            variant="secondary"
                            label={t('取消')}
                            disabled={isSaving}
                            haptic={false}
                            onPress={handleClose}
                        />
                        <SheetActionButton
                            style={{flex: 1}}
                            label={t('儲存')}
                            disabled={!canSave}
                            busy={isSaving}
                            onPress={handleSave}
                        />
                    </View>
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    modalBackdrop: {
        opacity: 0.55,
    },
    modalPage: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: scale(20),
    },
    preferenceContent: {
        paddingHorizontal: scale(16),
        paddingBottom: verticalScale(18),
    },
    preferenceDescription: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        lineHeight: verticalScale(15),
        marginTop: verticalScale(5),
    },
    preferenceRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(14),
    },
    preferenceText: {
        flex: 1,
    },
    preferenceTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '650',
        lineHeight: verticalScale(19),
    },
    retryButton: {
        minHeight: verticalScale(36),
        borderRadius: scale(12),
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(18),
    },
    retryText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '650',
    },
    saveError: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        lineHeight: verticalScale(15),
        marginTop: verticalScale(12),
    },
    settingsActions: {
        flexDirection: 'row',
        gap: scale(10),
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: scale(16),
        paddingVertical: verticalScale(12),
    },
    settingsHeader: {
        minHeight: verticalScale(64),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(10),
        paddingHorizontal: scale(16),
    },
    settingsIcon: {
        width: scale(40),
        height: scale(40),
        borderRadius: scale(13),
        alignItems: 'center',
        justifyContent: 'center',
    },
    settingsSheet: {
        width: '100%',
        maxWidth: scale(420),
        borderRadius: scale(18),
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    settingsState: {
        minHeight: verticalScale(132),
        alignItems: 'center',
        justifyContent: 'center',
        gap: verticalScale(10),
        paddingHorizontal: scale(24),
        paddingBottom: verticalScale(16),
    },
    settingsStateText: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        lineHeight: verticalScale(16),
        textAlign: 'center',
    },
    settingsTitle: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(16),
        fontWeight: '730',
    },
});

export default HarborDirectMessageSettingsModal;
