import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainerRefContext } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale } from 'react-native-size-matters';
import { t } from 'i18next';

import ActionSheet from '../../../../../../components/ControlledActionSheet';
import DeepLinkShareButton from '../../../../../../components/DeepLinkShareButton';
import ScalePressable from '../../../../../../components/ScalePressable';
import Text from '../../../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../../contexts/ReducedMotionContext';
import { useAppShare } from '../../../../../../contexts/AppShareContext';
import { dismissModalsAndRun } from '../../../../../../navigation/modalNavigation';
import { createNavigationScreenTracker } from '../../../../../../utils/navigationAnalytics';
import { COURSE_HOME_ROUTE, COURSE_SEARCH_SEGMENT, COURSE_TIMETABLE_SEGMENT } from '../../../../../../utils/courseNavigation';
import { useWindowSizeClass } from '../../../../../../utils/windowSizeClass';
import PhosphorFeatureIcon from '../../../../info/home/search/components/PhosphorFeatureIcon';
import LocalCourse from '../pages/LocalCourse';
import { splitCourseCode } from '../utils/courseCode';

// 只由面板在滑入時調暗背景。讀取目錄較慢時才顯示載入提示。
function CourseSheetLoading({ onClose }) {
    const { theme } = useTheme();
    const [showIndicator, setShowIndicator] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setShowIndicator(true), 250);
        return () => clearTimeout(timer);
    }, []);

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={t('關閉')}
            onPress={() => onClose()}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {showIndicator ? (
                <ActivityIndicator
                    color={theme.themeColor}
                    style={{ backgroundColor: theme.white, padding: scale(12), borderRadius: scale(16) }}
                />
            ) : null}
        </ScalePressable>
    );
}

// 跨頁入口由 Root Stack 處理焦點、返回和頁面埋點，避免再疊一個原生 Modal。
export function LocalCourseSheetScreen({ route, navigation }) {
    const root = useContext(NavigationContainerRefContext);
    const close = useCallback(action => {
        if (!navigation.isFocused()) return;
        if (action) {
            dismissModalsAndRun(navigation, action);
        } else {
            navigation.goBack();
        }
    }, [navigation]);

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <LocalCourseSheet
                routed
                params={route.params}
                navigation={root ?? navigation}
                onClose={close}
            />
        </GestureHandlerRootView>
    );
}

export default function LocalCourseSheet({ params, navigation, onClose, isSplitPane, routed = false, timetable }) {
    const { theme } = useTheme();
    const { height } = useWindowSizeClass();
    const insets = useSafeAreaInsets();
    const reducedMotion = useAppReducedMotion();
    const { openShare } = useAppShare();
    const sheet = useRef(null);
    const [snapIndex, setSnapIndex] = useState(0);
    const pendingAction = useRef(null);
    const screenTracker = useRef(null);
    const { courseCode } = params;
    const { prefix, suffix } = splitCourseCode(courseCode);
    const sheetHeight = Math.min(height * 0.88, height - insets.top - scale(30));

    // 跳頁及分享先收起面板，瀏覽網頁則保留目前班別和捲動位置。
    const afterClose = useCallback(action => {
        if (pendingAction.current) return;
        pendingAction.current = action;
        // 從連結打開目錄外的課程時，尚未展示面板便會轉到 Wiki。
        if (routed && !sheet.current) {
            onClose(action);
            return;
        }
        sheet.current?.hide();
    }, [routed, onClose]);

    const renderSheet = (content, sectionCount, sharePayload, historyBack) => {
        // 其他入口沿用 LocalCourse 載入的目錄，不另行讀取或先彈半屏再跳高。
        if (sectionCount == null) {
            return <CourseSheetLoading onClose={onClose} />;
        }
        const compactSnap = (sectionCount === 2 ? 66 : 56) + (timetable ? 12 : 0);
        const startExpanded = sectionCount >= 3 || params.initialView === 'history' ||
            sheetHeight * compactSnap / 100 < scale(320);
        return renderPanel(content, compactSnap, startExpanded, sharePayload, historyBack);
    };

    const renderPanel = (content, compactSnap, startExpanded, sharePayload, historyBack) => (
        <ActionSheet
            ref={sheet}
            visible
            isModal={!routed}
            animated={!reducedMotion}
            gestureEnabled
            useBottomSafeAreaPadding={false}
            snapPoints={startExpanded ? [100] : [compactSnap, 100]}
            initialSnapIndex={0}
            // 切換停靠點時更新 ActionSheet 11 的拖曳起點，避免下一次下拉沿用半開時的位置。
            onSnapIndexChange={setSnapIndex}
            overdrawEnabled={startExpanded || snapIndex > 0}
            containerStyle={{
                backgroundColor: theme.bg_color,
                borderTopLeftRadius: scale(24),
                borderTopRightRadius: scale(24),
            }}
            indicatorStyle={{ backgroundColor: theme.black.third, width: scale(34) }}
            onOpen={() => {
                // 面板不會觸發原本的 Stack 路由事件，沿用原頁面名稱並去重。
                if (routed || !navigation.isFocused()) return;
                screenTracker.current ??= createNavigationScreenTracker();
                screenTracker.current.trackRoute({ name: 'LocalCourse' });
            }}
            onClose={() => {
                if (screenTracker.current && navigation.isFocused()) {
                    screenTracker.current.trackRoute(
                        { name: isSplitPane ? COURSE_HOME_ROUTE : timetable ? COURSE_TIMETABLE_SEGMENT : COURSE_SEARCH_SEGMENT },
                        { isLarge: isSplitPane },
                    );
                }
                const action = pendingAction.current;
                pendingAction.current = null;
                if (routed) {
                    onClose(action);
                    return;
                }
                onClose();
                action?.();
            }}>
            <View style={{ height: sheetHeight }}>
                <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: scale(12),
                    paddingVertical: scale(4),
                }}>
                    {historyBack || (sharePayload ? (
                        <DeepLinkShareButton
                            accessibilityLabel={t('分享')}
                            themeColor={theme.themeColor}
                            onPress={() => afterClose(() => openShare(sharePayload))}
                        />
                    ) : <View style={{ width: scale(36) }} />)}
                    <Text
                        style={{ ...uiStyle.defaultText, flex: 1, textAlign: 'center', color: theme.black.main, fontSize: scale(18), fontWeight: '700' }}
                        numberOfLines={1}>
                        {[prefix, suffix].filter(Boolean).join(' ')}
                    </Text>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('關閉')}
                        hitSlop={scale(6)}
                        style={{
                            width: scale(30),
                            height: scale(30),
                            borderRadius: scale(15),
                            backgroundColor: theme.white,
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                        onPress={() => {
                            sheet.current?.hide();
                        }}>
                        <PhosphorFeatureIcon name="x" size={scale(16)} weight="regular" color={theme.black.second} />
                    </ScalePressable>
                </View>
                {content}
            </View>
        </ActionSheet>
    );

    return (
        <LocalCourse
            embedded
            navigation={navigation}
            route={{ params }}
            afterClose={afterClose}
            renderSheet={renderSheet}
            timetable={timetable}
        />
    );
}
