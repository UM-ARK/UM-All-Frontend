import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useContext,
} from 'react';
import {
    ActivityIndicator,
    Alert,
    StyleSheet,
    View,
} from 'react-native';

import {isLiquidGlassSupported} from '../../../utils/glassEffect';
import {HeaderHeightContext} from '@react-navigation/elements';
import {FlashList} from '@shopify/flash-list';
import {useFocusEffect} from '@react-navigation/native';
import {Image} from 'expo-image';
import {scale, verticalScale} from 'react-native-size-matters';
import Toast from 'react-native-simple-toast';
import {useTranslation} from 'react-i18next';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import SheetActionButton from '../../../components/SheetActionButton';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {useHarborSession} from '../../../contexts/HarborSessionContext';
import {logHarborOperation} from '../../../utils/harbor/harborAnalytics';
import {formatHarborChatListTime} from '../../../utils/harbor/harborChat';
import {logToFirebase} from '../../../utils/firebaseAnalytics';
import {
    deleteHarborComposerDraft,
    getHarborDraftAccountId,
    getLocalHarborDrafts,
} from '../../../utils/harbor/harborDrafts';
import {trigger} from '../../../utils/trigger';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import HarborBubbleBackground from './topicDetail/HarborBubbleBackground';

const DRAFT_ICONS = {
    edit: 'pencil-simple',
    newTopic: 'plus-square',
    reply: 'arrow-bend-up-left',
};

const getDraftLabel = (mode, t) => {
    if (mode === 'newTopic') {
        return t('新話題草稿');
    }
    if (mode === 'edit') {
        return t('編輯草稿');
    }
    return t('回覆草稿');
};

const getDraftContext = draft => {
    const data = draft.data || {};
    const appContext = data.appContext || {};
    const images = Array.isArray(data.appImages) ? data.appImages.filter(Boolean) : [];
    const cover = images.find(image => image.localUri || image.remoteUrl);
    return {
        coverUri: cover?.localUri || cover?.remoteUrl,
        imageCount: images.length,
        title:
            draft.mode === 'newTopic'
                ? data.title
                : appContext.topicTitle || data.topicTitle,
        excerpt: String(data.appText ?? data.reply ?? '')
            .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
            .replace(/\s+/g, ' ')
            .trim(),
        topicId: Number(appContext.topicId ?? data.topicId) || null,
        arkEventId: appContext.arkEventId,
        topicTitle: appContext.topicTitle || data.topicTitle || '',
        postId: Number(data.postId) || null,
        postNumber: Number(appContext.postNumber) || null,
        replyToPostNumber:
            Number(
                data.reply_to_post_number ??
                appContext.replyToPostNumber,
            ) || null,
        categoryId: Number(data.categoryId) || null,
    };
};

const HarborDraftsPage = ({
    navigation,
    embedded = false,
    contentBottomInset = verticalScale(40),
    contentTopInset = 0,
    onProfileRefresh,
    onScroll,
}) => {
    const {theme} = useTheme();
    const {t, i18n} = useTranslation('harbor');
    const headerHeight = useContext(HeaderHeightContext) || 0;
    const {
        login,
        status: sessionStatus,
        user,
    } = useHarborSession();
    const controllerRef = useRef(null);
    const [drafts, setDrafts] = useState([]);
    const [loadedAccountId, setLoadedAccountId] = useState();
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [loadError, setLoadError] = useState('');
    const accountId = getHarborDraftAccountId(user);
    const hasLoadedDrafts = loadedAccountId === accountId;

    useEffect(() => {
        if (!embedded) {
            navigation.setOptions({headerTitle: t('草稿箱')});
        }
    }, [embedded, navigation, t]);

    // iOS 26 液態玻璃透明導覽列：內容需手動避開 header
    const pageStyle = useMemo(
        () => [
            styles.container,
            {
                backgroundColor: embedded
                    ? theme.white
                    : theme.bg_color,
                paddingTop: !embedded && isLiquidGlassSupported ? headerHeight : 0,
            },
        ],
        [embedded, headerHeight, theme.bg_color, theme.white],
    );

    const loadDrafts = useCallback(async ({refreshing = false} = {}) => {
        if (sessionStatus !== 'signedIn') {
            setDrafts([]);
            setLoadedAccountId(undefined);
            setIsRefreshing(false);
            return;
        }
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;
        setLoadError('');
        setIsRefreshing(refreshing);

        try {
            const localDrafts = await getLocalHarborDrafts(accountId);
            if (!controller.signal.aborted) {
                logHarborOperation('draft_list_load', 'success', {stage: 'local_storage'});
                setDrafts(
                    [...localDrafts].sort(
                        (first, second) =>
                            second.updatedAt - first.updatedAt,
                    ),
                );
                setLoadedAccountId(accountId);
            }
        } catch (error) {
            if (!controller.signal.aborted) {
                logHarborOperation('draft_list_load', 'failure', {error, stage: 'local_storage'});
                setLoadError(t('草稿載入失敗，請稍後再試。'));
            }
        } finally {
            if (!controller.signal.aborted) {
                setIsRefreshing(false);
                controllerRef.current = null;
            }
        }
    }, [accountId, sessionStatus, t]);

    useFocusEffect(
        useCallback(() => {
            loadDrafts();
            return () => controllerRef.current?.abort();
        }, [loadDrafts]),
    );

    const openDraft = useCallback(
        draft => {
            trigger();
            const context = getDraftContext(draft);
            const composerParams = {
                mode: draft.mode,
                draftKey: draft.draftKey,
                fromDraftBox: true,
                categoryId: context.categoryId,
                topicId: context.topicId,
                arkEventId: context.arkEventId,
                topicTitle: context.topicTitle,
                postId: context.postId,
                postNumber: context.postNumber,
                replyToPostNumber: context.replyToPostNumber,
            };
            if (draft.mode === 'reply' && context.topicId) {
                navigation.navigate('HarborTopicDetail', {
                    topicId: context.topicId,
                    topicTitle: context.topicTitle,
                    arkEventId: context.arkEventId,
                    fromUmEvent: Boolean(context.arkEventId),
                    postNumber:
                        context.replyToPostNumber ||
                        context.postNumber ||
                        1,
                    pendingReply: composerParams,
                });
                return;
            }
            navigation.navigate('HarborComposer', composerParams);
        },
        [navigation],
    );

    const confirmDeleteDraft = useCallback(
        draft => {
            trigger();
            Alert.alert(
                t('放棄草稿？'),
                t('刪除後將無法復原。'),
                [
                    {
                        text: t('取消'),
                        style: 'cancel',
                        onPress: trigger,
                    },
                    {
                        text: t('放棄'),
                        style: 'destructive',
                        onPress: async () => {
                            trigger();
                            setDrafts(current =>
                                current.filter(
                                    item =>
                                        item.draftKey !== draft.draftKey,
                                ),
                            );
                            try {
                                const deleted =
                                    await deleteHarborComposerDraft(
                                        accountId,
                                        draft.draftKey,
                                    );
                                if (!deleted) {
                                    throw new Error(
                                        'Harbor draft deletion failed',
                                    );
                                }
                                logToFirebase('harbor_draft', {action: 'discard', mode: draft.mode});
                                trigger('success');
                                Toast.show(t('草稿已放棄。'));
                            } catch (error) {
                                logHarborOperation('draft_discard', 'failure', {mode: draft.mode, error, stage: 'local_storage'});
                                setDrafts(current =>
                                    current.some(
                                        item =>
                                            item.draftKey ===
                                            draft.draftKey,
                                    )
                                        ? current
                                        : [draft, ...current],
                                );
                                Toast.show(
                                    t('草稿放棄失敗，請稍後再試。'),
                                );
                            }
                        },
                    },
                ],
            );
        },
        [accountId, t],
    );

    const renderDraft = useCallback(
        ({item}) => {
            const context = getDraftContext(item);
            const timeLabel = formatHarborChatListTime(item.updatedAt, i18n.language);
            const imageLabel = context.imageCount === 1
                ? t('1 張圖片')
                : t('{{count}} 張圖片', {count: context.imageCount});
            const label = item.mode === 'reply' && context.replyToPostNumber
                ? t('回覆樓層', {postNumber: context.replyToPostNumber})
                : getDraftLabel(item.mode, t);
            return (
                <View style={styles.draftRow}>
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={() => openDraft(item)}
                        style={[styles.draftCard, theme.viewShadow, {backgroundColor: theme.white}]}>
                        <View style={styles.draftMeta}>
                            <PhosphorFeatureIcon
                                name={DRAFT_ICONS[item.mode]}
                                size={scale(15)}
                                color={theme.accentForeground}
                            />
                            <Text numberOfLines={1} style={[styles.draftType, {color: theme.accentForeground}]}>
                                {label}
                            </Text>
                            <Text numberOfLines={1} style={[styles.draftTime, {color: theme.black.third}]}>
                                {timeLabel}
                            </Text>
                        </View>
                        <View style={styles.draftBody}>
                            <View style={styles.draftContent}>
                                <Text numberOfLines={2} style={[styles.draftTitle, {color: theme.black.main}]}>
                                    {context.title || t('未命名草稿')}
                                </Text>
                                {context.excerpt || context.imageCount > 0 ? (
                                    <Text numberOfLines={2} style={[styles.draftExcerpt, {color: theme.black.third}]}>
                                        {context.excerpt || imageLabel}
                                    </Text>
                                ) : null}
                            </View>
                            {context.coverUri ? (
                                <View style={[styles.cover, {backgroundColor: theme.tonal.primary15}]}>
                                    <Image
                                        recyclingKey={context.coverUri}
                                        source={{uri: context.coverUri}}
                                        contentFit="cover"
                                        placeholder={theme.imagePlaceholder}
                                        style={StyleSheet.absoluteFill}
                                    />
                                    {context.excerpt && context.imageCount > 1 ? (
                                        <Text style={[styles.imageCount, {
                                            backgroundColor: theme.trueBlack + 'AC',
                                            color: theme.trueWhite,
                                        }]}>
                                            {context.imageCount}
                                        </Text>
                                    ) : null}
                                </View>
                            ) : null}
                        </View>
                    </ScalePressable>
                    <ScalePressable
                        accessibilityLabel={t('放棄草稿')}
                        accessibilityRole="button"
                        onPress={() => confirmDeleteDraft(item)}
                        style={styles.deleteButton}>
                        <PhosphorFeatureIcon
                            name="trash"
                            size={scale(16)}
                            color={theme.black.third}
                        />
                    </ScalePressable>
                </View>
            );
        },
        [confirmDeleteDraft, i18n.language, openDraft, t, theme],
    );

    if (
        sessionStatus === 'restoring' ||
        sessionStatus === 'authorizing'
    ) {
        return (
            <View
                style={[
                    styles.centered,
                    {
                        backgroundColor: embedded
                            ? theme.white
                            : theme.bg_color,
                    },
                ]}>
                <ActivityIndicator size="large" color={theme.themeColor} />
                <Text
                    style={[
                        styles.stateText,
                        {color: theme.black.third},
                    ]}>
                    {t('正在確認 Harbor 登入狀態…')}
                </Text>
            </View>
        );
    }

    if (sessionStatus !== 'signedIn') {
        return (
            <View
                style={[
                    styles.centered,
                    {
                        backgroundColor: embedded
                            ? theme.white
                            : theme.bg_color,
                    },
                ]}>
                <PhosphorFeatureIcon
                    name="lock"
                    size={scale(42)}
                    color={theme.themeColor}
                />
                <Text
                    style={[
                        styles.stateTitle,
                        {color: theme.black.main},
                    ]}>
                    {t('登入後查看草稿箱')}
                </Text>
                <SheetActionButton
                    label={t('登入 Harbor')}
                    onPress={() => {
                        login({
                            routeName: 'HarborDrafts',
                        }).catch(() => {
                            Toast.show(
                                t('Harbor 登入失敗，請稍後再試。'),
                            );
                        });
                    }}
                    style={styles.loginButton}
                />
            </View>
        );
    }

    // 從詳情頁返回時保留同一帳號的列表及捲動位置，等候最新草稿寫入。
    if (!hasLoadedDrafts && !loadError) {
        return (
            <View
                style={[
                    styles.centered,
                    {
                        backgroundColor: embedded
                            ? theme.white
                            : theme.bg_color,
                    },
                ]}>
                <ActivityIndicator size="large" color={theme.themeColor} />
                <Text
                    style={[
                        styles.stateText,
                        {color: theme.black.third},
                    ]}>
                    {t('正在載入草稿…')}
                </Text>
            </View>
        );
    }

    return (
        <View style={pageStyle}>
            {!embedded ? <HarborBubbleBackground /> : null}
            {loadError ? (
                <View
                    style={[
                        styles.warning,
                        {
                            backgroundColor: theme.tonal.unread15,
                            borderColor: theme.tonal.unread30,
                        },
                    ]}>
                    <Text
                        style={[
                            styles.warningText,
                            {color: theme.black.second},
                        ]}>
                        {loadError}
                    </Text>
                </View>
            ) : null}
            <FlashList
                data={hasLoadedDrafts ? drafts : []}
                keyExtractor={item => item.draftKey}
                renderItem={renderDraft}
                contentContainerStyle={[
                    styles.listContent,
                    {
                        paddingBottom: contentBottomInset,
                        paddingTop:
                            contentTopInset + verticalScale(10),
                    },
                ]}
                contentInsetAdjustmentBehavior={
                    embedded || isLiquidGlassSupported ? 'never' : 'automatic'
                }
                refreshing={isRefreshing}
                progressViewOffset={contentTopInset}
                onRefresh={() => {
                    trigger();
                    loadDrafts({refreshing: true});
                    onProfileRefresh?.();
                }}
                showsVerticalScrollIndicator={false}
                onScroll={onScroll}
                scrollEventThrottle={16}
                ListFooterComponent={
                    <View style={[styles.storageNotice, {backgroundColor: theme.bg_color + 'CC'}]}>
                        <PhosphorFeatureIcon
                            name="device-mobile"
                            size={scale(16)}
                            color={theme.black.third}
                        />
                        <Text style={[styles.storageNoticeText, {color: theme.black.second}]}>
                            {t('草稿只存於這部裝置，不會同步到 Harbor。清除 App 資料或重新安裝會移除草稿。')}
                        </Text>
                    </View>
                }
                ListEmptyComponent={
                    <View style={[styles.emptyState, {backgroundColor: theme.white}]}>
                        <PhosphorFeatureIcon
                            name="file-text"
                            size={scale(42)}
                            color={theme.themeColor}
                        />
                        <Text
                            style={[
                                styles.stateTitle,
                                {color: theme.black.main},
                            ]}>
                            {t('草稿箱是空的')}
                        </Text>
                        <Text
                            style={[
                                styles.stateText,
                                {color: theme.black.third},
                            ]}>
                            {t('離開編輯頁時，有內容的草稿會自動保存在這裡。')}
                        </Text>
                    </View>
                }
            />
        </View>
    );
};

const styles = StyleSheet.create({
    centered: {
        alignItems: 'center',
        flex: 1,
        justifyContent: 'center',
        paddingHorizontal: scale(28),
    },
    container: {
        flex: 1,
    },
    deleteButton: {
        alignItems: 'center',
        height: scale(40),
        justifyContent: 'center',
        position: 'absolute',
        right: 0,
        top: 0,
        width: scale(40),
    },
    draftRow: {
        marginBottom: verticalScale(10),
    },
    draftCard: {
        borderRadius: scale(15),
        borderBottomRightRadius: scale(5),
        padding: scale(13),
        paddingTop: scale(10),
    },
    draftMeta: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: scale(5),
        minHeight: scale(20),
        paddingRight: scale(27),
    },
    draftBody: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: scale(12),
        marginTop: scale(5),
    },
    draftContent: {
        flex: 1,
        minWidth: 0,
    },
    draftExcerpt: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: scale(18),
        marginTop: scale(3),
    },
    cover: {
        borderRadius: scale(9),
        height: scale(48),
        overflow: 'hidden',
        width: scale(48),
    },
    imageCount: {
        ...uiStyle.defaultText,
        borderRadius: scale(5),
        bottom: scale(3),
        fontSize: scale(10),
        fontWeight: '600',
        overflow: 'hidden',
        paddingHorizontal: scale(4),
        position: 'absolute',
        right: scale(3),
    },
    draftTime: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        fontVariant: ['tabular-nums'],
    },
    draftTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(15),
        fontWeight: '700',
        lineHeight: scale(20),
    },
    draftType: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(12),
        fontWeight: '600',
    },
    emptyState: {
        alignItems: 'center',
        borderRadius: scale(15),
        marginBottom: verticalScale(10),
        minHeight: verticalScale(200),
        justifyContent: 'center',
        paddingHorizontal: scale(28),
    },
    listContent: {
        paddingHorizontal: scale(12),
    },
    loginButton: {
        marginTop: verticalScale(20),
        paddingHorizontal: scale(26),
    },
    stateText: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: scale(20),
        marginTop: verticalScale(10),
        textAlign: 'center',
    },
    stateTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(18),
        fontWeight: '700',
        marginTop: verticalScale(14),
        textAlign: 'center',
    },
    storageNotice: {
        alignItems: 'center',
        borderRadius: scale(12),
        flexDirection: 'row',
        gap: scale(8),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(9),
    },
    storageNoticeText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(11),
        lineHeight: scale(16),
    },
    warning: {
        borderRadius: scale(11),
        borderWidth: StyleSheet.hairlineWidth,
        marginHorizontal: scale(14),
        marginTop: verticalScale(10),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(9),
    },
    warningText: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        lineHeight: scale(16),
    },
});

export default HarborDraftsPage;
