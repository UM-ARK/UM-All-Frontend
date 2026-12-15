import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Linking,
    Platform,
    RefreshControl,
    StyleSheet,
    View,
} from 'react-native';
import { Image } from 'expo-image';
import axios from 'axios';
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
import HyperlinkText from '../../../../components/HyperlinkText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppShare } from '../../../../contexts/AppShareContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { clubTagMap } from '../../../../utils/clubMap';
import {
    ARK_CLUB_SHARE_URL,
    ARK_LETTER_IMG,
    BASE_URI,
    GET,
    MAIL,
} from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../../utils/windowSizeClass';
import {
    CLUB_HERO_HEIGHT,
    DetailHeroSection,
    DetailInfoRow,
    DetailReportButton,
    DetailSectionCard,
    DetailSurfaceCard,
    resolveDetailMediaUrl,
    useImmersiveHeroChrome,
} from '../components/DetailHeroLayout';
import EventCard from '../components/EventCard';
import { ClubDetailSkeleton } from '../components/DetailPageSkeleton';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

const PHOTO_GAP = scale(8);
const PHOTO_COLUMNS = 3;
const EVENT_COLUMNS = 2;
const EVENT_CARD_MARGIN = scale(10);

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
        profileCard: {
            padding: scale(18),
        },
        profileRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: scale(14),
        },
        logoButton: {
            width: scale(60),
            height: scale(60),
            borderRadius: scale(30),
            overflow: 'hidden',
            backgroundColor: trueWhite,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.themeColorUltraLight,
        },
        logoImage: {
            width: '100%',
            height: '100%',
        },
        profileInfo: {
            flex: 1,
            minWidth: 0,
        },
        tagPill: {
            alignSelf: 'flex-start',
            paddingHorizontal: scale(9),
            paddingVertical: verticalScale(3),
            borderRadius: scale(10),
            backgroundColor: tonal.primary15,
            marginBottom: verticalScale(4),
        },
        tagText: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontSize: moderateScale(11),
            fontWeight: '700',
        },
        clubName: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: moderateScale(21),
            fontWeight: '700',
            lineHeight: moderateScale(27),
        },
        introText: {
            ...uiStyle.defaultText,
            color: black.second,
            fontSize: moderateScale(14),
            fontWeight: '400',
            lineHeight: moderateScale(20),
            paddingBottom: verticalScale(16),
        },
        contactHint: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: moderateScale(13),
            paddingBottom: verticalScale(16),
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
        eventGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            paddingBottom: verticalScale(8),
        },
        checkAllButton: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: verticalScale(10),
            paddingHorizontal: scale(14),
            borderRadius: scale(12),
            backgroundColor: tonal.primary15,
            marginBottom: verticalScale(16),
        },
        checkAllText: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontSize: moderateScale(14),
            fontWeight: '700',
        },
        footerCaption: {
            ...uiStyle.defaultText,
            color: black.third,
            alignSelf: 'center',
            textAlign: 'center',
            marginTop: verticalScale(8),
            fontSize: moderateScale(13),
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

const getContactIcon = type => {
    const normalized = String(type || '').trim().toLowerCase();
    if (/(phone|tel|電話|手機)/.test(normalized)) {
        return 'phone';
    }
    if (/(mail|email|電郵|郵箱|郵件)/.test(normalized)) {
        return 'envelope';
    }
    if (/(web|site|url|http|網址|網站|網頁)/.test(normalized)) {
        return 'globe';
    }
    if (/(wechat|weixin|whatsapp|chat|微信|聊天)/.test(normalized)) {
        return 'chat-circle';
    }
    return 'user';
};

const ClubDetail = ({ navigation, route }) => {
    const { theme } = useTheme();
    const { openShare } = useAppShare();
    const { t } = useTranslation('common');
    const reducedMotion = useAppReducedMotion();
    const styles = useMemo(() => createStyles(theme), [theme]);

    const scrollY = useSharedValue(0);
    const imageScrollViewer = useRef(null);

    const [clubData, setClubData] = useState(undefined);
    const [eventData, setEventData] = useState(undefined);
    const [viewerImages, setViewerImages] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [reportChoice, setReportChoice] = useState(false);
    const [photoGridWidth, setPhotoGridWidth] = useState(0);
    const [eventGridWidth, setEventGridWidth] = useState(0);

    const clubNum = route.params?.clubNum ?? route.params?.data?.club_num;

    const hasClubNum = clubNum != null && clubNum !== '';

    const shareClub = useCallback(() => {
        const url = ARK_CLUB_SHARE_URL(clubNum);
        openShare({
            title: clubData?.name || 'ARK ALL',
            url,
        });
    }, [clubData?.name, clubNum, openShare]);

    // club_num=0 為 ARK ALL 管理員帳號，不可用 truthy 判斷
    const { androidRefreshOffset, topFadeHeight } = useImmersiveHeroChrome({
        canShare: hasClubNum,
        heroHeight: CLUB_HERO_HEIGHT,
        navigation,
        onShare: shareClub,
        scrollY,
        shareAccessibilityLabel: t('分享'),
    });

    // 按組織號碼獲取活動
    const getEventData = useCallback(async club_num => {
        try {
            const res = await axios.get(BASE_URI + GET.EVENT_INFO_CLUB_NUM_P, {
                params: {
                    club_num,
                    num_of_item: 5,
                },
            });
            const json = res.data;
            if (json.message === 'success') {
                const rawEvents = Array.isArray(json.content) ? json.content : [];
                setEventData(rawEvents.map(itm => ({
                    ...itm,
                    cover_image_url: resolveDetailMediaUrl(itm?.cover_image_url),
                })));
            }
        } catch (err) {
            console.log('err', err);
        }
    }, []);

    // 獲取指定編號的組織信息
    const getData = useCallback(async (club_num, { refreshing = false } = {}) => {
        if (club_num == null || club_num === '') {
            setIsLoading(false);
            setIsRefreshing(false);
            setLoadError(true);
            return;
        }

        if (refreshing) {
            setIsRefreshing(true);
        } else {
            setIsLoading(true);
        }
        setLoadError(false);

        try {
            const res = await axios.get(BASE_URI + GET.CLUB_INFO_NUM + club_num);
            const json = res.data;
            if (json.message === 'success' && json.content) {
                const raw = json.content;
                const rawPhotos = Array.isArray(raw.club_photos_list)
                    ? raw.club_photos_list
                    : [];
                const normalizedClub = {
                    ...raw,
                    logo_url: resolveDetailMediaUrl(raw.logo_url),
                    club_photos_list: rawPhotos
                        .map(resolveDetailMediaUrl)
                        .filter(Boolean),
                };
                setClubData(normalizedClub);
                setLoadError(false);
                getEventData(club_num);
            } else {
                throw new Error(json.message || 'Load failed');
            }
        } catch (err) {
            console.log('err', err);
            if (refreshing) {
                trigger('error');
                Toast.show(t('組織資料載入失敗，請檢查網絡後再試'));
            } else {
                setLoadError(true);
            }
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    }, [getEventData, t]);

    // 由ClubPage或深度連結跳轉初始化；club_num=0 為 ARK ALL 管理員帳號
    useEffect(() => {
        if (clubNum != null && clubNum !== '') {
            getData(clubNum);
        } else {
            setIsLoading(false);
            setLoadError(true);
        }
    }, [clubNum, getData]);

    const handleRefresh = useCallback(() => {
        if (clubNum == null || clubNum === '') { return; }
        getData(clubNum, { refreshing: true });
    }, [clubNum, getData]);

    const scrollHandler = useAnimatedScrollHandler({
        onScroll: event => {
            scrollY.value = event.contentOffset.y;
        },
    });

    const photos = useMemo(
        () => (Array.isArray(clubData?.club_photos_list) ? clubData.club_photos_list : []),
        [clubData?.club_photos_list],
    );

    const contactRows = useMemo(() => {
        const rawContact = Array.isArray(clubData?.contact) ? clubData.contact : [];
        return rawContact
            .filter(item => String(item?.num ?? '').trim().length > 0)
            .map((item, index) => ({
                key: `${item.type || 'contact'}-${index}`,
                icon: getContactIcon(item.type),
                label: item.type,
                value: item.num,
            }));
    }, [clubData?.contact]);

    const hasIntro = typeof clubData?.intro === 'string'
        ? clubData.intro.trim().length > 0
        : Boolean(clubData?.intro);

    const handleOpenCover = useCallback(() => {
        trigger();
        setViewerImages(photos.length > 0 ? photos : ARK_LETTER_IMG);
        imageScrollViewer.current?.handleOpenImage(0);
    }, [photos]);

    const handleOpenLogo = useCallback(() => {
        if (!clubData?.logo_url) { return; }
        trigger();
        setViewerImages(clubData.logo_url);
        imageScrollViewer.current?.handleOpenImage(0);
    }, [clubData?.logo_url]);

    const handleOpenPhoto = useCallback(index => {
        if (!photos.length) { return; }
        trigger();
        setViewerImages(photos);
        imageScrollViewer.current?.handleOpenImage(index);
    }, [photos]);

    const photoTileWidth = photoGridWidth > 0
        ? Math.floor((photoGridWidth - PHOTO_GAP * (PHOTO_COLUMNS - 1)) / PHOTO_COLUMNS)
        : undefined;

    const eventCardWidth = eventGridWidth > 0
        ? Math.floor((eventGridWidth - EVENT_CARD_MARGIN * EVENT_COLUMNS) / EVENT_COLUMNS)
        : undefined;

    const enterAnimation = delay => (
        reducedMotion ? undefined : FadeInUp.delay(delay).duration(350)
    );

    if (isLoading && !clubData) {
        return <ClubDetailSkeleton />;
    }

    if (loadError && !clubData) {
        return (
            <View style={styles.errorCard}>
                <PhosphorFeatureIcon
                    color={theme.black.third}
                    name="cloud-slash"
                    size={scale(36)}
                />
                <Text style={styles.errorText}>
                    {hasClubNum
                        ? t('組織資料載入失敗，請檢查網絡後再試')
                        : t('無效的組織連結')}
                </Text>
                {hasClubNum ? (
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={() => {
                            trigger();
                            getData(clubNum);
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
            <ARKImageView ref={imageScrollViewer} imageUrls={viewerImages} />

            <DialogDIY
                showDialog={reportChoice}
                text={t('請在郵件中說明需舉報組織、舉報的原因。')}
                handleConfirm={() => {
                    Linking.openURL('mailto:' + MAIL);
                    setReportChoice(false);
                }}
                handleCancel={() => setReportChoice(false)}
            />

            <Animated.ScrollView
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
                    accessibilityLabel={t('查看組織封面大圖')}
                    heroHeight={CLUB_HERO_HEIGHT}
                    imageUrl={clubData?.club_photos_list?.[0] || ARK_LETTER_IMG}
                    onImagePress={handleOpenCover}
                    reducedMotion={reducedMotion}
                    scrollY={scrollY}
                    topFadeHeight={topFadeHeight}
                />

                <View style={styles.contentWrapper}>
                    <Animated.View entering={enterAnimation(80)}>
                        <DetailSurfaceCard style={styles.profileCard}>
                            <View style={styles.profileRow}>
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t('查看組織標誌大圖')}
                                    disabled={!clubData?.logo_url}
                                    onPress={handleOpenLogo}
                                    style={styles.logoButton}>
                                    <Image
                                        source={clubData?.logo_url}
                                        style={styles.logoImage}
                                        contentFit="contain"
                                        placeholder={theme.imagePlaceholder}
                                        placeholderContentFit="contain"
                                        transition={200}
                                    />
                                </ScalePressable>
                                <View style={styles.profileInfo}>
                                    <View style={styles.tagPill}>
                                        <Text style={styles.tagText}>
                                            {'#' + clubTagMap(clubData?.tag)}
                                        </Text>
                                    </View>
                                    <Text selectable style={styles.clubName}>
                                        {clubData?.name}
                                    </Text>
                                </View>
                            </View>
                        </DetailSurfaceCard>
                    </Animated.View>

                    {hasIntro ? (
                        <DetailSectionCard
                            delay={140}
                            icon="info"
                            reducedMotion={reducedMotion}
                            title={t('簡介')}>
                            <HyperlinkText
                                linkStyle={{ color: theme.themeColor }}
                                navigation={navigation}>
                                <Text selectable style={styles.introText}>
                                    {clubData.intro}
                                </Text>
                            </HyperlinkText>
                        </DetailSectionCard>
                    ) : null}

                    <DetailSectionCard
                        delay={200}
                        icon="user-circle"
                        reducedMotion={reducedMotion}
                        title={t('聯繫方式')}>
                        {contactRows.length > 0 ? (
                            contactRows.map((row, index) => (
                                <DetailInfoRow
                                    hyperlink
                                    icon={row.icon}
                                    isLast={index === contactRows.length - 1}
                                    key={row.key}
                                    label={row.label}
                                    navigation={navigation}
                                    value={row.value}
                                />
                            ))
                        ) : (
                            <Text style={styles.contactHint}>
                                {t('這個組織還未留下聯繫方式~')}
                            </Text>
                        )}
                    </DetailSectionCard>

                    {photos.length > 1 ? (
                        <DetailSectionCard
                            delay={260}
                            icon="images"
                            reducedMotion={reducedMotion}
                            title={t('照片')}>
                            <View
                                onLayout={e => setPhotoGridWidth(e.nativeEvent.layout.width)}
                                style={styles.photoGrid}>
                                {photos.slice(1).map((item, index) => (
                                    <ScalePressable
                                        key={`${item}-${index}`}
                                        accessibilityRole="button"
                                        accessibilityLabel={`${t('照片')} ${index + 2}`}
                                        onPress={() => handleOpenPhoto(index + 1)}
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

                    {eventData?.length > 0 ? (
                        <DetailSectionCard
                            delay={320}
                            icon="calendar"
                            reducedMotion={reducedMotion}
                            title={t('舉辦活動')}>
                            <View
                                onLayout={e => setEventGridWidth(e.nativeEvent.layout.width)}
                                style={styles.eventGrid}>
                                {eventData.slice(0, 4).map((item, index) => (
                                    <EventCard
                                        cardWidth={eventCardWidth}
                                        data={item}
                                        key={item?._id || `${item?.title || 'event'}-${index}`}
                                    />
                                ))}
                            </View>
                            {eventData.length > 4 ? (
                                <ScalePressable
                                    accessibilityRole="button"
                                    onPress={() => {
                                        trigger();
                                        navigation.navigate('AllEvents', { clubData });
                                    }}
                                    style={styles.checkAllButton}>
                                    <Text style={styles.checkAllText}>
                                        {t('查看全部')}
                                    </Text>
                                </ScalePressable>
                            ) : null}
                        </DetailSectionCard>
                    ) : null}

                    <DetailReportButton
                        label={t('向管理員舉報該組織')}
                        onPress={() => setReportChoice(true)}
                    />

                    <Text style={styles.footerCaption}>
                        {'快催催這個組織多發活動｡:.ﾟヽ(*´∀`)ﾉﾟ.:｡'}
                    </Text>

                    <View style={styles.bottomSpacer} />
                </View>
            </Animated.ScrollView>
        </View>
    );
};

export default ClubDetail;
