import React, { useState } from 'react';
import { ActivityIndicator, FlatList, LayoutAnimation, Switch, View } from 'react-native';
import { scale, verticalScale } from 'react-native-size-matters';
import { t } from 'i18next';
import PhosphorFeatureIcon from '../../../../info/home/search/components/PhosphorFeatureIcon';
import { MenuView } from '@react-native-menu/menu';
import Text from '../../../../../../components/AppText';
import { uiStyle } from '../../../../../../components/ThemeContext';
import TouchableScale from '../../../../../../components/TouchableScale';
import CourseFilterChip from '../../../components/CourseFilterChip';
import CourseTimeRangePicker from '../../../components/CourseTimeRangePicker';
import CourseTimeFilter from '../../../components/CourseTimeFilter';
import {
    DEPARTMENT_ALL,
    DEPARTMENT_UNSPECIFIED,
    DEFAULT_TIME_FROM,
    DEFAULT_TIME_TO,
    defaultTimeFilter,
    getDefaultFacultyDepartment,
} from '../constants/options';
import { PROGRAMME_LEVELS } from '../../../../../../utils/courseProgramme';

const FLAT_LIST_STYLE = { flexGrow: 0 };

/**
 * 篩選面板
 * - 課表模式：本科 / 研究生（點擊前往設置）；與課表版本獨佔一行。Add Drop 可切歷史學期，Pre Enroll 僅顯示當前預選課版本
 * - 模式切換：Add Drop / Pre Enroll
 * - 類型切換：CMRE / GE
 * - 學院 / 學系 / GE 細分
 * - 星期 / 時段（僅 Add Drop，因預選課資料沒有上課時間）
 * - 加課建議（僅顯示未加入且有不衝突 Section 的課程）
 */
const FilterPanel = ({
    theme,
    programmeLevel,
    courseMode,
    filterOptions,
    offerFacultyList,
    offerGEList,
    offerFacultyDepaListObj,
    unitMap,
    depaMap,
    geClassMap,
    adpeMap,
    modeENStr,
    CMGEList,
    dayList,
    timeFilter = defaultTimeFilter,
    recommendationOnly = false,
    coursePeriodOptions = [],
    activeCoursePeriod,
    catalogMetadata,
    isHistoricalPeriod = false,
    historicalCatalogStatus = 'idle',
    onUpdateFilterOptions,
    onUpdateTimeFilter,
    onToggleRecommendation,
    onSelectCoursePeriod,
    onPressProgrammeLevel,
    trigger,
}) => {
    const { themeColor, secondThemeColor, black, white, tonal, warning } = theme;
    const isPostgraduate = programmeLevel === PROGRAMME_LEVELS.postgraduate;
    const activeColor = isPostgraduate || courseMode === 'ad'
        ? themeColor
        : secondThemeColor;
    const activeBackgroundColor = `${activeColor}15`;

    const [showTimePicker, setShowTimePicker] = useState(false);

    const classItmStyle = {
        borderRadius: scale(10),
        borderColor: black.third,
        marginHorizontal: scale(2),
    };

    const classItmTitleTextStyle = {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        color: black.second,
        fontWeight: '600',
        alignSelf: 'center',
        marginLeft: scale(5),
        textAlign: 'center',
    };

    const programmeLevelLabel = isPostgraduate
        ? t('研究生', { ns: 'catalog' })
        : t('本科', { ns: 'catalog' });

    const renderProgrammeLevelChip = () => (
        <TouchableScale
            style={{
                ...classItmStyle,
                marginHorizontal: 0,
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: scale(10),
                paddingVertical: scale(6),
                borderRadius: scale(18),
                backgroundColor: white,
            }}
            hitSlop={{ top: scale(8), bottom: scale(8), left: scale(8), right: scale(8) }}
            onPress={() => {
                trigger();
                onPressProgrammeLevel();
            }}
            accessibilityRole="button"
            accessibilityLabel={programmeLevelLabel}
            accessibilityHint={t('前往設置切換課表模式', { ns: 'catalog' })}
        >
            <PhosphorFeatureIcon name="graduation-cap" size={scale(16)} color={themeColor} style={{ marginRight: scale(4) }} />
            <Text style={{
                ...uiStyle.defaultText,
                color: themeColor,
                fontWeight: '600',
                fontSize: scale(12),
            }}>
                {programmeLevelLabel}
            </Text>
            <PhosphorFeatureIcon
                name="caret-right"
                weight="regular"
                size={scale(12)}
                color={themeColor}
                style={{ marginLeft: scale(1) }}
            />
        </TouchableScale>
    );

    const renderCoursePeriodChip = ({
        period,
        interactive = true,
        isHistorical = false,
        isLoading = false,
    }) => {
        if (!period?.academicYear || period.sem == null || period.sem === '') {
            return null;
        }

        const periodLabel = `${period.academicYear} · S${period.sem}`;
        const accentColor = isHistorical ? warning : themeColor;
        const chip = (
            <View
                accessibilityLabel={periodLabel}
                style={{
                    ...classItmStyle,
                    marginHorizontal: 0,
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: scale(10),
                    paddingVertical: scale(6),
                    borderRadius: scale(18),
                    backgroundColor: isHistorical ? `${warning}15` : white,
                }}>
                {isLoading ? (
                    <ActivityIndicator
                        size="small"
                        color={warning}
                        style={{ marginRight: scale(3), transform: [{ scale: 0.7 }] }}
                    />
                ) : (
                    <PhosphorFeatureIcon
                        name={isHistorical ? 'clock' : 'calendar'}
                        size={scale(16)}
                        color={accentColor}
                        style={{ marginRight: scale(3) }}
                    />
                )}
                <Text style={{
                    ...uiStyle.defaultText,
                    color: accentColor,
                    fontWeight: '600',
                    fontSize: scale(12),
                }}>
                    {periodLabel}
                </Text>
                {interactive ? (
                    <PhosphorFeatureIcon
                        name="caret-down"
                        weight="regular"
                        size={scale(11)}
                        color={accentColor}
                        style={{ marginLeft: scale(2) }}
                    />
                ) : null}
            </View>
        );

        if (!interactive) {
            return chip;
        }

        const actions = coursePeriodOptions.map(option => ({
            id: option.id,
            title: t('{{academicYear}} 第{{sem}}學期', {
                ns: 'catalog',
                academicYear: option.academicYear,
                sem: option.sem,
            }),
            state: option.id === period.id ? 'on' : 'off',
        }));

        return (
            <MenuView
                actions={actions}
                onPressAction={event => {
                    trigger();
                    onSelectCoursePeriod(event.nativeEvent.event);
                }}
                onOpenMenu={() => trigger('context')}
                shouldOpenOnLongPress={false}
                accessibilityLabel={t('切換學年及學期', { ns: 'catalog' })}>
                {chip}
            </MenuView>
        );
    };

    const renderCoursePeriodSelector = () => {
        if (courseMode === 'preEnroll') {
            return renderCoursePeriodChip({
                period: catalogMetadata?.pre,
                interactive: false,
            });
        }

        if (!activeCoursePeriod || coursePeriodOptions.length === 0) {
            return null;
        }

        return renderCoursePeriodChip({
            period: activeCoursePeriod,
            interactive: true,
            isHistorical: isHistoricalPeriod,
            isLoading: historicalCatalogStatus === 'loading',
        });
    };

    const renderModeGroup = (title, items, selected, field, filterType) => (
        <View style={{ flex: field === 'mode' ? 3 : 2 }}>
            <Text style={{ ...uiStyle.defaultText, fontSize: scale(11), color: black.third, marginBottom: scale(3), textAlign: 'center' }}>
                {title}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
                {items.map(item => (
                    <CourseFilterChip
                        key={item}
                        label={field === 'mode' ? modeENStr[item] : item}
                        selected={selected === item}
                        color={activeColor}
                        onPress={() => {
                            trigger();
                            LayoutAnimation.configureNext(LayoutAnimation.Presets.spring);
                            onUpdateFilterOptions({ ...filterOptions, [field]: item }, filterType);
                        }}
                    />
                ))}
            </View>
        </View>
    );

    const renderFacultySwitch = () => (
        <FlatList
            data={offerFacultyList}
            style={FLAT_LIST_STYLE}
            keyExtractor={item => item}
            numColumns={offerFacultyList.length}
            key={`flatList_faculty_${offerFacultyList.length}`}
            columnWrapperStyle={offerFacultyList.length > 1 ? { flexWrap: 'wrap', justifyContent: 'center' } : null}
            contentContainerStyle={{ alignItems: 'center' }}
            renderItem={({ item }) => (
                <TouchableScale
                    style={{
                        ...classItmStyle,
                        backgroundColor: item === filterOptions.facultyName ? activeBackgroundColor : null,
                        paddingHorizontal: scale(5),
                        paddingVertical: scale(2),
                    }}
                    onPress={() => {
                        trigger();
                        const nextFilterOptions = { ...filterOptions, facultyName: item };
                        nextFilterOptions.depaName = getDefaultFacultyDepartment(
                            offerFacultyDepaListObj[item],
                        );
                        onUpdateFilterOptions(nextFilterOptions, 'faculty');
                    }}
                >
                    <Text style={{
                        ...uiStyle.defaultText,
                        color: item === filterOptions.facultyName ? activeColor : black.third,
                        fontWeight: item === filterOptions.facultyName ? '600' : 'normal',
                        fontSize: scale(12),
                    }}>
                        {item}
                    </Text>
                </TouchableScale>
            )}
            ListHeaderComponent={() => (
                <Text style={classItmTitleTextStyle}>
                    {unitMap[filterOptions.facultyName] || filterOptions.facultyName}
                </Text>
            )}
            scrollEnabled={false}
        />
    );

    const renderDepaItem = item => (
        <TouchableScale
            key={item}
            style={{
                ...classItmStyle,
                paddingHorizontal: scale(5),
                paddingVertical: scale(2),
                backgroundColor: filterOptions.depaName === item ? activeBackgroundColor : null,
            }}
            onPress={() => {
                trigger();
                onUpdateFilterOptions({ ...filterOptions, depaName: item }, 'department');
            }}
        >
            <Text style={{
                ...uiStyle.defaultText,
                alignSelf: 'center',
                color: filterOptions.depaName === item ? activeColor : black.third,
                fontWeight: filterOptions.depaName === item ? '600' : 'normal',
                fontSize: scale(12),
            }}>
                {item === DEPARTMENT_ALL
                    ? t('全部', { ns: 'catalog' })
                    : item === DEPARTMENT_UNSPECIFIED
                        ? t('未指定學系', { ns: 'catalog' })
                        : item}
            </Text>
        </TouchableScale>
    );

    const renderDepaSwitch = offerDepaList => (
        <View style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            width: '100%',
            marginTop: scale(5),
        }}>
            {offerDepaList.map(renderDepaItem)}
        </View>
    );

    const isTimeRangeDefault = timeFilter.from === DEFAULT_TIME_FROM && timeFilter.to === DEFAULT_TIME_TO;

    const renderTimeFilter = () => (
        <View style={{ marginTop: scale(5), width: '100%' }}>
            <CourseTimeFilter
                dayList={dayList}
                day={timeFilter.day}
                from={timeFilter.from}
                to={timeFilter.to}
                isTimeRangeDefault={isTimeRangeDefault}
                onClearDay={() => {
                    trigger();
                    LayoutAnimation.configureNext(LayoutAnimation.Presets.spring);
                    onUpdateTimeFilter(defaultTimeFilter);
                }}
                onSelectDay={day => {
                    trigger();
                    LayoutAnimation.configureNext(LayoutAnimation.Presets.spring);
                    // 取消星期時一併還原時段，避免留下看不見卻仍在生效的時段條件
                    onUpdateTimeFilter(day === timeFilter.day
                        ? defaultTimeFilter
                        : { ...timeFilter, day });
                }}
                onSelectPreset={(preset, isSelected) => {
                    trigger();
                    // 再次點擊已選預設，還原全天
                    onUpdateTimeFilter({
                        ...timeFilter,
                        from: isSelected ? DEFAULT_TIME_FROM : preset.from,
                        to: isSelected ? DEFAULT_TIME_TO : preset.to,
                    });
                }}
                onClearTime={() => {
                    trigger();
                    onUpdateTimeFilter({
                        ...timeFilter,
                        from: DEFAULT_TIME_FROM,
                        to: DEFAULT_TIME_TO,
                    });
                }}
                onEditTime={() => {
                    trigger();
                    setShowTimePicker(true);
                }}
            />
            {timeFilter.day ? (
                <CourseTimeRangePicker
                    visible={showTimePicker}
                    from={timeFilter.from}
                    to={timeFilter.to}
                    onConfirm={({ from, to }) => {
                        onUpdateTimeFilter({ ...timeFilter, from, to });
                        setShowTimePicker(false);
                    }}
                    onCancel={() => setShowTimePicker(false)}
                />
            ) : null}
        </View>
    );

    const offerDepaList = filterOptions.option !== 'GE' && filterOptions.facultyName in offerFacultyDepaListObj
        ? offerFacultyDepaListObj[filterOptions.facultyName]
        : [];
    const shouldShowDepaSwitch = offerDepaList.some(
        name => name !== DEPARTMENT_ALL && name !== DEPARTMENT_UNSPECIFIED,
    );
    const depaLabel = depaMap[`${filterOptions.facultyName}/${filterOptions.depaName}`]
        || depaMap[filterOptions.depaName];

    const renderRecommendationFilter = () => (
        <View style={{ width: '100%', alignItems: 'center', marginTop: verticalScale(2) }}>
            <TouchableScale
                activeScale={0.96}
                style={{
                    ...classItmStyle,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: scale(8),
                    paddingVertical: scale(3),
                }}
                onPress={() => {
                    trigger();
                    onToggleRecommendation(!recommendationOnly);
                }}
                accessibilityRole="switch"
                accessibilityState={{ checked: recommendationOnly }}
                accessibilityLabel={t('只看可選', { ns: 'catalog' })}
            >
                <Text style={{
                    ...uiStyle.defaultText,
                    color: recommendationOnly ? themeColor : black.third,
                    fontWeight: recommendationOnly ? '600' : 'normal',
                    fontSize: scale(12),
                    marginRight: scale(4),
                }}>
                    {t('只看可選', { ns: 'catalog' })}
                </Text>
                {/* 縮小後用固定尺寸容器吃掉原生佔位 */}
                <View
                    style={{
                        width: scale(36),
                        height: scale(22),
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}>
                    <Switch
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                        ios_backgroundColor={tonal.primary15}
                        onValueChange={value => {
                            trigger();
                            onToggleRecommendation(value);
                        }}
                        trackColor={{
                            false: tonal.primary15,
                            true: themeColor,
                        }}
                        value={recommendationOnly}
                        style={{ transform: [{ scaleX: 0.7 }, { scaleY: 0.7 }] }}
                    />
                </View>
            </TouchableScale>
        </View>
    );

    const filterBody = (
        <View style={{ backgroundColor: white, borderRadius: scale(16), padding: scale(8) }}>
            {isPostgraduate ? null : (
                <View style={{
                    flexDirection: 'row',
                    alignItems: 'flex-end',
                    paddingBottom: scale(8),
                    borderBottomWidth: scale(0.5),
                    borderBottomColor: theme.pressOverlay,
                }}>
                    {isHistoricalPeriod ? null : renderModeGroup(adpeMap[courseMode], Object.keys(adpeMap), courseMode, 'mode', 'mode')}
                    {renderModeGroup(
                        filterOptions.option === 'GE' ? t('通識課', { ns: 'catalog' }) : t('必修課 與 選修課', { ns: 'catalog' }),
                        CMGEList, filterOptions.option, 'option', 'category',
                    )}
                </View>
            )}

            {!isPostgraduate && filterOptions.option === 'GE' ? (
                <View style={{ marginTop: scale(5), alignItems: 'center', width: '100%' }}>
                    <Text style={classItmTitleTextStyle}>
                        {geClassMap[filterOptions.GE]}
                    </Text>
                    <View style={{ flexDirection: 'row', marginVertical: scale(5) }}>
                        {offerGEList.map(item => (
                            <TouchableScale
                                key={item}
                                style={{
                                    ...classItmStyle,
                                    paddingHorizontal: scale(5),
                                    paddingVertical: scale(3),
                                    backgroundColor: filterOptions.GE === item ? activeBackgroundColor : null,
                                }}
                                onPress={() => {
                                    trigger();
                                    onUpdateFilterOptions({ ...filterOptions, GE: item }, 'ge_area');
                                }}
                            >
                                <Text style={{
                                    ...uiStyle.defaultText,
                                    color: filterOptions.GE === item ? activeColor : black.third,
                                    fontWeight: filterOptions.GE === item ? '600' : 'normal',
                                    fontSize: scale(12),
                                }}>
                                    {item}
                                </Text>
                            </TouchableScale>
                        ))}
                    </View>
                </View>
            ) : (
                <View style={{ marginTop: scale(10), width: '100%' }}>
                    {renderFacultySwitch()}
                    {shouldShowDepaSwitch ? (
                        <View style={{ alignItems: 'center', justifyContent: 'center', marginVertical: scale(10) }}>
                            {filterOptions.depaName !== DEPARTMENT_ALL &&
                            filterOptions.depaName !== DEPARTMENT_UNSPECIFIED &&
                            depaLabel ? (
                                <Text style={{ ...classItmTitleTextStyle, marginBottom: scale(-5) }}>
                                    {depaLabel}
                                </Text>
                            ) : null}
                            {renderDepaSwitch(offerDepaList)}
                        </View>
                    ) : null}
                </View>
            )}

            {!isPostgraduate && courseMode === 'preEnroll' ? null : renderTimeFilter()}
            {!isPostgraduate && courseMode === 'preEnroll'
                ? null
                : renderRecommendationFilter()}
        </View>
    );

    return (
        <View style={{ marginHorizontal: scale(10) }}>
            <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                marginBottom: scale(7),
            }}>
                {renderProgrammeLevelChip()}
                {renderCoursePeriodSelector()}
            </View>
            {filterBody}
        </View>
    );
};

export default FilterPanel;
