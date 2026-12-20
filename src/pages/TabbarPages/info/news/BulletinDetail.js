import React, {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { moderateScale, scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import AnimatedActionIcon from '../../../../components/AnimatedActionIcon';
import ARKImageView from '../../../../components/ARKImageView';
import NativeHeaderSegmentControl from '../../../../components/NativeHeaderSegmentControl';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppShare } from '../../../../contexts/AppShareContext';
import { recordCampusRead } from '../../../../utils/campusSubscription';
import { openLink } from '../../../../utils/browser';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { trigger } from '../../../../utils/trigger';
import {
    WIDE_CONTENT_MAX_WIDTH,
    useWindowSizeClass,
} from '../../../../utils/windowSizeClass';
import { bulletinTitle } from '../utils/bulletinDisplay';
import { pickDefaultDetailLanguageIndex } from '../utils/umDetailLanguage';
import { useBulletinDetail } from '../utils/useBulletinDetail';
import BulletinBody, {
    collectBulletinImageUrls,
    resolveBulletinUrl,
} from './BulletinBody';

const BULLETIN_ORIGIN = 'https://e-bulletin.um.edu.mo/';
const LANGUAGE_OPTIONS = [
    { key: 'tc', label: '中', language: 'tc' },
    { key: 'en', label: 'EN', language: 'en' },
];

const categoryForLanguage = (category, language) => {
    if (typeof category !== 'string' || !category.trim()) {
        return '';
    }
    const parts = category.split(' / ').map(part => part.trim()).filter(Boolean);
    if (parts.length <= 1) {
        return parts[0] || '';
    }
    return language === 'en' ? parts[0] : parts[parts.length - 1];
};

const attachmentTitle = attachment => {
    const title = typeof attachment?.title === 'string' ? attachment.title.trim() : '';
    if (title) {
        return title;
    }
    const url = typeof attachment?.url === 'string' ? attachment.url : '';
    try {
        const name = new URL(url).pathname.split('/').filter(Boolean).pop();
        return name ? decodeURIComponent(name) : url;
    } catch {
        return url;
    }
};

const BulletinDetail = ({ route, navigation }) => {
    const bulletin = route?.params?.bulletin || {};
    const bulletinUrl = typeof bulletin.url === 'string' ? bulletin.url.trim() : '';
    const baseUrl = resolveBulletinUrl(bulletinUrl, BULLETIN_ORIGIN) || BULLETIN_ORIGIN;
    const { data, loading, error, retry } = useBulletinDetail(bulletin);
    const { t, i18n } = useTranslation();
    const { theme } = useTheme();
    const { openShare } = useAppShare();
    const insets = useSafeAreaInsets();
    const { width } = useWindowSizeClass();
    const imageViewerRef = useRef(null);
    const [languageIndex, setLanguageIndex] = useState(null);

    useLayoutEffect(() => {
        navigation?.setOptions?.({ headerTitle: t('公告') });
    }, [navigation, t]);

    useEffect(() => {
        setLanguageIndex(null);
    }, [bulletinUrl]);

    const sections = useMemo(() => (
        Array.isArray(data?.sections)
            ? data.sections.filter(section => (
                section
                && typeof section.html === 'string'
                && section.html.trim().length > 0
            ))
            : []
    ), [data?.sections]);
    const attachments = useMemo(() => (
        Array.isArray(data?.attachments)
            ? data.attachments.filter(attachment => (
                attachment
                && typeof attachment.url === 'string'
                && attachment.url.trim().length > 0
            ))
            : []
    ), [data?.attachments]);

    const hasTc = useMemo(
        () => sections.some(section => section.lang === 'tc'),
        [sections],
    );
    const hasEn = useMemo(
        () => sections.some(section => section.lang === 'en'),
        [sections],
    );
    const availability = useMemo(() => [hasTc, hasEn], [hasEn, hasTc]);
    const currentLanguage = i18n.resolvedLanguage || i18n.language;
    const defaultLanguageIndex = useMemo(
        () => pickDefaultDetailLanguageIndex(currentLanguage, availability),
        [availability, currentLanguage],
    );
    const activeLanguageIndex = languageIndex !== null && availability[languageIndex]
        ? languageIndex
        : defaultLanguageIndex;
    const activeLanguage = activeLanguageIndex === 1 ? 'en' : 'tc';

    const languageOptions = useMemo(() => (
        LANGUAGE_OPTIONS
            .filter(option => availability[option.language === 'en' ? 1 : 0])
            .map(option => ({
                ...option,
                langIndex: option.language === 'en' ? 1 : 0,
            }))
    ), [availability]);
    const selectedSegmentIndex = Math.max(
        languageOptions.findIndex(option => option.langIndex === activeLanguageIndex),
        0,
    );

    const displayedSections = useMemo(() => {
        const matched = sections.filter(section => (
            section.lang === activeLanguage || section.lang === 'all'
        ));
        return matched.length > 0 ? matched : sections;
    }, [activeLanguage, sections]);

    const displayedImageUrls = useMemo(() => (
        collectBulletinImageUrls(
            displayedSections.map(section => section.html).join('\n'),
            baseUrl,
        )
    ), [baseUrl, displayedSections]);

    const pageHorizontalPadding = scale(12);
    const cardHorizontalPadding = scale(16);
    const contentWidth = Math.max(
        scale(220),
        Math.min(width || 390, WIDE_CONTENT_MAX_WIDTH)
            - pageHorizontalPadding * 2
            - cardHorizontalPadding * 2 - StyleSheet.hairlineWidth * 2,
    );

    const displayTitle = bulletinTitle(bulletin, activeLanguage) || t('公告');
    const category = categoryForLanguage(bulletin.category, activeLanguage);
    const eyebrow = [category, bulletin.department].filter(Boolean).join(' · ');
    const date = typeof bulletin.date === 'string' ? bulletin.date.trim() : '';
    const restricted = Boolean(data?.restricted);

    useEffect(() => {
        if (!restricted && (sections.length || attachments.length)) {
            recordCampusRead('um_bulletin', bulletin.id);
        }
    }, [bulletin.id, restricted, sections.length, attachments.length]);

    const openBulletinUrl = useCallback((rawUrl, source, fullScreen = true) => {
        const target = resolveBulletinUrl(rawUrl, baseUrl);
        if (
            !target
            || target.startsWith('#')
            || /^(?:javascript|data|blob):/i.test(target)
        ) {
            return;
        }
        trigger();
        logToFirebase('funcUse', { funcName: 'um_bulletin', source });
        if (/^https?:\/\//i.test(target)) {
            openLink({ URL: target, mode: fullScreen ? 'fullScreen' : undefined });
        } else {
            openLink(target);
        }
    }, [baseUrl]);

    const handleOpenOriginal = useCallback(() => {
        openBulletinUrl(bulletinUrl, 'bulletin_detail_original');
    }, [bulletinUrl, openBulletinUrl]);

    const handleOpenContentLink = useCallback(url => {
        openBulletinUrl(url, 'bulletin_detail_link');
    }, [openBulletinUrl]);

    const handleOpenAttachment = useCallback(attachment => {
        openBulletinUrl(attachment?.url, 'bulletin_detail_attachment');
    }, [openBulletinUrl]);

    const handleOpenImage = useCallback(index => {
        trigger();
        imageViewerRef.current?.handleOpenImage(index);
    }, []);

    const handleShare = useCallback(() => {
        if (!bulletinUrl) {
            return;
        }
        trigger();
        logToFirebase('funcUse', { funcName: 'um_bulletin', source: 'bulletin_detail_share' });
        openShare({ title: displayTitle, url: bulletinUrl });
    }, [bulletinUrl, displayTitle, openShare]);

    const handleRetry = useCallback(() => {
        trigger();
        retry();
    }, [retry]);

    const handleLanguageChange = useCallback(segmentIndex => {
        const option = languageOptions[segmentIndex];
        if (!option || option.langIndex === activeLanguageIndex) {
            return;
        }
        trigger('selection');
        setLanguageIndex(option.langIndex);
    }, [activeLanguageIndex, languageOptions]);

    const renderStateCard = ({ icon, title, hint, actions = [] }) => (
        <View
            style={[
                styles.stateCard,
                { backgroundColor: theme.white, borderColor: theme.tonal.primary15 },
                theme.viewShadow,
            ]}>
            <View style={[styles.stateIconWrap, { backgroundColor: theme.tonal.primary15 }]}>
                <PhosphorFeatureIcon weight="duotone" name={icon} size={scale(26)} color={theme.themeColor} />
            </View>
            <Text style={[styles.stateTitle, { color: theme.black.main }]}>
                {title}
            </Text>
            {hint ? (
                <Text style={[styles.stateHint, { color: theme.black.third }]}>
                    {hint}
                </Text>
            ) : null}
            {actions.length > 0 ? (
                <View style={styles.stateActions}>
                    {actions.map(action => (
                        <ScalePressable
                            key={action.label}
                            accessibilityRole="button"
                            accessibilityLabel={action.label}
                            disabled={action.disabled}
                            onPress={action.onPress}
                            style={[
                                action.primary ? styles.primaryButton : styles.secondaryButton,
                                {
                                    backgroundColor: action.primary
                                        ? theme.tonal.primary15
                                        : theme.white,
                                    borderColor: theme.tonal.primary30,
                                    opacity: action.disabled ? 0.5 : 1,
                                },
                            ]}>
                            {action.icon ? (
                                <PhosphorFeatureIcon
                                    weight="regular"
                                    name={action.icon}
                                    size={scale(17)}
                                    color={theme.themeColor}
                                />
                            ) : null}
                            <Text style={[styles.actionButtonText, { color: theme.themeColor }]}>
                                {action.label}
                            </Text>
                        </ScalePressable>
                    ))}
                </View>
            ) : null}
        </View>
    );

    let body;
    if (loading) {
        body = (
            <View
                style={[
                    styles.loadingCard,
                    { backgroundColor: theme.white, borderColor: theme.tonal.primary15 },
                    theme.viewShadow,
                ]}>
                <ActivityIndicator color={theme.themeColor} />
                <Text style={[styles.loadingText, { color: theme.black.third }]}>
                    {t('正在載入公告')}
                </Text>
            </View>
        );
    } else if (error) {
        body = renderStateCard({
            icon: 'warning-circle',
            title: t('公告載入失敗'),
            hint: t('請檢查網絡後再試'),
            actions: [
                {
                    label: t('重試'),
                    icon: 'arrow-clockwise',
                    primary: true,
                    onPress: handleRetry,
                },
                {
                    label: t('查看原文'),
                    icon: 'arrow-square-out',
                    onPress: handleOpenOriginal,
                    disabled: !bulletinUrl,
                },
            ],
        });
    } else if (restricted) {
        body = renderStateCard({
            icon: 'lock',
            title: t('此公告需登入 UMPASS 查看完整內容'),
            actions: [
                {
                    label: t('查看原文'),
                    icon: 'arrow-square-out',
                    primary: true,
                    onPress: handleOpenOriginal,
                    disabled: !bulletinUrl,
                },
            ],
        });
    } else if (displayedSections.length === 0 && attachments.length === 0) {
        body = renderStateCard({
            icon: 'file-text',
            title: t('此公告暫無內容'),
            actions: [
                {
                    label: t('查看原文'),
                    icon: 'arrow-square-out',
                    primary: true,
                    onPress: handleOpenOriginal,
                    disabled: !bulletinUrl,
                },
            ],
        });
    } else {
        body = (
            <>
                {displayedSections.length > 0 ? (
                    <View
                        style={[
                            styles.contentCard,
                            { backgroundColor: theme.white, borderColor: theme.tonal.primary15 },
                            theme.viewShadow,
                        ]}>
                        {displayedSections.map((section, index) => (
                            <View key={`${section.lang}-${index}`}>
                                {index > 0 ? (
                                    <View
                                        style={[
                                            styles.sectionDivider,
                                            { backgroundColor: theme.tonal.primary15 },
                                        ]}
                                    />
                                ) : null}
                                <BulletinBody
                                    section={section}
                                    baseUrl={baseUrl}
                                    contentWidth={contentWidth}
                                    imageUrls={displayedImageUrls}
                                    onOpenImage={handleOpenImage}
                                    onOpenLink={handleOpenContentLink}
                                />
                            </View>
                        ))}
                    </View>
                ) : null}

                {attachments.length > 0 ? (
                    <View
                        style={[
                            styles.attachmentCard,
                            { backgroundColor: theme.white, borderColor: theme.tonal.primary15 },
                            theme.viewShadow,
                        ]}>
                        <Text style={[styles.attachmentHeading, { color: theme.black.main }]}>
                            {t('附件')}
                        </Text>
                        {attachments.map((attachment, index) => {
                            const title = attachmentTitle(attachment);
                            return (
                                <View key={`${attachment.url}-${index}`}>
                                    {index > 0 ? (
                                        <View
                                            style={[
                                                styles.attachmentDivider,
                                                { backgroundColor: theme.tonal.primary15 },
                                            ]}
                                        />
                                    ) : null}
                                    <ScalePressable
                                        accessibilityRole="link"
                                        accessibilityLabel={[t('附件'), title].filter(Boolean).join('：')}
                                        onPress={() => handleOpenAttachment(attachment)}
                                        style={styles.attachmentRow}>
                                        <View
                                            style={[
                                                styles.attachmentIconWrap,
                                                { backgroundColor: theme.tonal.primary15 },
                                            ]}>
                                            <PhosphorFeatureIcon
                                                weight="regular"
                                                name="file-text"
                                                size={scale(20)}
                                                color={theme.themeColor}
                                            />
                                        </View>
                                        <Text
                                            style={[styles.attachmentTitle, { color: theme.black.main }]}
                                            numberOfLines={2}>
                                            {title}
                                        </Text>
                                        <PhosphorFeatureIcon
                                            weight="regular"
                                            name="arrow-square-out"
                                            size={scale(18)}
                                            color={theme.black.third}
                                        />
                                    </ScalePressable>
                                </View>
                            );
                        })}
                    </View>
                ) : null}
            </>
        );
    }

    return (
        <View style={[styles.root, { backgroundColor: theme.bg_color }]}>
            <ScrollView
                contentInsetAdjustmentBehavior="automatic"
                contentContainerStyle={{ paddingBottom: insets.bottom + verticalScale(36) }}>
                <View style={[styles.shell, { maxWidth: WIDE_CONTENT_MAX_WIDTH }]}>
                    <View style={styles.headerBlock}>
                        <Text
                            style={[styles.eyebrow, { color: theme.themeColor }]}
                            numberOfLines={2}>
                            {eyebrow || t('公告')}
                        </Text>
                        <Text
                            style={[styles.title, { color: theme.black.main }]}
                            selectable
                            textBreakStrategy="balanced">
                            {displayTitle}
                        </Text>
                        {date ? (
                            <Text style={[styles.date, { color: theme.black.third }]}>
                                {date}
                            </Text>
                        ) : null}

                        <View style={styles.toolbar}>
                            {languageOptions.length > 1 ? (
                                <NativeHeaderSegmentControl
                                    options={languageOptions}
                                    selectedIndex={selectedSegmentIndex}
                                    onChange={handleLanguageChange}
                                    compact
                                />
                            ) : <View />}
                            <View style={styles.actions}>
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t('分享')}
                                    disabled={!bulletinUrl}
                                    onPress={handleShare}
                                    style={[
                                        styles.actionButton,
                                        { backgroundColor: theme.tonal.primary15 },
                                        !bulletinUrl && styles.disabled,
                                    ]}>
                                    <AnimatedActionIcon
                                        name="share"
                                        size={scale(16)}
                                        color={theme.themeColor}
                                    />
                                    <Text style={[styles.actionButtonText, { color: theme.themeColor }]}>
                                        {t('分享')}
                                    </Text>
                                </ScalePressable>
                                <ScalePressable
                                    accessibilityRole="link"
                                    accessibilityLabel={t('查看原文')}
                                    disabled={!bulletinUrl}
                                    onPress={handleOpenOriginal}
                                    style={[
                                        styles.actionButton,
                                        {
                                            backgroundColor: theme.white,
                                            borderColor: theme.tonal.primary30,
                                        },
                                        !bulletinUrl && styles.disabled,
                                    ]}>
                                    <AnimatedActionIcon
                                        name="open"
                                        size={scale(16)}
                                        color={theme.themeColor}
                                    />
                                    <Text style={[styles.actionButtonText, { color: theme.themeColor }]}>
                                        {t('查看原文')}
                                    </Text>
                                </ScalePressable>
                            </View>
                        </View>
                    </View>

                    {body}
                </View>
            </ScrollView>
            <ARKImageView ref={imageViewerRef} imageUrls={displayedImageUrls} />
        </View>
    );
};

const styles = StyleSheet.create({
    root: {
        flex: 1,
    },
    shell: {
        width: '100%',
        alignSelf: 'center',
    },
    headerBlock: {
        paddingHorizontal: scale(16),
        paddingTop: verticalScale(10),
        paddingBottom: verticalScale(4),
    },
    eyebrow: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(12),
        fontWeight: '600',
        lineHeight: moderateScale(17),
        marginBottom: verticalScale(4),
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(22),
        fontWeight: '700',
        lineHeight: moderateScale(30),
        letterSpacing: scale(-0.3),
    },
    date: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(12),
        fontWeight: '500',
        marginTop: verticalScale(8),
    },
    toolbar: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: scale(8),
        marginTop: verticalScale(12),
    },
    actions: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: scale(8),
    },
    actionButton: {
        minHeight: scale(34),
        paddingHorizontal: scale(11),
        borderRadius: scale(12),
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'transparent',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: scale(5),
    },
    actionButtonText: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(13),
        fontWeight: '600',
    },
    disabled: {
        opacity: 0.5,
    },
    contentCard: {
        marginHorizontal: scale(12),
        marginTop: verticalScale(10),
        paddingHorizontal: scale(16),
        paddingVertical: verticalScale(14),
        borderRadius: scale(14),
        borderWidth: StyleSheet.hairlineWidth,
    },
    sectionDivider: {
        height: StyleSheet.hairlineWidth,
        marginVertical: verticalScale(14),
    },
    attachmentCard: {
        marginHorizontal: scale(12),
        marginTop: verticalScale(12),
        paddingHorizontal: scale(16),
        paddingTop: verticalScale(14),
        paddingBottom: verticalScale(6),
        borderRadius: scale(14),
        borderWidth: StyleSheet.hairlineWidth,
    },
    attachmentHeading: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(16),
        fontWeight: '700',
        marginBottom: verticalScale(4),
    },
    attachmentRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(10),
        paddingVertical: verticalScale(10),
    },
    attachmentIconWrap: {
        width: scale(38),
        height: scale(38),
        borderRadius: scale(11),
        alignItems: 'center',
        justifyContent: 'center',
    },
    attachmentTitle: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: moderateScale(14),
        fontWeight: '500',
        lineHeight: moderateScale(20),
    },
    attachmentDivider: {
        height: StyleSheet.hairlineWidth,
    },
    loadingCard: {
        marginHorizontal: scale(12),
        marginTop: verticalScale(10),
        paddingHorizontal: scale(20),
        paddingVertical: verticalScale(32),
        borderRadius: scale(14),
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
        gap: verticalScale(10),
    },
    loadingText: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(14),
    },
    stateCard: {
        marginHorizontal: scale(12),
        marginTop: verticalScale(10),
        paddingHorizontal: scale(20),
        paddingVertical: verticalScale(30),
        borderRadius: scale(16),
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
    },
    stateIconWrap: {
        width: scale(52),
        height: scale(52),
        borderRadius: scale(26),
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: verticalScale(14),
    },
    stateTitle: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(16),
        fontWeight: '700',
        lineHeight: moderateScale(23),
        textAlign: 'center',
    },
    stateHint: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(13),
        lineHeight: moderateScale(19),
        textAlign: 'center',
        marginTop: verticalScale(6),
    },
    stateActions: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: scale(9),
        marginTop: verticalScale(18),
    },
    primaryButton: {
        minHeight: scale(38),
        paddingHorizontal: scale(16),
        borderRadius: scale(12),
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: scale(6),
    },
    secondaryButton: {
        minHeight: scale(38),
        paddingHorizontal: scale(16),
        borderRadius: scale(12),
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: scale(6),
    },
});

export default BulletinDetail;
