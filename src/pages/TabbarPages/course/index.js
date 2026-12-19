import React, {
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { Alert, AppState, Platform, StyleSheet, View } from 'react-native';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { HeaderHeightContext } from '@react-navigation/elements';
import { DotsThree } from 'phosphor-react-native/src/icons/DotsThree';
import { scale } from 'react-native-size-matters';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    useIsFocused,
    useNavigation,
    useRoute,
} from '@react-navigation/native';
import { Dialog } from '@rneui/themed';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-simple-toast';

import NativeHeaderSegmentControl from '../../../components/NativeHeaderSegmentControl';
import ScalePressable from '../../../components/ScalePressable';
import { useTheme } from '../../../components/ThemeContext';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { trigger } from '../../../utils/trigger';
import { openLink } from '../../../utils/browser';
import { logToFirebase } from '../../../utils/firebaseAnalytics';
import { UM_PRE_ENROLMENT_EXCEL } from '../../../utils/pathMap';
import {
    COURSE_STUDY_PLAN_SEGMENT,
    COURSE_SEARCH_SEGMENT,
    COURSE_TIMETABLE_SEGMENT,
    COURSE_TOP_TAB_STORAGE_KEY,
    isCourseSegment,
} from '../../../utils/courseNavigation';
import { getLocalStorage, setLocalStorage } from '../../../utils/storageKits';
import { useWindowSizeClass } from '../../../utils/windowSizeClass';
import { SEGMENTED_TOP_TAB_BAR_HEIGHT } from '../../../components/SegmentedTopTabBar';
import StudyPlan from './pages/studyPlan';
import What2Reg from './pages/what2Reg';
import CourseSim from './pages/courseSim';
import CourseMoreMenu from './components/CourseMoreMenu';
import CourseTabBar from './components/CourseTabBar';
import CoursePaneHeader from './components/CoursePaneHeader';
import SplitPaneDivider from './components/SplitPaneDivider';
import LocalCourseInspector from './components/LocalCourseInspector';
import { LocalCourseInspectorProvider } from './context/LocalCourseInspectorContext';
import {
    TimetableTabBadge,
    TimetableTabBadgeView,
} from './components/TimetableTabLabel';
import { CourseChromeProvider } from './context/CourseChromeContext';
import { CoursePlanProvider, useCoursePlan } from './context/CoursePlanContext';
import {
    SEARCH_PANE_DEFAULT_WIDTH,
    SEARCH_PANE_MIN_WIDTH,
    TIMETABLE_PANE_MIN_WIDTH,
    SPLIT_PANE_WIDTH_STORAGE_KEY,
} from './constants';

const Tab = createMaterialTopTabNavigator();
const SEGMENTS = [COURSE_STUDY_PLAN_SEGMENT, COURSE_SEARCH_SEGMENT, COURSE_TIMETABLE_SEGMENT];

const CourseNativeSegmentTitle = ({
    values,
    options,
    selectedIndex,
    conflictCount,
    planCount,
    onSelect,
}) => (
    <NativeHeaderSegmentControl
        values={values}
        options={options}
        selectedIndex={selectedIndex}
        onChange={onSelect}
        badge={(
            <TimetableTabBadgeView
                conflictCount={conflictCount}
                planCount={planCount}
                anchored
            />
        )}
        badgeStyle={nativeHeaderStyles.timetableBadgeAnchor}
    />
);

const CourseNativeMoreButton = ({ color, label, onPress }) => (
    <ScalePressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={scale(8)}
        onPress={onPress}
        style={nativeHeaderStyles.iconButton}>
        <DotsThree size={scale(20)} color={color} weight="bold" />
    </ScalePressable>
);

/**
 * 選課頁內容：頂欄（段落 Tab + ⋯）+ 三個段落。
 *
 * 必須是 CoursePlanProvider 的子層，因為頂欄的版本操作與衝突角標都讀共享排課狀態。
 */
const CourseTabContent = () => {
    const { theme } = useTheme();
    const { bg_color } = theme;
    const { t } = useTranslation(['common', 'catalog', 'timetable']);
    const isFocused = useIsFocused();
    const navigation = useNavigation();
    const route = useRoute();
    // 達到 large（≥ 1200）才分屏：搵課自己在 ≥ 840 已會左右分欄，再窄就是三欄擠在一起
    const { isLarge } = useWindowSizeClass();
    const useNativeHeader = isLiquidGlassSupported && !isLarge;
    const useNativeLiquidGlassHeader =
        useNativeHeader && isLiquidGlassSupported;
    const nativeHeaderHeight = useContext(HeaderHeightContext) ?? 0;
    const insets = useSafeAreaInsets();
    const [topBarRowHeight, setTopBarRowHeight] = useState(
        SEGMENTED_TOP_TAB_BAR_HEIGHT,
    );
    const topTabNavigationRef = useRef(null);
    const moreMenuRef = useRef(null);
    // 分屏左欄寬度：用戶可拖分隔線調整並持久化；右欄吃剩下的空間
    const [searchPaneWidth, setSearchPaneWidth] = useState(
        SEARCH_PANE_DEFAULT_WIDTH,
    );
    const [splitContainerWidth, setSplitContainerWidth] = useState(0);
    const dragStartWidthRef = useRef(SEARCH_PANE_DEFAULT_WIDTH);
    // 拖動中最新寬度；放手時持久化用，避免 useCallback 閉包裡的 state 落後一幀
    const dragLatestWidthRef = useRef(SEARCH_PANE_DEFAULT_WIDTH);

    const {
        programmeLevel,
        catalogMetadata,
        initCourseData,
        refreshCourseData,
        planList,
        planSlots,
        conflictCount,
        clearPlan,
        planRolloverNotice,
        planLoadError,
        dismissPlanRolloverNotice,
    } = useCoursePlan();

    const [isUpdating, setIsUpdating] = useState(false);
    const canClear = planList.length > 0;
    // null：尚未讀完上次段落；讀完後才掛 Navigator，避免 initialRouteName 失效閃一下
    const [initialSegment, setInitialSegment] = useState(null);
    const [activeSegment, setActiveSegment] = useState(COURSE_SEARCH_SEGMENT);

    // 課程資料初始化改由容器負責：段落是 lazy 的，若外部直接跳到課表段落，
    // 搵課段落還沒掛載，資料就永遠停在打包的 JSON
    useEffect(() => {
        initCourseData().catch(error => {
            Alert.alert('ARK Courses error, 請聯繫開發者！', String(error));
        });
    }, [initCourseData]);

    // 三個分頁共用一次版本檢查；停留在選課頁切回 App 時也走原有的刷新間隔。
    useEffect(() => {
        if (!isFocused) return;
        const refresh = () => refreshCourseData().catch(() => undefined);
        refresh();
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') refresh();
        });
        return () => subscription.remove();
    }, [isFocused, refreshCourseData]);

    useEffect(() => {
        if (planLoadError) {
            const message = String(planLoadError.message || planLoadError);
            Alert.alert(t('暫時無法載入課表', { ns: 'timetable' }), t(message, { ns: 'timetable', defaultValue: message }));
        }
    }, [planLoadError, t]);

    useEffect(() => {
        if (!planRolloverNotice) {
            return;
        }
        const year = Number(planRolloverNotice.year);
        const academicYear = Number.isInteger(year)
            ? `${String(year).slice(-2)}/${String(year + 1).slice(-2)}`
            : '';
        Toast.show(
            t('已將舊學期排課保存至歷史課表', {
                ns: 'timetable',
                academicYear,
                sem: planRolloverNotice.sem,
            }),
        );
        dismissPlanRolloverNotice();
    }, [dismissPlanRolloverNotice, planRolloverNotice, t]);

    // 還原上次的頂欄段落（冷啟動後點選課 Tab 仍回到同一段）
    useEffect(() => {
        let cancelled = false;

        getLocalStorage(COURSE_TOP_TAB_STORAGE_KEY).then(stored => {
            if (cancelled) {
                return;
            }
            const nextSegment = isCourseSegment(stored)
                ? stored
                : COURSE_SEARCH_SEGMENT;
            setInitialSegment(nextSegment);
            setActiveSegment(nextSegment);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    // 還原上次拖出的分屏左欄寬度
    useEffect(() => {
        let cancelled = false;

        getLocalStorage(SPLIT_PANE_WIDTH_STORAGE_KEY).then(stored => {
            if (!cancelled && typeof stored === 'number' && stored > 0) {
                setSearchPaneWidth(stored);
            }
        });

        return () => {
            cancelled = true;
        };
    }, []);

    // 左欄寬度上下限：左欄不小於 SEARCH_PANE_MIN_WIDTH，右欄不小於 TIMETABLE_PANE_MIN_WIDTH；
    // 容器未量到寬度前只卡下限
    const clampSearchPaneWidth = useCallback(
        width => {
            const maxWidth =
                splitContainerWidth > 0
                    ? Math.max(
                        SEARCH_PANE_MIN_WIDTH,
                        splitContainerWidth - TIMETABLE_PANE_MIN_WIDTH,
                    )
                    : Infinity;
            return Math.min(maxWidth, Math.max(SEARCH_PANE_MIN_WIDTH, width));
        },
        [splitContainerWidth],
    );

    const handleDividerDragStart = useCallback(() => {
        dragStartWidthRef.current = searchPaneWidth;
        dragLatestWidthRef.current = searchPaneWidth;
    }, [searchPaneWidth]);

    const handleDividerDrag = useCallback(
        translationX => {
            const width = clampSearchPaneWidth(
                dragStartWidthRef.current + translationX,
            );
            dragLatestWidthRef.current = width;
            setSearchPaneWidth(width);
        },
        [clampSearchPaneWidth],
    );

    const handleDividerDragEnd = useCallback(() => {
        setLocalStorage(SPLIT_PANE_WIDTH_STORAGE_KEY, dragLatestWidthRef.current);
    }, []);

    // 雙擊分隔線恢復默認寬度
    const handleDividerReset = useCallback(() => {
        trigger();
        setSearchPaneWidth(SEARCH_PANE_DEFAULT_WIDTH);
        setLocalStorage(SPLIT_PANE_WIDTH_STORAGE_KEY, SEARCH_PANE_DEFAULT_WIDTH);
    }, []);

    const handleManualUpdate = useCallback(async () => {
        setIsUpdating(true);
        try {
            await refreshCourseData({ force: true });
        } catch (error) {
            Alert.alert('ARK Courses error, 請聯繫開發者！', String(error));
        } finally {
            setIsUpdating(false);
        }
    }, [refreshCourseData]);

    const handleOpenSharePoint = useCallback(() => {
        logToFirebase('funcUse', { funcName: 'timetable_sharepoint' });
        openLink(UM_PRE_ENROLMENT_EXCEL);
    }, []);

    const handleClearPlan = useCallback(() => {
        Alert.alert(
            '',
            t('確定清空當前模擬課表？', { ns: 'timetable' }),
            [
                {
                    text: t('取消', { ns: 'timetable' }),
                    style: 'cancel',
                },
                {
                    text: t('確定清空', { ns: 'timetable' }),
                    onPress: async () => {
                        trigger();
                        const result = await clearPlan();
                        if (result.status !== 'saved') {
                            Alert.alert('', t(result.status === 'unavailable'
                                ? '課表尚未就緒，請稍後再試。'
                                : '未能儲存課表，請再試一次。', { ns: 'timetable' }));
                        }
                    },
                    style: 'destructive',
                },
            ],
            { cancelable: true },
        );
    }, [clearPlan, t]);

    // 切換段落時寫入本地，供下次進選課 Tab 使用
    const handleTopTabStateChange = useCallback(e => {
        const state = e.data.state;
        const routeName = state?.routes?.[state.index]?.name;
        if (isCourseSegment(routeName)) {
            setActiveSegment(routeName);
            setLocalStorage(COURSE_TOP_TAB_STORAGE_KEY, routeName);
        }
    }, []);

    const activeSegmentIndex = SEGMENTS.indexOf(activeSegment);
    const segmentValues = useMemo(() => [t('計劃'), t('搵課'), t('課表')], [t]);
    const planCount = planSlots.length > 0 ? planList.length : 0;
    const segmentOptions = useMemo(
        () => [
            { key: COURSE_STUDY_PLAN_SEGMENT, label: t('計劃') },
            { key: COURSE_SEARCH_SEGMENT, label: t('搵課') },
            {
                key: COURSE_TIMETABLE_SEGMENT,
                label: t('課表'),
                badge: (
                    <TimetableTabBadgeView
                        conflictCount={conflictCount}
                        planCount={planCount}
                    />
                ),
            },
        ],
        [conflictCount, planCount, t],
    );
    const handleSelectNativeSegment = useCallback(
        index => {
            const targetRoute = SEGMENTS[index];
            if (activeSegmentIndex === index) {
                trigger();
                return;
            }
            trigger('selection');
            setActiveSegment(targetRoute);
            topTabNavigationRef.current?.navigate(targetRoute);
        },
        [activeSegmentIndex],
    );
    const handlePaneSelect = useCallback(index => {
        trigger('selection');
        setActiveSegment(SEGMENTS[index]);
        setInitialSegment(SEGMENTS[index]);
        setLocalStorage(COURSE_TOP_TAB_STORAGE_KEY, SEGMENTS[index]);
    }, []);

    useEffect(() => {
        const target = route.params?.screen;
        if (isLarge && initialSegment && (target === COURSE_SEARCH_SEGMENT || target === COURSE_STUDY_PLAN_SEGMENT)) {
            setActiveSegment(target);
            navigation.setParams({ screen: undefined });
        }
    }, [initialSegment, isLarge, navigation, route.params?.screen]);

    const handleOpenNativeMoreMenu = useCallback(() => {
        moreMenuRef.current?.open();
    }, []);

    useLayoutEffect(() => {
        if (!useNativeHeader) {
            if (Platform.OS === 'ios') {
                navigation.setOptions({
                    headerShown: false,
                    headerTitle: undefined,
                    headerRight: undefined,
                });
            }
            return;
        }
        navigation.setOptions({
            headerShown: true,
            contentStyle: { backgroundColor: bg_color },
            headerTitle: () => (
                <CourseNativeSegmentTitle
                    values={segmentValues}
                    options={segmentOptions}
                    selectedIndex={activeSegmentIndex}
                    conflictCount={conflictCount}
                    planCount={planCount}
                    onSelect={handleSelectNativeSegment}
                />
            ),
            headerRight: () => (
                <CourseNativeMoreButton
                    color={theme.black.main}
                    label={t('更多')}
                    onPress={handleOpenNativeMoreMenu}
                />
            ),
        });
    }, [
        activeSegmentIndex,
        bg_color,
        conflictCount,
        handleOpenNativeMoreMenu,
        handleSelectNativeSegment,
        navigation,
        planCount,
        segmentOptions,
        segmentValues,
        t,
        theme.black.main,
        theme.isLight,
        useNativeHeader,
    ]);

    const menuProps = {
        segment: isLarge ? COURSE_TIMETABLE_SEGMENT : activeSegment,
        programmeLevel,
        catalogMetadata,
        onManualUpdate: handleManualUpdate,
        onOpenSharePoint: handleOpenSharePoint,
        canClear,
        onClearPress: handleClearPlan,
    };

    const handleTopBarLayout = useCallback(event => {
        const nextHeight = event.nativeEvent.layout.height;
        setTopBarRowHeight(current =>
            Math.abs(current - nextHeight) > 0.5 ? nextHeight : current,
        );
    }, []);

    const topChromeHeight = useNativeHeader
        ? nativeHeaderHeight || insets.top + SEGMENTED_TOP_TAB_BAR_HEIGHT
        : insets.top + (isLarge ? SEGMENTED_TOP_TAB_BAR_HEIGHT : topBarRowHeight);

    const renderTabBar = useCallback(
        props => {
            topTabNavigationRef.current = props.navigation;
            if (useNativeHeader) {
                return null;
            }
            return (
                <CourseTabBar
                    {...props}
                    floating
                    topInset={insets.top}
                    onBarLayout={handleTopBarLayout}
                    programmeLevel={programmeLevel}
                    catalogMetadata={catalogMetadata}
                    onManualUpdate={handleManualUpdate}
                    onOpenSharePoint={handleOpenSharePoint}
                    canClear={canClear}
                    onClearPress={handleClearPlan}
                />
            );
        },
        [
            catalogMetadata,
            programmeLevel,
            handleClearPlan,
            handleManualUpdate,
            handleOpenSharePoint,
            handleTopBarLayout,
            insets.top,
            canClear,
            useNativeHeader,
        ],
    );

    // 分屏時課表不在導航器裡，navigateToCourseTab 的嵌套參數會原樣落在本頁：
    // route.params = { screen: 段落名, params: { add, check } }。
    // 這裡拆出段落層的 params 交給課表，讓它與手機版讀同一個 route.params 形狀。
    const timetableRoute = useMemo(
        () => ({ ...route, params: route.params?.params }),
        [route],
    );
    const timetableNavigation = useMemo(
        () => ({
            ...navigation,
            // 課表在同一次 focus 回呼裡依序消費 add 與 check，故直接清空整個段落參數；
            // 若逐鍵合併，第二次 setParams 會用同一份舊 closure 把第一次清掉的鍵寫回來
            setParams: () => navigation.setParams({ params: undefined }),
        }),
        [navigation],
    );

    return (
        <View style={{ backgroundColor: bg_color, flex: 1 }}>
            <CourseChromeProvider
                moreMenuRef={moreMenuRef}
                topChromeHeight={topChromeHeight}
                useNativeLiquidGlassHeader={useNativeLiquidGlassHeader}>
                {isLarge ? (
                    // 寬屏：左欄切換修讀計劃和搵課，右欄常駐課表，共用 CoursePlanProvider，
                    // 左邊加課右邊課表即時重繪，不需要另外的同步機制。
                    // 左欄寬度由用戶拖分隔線決定，課表吃剩下的；頂欄浮於欄頂，內容可上滑穿過
                    <View
                        style={{ flex: 1, flexDirection: 'row' }}
                        onLayout={({ nativeEvent }) =>
                            setSplitContainerWidth(nativeEvent.layout.width)
                        }>
                        <View style={{ width: clampSearchPaneWidth(searchPaneWidth) }}>
                            {activeSegment === COURSE_STUDY_PLAN_SEGMENT ? <StudyPlan /> : <What2Reg isSplitPane />}
                            <CoursePaneHeader
                                segment="search"
                                options={segmentOptions.slice(0, 2)}
                                selectedIndex={activeSegment === COURSE_STUDY_PLAN_SEGMENT ? 0 : 1}
                                onSelect={handlePaneSelect}
                                floating
                                topInset={insets.top}
                            />
                        </View>
                        <SplitPaneDivider
                            onDragStart={handleDividerDragStart}
                            onDrag={handleDividerDrag}
                            onDragEnd={handleDividerDragEnd}
                            onReset={handleDividerReset}
                        />
                        <View
                            style={{
                                flex: 1,
                                minWidth: TIMETABLE_PANE_MIN_WIDTH,
                            }}>
                            <CourseSim
                                isSplitPane
                                route={timetableRoute}
                                navigation={timetableNavigation}
                            />
                            <CoursePaneHeader
                                segment="timetable"
                                menuProps={menuProps}
                                floating
                                topInset={insets.top}
                            />
                        </View>
                    </View>
                ) : initialSegment ? (
                    <Tab.Navigator
                        tabBar={renderTabBar}
                        screenListeners={{
                            state: handleTopTabStateChange,
                        }}
                        screenOptions={{
                            lazy: true,
                        }}
                        backBehavior="initialRoute"
                        initialRouteName={initialSegment}>
                        <Tab.Screen
                            name={COURSE_STUDY_PLAN_SEGMENT}
                            component={StudyPlan}
                            options={{ title: t('計劃') }}
                        />
                        <Tab.Screen
                            name={COURSE_SEARCH_SEGMENT}
                            component={What2Reg}
                            options={{ title: t('搵課') }}
                        />
                        <Tab.Screen
                            name={COURSE_TIMETABLE_SEGMENT}
                            component={CourseSim}
                            options={{
                                title: t('課表'),
                                tabBarBadge: () => <TimetableTabBadge />,
                            }}
                        />
                    </Tab.Navigator>
                ) : null}
            </CourseChromeProvider>

            {useNativeHeader ? (
                <CourseMoreMenu ref={moreMenuRef} hideTrigger {...menuProps} />
            ) : null}

            <Dialog
                isVisible={isUpdating}
                statusBarTranslucent
                overlayStyle={{ backgroundColor: bg_color }}>
                <Dialog.Loading />
            </Dialog>
            <LocalCourseInspector />
        </View>
    );
};

const nativeHeaderStyles = StyleSheet.create({
    iconButton: {
        width: scale(32),
        height: scale(32),
        borderRadius: scale(16),
        alignItems: 'center',
        justifyContent: 'center',
    },
    // 錨在文字右上，讓小紅點壓在「課表」右上角，而不是整顆膠囊外側。
    timetableBadgeAnchor: {
        top: scale(6),
        right: scale(16),
    },
});

/**
 * 選課頁容器：整合修讀計劃、搵課與課表，
 * 並在此掛上兩段落共用的排課狀態。
 */
export default function CourseTab() {
    return (
        <CoursePlanProvider>
            <LocalCourseInspectorProvider>
                <CourseTabContent />
            </LocalCourseInspectorProvider>
        </CoursePlanProvider>
    );
}
