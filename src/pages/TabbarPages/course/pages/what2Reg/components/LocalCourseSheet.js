import React, { useCallback, useRef } from 'react';
import { View } from 'react-native';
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
import { ARK_COURSE_SHARE_URL } from '../../../../../../utils/pathMap';
import { createNavigationScreenTracker } from '../../../../../../utils/navigationAnalytics';
import { COURSE_HOME_ROUTE, COURSE_SEARCH_SEGMENT } from '../../../../../../utils/courseNavigation';
import { trigger } from '../../../../../../utils/trigger';
import { useWindowSizeClass } from '../../../../../../utils/windowSizeClass';
import PhosphorFeatureIcon from '../../../../info/home/search/components/PhosphorFeatureIcon';
import LocalCourse from '../pages/LocalCourse';
import { splitCourseCode } from '../utils/courseCode';

export default function LocalCourseSheet({ params, navigation, onClose, isSplitPane }) {
    const { theme } = useTheme();
    const { height } = useWindowSizeClass();
    const insets = useSafeAreaInsets();
    const reducedMotion = useAppReducedMotion();
    const { openShare } = useAppShare();
    const sheet = useRef(null);
    const pendingAction = useRef(null);
    const screenTracker = useRef(null);
    const { courseCode } = params;
    const { prefix, suffix } = splitCourseCode(courseCode);

    // 等原生面板完全收起後，才跳頁、開外鏈或顯示分享面板。
    const afterClose = useCallback(action => {
        if (pendingAction.current) return;
        pendingAction.current = action;
        sheet.current?.hide();
    }, []);

    return (
        <ActionSheet
            ref={sheet}
            visible
            animated={!reducedMotion}
            gestureEnabled
            containerStyle={{
                backgroundColor: theme.bg_color,
                borderTopLeftRadius: scale(24),
                borderTopRightRadius: scale(24),
            }}
            indicatorStyle={{ backgroundColor: theme.black.third, width: scale(34) }}
            onOpen={() => {
                // 面板不會觸發原本的 Stack 路由事件，沿用原頁面名稱並去重。
                if (!navigation.isFocused()) return;
                screenTracker.current ??= createNavigationScreenTracker();
                screenTracker.current.trackRoute({ name: 'LocalCourse' });
            }}
            onClose={() => {
                if (screenTracker.current && navigation.isFocused()) {
                    screenTracker.current.trackRoute(
                        { name: isSplitPane ? COURSE_HOME_ROUTE : COURSE_SEARCH_SEGMENT },
                        { isLarge: isSplitPane },
                    );
                }
                const action = pendingAction.current;
                pendingAction.current = null;
                onClose();
                action?.();
            }}>
            <View style={{ height: Math.min(height * 0.88, height - insets.top - scale(30)), paddingBottom: insets.bottom }}>
                <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: scale(12),
                    paddingVertical: scale(4),
                }}>
                    <DeepLinkShareButton
                        accessibilityLabel={t('分享')}
                        themeColor={theme.themeColor}
                        onPress={() => afterClose(() => openShare({
                            title: courseCode,
                            url: ARK_COURSE_SHARE_URL(courseCode),
                        }))}
                    />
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
                            trigger();
                            sheet.current?.hide();
                        }}>
                        <PhosphorFeatureIcon name="x" size={scale(16)} weight="regular" color={theme.black.second} />
                    </ScalePressable>
                </View>
                <LocalCourse
                    embedded
                    navigation={navigation}
                    route={{ params }}
                    afterClose={afterClose}
                />
            </View>
        </ActionSheet>
    );
}
