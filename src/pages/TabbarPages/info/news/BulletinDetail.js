import React, {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { moderateScale, scale, verticalScale } from 'react-native-size-matters';

import { FileText } from 'phosphor-react-native/src/icons/FileText';
import { Lock } from 'phosphor-react-native/src/icons/Lock';
import { WarningCircle } from 'phosphor-react-native/src/icons/WarningCircle';
import Text from '../../../../components/AppText';
import PageState from '../../../../components/PageState';
import AnimatedActionIcon from '../../../../components/AnimatedActionIcon';
import ARKImageView from '../../../../components/ARKImageView';
import { getDeepLinkShareHeaderOptions } from '../../../../components/DeepLinkShareButton';
import SegmentedTabControl from '../../../../components/SegmentedTabControl';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppShare } from '../../../../contexts/AppShareContext';
import { useOpenAppLink } from '../../../../navigation/useOpenAppLink';
import { ARK_UM_BULLETIN_SHARE_URL } from '../../../../utils/pathMap';
import { recordCampusRead } from '../../../../utils/campusSubscription';
import { openLink } from '../../../../utils/browser';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import {
    WIDE_CONTENT_MAX_WIDTH,
    useWindowSizeClass,
} from '../../../../utils/windowSizeClass';
import { bulletinTitle } from '../utils/bulletinDisplay';
import { readCachedBulletins } from '../utils/umBulletins';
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
    const sharedId = route.params?.bulletinId;
    const id = Number(sharedId);
    const [cachedBulletin, setCachedBulletin] = useState(null);
    const fromLink = sharedId != null && Number.isSafeInteger(id) && id > 0;
    useEffect(() => {
        if (!fromLink) {return;}
        let active = true;
        // 標題及部門可從本機列表補回，正文毋須等列表載入。
        readCachedBulletins().then(items => {
            if (active) {setCachedBulletin(items.find(item => item.id === id));}
        }).catch(() => {});
        return () => { active = false; };
    }, [fromLink, id]);
    const bulletin = sharedId == null ? route.params?.bulletin || {} : fromLink ? {
        ...(cachedBulletin?.id === id ? cachedBulletin : {}),
        id,
        url: `${BULLETIN_ORIGIN}notice/${id}/`,
    } : {};
    const bulletinUrl = typeof bulletin.url === 'string' ? bulletin.url.trim() : '';
    const baseUrl = resolveBulletinUrl(bulletinUrl, BULLETIN_ORIGIN) || BULLETIN_ORIGIN;
    const { data, loading, error, retry } = useBulletinDetail(bulletin);
    const { t, i18n } = useTranslation();
    const { theme } = useTheme();
    const { openShare } = useAppShare();
    const openAppLink = useOpenAppLink(navigation);
    const insets = useSafeAreaInsets();
    const { width } = useWindowSizeClass();
    const imageViewerRef = useRef(null);
    const [languageIndex, setLanguageIndex] = useState(null);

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

    const displayTitle = bulletinTitle(bulletin, activeLanguage) || data?.title || t('公告');
    const category = categoryForLanguage(bulletin.category, activeLanguage);
    const eyebrow = [category, bulletin.department].filter(Boolean).join(' · ');
    const date = typeof bulletin.date === 'string' ? bulletin.date.trim() : '';
    const restricted = Boolean(data?.restricted);
    const showLanguage = languageOptions.length > 1;
    const showOriginal = Boolean(bulletinUrl && !error && !restricted && (loading || displayedSections.length || attachments.length));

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
        if (openAppLink(target)) {return;}
        logToFirebase('funcUse', { funcName: 'um_bulletin', source });
        if (/^https?:\/\//i.test(target)) {
            openLink({ URL: target, mode: fullScreen ? 'fullScreen' : undefined });
        } else {
            openLink(target);
        }
    }, [baseUrl, openAppLink]);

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
        imageViewerRef.current?.handleOpenImage(index);
    }, []);

    const handleShare = useCallback(() => {
        if (!bulletinUrl) {
            return;
        }
        logToFirebase('funcUse', { funcName: 'um_bulletin', source: 'bulletin_detail_share' });
        openShare({
            title: displayTitle,
            summary: [bulletin.department, date, restricted ? category : displayedSections[0]?.html || category].filter(Boolean).join(' · '),
            url: bulletin.id ? ARK_UM_BULLETIN_SHARE_URL(bulletin.id) : bulletinUrl,
            originalUrl: bulletin.id ? bulletinUrl : undefined,
        });
    }, [bulletin.department, bulletin.id, bulletinUrl, category, date, displayedSections, displayTitle, openShare, restricted]);

    useLayoutEffect(() => {
        navigation?.setOptions?.({
            headerTitle: t('公告'),
            ...(bulletinUrl ? getDeepLinkShareHeaderOptions({
                accessibilityLabel: t('分享'),
                onPress: handleShare,
                themeColor: theme.black.main,
            }) : { headerRight: undefined, unstable_headerRightItems: undefined }),
        });
    }, [bulletinUrl, handleShare, navigation, t, theme.black.main]);

    const handleRetry = useCallback(() => {
        retry();
    }, [retry]);

    const handleLanguageChange = useCallback(segmentIndex => {
        const option = languageOptions[segmentIndex];
        if (!option || option.langIndex === activeLanguageIndex) {
            return;
        }
        setLanguageIndex(option.langIndex);
    }, [activeLanguageIndex, languageOptions]);

    let body;
    if (loading) {
        body = <PageState loading tone="pink" description={t('正在載入公告')} />;
    } else if (error) {
        body = (
            <PageState
                tone="pink"
                icon={WarningCircle}
                title={t('公告載入失敗')}
                description={t('請檢查網絡後再試')}
                actionLabel={t('重試')}
                onAction={handleRetry}
                secondaryLabel={t('查看原文')}
                onSecondaryAction={handleOpenOriginal}
                secondaryDisabled={!bulletinUrl}
                secondaryIcon={<AnimatedActionIcon name="open" size={scale(17)} color={theme.accentForeground} />}
            />
        );
    } else if (restricted || (displayedSections.length === 0 && attachments.length === 0)) {
        body = (
            <PageState
                tone="pink"
                icon={restricted ? Lock : FileText}
                title={restricted ? t('此公告需登入 UMPASS 查看完整內容') : t('此公告暫無內容')}
                actionLabel={t('查看原文')}
                onAction={handleOpenOriginal}
                actionDisabled={!bulletinUrl}
                actionIcon={<AnimatedActionIcon name="open" size={scale(17)} color={theme.trueWhite} />}
            />
        );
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

                        {showLanguage || showOriginal ? (
                            <View style={styles.toolbar}>
                                {showLanguage ? (
                                    <SegmentedTabControl
                                        options={languageOptions}
                                        selectedIndex={selectedSegmentIndex}
                                        onChange={handleLanguageChange}
                                        compact
                                        inset
                                    />
                                ) : null}
                                {showOriginal ? (
                                    <ScalePressable
                                        accessibilityRole="link"
                                        accessibilityLabel={t('查看原文')}
                                        onPress={handleOpenOriginal}
                                        style={styles.originalLink}>
                                        <Text style={[styles.actionButtonText, { color: theme.themeColor }]}>
                                            {t('查看原文')}
                                        </Text>
                                        <AnimatedActionIcon
                                            name="open"
                                            size={scale(16)}
                                            color={theme.themeColor}
                                        />
                                    </ScalePressable>
                                ) : null}
                            </View>
                        ) : null}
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
        alignItems: 'center',
        gap: scale(8),
        marginTop: verticalScale(8),
    },
    originalLink: {
        minHeight: 44,
        marginLeft: 'auto',
        flexShrink: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
    },
    actionButtonText: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: moderateScale(13),
        fontWeight: '600',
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
});

export default BulletinDetail;
