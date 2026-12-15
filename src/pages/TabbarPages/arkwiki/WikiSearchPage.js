import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Keyboard,
    StyleSheet,
    View,
} from 'react-native';

import Ionicons from '@react-native-vector-icons/ionicons';
import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons';
import { FlashList } from '@shopify/flash-list';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { useHeaderHeight } from '@react-navigation/elements';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import TextInput from '../../../components/AppTextInput';
import TouchableScale from '../../../components/TouchableScale';
import searchFieldStyles, {
    SEARCH_FIELD_CLEAR_ICON_SIZE,
    SEARCH_FIELD_ICON_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
} from '../../../components/searchFieldStyles';
import { uiStyle, useTheme } from '../../../components/ThemeContext';
import { openLink } from '../../../utils/browser';
import { logToFirebase } from '../../../utils/firebaseAnalytics';
import { ARK_WIKI_SEARCH } from '../../../utils/pathMap';
import { trigger } from '../../../utils/trigger';
import { fetchWikiFullSearch, fetchWikiPrefixSearch } from '../../../utils/wikiApi';

const getQueryLengthBucket = value => {
    const length = String(value || '').trim().length;
    if (length <= 2) {
        return '1-2';
    }
    if (length <= 5) {
        return '3-5';
    }
    return '6+';
};

const getResultCountBucket = count => {
    if (count <= 0) {
        return '0';
    }
    if (count <= 3) {
        return '1-3';
    }
    if (count <= 10) {
        return '4-10';
    }
    return '11+';
};

const WikiSearchPage = ({route, navigation}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('wiki');
    const headerHeight = useHeaderHeight();
    const inputRef = useRef(null);
    const autoOpenHandledRef = useRef(false);
    const searchRequestIdRef = useRef(0);
    const lastResultsLoggedQueryRef = useRef('');
    const initialQuery = typeof route.params?.query === 'string' ? route.params.query : '';
    const [query, setQuery] = useState(initialQuery);
    const [results, setResults] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [hasSearched, setHasSearched] = useState(Boolean(initialQuery));
    const [error, setError] = useState(false);

    useEffect(() => {
        navigation.setOptions({headerTitle: t('搜尋 ARK Wiki')});
    }, [navigation, t]);

    const openArticle = useCallback((item, index) => {
        trigger();
        Keyboard.dismiss();
        logToFirebase('wiki_search_result_click', {
            surface: 'arkwiki',
            index_bucket: index === 0 ? '0' : index < 4 ? '1-3' : '4+',
        });
        navigation.navigate('WikiArticle', {title: item.title});
    }, [navigation]);

    useEffect(() => {
        const value = query.trim();
        if (!value) {
            setResults([]);
            setHasSearched(false);
            setError(false);
            return undefined;
        }
        const controller = new AbortController();
        const requestId = ++searchRequestIdRef.current;
        const timeout = setTimeout(async () => {
            setIsLoading(true);
            setError(false);
            try {
                const nextResults = await fetchWikiPrefixSearch(value, {signal: controller.signal});
                if (requestId !== searchRequestIdRef.current) {
                    return;
                }
                setResults(nextResults);
                setHasSearched(true);
                if (lastResultsLoggedQueryRef.current !== value) {
                    lastResultsLoggedQueryRef.current = value;
                    logToFirebase('wiki_search', {
                        surface: 'arkwiki',
                        source: 'results',
                        result_count_bucket: getResultCountBucket(nextResults.length),
                        zero_results: nextResults.length === 0 ? 1 : 0,
                    });
                }
                if (
                    route.params?.autoOpenUnique &&
                    value === initialQuery.trim() &&
                    !autoOpenHandledRef.current &&
                    nextResults.length === 1
                ) {
                    autoOpenHandledRef.current = true;
                    logToFirebase('wiki_search', {
                        surface: 'arkwiki',
                        source: 'auto_open',
                        result_count_bucket: '1',
                        zero_results: 0,
                    });
                    navigation.replace('WikiArticle', {title: nextResults[0].title});
                }
            } catch (searchError) {
                if (searchError?.name !== 'AbortError') {
                    setError(true);
                    logToFirebase('wiki_search', {
                        surface: 'arkwiki',
                        source: 'error',
                        query_length_bucket: getQueryLengthBucket(value),
                    });
                }
            } finally {
                setIsLoading(false);
            }
        }, 350);
        return () => {
            clearTimeout(timeout);
            controller.abort();
        };
    }, [initialQuery, navigation, query, route.params?.autoOpenUnique]);

    const pageStyle = useMemo(() => [
        styles.page,
        {
            backgroundColor: theme.bg_color,
            paddingTop: isLiquidGlassSupported ? headerHeight : 0,
        },
    ], [headerHeight, theme.bg_color]);

    const handleClearQuery = useCallback(() => {
        trigger();
        setQuery('');
    }, []);

    const submitSearch = async () => {
        const value = query.trim();
        if (!value) {
            inputRef.current?.focus();
            return;
        }
        trigger();
        Keyboard.dismiss();
        logToFirebase('wiki_search', {
            surface: 'arkwiki',
            source: 'submit',
            query_length_bucket: getQueryLengthBucket(value),
        });
        const requestId = ++searchRequestIdRef.current;
        setIsLoading(true);
        setError(false);
        setHasSearched(true);
        try {
            const nextResults = await fetchWikiFullSearch(value);
            if (requestId === searchRequestIdRef.current) {
                setResults(nextResults);
                if (lastResultsLoggedQueryRef.current !== value) {
                    lastResultsLoggedQueryRef.current = value;
                    logToFirebase('wiki_search', {
                        surface: 'arkwiki',
                        source: 'results',
                        result_count_bucket: getResultCountBucket(nextResults.length),
                        zero_results: nextResults.length === 0 ? 1 : 0,
                    });
                }
            }
        } catch (_error) {
            setError(true);
            logToFirebase('wiki_search', {
                surface: 'arkwiki',
                source: 'error',
                query_length_bucket: getQueryLengthBucket(value),
            });
        } finally {
            if (requestId === searchRequestIdRef.current) {
                setIsLoading(false);
            }
        }
    };

    const renderResult = ({item, index}) => (
        <ScalePressable
            onPress={() => openArticle(item, index)}
            style={[
                styles.result,
                {
                    backgroundColor: theme.white,
                    borderColor: theme.disabled,
                },
            ]}>
            <View style={styles.resultText}>
                <Text style={[styles.resultTitle, {color: theme.black.main}]}>{item.title}</Text>
                {item.aliases.length > 0 ? (
                    <Text style={[styles.resultDetail, {color: theme.black.third}]}>
                        {t('亦稱 {{titles}}', {titles: item.aliases.join(' · ')})}
                    </Text>
                ) : null}
                {item.snippet ? (
                    <Text numberOfLines={2} style={[styles.resultDetail, {color: theme.black.third}]}>
                        {item.snippet}
                    </Text>
                ) : null}
            </View>
            <MaterialCommunityIcons name="chevron-right" size={scale(22)} color={theme.black.third} />
        </ScalePressable>
    );

    const emptyState = (
        <View style={styles.empty}>
            {isLoading ? (
                <ActivityIndicator color={theme.themeColor} />
            ) : (
                <MaterialCommunityIcons
                    name={error ? 'cloud-alert-outline' : 'book-search-outline'}
                    size={scale(44)}
                    color={theme.black.third}
                />
            )}
            <Text style={[styles.emptyTitle, {color: theme.black.main}]}>
                {error
                    ? t('搜尋失敗')
                    : hasSearched
                        ? t('找不到相關條目')
                        : t('輸入關鍵字開始搜尋')}
            </Text>
            {hasSearched && query.trim() ? (
                <ScalePressable
                    onPress={() => {
                        trigger();
                        logToFirebase('wiki_search', {
                            surface: 'arkwiki',
                            source: 'web_fallback',
                            query_length_bucket: getQueryLengthBucket(query),
                        });
                        openLink(ARK_WIKI_SEARCH + encodeURIComponent(query.trim()));
                    }}
                    style={[
                        styles.webButton,
                        {backgroundColor: theme.tonal.primary30},
                    ]}>
                    <Text style={[styles.webButtonText, {color: theme.themeColor}]}>
                        {t('前往 Wiki 搜尋或建立')}
                    </Text>
                </ScalePressable>
            ) : null}
        </View>
    );

    return (
        <View style={pageStyle}>
            <View style={[searchFieldStyles.field, styles.searchBar, {backgroundColor: theme.white, borderColor: theme.disabled}]}>
                <MaterialCommunityIcons name="magnify" size={SEARCH_FIELD_ICON_SIZE} color={theme.black.third} />
                <TextInput
                    ref={inputRef}
                    value={query}
                    onChangeText={setQuery}
                    onSubmitEditing={submitSearch}
                    placeholder={t('搜尋條目')}
                    placeholderTextColor={theme.black.third}
                    returnKeyType="search"
                    autoCorrect={false}
                    clearButtonMode="never"
                    maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                    style={[searchFieldStyles.text, searchFieldStyles.input, {color: theme.black.main}]}
                />
                {isLoading ? <ActivityIndicator size="small" color={theme.themeColor} /> : null}
                {query.length > 0 ? (
                    <TouchableScale
                        accessibilityLabel={t('清除搜尋內容')}
                        accessibilityRole="button"
                        hitSlop={scale(8)}
                        onPress={handleClearQuery}
                        style={searchFieldStyles.clearButton}>
                        <Ionicons
                            name="close-circle"
                            size={SEARCH_FIELD_CLEAR_ICON_SIZE}
                            color={theme.black.third}
                        />
                    </TouchableScale>
                ) : null}
            </View>
            <FlashList
                data={results}
                renderItem={renderResult}
                keyExtractor={item => String(item.pageId)}
                ListEmptyComponent={emptyState}
                contentContainerStyle={styles.listContent}
                keyboardShouldPersistTaps="handled"
            />
        </View>
    );
};

const styles = StyleSheet.create({
    page: {
        flex: 1,
    },
    searchBar: {
        marginHorizontal: scale(14),
        marginTop: verticalScale(10),
        marginBottom: verticalScale(8),
        borderWidth: StyleSheet.hairlineWidth,
    },
    listContent: {
        paddingHorizontal: scale(14),
        paddingBottom: verticalScale(24),
    },
    result: {
        minHeight: verticalScale(58),
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: scale(13),
        paddingHorizontal: scale(13),
        paddingVertical: verticalScale(10),
        marginBottom: verticalScale(8),
        flexDirection: 'row',
        alignItems: 'center',
    },
    resultText: {
        flex: 1,
        gap: verticalScale(3),
    },
    resultTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(15),
        fontWeight: '600',
    },
    resultDetail: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
    },
    empty: {
        alignItems: 'center',
        paddingTop: verticalScale(80),
        paddingHorizontal: scale(24),
        gap: verticalScale(10),
    },
    emptyTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(16),
        fontWeight: '600',
        textAlign: 'center',
    },
    webButton: {
        borderRadius: scale(18),
        paddingHorizontal: scale(18),
        paddingVertical: verticalScale(9),
    },
    webButtonText: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        fontWeight: '600',
    },
});

export default WikiSearchPage;
