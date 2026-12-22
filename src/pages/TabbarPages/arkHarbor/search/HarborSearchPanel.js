import React, {
    memo,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    Keyboard,
    StyleSheet,
    View,
} from 'react-native';

import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import { ScrollView as SheetScrollView } from '../../../../components/ControlledActionSheet';
import ScalePressable from '../../../../components/ScalePressable';
import TextInput from '../../../../components/AppTextInput';
import searchFieldStyles, {
    SEARCH_FIELD_FONT_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
} from '../../../../components/searchFieldStyles';
import SegmentedTabControl from '../../../../components/SegmentedTabControl';
import SheetActionButton from '../../../../components/SheetActionButton';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborHeaderAction, { HEADER_ACTION_SIZE } from '../components/HarborHeaderAction';
import { useSearchMargins } from './useHarborSearchBar';
import SearchFilterRow from './SearchFilterRow';
import SearchOptionModal from './SearchOptionModal';

const resizeSegment = LinearTransition.duration(180).easing(Easing.bezier(0.23, 1, 0.32, 1));
const showFilter = FadeIn.duration(150);
const hideFilter = FadeOut.duration(120);

const TIME_OPTIONS = [
    { key: 'all', label: '不限時間', short: '不限' },
    { key: 'week', label: '最近一週', short: '一週' },
    { key: 'month', label: '最近一個月', short: '一個月' },
    { key: 'year', label: '最近一年', short: '一年' },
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
        const reducedMotion = useAppReducedMotion();
        const margins = useSearchMargins();
        const sheetRef = useRef(null);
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
            onCollapseSearch();
            setDraft(activeFilters);
            setModal('filters');
        };

        const chooseOption = key => {
            Keyboard.dismiss();
            setModal(key);
        };

        const submitFilters = () => {
            sheetRef.current?.hide({ filters: draft });
        };

        return (
            <View
                style={[
                    styles.searchPanel,
                    margins,
                    {
                        backgroundColor: theme.harbor_bg_color,
                    },
                ]}>
                <View style={styles.resultTabRow}>
                    <Animated.View layout={reducedMotion ? undefined : resizeSegment} style={styles.segment}>
                        <SegmentedTabControl
                            fullWidth
                            options={RESULT_TABS.map(({ key, label }) => ({
                                key,
                                label: t(label),
                                badge: results.isLoading && resultTab === key
                                    ? <ActivityIndicator size="small" color={theme.themeColor} />
                                    : null,
                            }))}
                            selectedIndex={RESULT_TABS.findIndex(item => item.key === resultTab)}
                            onChange={index => {
                                onCollapseSearch();
                                selectResultTab(RESULT_TABS[index].key);
                            }}
                        />
                    </Animated.View>
                    {isTopicsTab ? (
                        <Animated.View
                            entering={reducedMotion ? undefined : showFilter}
                            exiting={reducedMotion ? undefined : hideFilter}>
                            <HarborHeaderAction
                                label={t('篩選')}
                                icon="sliders-horizontal"
                                iconWeight="regular"
                                badge={activeFilterCount || null}
                                tintColor={activeFilterCount ? theme.sheetAction : undefined}
                                onPress={openFilters}
                            />
                        </Animated.View>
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
                    sheetRef={sheetRef}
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
                    onBack={() => setModal('filters')}
                    onReset={() => setDraft(EMPTY_FILTERS)}
                    canReset={Boolean(category || tag || author || timeRange !== 'all')}
                    onClose={data => {
                        setModal(null);
                        if (data?.filters) {
                            applyFilters(data.filters);
                        }
                    }}>
                    {!isChoosing &&
                    <KeyboardAwareScrollView
                        ScrollViewComponent={SheetScrollView}
                        keyboardDismissMode="on-drag"
                        keyboardShouldPersistTaps="handled"
                        contentContainerStyle={styles.filters}>
                        <View style={[styles.group, { backgroundColor: theme.bg_color }]}>
                            <SearchFilterRow
                                label={t('分類')}
                                value={category?.name || t('所有分類')}
                                selected={Boolean(category)}
                                onPress={() => chooseOption('category')}
                            />
                            <View style={[styles.divider, { backgroundColor: theme.featuresScreen.divider }]} />
                            <SearchFilterRow
                                label={t('標籤')}
                                value={tag?.name ? `#${tag.name}` : t('所有標籤')}
                                selected={Boolean(tag)}
                                onPress={() => chooseOption('tag')}
                            />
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
                                    { backgroundColor: theme.bg_color },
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
                            <SegmentedTabControl
                                inset
                                fullWidth
                                options={TIME_OPTIONS.map(({ key, short }) => ({ key, label: t(short) }))}
                                selectedIndex={TIME_OPTIONS.findIndex(option => option.key === timeRange)}
                                onChange={index => setDraft({ ...draft, timeRange: TIME_OPTIONS[index].key })}
                            />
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
                        <SheetActionButton
                            label={t('套用篩選')}
                            style={styles.applyButton}
                            onPress={submitFilters}
                        />
                    </KeyboardAwareScrollView>}
                </SearchOptionModal>
            </View>
        );
    },
);

const styles = StyleSheet.create({
    searchPanel: {
        paddingVertical: scale(6),
        zIndex: 2,
    },
    resultTabRow: {
        minHeight: HEADER_ACTION_SIZE,
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(6),
    },
    segment: {
        flex: 1,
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
        flexGrow: 1,
        paddingHorizontal: scale(18),
        paddingTop: scale(6),
        paddingBottom: scale(14),
        gap: scale(16),
    },
    group: {
        borderRadius: scale(14),
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginHorizontal: scale(14),
    },
    filterSection: {
        gap: scale(7),
    },
    filterLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '600',
    },
    authorPrefix: {
        ...uiStyle.defaultText,
        fontSize: SEARCH_FIELD_FONT_SIZE,
        fontWeight: '700',
    },
    filterOptionError: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
    },
    applyButton: {
        marginTop: 'auto',
    },
});

export default HarborSearchPanel;
