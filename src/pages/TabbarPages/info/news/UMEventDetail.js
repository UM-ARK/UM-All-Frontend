import { recordCampusRead } from '../../../../utils/campusSubscription';
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Platform,
    StyleSheet,
    View,
} from 'react-native';
import moment from 'moment-timezone';
import Animated, {
    FadeInUp,
    useAnimatedScrollHandler,
    useSharedValue,
} from 'react-native-reanimated';
import {
    moderateScale,
    scale,
    verticalScale,
} from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import { CloudSlash } from 'phosphor-react-native/src/icons/CloudSlash';
import PageState from '../../../../components/PageState';
import ARKImageView from '../../../../components/ARKImageView';
import HyperlinkText from '../../../../components/HyperlinkText';
import ScalePressable from '../../../../components/ScalePressable';
import NativeHeaderSegmentControl from '../../../../components/NativeHeaderSegmentControl';
import {
    uiStyle,
    useTheme,
} from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { useAppShare } from '../../../../contexts/AppShareContext';
import { ARK_UM_EVENT_SHARE_URL } from '../../../../utils/pathMap';
import { getVenueBuilding, useCampusBuildings } from '../../../../utils/campusMapLink';
import { extractArkEventId, fetchUmEventMeta } from '../../../../utils/umEventDiscussion';
import {
    DetailHeroSection,
    useEventHeroLayout,
    useImmersiveHeroChrome,
} from '../components/DetailHeroLayout';
import useCampusFavoriteHeader from '../components/useCampusFavoriteHeader';
import { pickDefaultDetailLanguageIndex } from '../utils/umDetailLanguage';
import { getUmOriginalUrl } from '../utils/umOriginalUrl';
import { syncCampusFavorites } from '../utils/campusFavorites';
import UMEventDiscussionSection, {
    UMEventDiscussionBar,
    useUmEventDiscussion,
    useEventDiscussionActions,
} from './UMEventDiscussionSection';

const EMPTY_PLACEHOLDER_PATTERN = /^[\s\-–—/\\|.·•_]+$/;
const PLACEHOLDER_TEXTS = new Set(['n/a', 'na', 'nil', 'null']);

const hasMeaningfulValue = value => {
    if (Array.isArray(value)) {
        return value.some(item => hasMeaningfulValue(item));
    }
    const text = String(value ?? '').trim();
    if (!text) {
        return false;
    }
    if (EMPTY_PLACEHOLDER_PATTERN.test(text)) {
        return false;
    }
    return !PLACEHOLDER_TEXTS.has(text.toLowerCase());
};

const LANGUAGE_LABELS = {
    detailTitle: ['活動詳情', 'Event details', 'Detalhes do evento'],
    contactTitle: ['聯絡方式', 'Contact', 'Contacto'],
    date: ['日期', 'Date', 'Data'],
    time: ['時間', 'Time', 'Horário'],
    event: ['校園活動', 'Campus event', 'Evento no campus'],
};

const DETAIL_CONFIG = [
    {
        key: 'speaker',
        icon: 'microphone',
        labels: ['講者', 'Speaker', 'Orador'],
        hyperlink: false,
    },
    {
        key: 'venue',
        icon: 'map-pin',
        labels: ['地點', 'Venue', 'Local'],
        hyperlink: true,
    },
    {
        key: 'language',
        icon: 'translate',
        labels: ['語言', 'Language', 'Língua'],
        tags: true,
    },
    {
        key: 'targetAudience',
        icon: 'users',
        labels: ['對象', 'Target audience', 'Audiência-alvo'],
        hyperlink: false,
    },
    {
        key: 'organiser',
        icon: 'building',
        labels: ['主辦單位', 'Organiser', 'Organizador'],
        hyperlink: false,
    },
    {
        key: 'coorganiser',
        icon: 'tree-structure',
        labels: ['協辦單位', 'Co-organiser', 'Co-organizador'],
        hyperlink: false,
    },
    {
        key: 'content',
        icon: 'file-text',
        labels: ['詳情', 'Details', 'Detalhes'],
        hyperlink: true,
        expanded: true,
    },
    {
        key: 'remark',
        icon: 'info',
        labels: ['備註', 'Remarks', 'Observação'],
        hyperlink: false,
        expanded: true,
    },
];

const CONTACT_CONFIG = [
    {
        key: 'contactName',
        icon: 'user',
        labels: ['名稱', 'Name', 'Nome'],
        hyperlink: false,
    },
    {
        key: 'contactPhone',
        icon: 'phone',
        labels: ['電話', 'Phone', 'Telefone'],
        hyperlink: false,
    },
    {
        key: 'contactFax',
        icon: 'printer',
        labels: ['傳真', 'Fax', 'Fax'],
        hyperlink: false,
    },
    {
        key: 'contactMail',
        icon: 'envelope',
        labels: ['電郵', 'E-mail', 'E-mail'],
        hyperlink: true,
    },
];

const createStyles = theme => {
    const {
        black,
        themeColor,
        tonal,
        viewShadow,
        white,
    } = theme;

    return StyleSheet.create({
        page: {
            flex: 1,
            backgroundColor: theme.bg_color,
        },
        contentWrapper: {
            marginTop: verticalScale(-30),
            paddingHorizontal: scale(14),
        },
        surfaceCard: {
            overflow: 'hidden',
            borderRadius: scale(18),
            backgroundColor: white,
            ...viewShadow,
        },
        titleCard: {
            padding: scale(18),
        },
        titleTopRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: verticalScale(10),
        },
        eyebrow: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontSize: moderateScale(11),
            fontWeight: '700',
            letterSpacing: scale(0.4),
        },
        title: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: moderateScale(22),
            fontWeight: '700',
            lineHeight: moderateScale(29),
        },
        scheduleCard: {
            flexDirection: 'row',
            marginTop: verticalScale(12),
            paddingVertical: verticalScale(14),
            paddingHorizontal: scale(14),
        },
        scheduleItem: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
        },
        scheduleDivider: {
            width: StyleSheet.hairlineWidth,
            marginHorizontal: scale(12),
            backgroundColor: theme.themeColorUltraLight,
        },
        scheduleIcon: {
            width: scale(28),
            marginRight: scale(8),
            alignItems: 'center',
            justifyContent: 'center',
        },
        scheduleText: {
            flex: 1,
            minWidth: 0,
        },
        scheduleLabel: {
            ...uiStyle.defaultText,
            marginBottom: verticalScale(2),
            color: black.third,
            fontSize: moderateScale(10),
            fontWeight: '600',
        },
        scheduleValue: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: moderateScale(13),
            fontWeight: '700',
            lineHeight: moderateScale(17),
        },
        sectionCard: {
            marginTop: verticalScale(12),
            paddingHorizontal: scale(16),
            paddingTop: verticalScale(16),
        },
        sectionHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingBottom: verticalScale(13),
        },
        sectionIcon: {
            marginRight: scale(8),
            alignItems: 'center',
            justifyContent: 'center',
        },
        sectionTitle: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: moderateScale(17),
            fontWeight: '700',
        },
        infoRow: {
            flexDirection: 'row',
            paddingVertical: verticalScale(12),
        },
        infoRowExpanded: {
            paddingBottom: verticalScale(15),
        },
        rowIcon: {
            width: scale(28),
            paddingTop: verticalScale(1),
            alignItems: 'flex-start',
        },
        rowContent: {
            flex: 1,
            minWidth: 0,
        },
        rowLabel: {
            ...uiStyle.defaultText,
            marginBottom: verticalScale(3),
            color: black.third,
            fontSize: moderateScale(11),
            fontWeight: '600',
        },
        rowValue: {
            ...uiStyle.defaultText,
            color: black.second,
            fontSize: moderateScale(14),
            fontWeight: '400',
            lineHeight: moderateScale(20),
        },
        rowValueExpanded: {
            lineHeight: moderateScale(22),
        },
        mapLink: {
            alignSelf: 'flex-start',
            paddingTop: verticalScale(7),
            paddingBottom: verticalScale(3),
        },
        mapLinkText: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontSize: moderateScale(14),
            fontWeight: '600',
        },
        separator: {
            height: StyleSheet.hairlineWidth,
            marginLeft: scale(28),
            backgroundColor: theme.themeColorUltraLight,
        },
        tagContainer: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: scale(6),
        },
        tag: {
            paddingHorizontal: scale(9),
            paddingVertical: verticalScale(4),
            borderRadius: scale(8),
            backgroundColor: tonal.primary15,
        },
        tagText: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontSize: moderateScale(11),
            fontWeight: '600',
        },
        contactCard: {},
        bottomSpacer: {
            height: verticalScale(40),
        },
    });
};

const SurfaceCard = React.memo(({ children, style }) => {
    const { theme } = useTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    return <View style={[styles.surfaceCard, style]}>{children}</View>;
});

const ScheduleCard = React.memo(
    ({ dateFrom, dateTo, mode, timeFrom, timeTo }) => {
        const { theme } = useTheme();
        const styles = useMemo(() => createStyles(theme), [theme]);
        const sameDay = moment(dateFrom).format('YYYY-MM-DD')
            === moment(dateTo).format('YYYY-MM-DD');
        const dateText = sameDay
            ? moment(dateFrom).format('YYYY.MM.DD')
            : `${moment(dateFrom).format('MM.DD')} – ${moment(dateTo).format('MM.DD')}`;
        const timeText = `${moment(timeFrom).format('HH:mm')} – ${moment(timeTo).format('HH:mm')}`;

        return (
            <SurfaceCard style={styles.scheduleCard}>
                <View style={styles.scheduleItem}>
                    <View style={styles.scheduleIcon}>
                        <PhosphorFeatureIcon
                            color={theme.themeColor}
                            name="calendar"
                            size={scale(20)}
                        />
                    </View>
                    <View style={styles.scheduleText}>
                        <Text style={styles.scheduleLabel}>
                            {LANGUAGE_LABELS.date[mode]}
                        </Text>
                        <Text style={styles.scheduleValue}>
                            {dateText}
                        </Text>
                    </View>
                </View>
                <View style={styles.scheduleDivider} />
                <View style={styles.scheduleItem}>
                    <View style={styles.scheduleIcon}>
                        <PhosphorFeatureIcon
                            color={theme.themeColor}
                            name="clock"
                            size={scale(20)}
                        />
                    </View>
                    <View style={styles.scheduleText}>
                        <Text style={styles.scheduleLabel}>
                            {LANGUAGE_LABELS.time[mode]}
                        </Text>
                        <Text style={styles.scheduleValue}>
                            {timeText}
                        </Text>
                    </View>
                </View>
            </SurfaceCard>
        );
    },
);

const SectionCard = React.memo(
    ({ children, delay, icon, style, title }) => {
        const { theme } = useTheme();
        const styles = useMemo(() => createStyles(theme), [theme]);

        return (
            <Animated.View
                entering={FadeInUp.delay(delay).duration(350)}>
                <SurfaceCard style={[styles.sectionCard, style]}>
                    <View style={styles.sectionHeader}>
                        <View style={styles.sectionIcon}>
                            <PhosphorFeatureIcon
                                color={theme.themeColor}
                                name={icon}
                                size={scale(20)}
                            />
                        </View>
                        <Text style={styles.sectionTitle}>{title}</Text>
                    </View>
                    {children}
                </SurfaceCard>
            </Animated.View>
        );
    },
);

const InfoRow = React.memo(
    ({
        buildingCode,
        expanded,
        hyperlink,
        icon,
        isLast,
        label,
        navigation,
        tags,
        value,
    }) => {
        const { theme } = useTheme();
        const { t } = useTranslation('features');
        const styles = useMemo(() => createStyles(theme), [theme]);
        const normalizedTags = useMemo(() => {
            if (!tags) {
                return [];
            }
            if (Array.isArray(value)) {
                return value.filter(Boolean);
            }
            return String(value)
                .split(/[,、;；/]/)
                .map(item => item.trim())
                .filter(Boolean);
        }, [tags, value]);

        const valueContent = tags ? (
            <View style={styles.tagContainer}>
                {normalizedTags.map(item => (
                    <View key={item} style={styles.tag}>
                        <Text style={styles.tagText}>{item}</Text>
                    </View>
                ))}
            </View>
        ) : (
            <Text
                selectable
                style={[
                    styles.rowValue,
                    expanded && styles.rowValueExpanded,
                ]}>
                {value}
            </Text>
        );

        return (
            <>
                <View
                    style={[
                        styles.infoRow,
                        expanded && styles.infoRowExpanded,
                    ]}>
                    <View style={styles.rowIcon}>
                        <PhosphorFeatureIcon
                            color={theme.themeColor}
                            name={icon}
                            size={scale(18)}
                        />
                    </View>
                    <View style={styles.rowContent}>
                        <Text style={styles.rowLabel}>{label}</Text>
                        {hyperlink && !tags ? (
                            <HyperlinkText
                                linkStyle={{ color: theme.themeColor }}
                                navigation={navigation}>
                                {valueContent}
                            </HyperlinkText>
                        ) : valueContent}
                        {buildingCode ? (
                            <ScalePressable
                                accessibilityRole="button"
                                hitSlop={scale(5)}
                                onPress={() => navigation.navigate('CampusMap', { buildingCode })}
                                style={styles.mapLink}>
                                <Text style={styles.mapLinkText}>
                                    {t('校園地圖')} · {buildingCode}
                                </Text>
                            </ScalePressable>
                        ) : null}
                    </View>
                </View>
                {!isLast ? <View style={styles.separator} /> : null}
            </>
        );
    },
);

const UMEventDetail = ({ navigation, route }) => {
    const { t } = useTranslation('harbor');
    const { data, arkEventId } = route.params || {};
    const [loaded, setLoaded] = useState(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (data) {
            return;
        }
        let active = true;
        fetchUmEventMeta({ arkEventId }).then(meta => {
            if (!active) {
                return;
            }
            if (meta?.event) {
                setLoaded({ arkEventId, data: meta.event, discussion: meta.discussion });
                return;
            }
            setLoaded({ arkEventId, failed: true });
        });
        return () => { active = false; };
    }, [arkEventId, data, attempt]);

    if (!data && (!loaded || loaded.arkEventId !== arkEventId)) {
        return <PageState fullPage loading tone="orange" />;
    }
    if (!data && loaded?.failed) {
        return (
            <PageState
                fullPage
                tone="orange"
                icon={CloudSlash}
                title={t('活動可能已下架，或網絡暫時無法連線。')}
                actionLabel={t('重試')}
                onAction={() => {
                    setLoaded(null);
                    setAttempt(value => value + 1);
                }}
            />
        );
    }
    return (
        <UMEventContent
            key={arkEventId || data?._id}
            navigation={navigation}
            route={data ? route : { ...route, params: loaded }}
        />
    );
};

const UMEventContent = ({ navigation, route }) => {
    const campusBuildings = useCampusBuildings();
    const { theme } = useTheme();
    const { openShare } = useAppShare();
    const { i18n, t } = useTranslation('harbor');
    const currentLanguage = i18n.resolvedLanguage || i18n.language;
    const styles = useMemo(() => createStyles(theme), [theme]);
    const imageScrollViewer = useRef(null);
    const scrollViewRef = useRef(null);
    const reducedMotion = useAppReducedMotion();
    const scrollY = useSharedValue(0);
    // 收藏先展示本機內容，再沿用討論區的詳情請求取得改期或取消資訊。
    const [favoriteMeta, setFavoriteMeta] = useState();
    const eventData = favoriteMeta?.event || route.params.data;
    const updateFavorite = useCallback(meta => {
        if (!meta?.event?.common || !Array.isArray(meta.event.details)) {
            setFavoriteMeta(null);
            return;
        }
        setFavoriteMeta(meta);
        syncCampusFavorites({ events: [meta.event], meta: { [meta.event.itemId]: meta } });
    }, []);
    const favoriteMessage = favoriteMeta === null ? t('未能更新活動，現顯示本機副本', { ns: 'common' })
        : favoriteMeta?.status === 'cancelled' ? t('活動已取消', { ns: 'common' })
            : favoriteMeta?.status === 'missing' ? t('校方目前未有列出此活動', { ns: 'common' }) : '';
    const initialArkEventId = useMemo(
        () => extractArkEventId(eventData, route.params),
        [eventData, route.params],
    );
    const {
        arkEventId,
        discussion,
        isPreviewLoading,
        preview,
        refreshMeta,
        topicId,
    } = useUmEventDiscussion({
        eventData,
        initialArkEventId,
        initialDiscussion: route.params?.discussion || null,
        onEventLoaded: route.params.fromCampusFavorites ? updateFavorite : undefined,
    });

    useEffect(() => {
        if (arkEventId) {recordCampusRead('um', arkEventId);}
    }, [arkEventId]);

    const parsedData = useMemo(() => {
        const result = {
            dateFrom: eventData.common.dateFrom,
            dateTo: eventData.common.dateTo,
            imageUrls: eventData.common.posterUrl
                ?.replace('http:', 'https:') || '',
            timeFrom: eventData.common.timeFrom,
            timeTo: eventData.common.timeTo,
        };
        const languages = ['cn', 'en', 'pt'];
        const dataKeys = [
            'title',
            'content',
            'organiser',
            'coorganiser',
            'venue',
            'targetAudience',
            'speaker',
            'remark',
            'language',
            'contactName',
            'contactPhone',
            'contactFax',
            'contactMail',
        ];

        languages.forEach(language => {
            dataKeys.forEach(key => {
                result[`${key}_${language}`] = '';
            });
        });

        eventData.details.forEach(item => {
            const language = {
                en_US: 'en',
                pt_PT: 'pt',
                zh_TW: 'cn',
            }[item.locale];
            if (!language) {
                return;
            }

            result[`title_${language}`] = item.title || '';
            result[`content_${language}`] = item.content || '';
            result[`organiser_${language}`] = item.organizedBys || '';
            result[`coorganiser_${language}`] = item.coorganizers || '';
            result[`venue_${language}`] = item.venues || '';
            result[`targetAudience_${language}`]
                = item.targetAudiences || '';
            result[`speaker_${language}`] = item.speakers || '';
            result[`remark_${language}`] = item.remark || '';
            result[`language_${language}`] = item.languages || '';
            result[`contactName_${language}`] = item.contactName || '';
            result[`contactPhone_${language}`] = item.contactPhone || '';
            result[`contactFax_${language}`] = item.contactFax || '';
            result[`contactMail_${language}`] = item.contactEmail || '';
        });

        return result;
    }, [eventData]);

    const eventLayout = useEventHeroLayout(parsedData.imageUrls);

    const languageMode = useMemo(() => [
        {
            locale: 'cn',
            available: Boolean(parsedData.title_cn),
            name: '中',
        },
        {
            locale: 'en',
            available: Boolean(parsedData.title_en),
            name: 'EN',
        },
        {
            locale: 'pt',
            available: Boolean(parsedData.title_pt),
            name: 'PT',
        },
    ], [parsedData]);

    // 僅含可用語言；保留 langIndex 對應 labels／資料索引
    const languageSegmentOptions = useMemo(() => (
        languageMode
            .map((item, langIndex) => ({ ...item, langIndex }))
            .filter(item => item.available)
            .map(item => ({
                key: item.locale,
                label: item.name,
                langIndex: item.langIndex,
            }))
    ), [languageMode]);

    const defaultLanguage = useMemo(
        () => pickDefaultDetailLanguageIndex(
            currentLanguage,
            languageMode.map(item => item.available),
        ),
        [currentLanguage, languageMode],
    );

    const [selectedLanguage, setSelectedLanguage] = useState(
        () => defaultLanguage,
    );
    const locale = languageMode[selectedLanguage]?.locale || 'cn';

    const languageSegmentSelectedIndex = useMemo(() => {
        const i = languageSegmentOptions.findIndex(
            o => o.langIndex === selectedLanguage,
        );
        return i >= 0 ? i : 0;
    }, [languageSegmentOptions, selectedLanguage]);

    const details = useMemo(() => DETAIL_CONFIG
        .map(item => ({
            ...item,
            label: item.labels[selectedLanguage],
            value: parsedData[`${item.key}_${locale}`],
        }))
        .filter(item => hasMeaningfulValue(item.value)),
        [locale, parsedData, selectedLanguage]);

    const contacts = useMemo(() => CONTACT_CONFIG
        .map(item => ({
            ...item,
            label: item.labels[selectedLanguage],
            value: parsedData[`${item.key}_${locale}`],
        }))
        .filter(item => hasMeaningfulValue(item.value)),
        [locale, parsedData, selectedLanguage]);

    const eventTopicTitle = useMemo(
        () => parsedData[`title_${locale}`] || parsedData.title_cn || parsedData.title_en || '',
        [locale, parsedData],
    );
    const shareEvent = useCallback(() => {
        const { dateFrom, dateTo, timeFrom, timeTo } = parsedData;
        const dates = [dateFrom, dateTo].filter(Boolean).map(value => moment(value)).filter(value => value.isValid())
            .map(value => value.format('YYYY.MM.DD'));
        const times = [timeFrom, timeTo].filter(Boolean).map(value => moment(value)).filter(value => value.isValid())
            .map(value => value.format('HH:mm'));
        openShare({
            title: eventTopicTitle,
            summary: [
                [...new Set(dates)].join(' – '),
                [...new Set(times)].join(' – '),
                parsedData['venue_' + locale],
                parsedData['organiser_' + locale],
                parsedData['content_' + locale],
            ].filter(Boolean).join(' · '),
            url: ARK_UM_EVENT_SHARE_URL(arkEventId),
            originalUrl: getUmOriginalUrl(eventData, locale),
        });
    }, [arkEventId, eventData, eventTopicTitle, locale, openShare, parsedData]);
    const headerActions = useCampusFavoriteHeader('event', eventData, arkEventId);
    const { topFadeHeight } = useImmersiveHeroChrome({
        canShare: Boolean(arkEventId && eventTopicTitle),
        clearPosterTop: eventLayout.clearPosterTop,
        headerActions,
        heroHeight: eventLayout.heroHeight,
        navigation,
        onShare: shareEvent,
        scrollY,
        shareAccessibilityLabel: t('分享', { ns: 'common' }),
    });
    const {
        discussionBarHeight, setDiscussionBarHeight,
        handleDiscussionCompose, handleOpenDiscussionTopic, handleScrollToDiscussion,
    } = useEventDiscussionActions({
        arkEventId, eventTopicTitle, navigation, preview, refreshMeta, topicId,
        scrollViewRef, reducedMotion,
    });

    const scrollHandler = useAnimatedScrollHandler({
        onScroll: event => {
            scrollY.value = event.contentOffset.y;
        },
    });

    const handleLanguageSelect = useCallback(segIdx => {
        const opt = languageSegmentOptions[segIdx];
        if (!opt || opt.langIndex === selectedLanguage) {
            return;
        }
        setSelectedLanguage(opt.langIndex);
    }, [languageSegmentOptions, selectedLanguage]);

    const handleImagePress = useCallback(options => {
        imageScrollViewer.current?.handleOpenImage(0, options);
    }, []);

    return (
        <View style={styles.page}>
            <ARKImageView
                ref={imageScrollViewer}
                imageUrls={parsedData.imageUrls}
            />
            <Animated.ScrollView
                ref={scrollViewRef}
                automaticallyAdjustsScrollIndicatorInsets={false}
                contentInsetAdjustmentBehavior="never"
                onScroll={scrollHandler}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}>
                <DetailHeroSection
                    accessibilityLabel={t('查看活動海報大圖', { ns: 'common' })}
                    coverTransitionTag={route.params.coverTransitionTag}
                    eventLayout={eventLayout}
                    heroHeight={eventLayout.heroHeight}
                    reducedMotion={reducedMotion}
                    imageUrl={parsedData.imageUrls}
                    onImagePress={handleImagePress}
                    scrollY={scrollY}
                    topFadeHeight={topFadeHeight}
                />

                <View style={styles.contentWrapper}>
                    <Animated.View
                        entering={FadeInUp.delay(80).duration(350)}>
                        <SurfaceCard style={styles.titleCard}>
                            <View style={styles.titleTopRow}>
                                <Text style={styles.eyebrow}>
                                    {LANGUAGE_LABELS.event[selectedLanguage]}
                                </Text>
                                {languageSegmentOptions.length > 0 ? (
                                    <NativeHeaderSegmentControl
                                        compact
                                        onChange={handleLanguageSelect}
                                        options={languageSegmentOptions}
                                        selectedIndex={
                                            languageSegmentSelectedIndex
                                        }
                                    />
                                ) : null}
                            </View>
                            <Text selectable style={styles.title}>
                                {parsedData[`title_${locale}`]}
                            </Text>
                            {favoriteMessage ? (
                                <Text style={[uiStyle.defaultText, { color: theme.unreadForeground, fontSize: scale(14), marginTop: scale(8) }]}>
                                    {favoriteMessage}
                                </Text>
                            ) : null}
                        </SurfaceCard>
                    </Animated.View>

                    <Animated.View
                        entering={FadeInUp.delay(140).duration(350)}>
                        <ScheduleCard
                            dateFrom={parsedData.dateFrom}
                            dateTo={parsedData.dateTo}
                            mode={selectedLanguage}
                            timeFrom={parsedData.timeFrom}
                            timeTo={parsedData.timeTo}
                        />
                    </Animated.View>

                    {details.length > 0 ? (
                        <SectionCard
                            delay={200}
                            icon="list"
                            title={
                                LANGUAGE_LABELS.detailTitle[selectedLanguage]
                            }>
                            {details.map((item, index) => (
                                <InfoRow
                                    buildingCode={item.key === 'venue' ? getVenueBuilding(item.value, campusBuildings) : null}
                                    expanded={item.expanded}
                                    hyperlink={item.hyperlink}
                                    icon={item.icon}
                                    isLast={index === details.length - 1}
                                    key={item.key}
                                    label={item.label}
                                    navigation={navigation}
                                    tags={item.tags}
                                    value={item.value}
                                />
                            ))}
                        </SectionCard>
                    ) : null}

                    {contacts.length > 0 ? (
                        <SectionCard
                            delay={260}
                            icon="user-circle"
                            style={styles.contactCard}
                            title={
                                LANGUAGE_LABELS.contactTitle[selectedLanguage]
                            }>
                            {contacts.map((item, index) => (
                                <InfoRow
                                    hyperlink={item.hyperlink}
                                    icon={item.icon}
                                    isLast={index === contacts.length - 1}
                                    key={item.key}
                                    label={item.label}
                                    navigation={navigation}
                                    value={item.value}
                                />
                            ))}
                        </SectionCard>
                    ) : null}

                    {Platform.OS !== 'web' ? (
                        <Animated.View
                            entering={FadeInUp.delay(320).duration(350)}>
                            <UMEventDiscussionSection
                                discussion={discussion}
                                isPreviewLoading={isPreviewLoading}
                                onOpenTopic={handleOpenDiscussionTopic}
                                onPrimaryAction={handleDiscussionCompose}
                                preview={preview}
                                topicId={topicId}
                            />
                        </Animated.View>
                    ) : null}

                    <View
                        style={[
                            styles.bottomSpacer,
                            Platform.OS !== 'web' && {
                                height:
                                    (discussionBarHeight || verticalScale(64)) +
                                    verticalScale(24),
                            },
                        ]}
                    />
                </View>
            </Animated.ScrollView>
            {Platform.OS !== 'web' ? (
                <UMEventDiscussionBar
                    hasTopic={topicId > 0}
                    onCompose={handleDiscussionCompose}
                    onLayoutHeight={setDiscussionBarHeight}
                    onOpenTopic={handleOpenDiscussionTopic}
                    onScrollToDiscussion={handleScrollToDiscussion}
                    replyCount={preview?.replyCount ?? 0}
                />
            ) : null}
        </View>
    );
};

export default UMEventDetail;
