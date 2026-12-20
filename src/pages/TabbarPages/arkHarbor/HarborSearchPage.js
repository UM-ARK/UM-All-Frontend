import React, {
    useCallback,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Alert,
    StyleSheet,
    View,
} from 'react-native';

import {isLiquidGlassSupported} from '../../../utils/glassEffect';
import {HeaderHeightContext} from '@react-navigation/elements';
import {BottomTabBarHeightContext} from '@react-navigation/bottom-tabs';
import {overlayTabBarOffset} from '../../../utils/tabBarLayout';
import {useTranslation} from 'react-i18next';

import {useTheme} from '../../../components/ThemeContext';
import {openHarborComposer} from '../../../utils/harbor/harborNavigation';
import {trigger} from '../../../utils/trigger';
import InfoSharedSearchBar from '../info/components/InfoSharedSearchBar';
import useHarborSearchBar from './search/useHarborSearchBar';
import HarborSearchPanel from './search/HarborSearchPanel';
import HarborSearchResults from './search/HarborSearchResults';
import useHarborSearch from './search/useHarborSearch';
import {showBubbleSkeleton} from './topicDetail/harborBubbleLayout';

const HarborSearchPage = props => props.searchBar
    ? <HarborSearchContent {...props} embedded />
    : <HarborSearchScreen {...props} />;

const HarborSearchScreen = ({route, navigation}) => {
    const searchBar = useHarborSearchBar({
        navigation,
        native: isLiquidGlassSupported,
        initialQuery: route.params?.query,
    });
    return <HarborSearchContent route={route} navigation={navigation} searchBar={searchBar} />;
};

const HarborSearchContent = ({route, navigation, searchBar, embedded = false, onTopicPress}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const {nativeRef, fallbackRef, events, text, dismiss, setText} = searchBar;
    const headerHeight = React.useContext(HeaderHeightContext) ?? 0;
    const tabBarHeight = React.useContext(BottomTabBarHeightContext) ?? 0;
    const params = route?.params;
    const entryText = useRef(text.current).current;
    const initialSearchStartedRef = useRef(false);
    const [isSearchFocused, setIsSearchFocused] = useState(embedded);

    useEffect(() => {
        if (!embedded) {
            navigation.setOptions({headerTitle: t('Harbor 搜尋')});
        }
    }, [embedded, navigation, t]);

    const collapseSearchFocus = useCallback(() => {
        dismiss();
        setIsSearchFocused(false);
    }, [dismiss]);

    const handleSearchStart = useCallback(value => {
        if (value !== text.current) {
            setText(value);
        }
        collapseSearchFocus();
    }, [collapseSearchFocus, setText, text]);

    const search = useHarborSearch({
        initialQuery: entryText,
        onSearchStart: handleSearchStart,
    });
    const {criteria, options, results, history, actions} = search;
    const {category, query, resultTab} = criteria;
    const {categories, tags} = options;
    const {
        handleQueryChange,
        selectResultTab,
        runSearch,
        clearHistory,
        cancelSearch,
        trackResultOpen,
    } = actions;

    useImperativeHandle(events, () => ({
        change: handleQueryChange,
        focus: () => setIsSearchFocused(true),
        blur: () => setIsSearchFocused(false),
        submit: value => runSearch({queryOverride: value}),
    }), [handleQueryChange, runSearch]);

    useEffect(() => {
        if (
            params?.resultTab === 'users' ||
            params?.resultTab === 'wiki'
        ) {
            selectResultTab(params.resultTab);
        }
    }, [params?.resultTab, selectResultTab]);

    useEffect(() => {
        if (embedded) {
            return cancelSearch;
        }
        const transitionSubscription = navigation.addListener(
            'transitionEnd',
            event => {
                if (event.data?.closing) {
                    return;
                }
                setText(text.current);
                (nativeRef.current ?? fallbackRef.current)?.focus();
            },
        );
        return () => {
            transitionSubscription();
            cancelSearch();
        };
    }, [cancelSearch, embedded, fallbackRef, nativeRef, navigation, setText, text]);

    useEffect(() => {
        const initialQuery =
            typeof entryText === 'string'
                ? entryText.trim()
                : '';
        if (initialQuery && !initialSearchStartedRef.current) {
            initialSearchStartedRef.current = true;
            runSearch({
                queryOverride: initialQuery,
                source: 'entry',
                ...(params?.resultTab === 'wiki' ||
                params?.resultTab === 'users'
                    ? {resultTabOverride: params.resultTab}
                    : {}),
            });
        }
    }, [entryText, params?.resultTab, runSearch]);

    const handleResultPress = useCallback(
        (item, searchHighlight) => {
            collapseSearchFocus();
            trackResultOpen(item);
            if (onTopicPress) {
                onTopicPress({...item.topic, postNumber: item.postNumber || 1, searchHighlight});
                return;
            }
            navigation.navigate('HarborTopicDetail', {
                topicId: item.topicId,
                postNumber: item.postNumber || 1,
                topicTitle: item.title,
                initialReplyCount: item.topic?.replyCount,
                searchHighlight,
                bubbleSkeleton: showBubbleSkeleton(item.topic),
            });
        },
        [collapseSearchFocus, navigation, onTopicPress, trackResultOpen],
    );

    const handleAuthorPress = useCallback(
        user => {
            const username = user?.username || '';
            if (!username) {
                return;
            }
            trackResultOpen({kind: 'user'});
            // 切回話題分頁，清空關鍵字並以作者篩選列出貼文
            selectResultTab('topics');
            runSearch({
                queryOverride: '',
                authorOverride: username,
                resultTabOverride: 'topics',
                source: 'author',
            });
        },
        [runSearch, selectResultTab, trackResultOpen],
    );

    const handleProfilePress = useCallback(
        (username, searchResult = null) => {
            if (!username) {
                return;
            }
            if (searchResult?.kind === 'user') {
                trackResultOpen(searchResult);
            }
            navigation.navigate('HarborProfile', {
                username,
                mode: 'preview',
            });
        },
        [navigation, trackResultOpen],
    );

    const handleCategoryPress = useCallback(
        selectedCategory => {
            collapseSearchFocus();
            navigation.navigate('HarborCategoryTopics', {
                categoryId: selectedCategory.id,
                categorySlug: selectedCategory.slug,
                categoryName: selectedCategory.name,
            });
        },
        [collapseSearchFocus, navigation],
    );

    const handleClearHistory = useCallback(() => {
        Alert.alert(t('清除最近搜尋？'), t('清除後將無法復原。'), [
            {
                text: t('取消'),
                style: 'cancel',
                onPress: () => trigger(),
            },
            {
                text: t('清除'),
                style: 'destructive',
                onPress: async () => {
                    trigger();
                    await clearHistory();
                },
            },
        ]);
    }, [clearHistory, t]);

    const handleComposePress = useCallback(() => {
        collapseSearchFocus();
        const keyword = query.trim();
        // 搜尋指令和作者篩選不適合作為新話題標題。
        const useKeyword = keyword && !/(?:^|\s)(?:[@#]|[a-z_]+:)/i.test(keyword);
        openHarborComposer(navigation, {
            mode: 'newTopic',
            ...(useKeyword ? {topicTitle: keyword} : {}),
            ...(Number.isFinite(category?.id) && category.id > 0
                ? {categoryId: category.id}
                : {}),
        });
    }, [category, collapseSearchFocus, navigation, query]);

    const pageStyle = useMemo(
        () => [
            styles.page,
            {
                backgroundColor: theme.bg_color,
                paddingTop: !embedded && isLiquidGlassSupported ? headerHeight : 0,
                paddingBottom: embedded ? overlayTabBarOffset(tabBarHeight) : 0,
            },
        ],
        [embedded, headerHeight, tabBarHeight, theme.bg_color],
    );

    const categoryOptions = useMemo(
        () =>
            categories.map(item => ({
                ...item,
                key: String(item.id ?? item.slug),
                label: item.name,
                value: item,
            })),
        [categories],
    );
    const tagOptions = useMemo(
        () =>
            tags.map(item => ({
                key: String(item.id ?? item.name),
                label: `#${item.name}`,
                value: item,
            })),
        [tags],
    );

    return (
        <View style={pageStyle}>
            {!embedded && !isLiquidGlassSupported ? (
                <InfoSharedSearchBar
                    ref={fallbackRef}
                    {...searchBar.fallbackProps}
                    containerStyle={styles.searchField}
                />
            ) : null}
            <HarborSearchPanel
                onCollapseSearch={collapseSearchFocus}
                criteria={criteria}
                options={options}
                results={results}
                actions={actions}
                categoryOptions={categoryOptions}
                tagOptions={tagOptions}
            />
            <HarborSearchResults
                results={results}
                history={history}
                actions={actions}
                options={options}
                resultTab={resultTab}
                query={query}
                order={criteria.order}
                isSearchFocused={isSearchFocused}
                headerHeight={embedded ? 0 : headerHeight}
                onCollapseSearch={collapseSearchFocus}
                onResultPress={handleResultPress}
                onAuthorPress={handleAuthorPress}
                onProfilePress={handleProfilePress}
                onCategoryPress={handleCategoryPress}
                onClearHistory={handleClearHistory}
                onComposePress={handleComposePress}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    searchField: {
        paddingHorizontal: 16,
    },
    page: {
        flex: 1,
    },
});

export default HarborSearchPage;
