import React, {
    memo,
    useState,
} from 'react';
import {
    ActivityIndicator,
    StyleSheet,
    View,
} from 'react-native';

import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import TextInput from '../../../../components/AppTextInput';
import searchFieldStyles, {
    SEARCH_FIELD_FONT_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
} from '../../../../components/searchFieldStyles';
import SegmentedTabControl from '../../../../components/SegmentedTabControl';
import SheetActionButton from '../../../../components/SheetActionButton';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import SearchFilterChip from './SearchFilterChip';
import SearchOptionModal from './SearchOptionModal';

const TIME_OPTIONS = [
    { key: 'all', label: '不限時間' },
    { key: 'week', label: '最近一週' },
    { key: 'month', label: '最近一個月' },
    { key: 'year', label: '最近一年' },
];

const RESULT_TABS = [
    { key: 'topics', label: '話題' },
    { key: 'wiki', label: '百科' },
    { key: 'users', label: '用戶' },
];

const EMPTY_FILTERS = { category: null, tag: null, author: '', timeRange: 'all' };

const HarborSearchPanel = memo(
    ({ criteria, options, results, actions, categoryOptions, tagOptions, onCollapseSearch }) => {
        const { theme } = useTheme();
        const { t } = useTranslation('harbor');
        const [modal, setModal] = useState(null);
        const [draft, setDraft] = useState(EMPTY_FILTERS);
        const { category, tag, author, timeRange } = draft;
        const { resultTab, activeFilterCount } = criteria;
        const { filterOptionsError } = options;
        const { applyFilters, selectResultTab } = actions;
        const isTopicsTab = resultTab === 'topics';
        const isCategory = modal === 'category';
        const isChoosing = isCategory || modal === 'tag';
        const activeFilters = {
            category: criteria.category,
            tag: criteria.tag,
            author: criteria.author,
            timeRange: criteria.timeRange,
        };
        const filterLabels = {
            category: criteria.category?.name,
            tag: criteria.tag?.name ? '#' + criteria.tag.name : '',
            author: criteria.author.trim() ? '@' + criteria.author.trim().replace(/^@+/, '') : '',
            timeRange: criteria.timeRange !== 'all'
                ? t(TIME_OPTIONS.find(item => item.key === criteria.timeRange)?.label)
                : '',
        };

        const openFilters = () => {
            trigger('context');
            onCollapseSearch();
            setDraft(activeFilters);
            setModal('filters');
        };

        const submitFilters = () => {
            setModal(null);
            applyFilters(draft);
        };

        return (
            <View
                style={[
                    styles.searchPanel,
                    {
                        backgroundColor: theme.bg_color,
                        borderBottomColor: theme.themeColorUltraLight,
                    },
                ]}>
                <View style={styles.resultTabRow}>
                    <View style={styles.segment}>
                        <SegmentedTabControl
                            small
                            fullWidth
                            options={RESULT_TABS.map(({ key, label }) => ({ key, label: t(label) }))}
                            selectedIndex={RESULT_TABS.findIndex(item => item.key === resultTab)}
                            onChange={index => {
                                trigger('selection');
                                onCollapseSearch();
                                selectResultTab(RESULT_TABS[index].key);
                            }}
                        />
                    </View>
                    {results.isLoading ? (
                        <ActivityIndicator size="small" color={theme.themeColor} />
                    ) : null}
                    {isTopicsTab ? (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={activeFilterCount
                                ? t('篩選（{{count}}）', { count: activeFilterCount })
                                : t('篩選')}
                            accessibilityState={{ expanded: !!modal }}
                            hitSlop={scale(5)}
                            onPress={openFilters}
                            style={styles.topicFilterButton}>
                            <PhosphorFeatureIcon
                                name="sliders-horizontal"
                                size={scale(20)}
                                color={activeFilterCount ? theme.accentForeground : theme.black.second}
                                weight="regular"
                            />
                        </ScalePressable>
                    ) : null}
                </View>
                {isTopicsTab && activeFilterCount > 0 ? (
                    <View style={styles.activeFilters}>
                        {Object.entries(filterLabels).map(([key, label]) => label ? (
                            <ScalePressable
                                key={key}
                                accessibilityRole="button"
                                accessibilityLabel={t('移除篩選條件：{{label}}', { label })}
                                style={[styles.activeFilter, { backgroundColor: theme.tonal.primary15 }]}
                                onPress={() => {
                                    trigger('selection');
                                    applyFilters({ ...activeFilters, [key]: EMPTY_FILTERS[key] });
                                }}>
                                <Text numberOfLines={1} style={[styles.activeFilterText, { color: theme.accentForeground }]}>
                                    {label}
                                </Text>
                                <PhosphorFeatureIcon name="x" size={scale(13)} color={theme.accentForeground} weight="regular" />
                            </ScalePressable>
                        ) : null)}
                    </View>
                ) : null}
                <SearchOptionModal
                    visible={!!modal}
                    title={t(isCategory ? '選擇分類' : isChoosing ? '選擇標籤' : '篩選')}
                    options={isCategory ? categoryOptions : tagOptions}
                    hierarchical={isCategory}
                    selectedKey={isCategory
                        ? String(category?.id ?? category?.slug ?? '')
                        : String(tag?.id ?? tag?.name ?? '')}
                    emptyLabel={t(isCategory ? '所有分類' : '所有標籤')}
                    onSelect={value => {
                        setDraft({ ...draft, [modal]: value });
                        setModal('filters');
                    }}
                    onClose={() => setModal(isChoosing ? 'filters' : null)}>
                    {!isChoosing &&
                    <KeyboardAwareScrollView
                        keyboardShouldPersistTaps="handled"
                        contentContainerStyle={styles.filters}>
                        <View style={styles.filterSection}>
                            <Text
                                style={[
                                    styles.filterLabel,
                                    { color: theme.black.second },
                                ]}>
                                {t('分類與標籤')}
                            </Text>
                            <View style={styles.filterChipRow}>
                                <SearchFilterChip
                                    label={
                                        category?.name || t('所有分類')
                                    }
                                    selected={Boolean(category)}
                                    onPress={() => setModal('category')}
                                />
                                <SearchFilterChip
                                    label={
                                        tag?.name
                                            ? `#${tag.name}`
                                            : t('所有標籤')
                                    }
                                    selected={Boolean(tag)}
                                    onPress={() => setModal('tag')}
                                />
                            </View>
                        </View>
                        <View style={styles.filterSection}>
                            <Text
                                style={[
                                    styles.filterLabel,
                                    { color: theme.black.second },
                                ]}>
                                {t('作者')}
                            </Text>
                            <View
                                style={[
                                    searchFieldStyles.field,
                                    styles.authorInputContainer,
                                    {
                                        backgroundColor:
                                            theme.tonal.primary08,
                                        borderColor:
                                            theme.themeColorUltraLight,
                                    },
                                ]}>
                                <Text
                                    maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                                    style={[
                                        styles.authorPrefix,
                                        { color: theme.black.third },
                                    ]}>
                                    @
                                </Text>
                                <TextInput
                                    value={author}
                                    onChangeText={value => setDraft({ ...draft, author: value })}
                                    placeholder={t('使用者名稱')}
                                    placeholderTextColor={theme.black.third}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                                    returnKeyType="search"
                                    onSubmitEditing={submitFilters}
                                    style={[
                                        searchFieldStyles.text,
                                        searchFieldStyles.input,
                                        { color: theme.black.main },
                                    ]}
                                />
                            </View>
                        </View>
                        <View style={styles.filterSection}>
                            <Text
                                style={[
                                    styles.filterLabel,
                                    { color: theme.black.second },
                                ]}>
                                {t('時間')}
                            </Text>
                            <View style={styles.filterChipRow}>
                                {TIME_OPTIONS.map(option => (
                                    <SearchFilterChip
                                        key={option.key}
                                        label={t(option.label)}
                                        selected={timeRange === option.key}
                                        onPress={() => setDraft({ ...draft, timeRange: option.key })}
                                    />
                                ))}
                            </View>
                        </View>
                        {filterOptionsError ? (
                            <Text
                                style={[
                                    styles.filterOptionError,
                                    { color: theme.unread },
                                ]}>
                                {t('部分分類或標籤暫時無法載入。')}
                            </Text>
                        ) : null}
                        <View style={styles.filterActions}>
                            <SheetActionButton
                                label={t('重設篩選')}
                                variant="secondary"
                                style={styles.filterAction}
                                onPress={() => setDraft(EMPTY_FILTERS)}
                            />
                            <SheetActionButton
                                label={t('套用篩選')}
                                style={styles.filterAction}
                                onPress={submitFilters}
                            />
                        </View>
                    </KeyboardAwareScrollView>}
                </SearchOptionModal>
            </View>
        );
    },
);

const styles = StyleSheet.create({
    searchPanel: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: scale(12),
        paddingTop: verticalScale(8),
        paddingBottom: verticalScale(7),
        zIndex: 2,
    },
    resultTabRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
    },
    segment: {
        flex: 1,
    },
    topicFilterButton: {
        width: scale(32),
        height: scale(32),
        alignItems: 'center',
        justifyContent: 'center',
    },
    activeFilters: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: scale(6),
        marginTop: scale(8),
    },
    activeFilter: {
        maxWidth: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
        paddingHorizontal: scale(10),
        paddingVertical: scale(6),
        borderRadius: scale(16),
    },
    activeFilterText: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(12),
    },
    filters: {
        paddingHorizontal: scale(16),
        paddingVertical: verticalScale(8),
    },
    filterSection: {
        marginBottom: verticalScale(7),
    },
    filterLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '700',
        marginBottom: verticalScale(4),
    },
    filterChipRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    authorInputContainer: {
        borderWidth: StyleSheet.hairlineWidth,
    },
    authorPrefix: {
        ...uiStyle.defaultText,
        fontSize: SEARCH_FIELD_FONT_SIZE,
        fontWeight: '700',
    },
    filterOptionError: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        marginBottom: verticalScale(4),
    },
    filterActions: {
        flexDirection: 'row',
        gap: scale(10),
        marginTop: verticalScale(6),
    },
    filterAction: {
        flex: 1,
    },
});

export default HarborSearchPanel;
