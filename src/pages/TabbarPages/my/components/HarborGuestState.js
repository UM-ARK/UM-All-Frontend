import React from 'react';
import {
    Image,
    StyleSheet,
    View,
} from 'react-native';

import {useTranslation} from 'react-i18next';
import {scale, verticalScale} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import SheetActionButton from '../../../../components/SheetActionButton';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import HarborLoginConsentModal from './HarborLoginConsentModal';
import HarborSectionHeader from './HarborSectionHeader';

const HarborGuestState = ({isAuthorizing, onLogin, onBrowse}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('my');
    const [consentVisible, setConsentVisible] = React.useState(false);
    const features = [
        {
            key: 'teamSchedule',
            phosphorIcon: 'calendar-check',
            iconTone: 'green',
            title: t('組隊約時間'),
            description: t('邀請同學標記空檔，找出共同空閒時段'),
        },
        {
            key: 'identity',
            phosphorIcon: 'user-circle',
            iconTone: 'blue',
            title: t('同步論壇身份'),
            description: t('查看等級、徽章與個人統計'),
        },
        {
            key: 'activity',
            phosphorIcon: 'pulse',
            iconTone: 'orange',
            title: t('集中管理互動'),
            description: t('快速找到話題、回覆與收藏'),
        },
        {
            key: 'message',
            phosphorIcon: 'bell',
            iconTone: 'pink',
            title: t('不錯過新消息'),
            description: t('集中查看站內訊息與通知'),
        },
    ];

    return (
        <View style={styles.container}>
            <View
                style={[
                    styles.hero,
                    {backgroundColor: theme.white},
                ]}>
                <Image
                    source={require('../../../../static/img/logo.png')}
                    style={styles.heroIcon}
                />
                <View
                    style={[
                        styles.harborPill,
                        {backgroundColor: theme.tonal.secondary15},
                    ]}>
                    <PhosphorFeatureIcon
                        name="messages-square"
                        size={scale(14)}
                        color={theme.secondThemeColor}
                    />
                    <Text
                        style={[
                            styles.harborPillText,
                            {color: theme.secondThemeColor},
                        ]}>
                        ARK Harbor 職涯港
                    </Text>
                </View>
                <Text style={[styles.title, {color: theme.black.main}]}>
                    {t('登入你的論壇帳號')}
                </Text>
                <Text style={[styles.description, {color: theme.black.third}]}>
                    {t('在一個地方查看你的 Harbor 身份、互動記錄與消息。')}
                </Text>
                <SheetActionButton
                    style={styles.primaryButton}
                    label={t(isAuthorizing ? '處理中…' : '登入 Harbor')}
                    leadingIcon={<PhosphorFeatureIcon name="sign-in" size={scale(18)} color={theme.trueWhite} weight="regular" />}
                    busy={isAuthorizing}
                    onPress={() => {
                        logToFirebase('harbor_login_consent', {
                            action: 'entry_press',
                            source: 'my_guest',
                        });
                        setConsentVisible(true);
                    }}
                />
                <SheetActionButton
                    style={styles.secondaryButton}
                    variant="text"
                    label={t('先逛逛論壇')}
                    trailingIcon={<PhosphorFeatureIcon name="caret-right" size={scale(14)} color={theme.black.third} weight="regular" />}
                    onPress={() => {
                        logToFirebase('harbor_login_consent', {
                            action: 'browse',
                            source: 'my_guest',
                        });
                        onBrowse();
                    }}
                />
                <View style={styles.securityNote}>
                    <PhosphorFeatureIcon
                        name="shield"
                        size={scale(14)}
                        color={theme.black.third}
                        weight="regular"
                    />
                    <Text
                        style={[
                            styles.securityText,
                            {color: theme.black.third},
                        ]}>
                        {t('將前往 Harbor 官方頁面安全登入')}
                    </Text>
                </View>
            </View>

            <View
                style={[
                    styles.featureCard,
                    {backgroundColor: theme.white},
                ]}>
                <HarborSectionHeader title={t('登入後可使用')} />
                {features.map((feature, index) => (
                    <View key={feature.key}>
                        <View style={styles.featureRow}>
                            <View style={styles.featureIcon}>
                                <PhosphorFeatureIcon
                                    name={feature.phosphorIcon}
                                    size={scale(24)}
                                    color={
                                        theme.featureIconTones[feature.iconTone]
                                            .foreground
                                    }
                                />
                            </View>
                            <View style={styles.featureText}>
                                <Text
                                    style={[
                                        styles.featureTitle,
                                        {color: theme.black.main},
                                    ]}>
                                    {feature.title}
                                </Text>
                                <Text
                                    style={[
                                        styles.featureDescription,
                                        {color: theme.black.third},
                                    ]}>
                                    {feature.description}
                                </Text>
                            </View>
                        </View>
                        {index < features.length - 1 ? (
                            <View
                                style={[
                                    styles.divider,
                                    {
                                        backgroundColor:
                                            theme.themeColorUltraLight,
                                    },
                                ]}
                            />
                        ) : null}
                    </View>
                ))}
            </View>

            <HarborLoginConsentModal
                visible={consentVisible}
                onCancel={() => setConsentVisible(false)}
                onConfirm={() => {
                    setConsentVisible(false);
                    onLogin();
                }}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        gap: verticalScale(8),
    },
    hero: {
        alignItems: 'center',
        borderRadius: scale(10),
        paddingHorizontal: scale(22),
        paddingTop: verticalScale(27),
        paddingBottom: verticalScale(21),
    },
    heroIcon: {
        width: scale(82),
        height: scale(82),
        borderRadius: scale(16),
        marginBottom: verticalScale(14),
    },
    harborPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
        borderRadius: scale(20),
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(5),
        marginBottom: verticalScale(12),
    },
    harborPillText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '650',
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(23),
        fontWeight: '750',
        textAlign: 'center',
    },
    description: {
        ...uiStyle.defaultText,
        maxWidth: scale(310),
        fontSize: scale(14),
        lineHeight: verticalScale(21),
        textAlign: 'center',
        marginTop: verticalScale(8),
        marginBottom: verticalScale(20),
    },
    primaryButton: {
        alignSelf: 'center',
        minWidth: scale(216),
        maxWidth: '100%',
        paddingHorizontal: scale(28),
    },
    secondaryButton: {
        alignSelf: 'center',
        marginTop: verticalScale(8),
    },
    securityNote: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: scale(5),
        marginTop: verticalScale(10),
    },
    securityText: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
    },
    featureCard: {
        borderRadius: scale(10),
        paddingBottom: verticalScale(4),
    },
    featureRow: {
        minHeight: verticalScale(72),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(12),
        paddingHorizontal: scale(16),
    },
    featureIcon: {
        width: scale(42),
        height: scale(42),
        borderRadius: scale(10),
        alignItems: 'center',
        justifyContent: 'center',
    },
    featureText: {
        flex: 1,
    },
    featureTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        fontWeight: '650',
        marginBottom: verticalScale(3),
    },
    featureDescription: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        lineHeight: verticalScale(17),
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: scale(70),
        marginRight: scale(16),
    },
});

export default HarborGuestState;
