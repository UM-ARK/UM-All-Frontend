import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    Linking,
    Platform,
    RefreshControl,
    StyleSheet,
    View,
} from 'react-native';
import { Image } from 'expo-image';
import axios from 'axios';
import moment from 'moment-timezone';
import Toast from 'react-native-simple-toast';
import { useTranslation } from 'react-i18next';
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

import Text from '../../../../components/AppText';
import ARKImageView from '../../../../components/ARKImageView';
import DialogDIY from '../../../../components/DialogDIY';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppShare } from '../../../../contexts/AppShareContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { isClubEventId } from '../../../../utils/eventDiscussionId';
import UMEventDiscussionSection, {
    UMEventDiscussionBar,
    useUmEventDiscussion,
    useEventDiscussionActions,
} from '../news/UMEventDiscussionSection';
import { recordCampusRead } from '../../../../utils/campusSubscription';
import {
    ARK_EVENT_SHARE_URL,
    BASE_URI,
    CAMPUS_SANDBOX,
    GET,
    LOCAL_FEED_URL,
    MAIL,
} from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../../utils/windowSizeClass';
import {
    DetailHeroSection,
    DetailInfoRow,
    DetailReportButton,
    DetailSectionCard,
    DetailSurfaceCard,
    resolveDetailMediaUrl,
    useEventHeroLayout,
    useImmersiveHeroChrome,
} from '../components/DetailHeroLayout';
import { EventDetailSkeleton } from '../components/DetailPageSkeleton';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

const PHOTO_GAP = scale(8);
const PHOTO_COLUMNS = 3;

const createStyles = theme => {
    const {
        black,
        themeColor,
        tonal,
        trueWhite,
    } = theme;

    return StyleSheet.create({
        page: {
            flex: 1,
            backgroundColor: theme.bg_color,
        },
        contentWrapper: {
            width: '100%',
            maxWidth: WIDE_CONTENT_MAX_WIDTH,
            alignSelf: 'center',
            marginTop: verticalScale(-30),
            paddingHorizontal: scale(14),
        },
        titleCard: {
            padding: scale(18),
        },
        titleTopRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: verticalScale(10),
            gap: scale(8),
        },
        eyebrow: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontSize: moderateScale(11),
            fontWeight: '700',
            letterSpacing: scale(0.4),
        },
        statusPill: {
            paddingHorizontal: scale(9),
            paddingVertical: verticalScale(3),
            borderRadius: scale(10),
        },
        statusPillText: {
            ...uiStyle.defaultText,
            fontSize: moderateScale(11),
            fontWeight: '700',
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
        organizerCard: {
            marginTop: verticalScale(12),
        },
        organizerPressable: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: scale(16),
            paddingVertical: verticalScale(14),
        },
        organizerAvatar: {
            width: scale(42),
            height: scale(42),
            borderRadius: scale(21),
            backgroundColor: trueWhite,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.themeColorUltraLight,
            marginRight: scale(12),
        },
        organizerInfo: {
            flex: 1,
            minWidth: 0,
        },
        organizerLabel: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: moderateScale(11),
            fontWeight: '600',
            marginBottom: verticalScale(2),
        },
        organizerName: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: moderateScale(15),
            fontWeight: '700',
            lineHeight: moderateScale(20),
        },
        photoGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: PHOTO_GAP,
            paddingBottom: verticalScale(16),
        },
        photoTile: {
            aspectRatio: 4 / 3,
            borderRadius: scale(10),
            overflow: 'hidden',
            backgroundColor: tonal.primary08,
        },
        photoTileFallback: {
            flexBasis: '31%',
        },
        photoImage: {
            width: '100%',
            height: '100%',
        },
        errorCard: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: scale(24),
            backgroundColor: theme.bg_color,
        },
        errorText: {
            ...uiStyle.defaultText,
            color: black.second,
            fontSize: moderateScale(14),
            textAlign: 'center',
            marginTop: verticalScale(10),
            marginBottom: verticalScale(14),
        },
        retryButton: {
            paddingHorizontal: scale(18),
            paddingVertical: verticalScale(9),
            borderRadius: scale(12),
            backgroundColor: tonal.primary15,
        },
        retryButtonText: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontSize: moderateScale(14),
            fontWeight: '700',
        },
        bottomSpacer: {
            height: verticalScale(40),
        },
    });
};

const formatScheduleValues = (startTimeStamp, finishTimeStamp) => {
    const start = startTimeStamp ? moment(startTimeStamp) : null;
    const end = finishTimeStamp ? moment(finishTimeStamp) : null;
    const hasStart = Boolean(start && start.isValid());
    const hasEnd = Boolean(end && end.isValid());

    if (!hasStart && !hasEnd) {
        return { dateText: '—', timeText: '—' };
    }
    if (hasStart && !hasEnd) {
        return {
            dateText: start.format('YYYY.MM.DD'),
            timeText: start.format('HH:mm'),
        };
    }
    if (!hasStart && hasEnd) {
        return {
            dateText: end.format('YYYY.MM.DD'),
            timeText: end.format('HH:mm'),
        };
    }

    const sameDay = start.isSame(end, 'day');
    const sameYear = start.year() === end.year();
    const isCurrentYear = start.year() === moment().year();
    const dateText = sameDay
        ? start.format('YYYY.MM.DD')
        : sameYear
            ? (isCurrentYear
                ? `${start.format('MM.DD')} – ${end.format('MM.DD')}`
                : `${start.format('YY.MM.DD')} – ${end.format('MM.DD')}`)
            : `${start.format('YY.MM.DD')} – ${end.format('YY.MM.DD')}`;
    const timeText = `${start.format('HH:mm')} – ${end.format('HH:mm')}`;

    return { dateText, timeText };
};

const EventDetail = props => (
    <EventDetailContent
        key={props.route.params?.eventId ?? props.route.params?.data?._id}
        {...props}
    />
);

const EventDetailContent = ({ navigation, route }) => {
    const { theme } = useTheme();
    const { openShare } = useAppShare();
    const { t } = useTranslation('common');
    const reducedMotion = useAppReducedMotion();
    const styles = useMemo(() => createStyles(theme), [theme]);

    const scrollY = useSharedValue(0);
    const imageScrollViewer = useRef(null);

    const [loadedEvent, setLoadedEvent] = useState(undefined);
    const [clubData, setClubData] = useState(undefined);
    const [viewerImages, setViewerImages] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [reportChoice, setReportChoice] = useState(false);
    const [photoGridWidth, setPhotoGridWidth] = useState(0);

    const routeEventData = route.params?.data;
    const coverTransitionTag = route.params?.coverTransitionTag;
    // 首幀先用推薦卡的海報、標題和時間。詳情載入後沿用同一個封面元件。
    const eventData = loadedEvent ?? (coverTransitionTag && isLoading ? routeEventData : undefined);
    const eventId = route.params?.eventId ?? routeEventData?._id;
    const eventTitle = eventData?.title || routeEventData?.title || '';
    const loadedEventId = loadedEvent?._id;
    const scrollViewRef = useRef(null);
    const canDiscuss = Platform.OS !== 'web' && isClubEventId(eventId);
    const {
        arkEventId, discussion, isPreviewLoading, preview, refreshMeta, topicId,
    } = useUmEventDiscussion({
        initialArkEventId: canDiscuss ? eventId : null,
    });
    const {
        discussionBarHeight, setDiscussionBarHeight,
        handleDiscussionCompose, handleOpenDiscussionTopic, handleScrollToDiscussion,
    } = useEventDiscussionActions({
        arkEventId, eventTopicTitle: eventTitle, navigation, preview, refreshMeta, topicId,
        scrollViewRef, reducedMotion,
    });

    useEffect(() => {
        if (loadedEventId === eventId) {
            recordCampusRead('ark', loadedEventId);
        }
    }, [eventId, loadedEventId]);

    const shareEvent = useCallback(() => {
        const url = ARK_EVENT_SHARE_URL(eventId);
        openShare({
            title: eventTitle,
            url,
        });
    }, [eventId, eventTitle, openShare]);

    const feedCoverUrl = coverTransitionTag ? resolveDetailMediaUrl(routeEventData?.cover_image_url) : '';
    const coverImgUrl = loadedEvent?.cover_image_url ?? feedCoverUrl;
    const eventLayout = useEventHeroLayout(coverImgUrl);
    const { androidRefreshOffset, topFadeHeight } = useImmersiveHeroChrome({
        canShare: Boolean(eventId && eventTitle),
        clearPosterTop: eventLayout.clearPosterTop,
        heroHeight: eventLayout.heroHeight,
        navigation,
        onShare: shareEvent,
        scrollY,
        shareAccessibilityLabel: t('分享'),
    });

    const getClubData = useCallback(async clubNum => {
        if (clubNum == null || clubNum === '') {
            return undefined;
        }
        try {
            const res = await axios.get(BASE_URI + GET.CLUB_INFO_NUM + clubNum);
            const json = res.data;
            if (json.message === 'success' && json.content) {
                return {
                    ...json.content,
                    logo_url: resolveDetailMediaUrl(json.content.logo_url),
                };
            }
        } catch (err) {
            console.log('err', err);
        }
        return undefined;
    }, []);

    const getEventData = useCallback(async (targetId, { refreshing = false } = {}) => {
        if (!targetId) {
            setIsLoading(false);
            setIsRefreshing(false);
            setLoadError(true);
            return;
        }
        if (CAMPUS_SANDBOX) {
            setClubData(undefined);
            let card = routeEventData;
            if (!card) {
                try {
                    const response = await axios.get(LOCAL_FEED_URL, {
                        params: { focus: targetId, harbor: 'local', limit: 1 },
                        timeout: 15000,
                    });
                    card = response.data?.content?.find(item => item._id === targetId);
                } catch {
                    card = null;
                }
            }
            if (card?._id === targetId) {
                const coverUrl = resolveDetailMediaUrl(card.cover_image_url);
                setLoadedEvent({
                    ...card,
                    cover_image_url: coverUrl,
                    relate_image_url: Array.isArray(card.relate_image_url)
                        ? card.relate_image_url.map(resolveDetailMediaUrl).filter(Boolean)
                        : [],
                });
                setViewerImages(coverUrl);
                setLoadError(false);
            } else {
                setLoadError(true);
            }
            setIsLoading(false);
            setIsRefreshing(false);
            return;
        }

        if (refreshing) {
            setIsRefreshing(true);
        } else {
            setIsLoading(true);
        }
        setLoadError(false);

        try {
            const res = await axios.get(BASE_URI + GET.EVENT_INFO_EVENT_ID + targetId);
            const json = res.data;
            if (json.message === 'success' && json.content) {
                const raw = json.content;
                const normalizedEvent = {
                    ...raw,
                    cover_image_url: resolveDetailMediaUrl(raw.cover_image_url),
                    relate_image_url: Array.isArray(raw.relate_image_url)
                        ? raw.relate_image_url.map(resolveDetailMediaUrl).filter(Boolean)
                        : [],
                };
                const fetchedClub = await getClubData(raw.created_by);
                setLoadedEvent(normalizedEvent);
                setClubData(fetchedClub);
                setViewerImages(normalizedEvent.cover_image_url);
                setLoadError(false);
            } else {
                throw new Error(json.message || 'Load failed');
            }
        } catch (err) {
            console.log('err', err);
            if (refreshing) {
                trigger('error');
                Toast.show(t('活動資料載入失敗，請檢查網絡後再試'));
            } else {
                setLoadError(true);
            }
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    }, [getClubData, routeEventData, t]);

    useEffect(() => {
        if (eventId) {
            getEventData(eventId);
        } else {
            setIsLoading(false);
            setLoadError(true);
        }
    }, [eventId, getEventData]);

    const handleRefresh = useCallback(() => {
        if (!eventId) { return; }
        getEventData(eventId, { refreshing: true });
    }, [eventId, getEventData]);

    const scrollHandler = useAnimatedScrollHandler({
        onScroll: event => {
            scrollY.value = event.contentOffset.y;
        },
    });

    const relateImgUrl = useMemo(
        () => (Array.isArray(loadedEvent?.relate_image_url) ? loadedEvent.relate_image_url : []),
        [loadedEvent?.relate_image_url],
    );

    const handleOpenCover = useCallback(options => {
        if (!coverImgUrl) { return; }
        trigger();
        setViewerImages(coverImgUrl);
        imageScrollViewer.current?.handleOpenImage(0, options);
    }, [coverImgUrl]);

    const handleOpenRelatedPhoto = useCallback(index => {
        if (!relateImgUrl.length) { return; }
        trigger();
        setViewerImages(relateImgUrl);
        imageScrollViewer.current?.handleOpenImage(index);
    }, [relateImgUrl]);

    const statusBadge = useMemo(() => {
        if (!eventData?.startdatetime || !eventData?.enddatetime) {
            return null;
        }
        const startMs = moment(eventData.startdatetime).valueOf();
        const endMs = moment(eventData.enddatetime).valueOf();
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
            return null;
        }
        const now = Date.now();
        if (now < startMs) {
            return {
                text: t('即將開始'),
                bg: theme.tonal.primary15,
                color: theme.themeColor,
            };
        }
        if (now > endMs) {
            return {
                text: t('已結束'),
                bg: theme.tonal.primary08,
                color: theme.black.third,
            };
        }
        return {
            text: t('進行中'),
            bg: theme.tonal.secondary15,
            color: theme.secondThemeColor,
        };
    }, [
        eventData?.enddatetime,
        eventData?.startdatetime,
        t,
        theme.black.third,
        theme.secondThemeColor,
        theme.themeColor,
        theme.tonal.primary08,
        theme.tonal.primary15,
        theme.tonal.secondary15,
    ]);

    const { dateText, timeText } = useMemo(
        () => formatScheduleValues(eventData?.startdatetime, eventData?.enddatetime),
        [eventData?.enddatetime, eventData?.startdatetime],
    );

    const detailRows = useMemo(() => {
        if (!loadedEvent) { return []; }
        const rows = [];
        if (eventData.location) {
            rows.push({
                key: 'location',
                icon: 'map-pin',
                label: t('地點'),
                value: eventData.location,
                hyperlink: true,
            });
        }
        if (!clubData && eventData.club_name) {
            rows.push({
                key: 'organiser',
                icon: 'building',
                label: t('主辦方'),
                value: eventData.club_name,
                hyperlink: false,
            });
        }
        if (eventData.introduction) {
            rows.push({
                key: 'introduction',
                icon: 'file-text',
                label: t('詳情'),
                value: eventData.introduction,
                hyperlink: true,
                expanded: true,
            });
        }
        return rows;
    }, [clubData, eventData, loadedEvent, t]);

    const photoTileWidth = photoGridWidth > 0
        ? Math.floor((photoGridWidth - PHOTO_GAP * (PHOTO_COLUMNS - 1)) / PHOTO_COLUMNS)
        : undefined;

    const enterAnimation = delay => (
        reducedMotion || !coverTransitionTag ? undefined : FadeInUp.delay(delay).duration(350)
    );

    if (isLoading && !eventData) {
        return <EventDetailSkeleton heroHeight={eventLayout.heroHeight} />;
    }

    if (loadError && !eventData) {
        return (
            <View style={styles.errorCard}>
                <PhosphorFeatureIcon
                    color={theme.black.third}
                    name="cloud-slash"
                    size={scale(36)}
                />
                <Text style={styles.errorText}>
                    {eventId
                        ? t('活動資料載入失敗，請檢查網絡後再試')
                        : t('無效的活動連結')}
                </Text>
                {eventId ? (
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={() => {
                            trigger();
                            getEventData(eventId);
                        }}
                        style={styles.retryButton}>
                        <Text style={styles.retryButtonText}>{t('重試')}</Text>
                    </ScalePressable>
                ) : null}
            </View>
        );
    }

    return (
        <View style={styles.page}>
            <ARKImageView ref={imageScrollViewer} imageUrls={viewerImages || coverImgUrl} />

            <DialogDIY
                showDialog={reportChoice}
                text={t('請在郵件中說明需舉報活動的標題，和舉報的原因。')}
                handleConfirm={() => {
                    Linking.openURL('mailto:' + MAIL);
                    setReportChoice(false);
                }}
                handleCancel={() => setReportChoice(false)}
            />

            <Animated.ScrollView
                ref={scrollViewRef}
                automaticallyAdjustsScrollIndicatorInsets={false}
                contentInsetAdjustmentBehavior={
                    Platform.OS === 'web' ? 'automatic' : 'never'
                }
                onScroll={scrollHandler}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                alwaysBounceHorizontal={false}
                refreshControl={
                    <RefreshControl
                        colors={[theme.themeColor]}
                        progressViewOffset={androidRefreshOffset}
                        tintColor={theme.themeColor}
                        refreshing={isRefreshing}
                        onRefresh={handleRefresh}
                    />
                }>
                <DetailHeroSection
                    accessibilityLabel={t('查看活動海報大圖')}
                    coverTransitionTag={coverImgUrl === feedCoverUrl ? coverTransitionTag : undefined}
                    eventLayout={eventLayout}
                    heroHeight={eventLayout.heroHeight}
                    imageUrl={coverImgUrl}
                    onImagePress={handleOpenCover}
                    reducedMotion={reducedMotion}
                    scrollY={scrollY}
                    topFadeHeight={topFadeHeight}
                />

                <View style={styles.contentWrapper}>
                    <Animated.View entering={enterAnimation(80)}>
                        <DetailSurfaceCard style={styles.titleCard}>
                            <View style={styles.titleTopRow}>
                                <Text style={styles.eyebrow}>
                                    {t('ARK 活動')}
                                </Text>
                                {statusBadge ? (
                                    <View
                                        style={[
                                            styles.statusPill,
                                            { backgroundColor: statusBadge.bg },
                                        ]}>
                                        <Text
                                            style={[
                                                styles.statusPillText,
                                                { color: statusBadge.color },
                                            ]}>
                                            {statusBadge.text}
                                        </Text>
                                    </View>
                                ) : null}
                            </View>
                            <Text selectable style={styles.title}>
                                {eventData.title}
                            </Text>
                        </DetailSurfaceCard>
                    </Animated.View>

                    <Animated.View entering={enterAnimation(140)}>
                        <DetailSurfaceCard style={styles.scheduleCard}>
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
                                        {t('日期')}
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
                                        {t('時間')}
                                    </Text>
                                    <Text style={styles.scheduleValue}>
                                        {timeText}
                                    </Text>
                                </View>
                            </View>
                        </DetailSurfaceCard>
                    </Animated.View>

                    {clubData ? (
                        <Animated.View entering={enterAnimation(180)}>
                            <DetailSurfaceCard style={styles.organizerCard}>
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={`${t('主辦方')} ${clubData.name}`}
                                    onPress={() => {
                                        trigger();
                                        navigation.navigate('ClubDetail', { data: clubData });
                                    }}
                                    style={styles.organizerPressable}>
                                    <Image
                                        source={clubData.logo_url}
                                        style={styles.organizerAvatar}
                                        contentFit="contain"
                                        placeholder={theme.imagePlaceholder}
                                        placeholderContentFit="contain"
                                        transition={200}
                                    />
                                    <View style={styles.organizerInfo}>
                                        <Text style={styles.organizerLabel}>
                                            {t('主辦方')}
                                        </Text>
                                        <Text
                                            numberOfLines={1}
                                            style={styles.organizerName}>
                                            {clubData.name}
                                        </Text>
                                    </View>
                                    <PhosphorFeatureIcon
                                        color={theme.black.third}
                                        name="caret-right"
                                        size={scale(18)}
                                        weight="regular"
                                    />
                                </ScalePressable>
                            </DetailSurfaceCard>
                        </Animated.View>
                    ) : null}

                    {detailRows.length > 0 ? (
                        <DetailSectionCard
                            delay={220}
                            icon="list"
                            reducedMotion={reducedMotion}
                            title={t('活動詳情')}>
                            {detailRows.map((row, index) => (
                                <DetailInfoRow
                                    expanded={row.expanded}
                                    hyperlink={row.hyperlink}
                                    icon={row.icon}
                                    isLast={index === detailRows.length - 1}
                                    key={row.key}
                                    label={row.label}
                                    navigation={navigation}
                                    value={row.value}
                                />
                            ))}
                        </DetailSectionCard>
                    ) : null}

                    {relateImgUrl.length > 0 ? (
                        <DetailSectionCard
                            delay={280}
                            icon="images"
                            reducedMotion={reducedMotion}
                            title={t('相關照片')}>
                            <View
                                onLayout={e => setPhotoGridWidth(e.nativeEvent.layout.width)}
                                style={styles.photoGrid}>
                                {relateImgUrl.map((item, index) => (
                                    <ScalePressable
                                        key={`${item}-${index}`}
                                        accessibilityRole="button"
                                        accessibilityLabel={`${t('相關照片')} ${index + 1}`}
                                        onPress={() => handleOpenRelatedPhoto(index)}
                                        style={[
                                            styles.photoTile,
                                            photoTileWidth
                                                ? { width: photoTileWidth }
                                                : styles.photoTileFallback,
                                        ]}>
                                        <Image
                                            source={item}
                                            style={styles.photoImage}
                                            contentFit="cover"
                                            placeholder={theme.imagePlaceholder}
                                            placeholderContentFit="cover"
                                            transition={200}
                                        />
                                    </ScalePressable>
                                ))}
                            </View>
                        </DetailSectionCard>
                    ) : null}

                    {loadedEvent ? (
                        <DetailReportButton
                            label={t('向管理員舉報該活動')}
                            onPress={() => setReportChoice(true)}
                        />
                    ) : (
                        <ActivityIndicator color={theme.themeColor} />
                    )}

                    {loadedEvent && canDiscuss ? (
                        <UMEventDiscussionSection
                            discussion={discussion}
                            isPreviewLoading={isPreviewLoading}
                            onOpenTopic={handleOpenDiscussionTopic}
                            onPrimaryAction={handleDiscussionCompose}
                            preview={preview}
                            topicId={topicId}
                        />
                    ) : null}
                    <View style={[
                        styles.bottomSpacer,
                        canDiscuss && {
                            height: (discussionBarHeight || verticalScale(64)) + verticalScale(24),
                        },
                    ]} />
                </View>
            </Animated.ScrollView>
            {loadedEvent && canDiscuss ? (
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

export default EventDetail;
