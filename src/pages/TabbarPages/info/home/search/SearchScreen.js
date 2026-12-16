import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Keyboard,
    Pressable,
    StyleSheet,
    View,
} from 'react-native';

import { HeaderHeightContext } from '@react-navigation/elements';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { overlayTabBarOffset } from '../../../../../utils/tabBarLayout';
import { Image } from 'expo-image';
import Toast from 'react-native-simple-toast';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { isLiquidGlassSupported } from '../../../../../utils/glassEffect';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useAppReducedMotion } from '../../../../../contexts/ReducedMotionContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import { getFunctionArr } from '../../../features/FeatureList';
import Text from '../../../../../components/AppText';
import ScalePressable from '../../../../../components/ScalePressable';
import TextInput from '../../../../../components/AppTextInput';
import searchFieldStyles, {
    SEARCH_FIELD_CLEAR_ICON_SIZE,
    SEARCH_FIELD_ICON_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
    SEARCH_FIELD_MIN_HEIGHT,
} from '../../../../../components/searchFieldStyles';
import FeatureIcon from './components/FeatureIcon';
import PhosphorFeatureIcon from './components/PhosphorFeatureIcon';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { openLink } from '../../../../../utils/browser';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import {
    addSearchHistory,
    clearSearchHistory,
    getSearchHistory,
    removeSearchHistory,
} from '../../../../../utils/searchHistory';
import { recordFeatureUsage } from '../../../../../utils/featureRecentUsage';
import {
    getFeatureSearchText,
    getUmWebSearchUrl,
    normalizeSearchText,
    toTraditionalSearchText,
} from '../../../../../utils/featureSearch';
import { trigger } from '../../../../../utils/trigger';
import {
    COURSE_TAB_ROUTE,
    navigateToCourseTab,
} from '../../../../../utils/courseNavigation';
import { isCampusCardRead } from '../../../../../utils/campusSubscription';
import { CAMPUS_SANDBOX } from '../../../../../utils/pathMap';
import { bulletinTitle, openBulletin, searchBulletins } from '../../utils/bulletinDisplay';
import { searchCampusEvents, openCampusEvent } from './campusEvents';
import { searchCampusHarbor, openCampusHarbor } from './campusHarbor';
import {
    searchCampusOrganizations,
    openCampusOrganization,
} from './campusOrganizations';
import { useCampusSearch } from './useCampusSearch';
import { canRunHarborKeywordSearch } from '../../../../../utils/harbor/harborSearch';

const PREVIEW_LIMIT = 3;
const SCOPES = ['全部', '活動', ...(CAMPUS_SANDBOX ? ['公告'] : []), '論壇', '組織', '服務'];
const SCOPE_NAMESPACES = {
    全部: 'home',
    服務: 'home',
    組織: 'home',
};
// 轉場結束後再短暫延遲，確保鍵盤從底部升起而非跟隨側滑
const FOCUS_AFTER_TRANSITION_MS = 64;
// 僅在無 transitionEnd（如無動畫進頁）時作為後備，須明顯長於原生 push 動畫
const FOCUS_FALLBACK_DELAY_MS = 800;
const RECOMMENDED_FEATURE_KEYS = [
    '校園巴士',
    '校曆',
    '圖書館',
    '打印餘額',
    '失物認領',
];

const getQueryLengthBucket = length =>
    length <= 2 ? '1-2' : length <= 5 ? '3-5' : '6+';

const getResultCountBucket = count =>
    count <= 0 ? '0' : count <= 3 ? '1-3' : count <= 10 ? '4-10' : '11+';

const escapeRegExp = value =>
    String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 依關鍵詞切出需高亮的文字片段（相容簡繁與大小寫）
const buildHighlightParts = (text, query) => {
    const source = String(text || '');
    const trimmedQuery = String(query || '').trim();
    if (!source || !trimmedQuery) {
        return [{ text: source, highlight: false }];
    }

    const candidates = Array.from(
        new Set(
            [trimmedQuery, toTraditionalSearchText(trimmedQuery)].filter(Boolean),
        ),
    );
    const pattern = new RegExp(
        `(${candidates.map(escapeRegExp).join('|')})`,
        'gi',
    );
    const parts = [];
    let lastIndex = 0;
    let match = pattern.exec(source);

    while (match) {
        if (match.index > lastIndex) {
            parts.push({
                text: source.slice(lastIndex, match.index),
                highlight: false,
            });
        }
        parts.push({ text: match[0], highlight: true });
        lastIndex = match.index + match[0].length;
        if (match[0].length === 0) {
            pattern.lastIndex += 1;
        }
        match = pattern.exec(source);
    }

    if (lastIndex < source.length) {
        parts.push({ text: source.slice(lastIndex), highlight: false });
    }

    return parts.length > 0 ? parts : [{ text: source, highlight: false }];
};

const SearchScreen = ({ navigation, topChromeHeight, searchQuery, onSelectQuery, submitRef, onExitComplete }) => {
    const { theme } = useTheme();
    const {
        bg_color,
        black,
        featuresScreen,
        themeColor,
        viewShadow,
        white,
    } = theme;
    const { t, i18n } = useTranslation(['common', 'home', 'features']);
    const embedded = topChromeHeight != null;
    const reducedMotion = useAppReducedMotion();
    const animateSearch = embedded && !reducedMotion;
    const opacity = useSharedValue(animateSearch ? 0 : 1);
    const translateY = useSharedValue(animateSearch ? 8 : 0);
    const transitionStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [{ translateY: translateY.value }],
    }));

    React.useLayoutEffect(() => {
        if (!animateSearch) {
            opacity.value = 1;
            translateY.value = 0;
            onExitComplete?.();
            return;
        }
        if (onExitComplete) {
            const exit = { duration: 260, easing: Easing.inOut(Easing.quad) };
            translateY.value = withTiming(14, exit);
            opacity.value = withTiming(0, exit, finished => {
                if (finished) {scheduleOnRN(onExitComplete);}
            });
            return;
        }
        const enter = { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) };
        translateY.value = withTiming(0, enter);
        opacity.value = withTiming(1, enter);
    }, [animateSearch, onExitComplete, opacity, translateY]);
    const headerHeight = React.useContext(HeaderHeightContext) ?? 0;
    const tabBarHeight = React.useContext(BottomTabBarHeightContext) ?? 0;
    const insets = useSafeAreaInsets();
    const inputRef = useRef(null);
    const lastSearchLogKeyRef = useRef('');
    const [localQuery, setQuery] = useState('');
    const query = searchQuery ?? localQuery;
    const [scope, setScope] = useState('全部');
    const focused = useIsFocused();
    const all = scope === '全部';
    const keyword = query.trim();
    const forumReady = canRunHarborKeywordSearch(keyword);
    const bulletinsEnabled = CAMPUS_SANDBOX && (all || scope === '公告');
    const bulletins = useCampusSearch(searchBulletins, keyword, bulletinsEnabled, focused);
    const events = useCampusSearch(searchCampusEvents, keyword, all || scope === '活動', focused);
    const forum = useCampusSearch(searchCampusHarbor, keyword, forumReady && (all || scope === '論壇'), focused);
    const organizations = useCampusSearch(
        searchCampusOrganizations,
        keyword,
        all || scope === '組織',
        focused,
        { local: true },
    );
    const [history, setHistory] = useState([]);
    const scopeLabel = name => t(name, { ns: SCOPE_NAMESPACES[name] || 'common' });

    const featureSections = useMemo(() => getFunctionArr(t), [t]);
    const flattenedFeatures = useMemo(
        () =>
            featureSections.flatMap(section =>
                section.fn.map(item => ({
                    ...item,
                    category: section.title,
                })),
            ),
        [featureSections],
    );
    const featureByKey = useMemo(
        () =>
            new Map(
                flattenedFeatures.map(item => [
                    item.key_name || item.fn_name,
                    item,
                ]),
            ),
        [flattenedFeatures],
    );
    const recommendedFeatures = useMemo(
        () =>
            RECOMMENDED_FEATURE_KEYS.map(key => featureByKey.get(key)).filter(
                Boolean,
            ),
        [featureByKey],
    );
    const normalizedQuery = useMemo(() => normalizeSearchText(query), [query]);
    const screenInsetStyle = useMemo(
        () => ({
            paddingTop: topChromeHeight ?? (isLiquidGlassSupported ? headerHeight : 0),
        }),
        [headerHeight, topChromeHeight],
    );
    const localResults = useMemo(() => {
        if (!normalizedQuery) {
            return [];
        }

        return flattenedFeatures.filter(item =>
            getFeatureSearchText(item, item.category).includes(normalizedQuery),
        ).sort((a, b) =>
            Number(normalizeSearchText(b.fn_name) === normalizedQuery) -
            Number(normalizeSearchText(a.fn_name) === normalizedQuery),
        );
    }, [flattenedFeatures, normalizedQuery]);

    useFocusEffect(
        useCallback(() => {
            let isActive = true;
            getSearchHistory().then(savedHistory => {
                if (isActive) {
                    setHistory(savedHistory);
                }
            });

            if (embedded) {
                return () => {isActive = false;};
            }
            let hasFocused = false;
            let afterTransitionTimer = null;

            const focusInput = () => {
                if (!isActive || hasFocused) {
                    return;
                }
                hasFocused = true;
                inputRef.current?.focus();
            };

            // 優先等左右 push 轉場結束，避免鍵盤跟隨頁面側滑
            const unsubscribe = navigation.addListener(
                'transitionEnd',
                event => {
                    if (event.data.closing) {
                        return;
                    }
                    afterTransitionTimer = setTimeout(
                        focusInput,
                        FOCUS_AFTER_TRANSITION_MS,
                    );
                },
            );

            // 無轉場事件時的後備（例如無動畫進頁）
            const fallbackTimer = setTimeout(
                focusInput,
                FOCUS_FALLBACK_DELAY_MS,
            );

            return () => {
                isActive = false;
                clearTimeout(fallbackTimer);
                if (afterTransitionTimer) {
                    clearTimeout(afterTransitionTimer);
                }
                unsubscribe();
            };
        }, [embedded, navigation]),
    );

    const saveHistory = useCallback(async (searchQuery, selectedKey) => {
        try {
            const nextHistory = await addSearchHistory(searchQuery, selectedKey);
            setHistory(nextHistory);
        } catch {
            Toast.show(t('未能儲存搜索記錄', { ns: 'home' }));
        }
    }, [t]);

    const executeFeature = useCallback(
        async (item, searchQuery) => {
            const capturedQuery = searchQuery.trim() || item.fn_name;
            Keyboard.dismiss();
            await saveHistory(capturedQuery, item.key_name || item.fn_name);
            logToFirebase('funcUse', {
                funcName: 'searchBar_features',
                ...(item.key_name ? {feature_id: item.key_name} : {}),
            });
            // 同步寫入服務頁常用紀錄
            recordFeatureUsage(item.key_name || item.fn_name);

            if (item.go_where === 'Webview' || item.go_where === 'Linking') {
                if (item.webview_param?.url) {
                    // 有指定 mode（如校園地圖 fullScreen）時傳入；其餘預設 Modal
                    openLink({
                        URL: item.webview_param.url,
                        mode: item.webview_param.mode,
                    });
                }
                return;
            }

            if (item.go_where === COURSE_TAB_ROUTE) {
                // 此入口對應「課表模擬」，需落在選課頁的課表段落
                navigateToCourseTab(navigation, { segment: 'timetable' });
                return;
            }

            if (item.go_where) {
                navigation.navigate(item.go_where);
            }
        },
        [navigation, saveHistory],
    );

    const handleWebSearch = useCallback(async () => {
        const capturedQuery = query.trim();
        if (!capturedQuery) {
            return;
        }

        trigger();
        Keyboard.dismiss();
        await saveHistory(capturedQuery);
        logToFirebase('funcUse', {
            funcName: 'searchBar_web',
            source: 'home_search',
        });
        openLink({
            URL: getUmWebSearchUrl(capturedQuery),
            mode: 'fullScreen',
        });
    }, [query, saveHistory]);

    const submitSearch = useCallback(() => {
        Keyboard.dismiss();
        if (keyword) {
            logToFirebase('campus_search_submit', {
                scope,
                source: 'home_search',
                query_length_bucket: getQueryLengthBucket(
                    keyword.length,
                ),
            });
            saveHistory(keyword);
        }
    }, [keyword, saveHistory, scope]);
    React.useImperativeHandle(submitRef, () => submitSearch, [submitSearch]);

    const selectQuery = useCallback(text => {
        if (onSelectQuery) {
            onSelectQuery(text);
            return;
        }
        setQuery(text);
        inputRef.current?.focus();
    }, [onSelectQuery]);

    const handleHistoryPress = useCallback(record => {
        trigger();
        logToFirebase('campus_search_history', { action: 'open' });
        selectQuery(record.query);
    }, [selectQuery]);

    const handleRemoveHistory = useCallback(async record => {
        trigger();
        logToFirebase('campus_search_history', { action: 'remove' });
        const nextHistory = await removeSearchHistory(record.query);
        setHistory(nextHistory);
    }, []);

    const handleClearHistory = useCallback(() => {
        trigger();
        Alert.alert(
            t('清除搜索歷史？', { ns: 'home' }),
            t('清除後將無法復原。', { ns: 'home' }),
            [
                {
                    text: t('取消', { ns: 'common' }),
                    style: 'cancel',
                },
                {
                    text: t('清除', { ns: 'home' }),
                    style: 'destructive',
                    onPress: async () => {
                        trigger();
                        logToFirebase('campus_search_history', { action: 'clear' });
                        await clearSearchHistory();
                        setHistory([]);
                    },
                },
            ],
        );
    }, [t]);

    const handleRecommendedPress = useCallback(item => {
        trigger();
        selectQuery(item.fn_name);
    }, [selectQuery]);

    const renderSectionHeader = (title, action) => (
        <View style={styles.sectionHeader}>
            <Text
                style={[
                    uiStyle.defaultText,
                    styles.sectionTitle,
                    { color: black.main },
                ]}>
                {title}
            </Text>
            {action}
        </View>
    );

    const renderHighlightedText = (text, baseStyle, numberOfLines = 1) => (
        <Text numberOfLines={numberOfLines} style={baseStyle}>
            {buildHighlightParts(text, query).map((part, index) => (
                <Text
                    key={`${part.text}-${index}`}
                    style={
                        part.highlight
                            ? {
                                  color: themeColor,
                                  fontWeight: '700',
                              }
                            : null
                    }>
                    {part.text}
                </Text>
            ))}
        </Text>
    );

    // 描述未命中關鍵詞時，改展示命中的後備 keywords
    const getResultSecondaryText = item => {
        const describe = item.describe || '';
        if (
            !normalizedQuery ||
            buildHighlightParts(describe, query).some(part => part.highlight)
        ) {
            return describe;
        }

        const matchedKeywords = String(item.keywords || '')
            .split(',')
            .map(keyword => keyword.trim())
            .filter(Boolean)
            .filter(keyword =>
                normalizeSearchText(keyword).includes(normalizedQuery),
            );

        return matchedKeywords.length > 0
            ? matchedKeywords.join(' · ')
            : describe;
    };

    const renderHistory = () => {
        if (history.length === 0) {
            return null;
        }

        return (
            <>
                {renderSectionHeader(
                    t('最近搜索', { ns: 'home' }),
                    <Pressable
                        onPress={handleClearHistory}
                        hitSlop={scale(8)}
                        accessibilityRole="button"
                        accessibilityLabel={t('清除全部', { ns: 'home' })}>
                        {({ pressed }) => (
                            <Text
                                style={[
                                    uiStyle.defaultText,
                                    styles.headerAction,
                                    {
                                        color: themeColor,
                                    },
                                    pressed && styles.pressedAction,
                                ]}>
                                {t('清除全部', { ns: 'home' })}
                            </Text>
                        )}
                    </Pressable>,
                )}
                <View style={styles.chips}>
                    {history.map(record => (
                        <View
                            key={record.query.toLowerCase()}
                            style={[
                                styles.chip,
                                {
                                    backgroundColor: white,
                                    borderColor: featuresScreen.divider,
                                },
                            ]}>
                            <Pressable
                                onPress={() => handleHistoryPress(record)}
                                accessibilityRole="button"
                                style={({ pressed }) => [
                                    styles.historyChipMain,
                                    pressed && {
                                        opacity: 0.55,
                                    },
                                ]}>
                                <PhosphorFeatureIcon
                                    name="clock-counter-clockwise"
                                    size={scale(14)}
                                    color={black.third}
                                    weight="regular"
                                />
                                <Text
                                    numberOfLines={1}
                                    style={[
                                        uiStyle.defaultText,
                                        styles.chipText,
                                        { color: black.main },
                                    ]}>
                                    {record.query}
                                </Text>
                            </Pressable>
                            <ScalePressable
                                onPress={() => handleRemoveHistory(record)}
                                hitSlop={scale(6)}
                                accessibilityRole="button"
                                accessibilityLabel={t(
                                    '刪除搜索記錄：{{query}}',
                                    {
                                        ns: 'home',
                                        query: record.query,
                                    },
                                )}
                                style={styles.historyChipRemove}>
                                <PhosphorFeatureIcon
                                    name="x"
                                    size={scale(14)}
                                    color={black.third}
                                    weight="regular"
                                />
                            </ScalePressable>
                        </View>
                    ))}
                </View>
            </>
        );
    };

    const renderRecommended = () => (
        <View style={styles.recommendedSection}>
            {renderSectionHeader(t('推薦服務', { ns: 'home' }))}
            <View style={styles.chips}>
                {recommendedFeatures.map(item => (
                    <ScalePressable
                        key={item.key_name}
                        onPress={() => handleRecommendedPress(item)}
                        accessibilityRole="button"
                        style={[
                            styles.chip,
                            {
                                backgroundColor: white,
                                borderColor: featuresScreen.divider,
                            },
                        ]}>
                        <PhosphorFeatureIcon
                            name={item.phosphorIcon || 'search'}
                            size={scale(14)}
                            color={themeColor}
                        />
                        <Text
                            numberOfLines={1}
                            style={[
                                uiStyle.defaultText,
                                styles.chipText,
                                { color: black.main },
                            ]}>
                            {item.fn_name}
                        </Text>
                    </ScalePressable>
                ))}
            </View>
        </View>
    );

    const renderResultRow = (item, index, rows) => (
        <View key={item.key_name || item.fn_name}>
            <ScalePressable
                onPressIn={() => {
                    trigger();
                }}
                onPress={() => executeFeature(item, query)}
                accessibilityRole="button"
                style={styles.resultRow}>
                <FeatureIcon item={item} />
                <View style={styles.rowText}>
                    {renderHighlightedText(
                        item.fn_name,
                        [
                            uiStyle.defaultText,
                            styles.resultTitle,
                            { color: black.main },
                        ],
                    )}
                    {renderHighlightedText(
                        getResultSecondaryText(item),
                        [
                            uiStyle.defaultText,
                            styles.rowDescription,
                            { color: black.third },
                        ],
                    )}
                </View>
                <PhosphorFeatureIcon
                    name="caret-right"
                    size={scale(16)}
                    color={black.third}
                    weight="regular"
                />
            </ScalePressable>
            {index < rows.length - 1 ? (
                <View
                    style={[
                        styles.divider,
                        { backgroundColor: featuresScreen.divider },
                    ]}
                />
            ) : null}
        </View>
    );

    React.useEffect(() => {
        if (events.error || forum.error || organizations.error) {
            Toast.show(t('搜索暫時失敗，請再試一次', { ns: 'home' }));
        }
    }, [events.error, forum.error, organizations.error, t]);

    const eventsEnabled = all || scope === '活動';
    const forumEnabled = forumReady && (all || scope === '論壇');
    const organizationsEnabled = all || scope === '組織';

    // 遠端群組全部完成後才上報搜尋分母，同一 scope＋關鍵詞只記一次
    React.useEffect(() => {
        if (!focused || !keyword) {
            lastSearchLogKeyRef.current = '';
            return;
        }
        if (!bulletinsEnabled && !eventsEnabled && !forumEnabled && !organizationsEnabled) {
            return;
        }
        const pending =
            (bulletinsEnabled && bulletins.loading) ||
            (eventsEnabled && events.loading) ||
            (forumEnabled && forum.loading) ||
            (organizationsEnabled && organizations.loading);
        if (pending) {
            return;
        }
        const logKey = `${scope}\u0000${keyword}`;
        if (lastSearchLogKeyRef.current === logKey) {
            return;
        }
        lastSearchLogKeyRef.current = logKey;
        const eventsFailed = eventsEnabled && Boolean(events.error);
        const forumFailed = forumEnabled && Boolean(forum.error);
        const organizationsFailed =
            organizationsEnabled && Boolean(organizations.error);
        const hasError = (bulletinsEnabled && !!bulletins.error) || eventsFailed || forumFailed || organizationsFailed;
        const eventsCount = eventsFailed ? 0 : eventsEnabled ? events.items.length : 0;
        const forumCount = forumFailed ? 0 : forumEnabled ? forum.items.length : 0;
        const organizationsCount = organizationsFailed
            ? 0
            : organizationsEnabled
                ? organizations.items.length
                : 0;
        const totalRemoteResults =
            eventsCount + forumCount + organizationsCount + (bulletinsEnabled ? bulletins.items.length : 0);
        logToFirebase('campus_search', {
            scope,
            source: 'home_search',
            has_error: hasError ? 1 : 0,
            zero_results: !hasError && totalRemoteResults === 0 ? 1 : 0,
            result_count_bucket: getResultCountBucket(totalRemoteResults),
            events_count_bucket: getResultCountBucket(eventsCount),
            organizations_count_bucket: getResultCountBucket(
                organizationsCount,
            ),
            forum_count_bucket: getResultCountBucket(forumCount),
        });
    }, [
        focused,
        keyword,
        scope,
        bulletinsEnabled,
        bulletins.loading,
        bulletins.error,
        bulletins.items,
        eventsEnabled,
        forumEnabled,
        organizationsEnabled,
        events.loading,
        events.error,
        events.items,
        forum.loading,
        forum.error,
        forum.items,
        organizations.loading,
        organizations.error,
        organizations.items,
    ]);

    const selectScope = next => {
        if (next === scope) {
            return;
        }
        trigger('selection');
        logToFirebase('campus_search_scope_change', {
            scope: next,
            source: 'home_search',
        });
        bulletins.goTo(1);
        events.goTo(1);
        forum.goTo(1);
        organizations.goTo(1);
        setScope(next);
    };

    const action = (label, onPress) => (
        <ScalePressable accessibilityRole="button" onPress={onPress} hitSlop={scale(6)}>
            <Text style={[uiStyle.defaultText, styles.headerAction, { color: themeColor }]}>
                {label}
            </Text>
        </ScalePressable>
    );

    const renderRemoteRow = (item, kind) => {
        const isBulletin = kind === 'bulletin';
        const isEvent = kind === 'event';
        const isOrganization = kind === 'organization';
        const readKey = isBulletin
            ? `um_bulletin:${item.id}`
            : isEvent && (item.um_event
                ? `um:${item.ark_event_id}`
                : item.activity?._id || item.activity_id || item.id);
        const isRead = readKey && isCampusCardRead({ _id: readKey });
        const open = isEvent
            ? openCampusEvent
            : isOrganization
                ? openCampusOrganization
                : openCampusHarbor;
        return (
            <ScalePressable
                key={item.id}
                accessibilityRole="button"
                style={styles.resultRow}
                onPress={() => {
                    trigger();
                    Keyboard.dismiss();
                    saveHistory(keyword);
                    logToFirebase('campus_search_result_click', {
                        result_type: kind,
                        scope,
                        source: 'home_search',
                    });
                    if (isBulletin) {
                        openBulletin(navigation, item, 'home_search');
                    } else {
                        open(navigation, item);
                    }
                }}>
                {(isEvent || isOrganization) && item.image ? (
                    <Image
                        source={{ uri: item.image }}
                        style={isOrganization ? [styles.logo, { backgroundColor: bg_color }] : styles.poster}
                        contentFit={isOrganization ? 'contain' : 'cover'}
                    />
                ) : (
                    <View style={[styles.webSearchIcon, { backgroundColor: theme.tonal.primary15 }]}>
                        <PhosphorFeatureIcon
                            name={isBulletin ? 'megaphone' : isEvent ? 'calendar' : isOrganization ? 'users-three' : 'chat-circle'}
                            size={scale(20)}
                            color={themeColor}
                        />
                    </View>
                )}
                <View style={styles.rowText}>
                    {renderHighlightedText(isBulletin ? bulletinTitle(item, i18n.resolvedLanguage || i18n.language) : item.title, [
                        uiStyle.defaultText, styles.resultTitle, { color: isRead ? black.third : black.main },
                    ], 2)}
                    <Text numberOfLines={2} style={[uiStyle.defaultText, styles.rowDescription, { color: black.third }]}>
                        {kind === 'forum'
                            ? item.excerpt || item.author?.username || 'Harbor'
                            : isBulletin ? [item.department, item.date].filter(Boolean).join(' · ') : item.subtitle}
                    </Text>
                </View>
                <PhosphorFeatureIcon name="caret-right" size={scale(16)} color={black.third} weight="regular" />
            </ScalePressable>
        );
    };

    const renderGroup = (name, data, kind) => {
        if (!all && scope !== name) {
            return null;
        }
        const { items, hasMore, page, loading, error, goTo, retry } = data;
        const shortQuery = kind === 'forum' && !forumReady;
        if (all && !items.length && !loading && !error) {
            return null;
        }
        const rows = all ? items.slice(0, PREVIEW_LIMIT) : items;
        const hasMoreRows = all && (items.length > PREVIEW_LIMIT || hasMore);
        const changePage = next => {
            trigger();
            goTo(next);
        };
        return (
            <View style={styles.group}>
                {renderSectionHeader(
                    name === '服務' ? t('相關服務', { ns: 'home' }) : scopeLabel(name),
                    hasMoreRows && action(t('查看全部'), () => selectScope(name)),
                )}
                <View style={[styles.card, { backgroundColor: white }, viewShadow]}>
                    {loading ? (
                        <ActivityIndicator style={styles.noResults} color={themeColor} />
                    ) : error ? (
                        <View style={styles.noResults}>
                            <Text style={[uiStyle.defaultText, { color: black.third }]}>
                                {t('搜索暫時失敗，請再試一次', { ns: 'home' })}
                            </Text>
                            {action(t('重試'), () => {
                                trigger();
                                retry();
                            })}
                        </View>
                    ) : !rows.length ? (
                        renderEmpty(shortQuery)
                    ) : kind === 'service' ? (
                        rows.map(renderResultRow)
                    ) : (
                        rows.map(item => renderRemoteRow(item, kind))
                    )}
                </View>
                {!all && (page > 1 || hasMore) && (
                    <View style={styles.sectionHeader}>
                        {page > 1 ? action(t('上一頁', { ns: 'home' }), () => changePage(page - 1)) : <View />}
                        <Text style={[uiStyle.defaultText, styles.rowDescription, { color: black.third }]}>
                            {t('第 {{page}} 頁', { ns: 'home', page })}
                        </Text>
                        {hasMore ? action(t('下一頁', { ns: 'home' }), () => changePage(page + 1)) : <View />}
                    </View>
                )}
            </View>
        );
    };

    const renderEmpty = shortQuery => (
        <View style={styles.noResults}>
            <Text style={[uiStyle.defaultText, styles.emptyDescription, { color: black.third }]}>
                {t(shortQuery ? '搜索論壇請輸入至少兩個字' : '沒有相關結果', { ns: 'home' })}
            </Text>
        </View>
    );

    const servicesFirst = localResults.some(item => normalizeSearchText(item.fn_name) === normalizedQuery);
    const services = normalizedQuery && renderGroup('服務', { items: localResults }, 'service');
    const renderResults = () => (
        <>
            {servicesFirst && services}
            {renderGroup('活動', events, 'event')}
            {CAMPUS_SANDBOX && renderGroup('公告', bulletins, 'bulletin')}
            {renderGroup('組織', organizations, 'organization')}
            {renderGroup('論壇', forum, 'forum')}
            {!servicesFirst && services}
            {all && !localResults.length && [events, forum, organizations, bulletins].every(group =>
                !group.loading && !group.error && !group.items.length,
            ) && renderEmpty(!forumReady)}
            <ScalePressable
                onPress={handleWebSearch}
                accessibilityRole="button"
                style={[
                    styles.webSearchButton,
                    {
                        backgroundColor: white,
                        borderColor: featuresScreen.divider,
                    },
                    viewShadow,
                ]}>
                <View
                    style={[
                        styles.webSearchIcon,
                        { backgroundColor: bg_color },
                    ]}>
                    <PhosphorFeatureIcon
                        name="globe"
                        size={scale(20)}
                        color={themeColor}
                    />
                </View>
                <Text
                    numberOfLines={2}
                    style={[
                        uiStyle.defaultText,
                        styles.webSearchText,
                        { color: black.main },
                    ]}>
                    {t('在澳大網頁搜索「{{query}}」', {
                        ns: 'home',
                        query: query.trim(),
                    })}
                </Text>
                <PhosphorFeatureIcon
                    name="arrow-square-out"
                    size={scale(18)}
                    color={black.third}
                    weight="regular"
                />
            </ScalePressable>
        </>
    );

    return (
        <Animated.View
            pointerEvents={onExitComplete ? 'none' : 'auto'}
            accessibilityElementsHidden={!!onExitComplete}
            importantForAccessibility={onExitComplete ? 'no-hide-descendants' : 'auto'}
            style={[
                embedded ? StyleSheet.absoluteFill : styles.screen,
                embedded && transitionStyle,
                {
                    backgroundColor: bg_color,
                },
                screenInsetStyle,
            ]}>
            {!embedded && <View style={styles.searchHeader}>
                <View
                    style={[
                        searchFieldStyles.field,
                        styles.inputContainer,
                        {
                            backgroundColor: featuresScreen.searchBg,
                            borderColor: featuresScreen.divider,
                        },
                    ]}>
                    <PhosphorFeatureIcon
                        name="search"
                        size={SEARCH_FIELD_ICON_SIZE}
                        color={themeColor}
                        weight="regular"
                    />
                    <TextInput
                        ref={inputRef}
                        value={query}
                        onChangeText={setQuery}
                        onSubmitEditing={submitSearch}
                        maxLength={100}
                        placeholder={t('搜索活動、帖子、校園服務…', { ns: 'home' })}
                        placeholderTextColor={black.third}
                        selectionColor={themeColor}
                        returnKeyType="search"
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                        accessibilityLabel={t('搜索', { ns: 'common' })}
                        style={[
                            searchFieldStyles.text,
                            searchFieldStyles.input,
                            { color: black.main },
                        ]}
                    />
                    {query.length > 0 ? (
                        <ScalePressable
                            onPress={() => {
                                trigger();
                                setQuery('');
                                inputRef.current?.focus();
                            }}
                            hitSlop={scale(8)}
                            accessibilityRole="button"
                            accessibilityLabel={t('清除搜索內容', {
                                ns: 'home',
                            })}
                            style={styles.clearInputButton}>
                            <PhosphorFeatureIcon
                                name="x-circle"
                                size={SEARCH_FIELD_CLEAR_ICON_SIZE}
                                color={black.third}
                            />
                        </ScalePressable>
                    ) : null}
                </View>
            </View>}

            <View style={styles.tabs}>
                {SCOPES.map(name => (
                    <ScalePressable
                        key={name}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: scope === name }}
                        onPress={() => selectScope(name)}
                        style={[styles.tab, scope === name && { backgroundColor: theme.tonal.primary15 }]}>
                        <Text style={[uiStyle.defaultText, styles.resultTitle, {
                            color: scope === name ? themeColor : black.third,
                        }]}>
                            {scopeLabel(name)}
                        </Text>
                    </ScalePressable>
                ))}
            </View>
            <KeyboardAwareScrollView
                key={
                    scope +
                    '-' +
                    bulletins.page +
                    '-' +
                    events.page +
                    '-' +
                    forum.page +
                    '-' +
                    organizations.page +
                    '-' +
                    Boolean(normalizedQuery)
                }
                bottomOffset={verticalScale(24)}
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                    styles.content,
                    {
                        paddingBottom:
                            Math.max(
                                insets.bottom,
                                embedded ? overlayTabBarOffset(tabBarHeight) : 0,
                                verticalScale(24),
                            ) + verticalScale(16),
                    },
                ]}>
                {normalizedQuery ? renderResults() : renderHistory()}
                {!normalizedQuery && !history.length && !all && scope !== '服務' && (
                    <Text style={[uiStyle.defaultText, styles.emptyDescription, { color: black.third }]}>
                        {scope === '公告' ? t('搜索澳大公告') : scope === '活動'
                            ? t('輸入活動名稱或主辦單位', { ns: 'home' })
                            : scope === '組織'
                                ? t('輸入組織名稱或關鍵詞', { ns: 'home' })
                                : t('搜索論壇請輸入至少兩個字', { ns: 'home' })}
                    </Text>
                )}
                {!normalizedQuery && (all || scope === '服務') ? renderRecommended() : null}
            </KeyboardAwareScrollView>
        </Animated.View>
    );
};

const styles = StyleSheet.create({
    screen: {
        flex: 1,
    },
    searchHeader: {
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(10),
        paddingBottom: verticalScale(8),
    },
    inputContainer: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: SEARCH_FIELD_MIN_HEIGHT / 2,
        paddingRight: scale(8),
    },
    clearInputButton: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    content: {
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(8),
    },
    sectionHeader: {
        minHeight: verticalScale(34),
        paddingHorizontal: scale(2),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    sectionTitle: {
        fontSize: scale(15),
        fontWeight: '700',
    },
    headerAction: {
        fontSize: scale(12),
        fontWeight: '600',
        paddingVertical: verticalScale(7),
    },
    pressedAction: {
        opacity: 0.55,
    },
    card: {
        borderRadius: scale(18),
        overflow: 'hidden',
    },
    historyChipMain: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(6),
        maxWidth: scale(150),
    },
    historyChipRemove: {
        width: scale(22),
        height: scale(22),
        marginLeft: scale(2),
        borderRadius: scale(11),
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowText: {
        flex: 1,
        minWidth: 0,
    },
    rowDescription: {
        marginTop: verticalScale(2),
        fontSize: scale(11),
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: scale(56),
    },
    tabs: {
        flexDirection: 'row',
        paddingHorizontal: scale(14),
    },
    tab: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: scale(34),
        borderRadius: scale(17),
    },
    group: {
        marginBottom: verticalScale(12),
    },
    poster: {
        width: scale(38),
        height: scale(50),
        borderRadius: scale(6),
    },
    logo: {
        width: scale(40),
        height: scale(40),
        borderRadius: scale(20),
    },
    emptyDescription: {
        marginTop: verticalScale(5),
        fontSize: scale(12),
        lineHeight: verticalScale(18),
        textAlign: 'center',
    },
    recommendedSection: {
        marginTop: verticalScale(17),
    },
    chips: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: scale(8),
    },
    chip: {
        minHeight: verticalScale(34),
        maxWidth: '100%',
        borderRadius: scale(17),
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: scale(12),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(6),
    },
    chipText: {
        maxWidth: scale(150),
        fontSize: scale(12),
        fontWeight: '600',
    },
    resultRow: {
        minHeight: verticalScale(67),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(10),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(11),
    },
    resultTitle: {
        fontSize: scale(13),
        fontWeight: '700',
    },
    noResults: {
        paddingHorizontal: scale(22),
        paddingVertical: verticalScale(23),
        alignItems: 'center',
    },
    webSearchButton: {
        minHeight: verticalScale(58),
        marginBottom: verticalScale(4),
        borderRadius: scale(18),
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(9),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(11),
    },
    webSearchIcon: {
        width: scale(38),
        height: scale(38),
        borderRadius: scale(13),
        alignItems: 'center',
        justifyContent: 'center',
    },
    webSearchText: {
        flex: 1,
        fontSize: scale(13),
        fontWeight: '700',
    },
});

export default SearchScreen;
