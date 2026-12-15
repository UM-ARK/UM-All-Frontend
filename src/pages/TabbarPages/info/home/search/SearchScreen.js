import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Keyboard,
    Pressable,
    StyleSheet,
    View,
} from 'react-native';

import { useHeaderHeight } from '@react-navigation/elements';
import { useFocusEffect } from '@react-navigation/native';
import { isLiquidGlassSupported } from '../../../../../utils/glassEffect';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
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

const MAX_LOCAL_RESULTS = 8;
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

const SearchScreen = ({ navigation }) => {
    const { theme } = useTheme();
    const {
        bg_color,
        black,
        featuresScreen,
        themeColor,
        viewShadow,
        white,
    } = theme;
    const { t } = useTranslation(['common', 'home', 'features']);
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const inputRef = useRef(null);
    const [query, setQuery] = useState('');
    const [history, setHistory] = useState([]);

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
            paddingTop: isLiquidGlassSupported ? headerHeight : 0,
        }),
        [headerHeight],
    );
    const localResults = useMemo(() => {
        if (!normalizedQuery) {
            return [];
        }

        return flattenedFeatures
            .filter(item =>
                getFeatureSearchText(item, item.category).includes(
                    normalizedQuery,
                ),
            )
            .slice(0, MAX_LOCAL_RESULTS);
    }, [flattenedFeatures, normalizedQuery]);

    useFocusEffect(
        useCallback(() => {
            let isActive = true;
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

            getSearchHistory().then(savedHistory => {
                if (isActive) {
                    setHistory(savedHistory);
                }
            });

            return () => {
                isActive = false;
                clearTimeout(fallbackTimer);
                if (afterTransitionTimer) {
                    clearTimeout(afterTransitionTimer);
                }
                unsubscribe();
            };
        }, [navigation]),
    );

    const saveHistory = useCallback(async (searchQuery, selectedKey) => {
        const nextHistory = await addSearchHistory(searchQuery, selectedKey);
        setHistory(nextHistory);
    }, []);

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

    const handleHistoryPress = useCallback(record => {
        trigger();
        setQuery(record.query);
        inputRef.current?.focus();
    }, []);

    const handleRemoveHistory = useCallback(async record => {
        trigger();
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
                        await clearSearchHistory();
                        setHistory([]);
                    },
                },
            ],
        );
    }, [t]);

    const handleRecommendedPress = useCallback(item => {
        trigger();
        setQuery(item.fn_name);
        inputRef.current?.focus();
    }, []);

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
            return (
                <View
                    style={[
                        styles.emptyWelcome,
                        {
                            backgroundColor: white,
                            borderColor: featuresScreen.divider,
                        },
                        viewShadow,
                    ]}>
                    <View
                        style={[
                            styles.emptyIcon,
                            { backgroundColor: bg_color },
                        ]}>
                        <PhosphorFeatureIcon
                            name="sparkles"
                            size={scale(27)}
                            color={themeColor}
                        />
                    </View>
                    <Text
                        style={[
                            uiStyle.defaultText,
                            styles.emptyTitle,
                            { color: black.main },
                        ]}>
                        {t('搜索關於澳大的一切', { ns: 'home' })}
                    </Text>
                    <Text
                        style={[
                            uiStyle.defaultText,
                            styles.emptyDescription,
                            { color: black.third },
                        ]}>
                        {t('功能、服務與澳大網頁，一次找到。', {
                            ns: 'home',
                        })}
                    </Text>
                </View>
            );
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

    const renderResultRow = (item, index) => (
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
            {index < localResults.length - 1 ? (
                <View
                    style={[
                        styles.divider,
                        { backgroundColor: featuresScreen.divider },
                    ]}
                />
            ) : null}
        </View>
    );

    const renderResults = () => (
        <>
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
            {renderSectionHeader(t('相關服務', { ns: 'home' }))}
            <View style={[styles.card, { backgroundColor: white }, viewShadow]}>
                {localResults.length > 0 ? (
                    localResults.map(renderResultRow)
                ) : (
                    <View style={styles.noResults}>
                        <View
                            style={[
                                styles.emptyIcon,
                                { backgroundColor: bg_color },
                            ]}>
                            <PhosphorFeatureIcon
                                name="search"
                                size={scale(25)}
                                color={themeColor}
                            />
                        </View>
                        <Text
                            style={[
                                uiStyle.defaultText,
                                styles.noResultsTitle,
                                { color: black.main },
                            ]}>
                            {t('沒有找到相關服務', { ns: 'home' })}
                        </Text>
                        <Text
                            style={[
                                uiStyle.defaultText,
                                styles.emptyDescription,
                                { color: black.third },
                            ]}>
                            {t('試試其他關鍵詞，或搜索澳大網頁。', {
                                ns: 'home',
                            })}
                        </Text>
                    </View>
                )}
            </View>
        </>
    );

    return (
        <View
            style={[
                styles.screen,
                {
                    backgroundColor: bg_color,
                },
                screenInsetStyle,
            ]}>
            <View style={styles.searchHeader}>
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
                        onSubmitEditing={handleWebSearch}
                        placeholder={t('輸入關鍵詞', { ns: 'home' })}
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
            </View>

            <KeyboardAwareScrollView
                bottomOffset={verticalScale(24)}
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                    styles.content,
                    {
                        paddingBottom:
                            Math.max(insets.bottom, verticalScale(24)) + verticalScale(16),
                    },
                ]}>
                {normalizedQuery ? renderResults() : renderHistory()}
                {!normalizedQuery ? renderRecommended() : null}
            </KeyboardAwareScrollView>
        </View>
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
    emptyWelcome: {
        paddingHorizontal: scale(24),
        paddingVertical: verticalScale(25),
        borderRadius: scale(18),
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
    },
    emptyIcon: {
        width: scale(62),
        height: scale(62),
        borderRadius: scale(21),
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyTitle: {
        marginTop: verticalScale(13),
        fontSize: scale(16),
        fontWeight: '700',
        textAlign: 'center',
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
    noResultsTitle: {
        marginTop: verticalScale(11),
        fontSize: scale(14),
        fontWeight: '700',
        textAlign: 'center',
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
