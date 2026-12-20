import React, { useMemo } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useTheme } from '../components/ThemeContext';
import { useAppReducedMotion } from '../contexts/ReducedMotionContext';
import { useWindowSizeClass } from '../utils/windowSizeClass';
import { getNativeStackScreenOptions } from './nativeStackOptions';

/**
 * 為 iOS 底部 Tab 建立 Native Stack。預設只承載首頁，
 * 需要共用 UINavigationBar 轉場的分頁可一併註冊子頁並管理底欄。
 */
export const createTabNativeStack = ({
    homeRouteName,
    HomeComponent,
    getHomeOptions,
    renderScreens,
    layout,
}) => {
    const Stack = createNativeStackNavigator();

    const TabNativeStack = () => {
        const { theme } = useTheme();
        const reducedMotion = useAppReducedMotion();
        const windowSizeClass = useWindowSizeClass();

        const screenOptions = useMemo(
            () =>
                getNativeStackScreenOptions({
                    theme,
                    reducedMotion,
                    headerTitle: '',
                }),
            [reducedMotion, theme],
        );

        const homeOptions = useMemo(
            () =>
                getHomeOptions
                    ? getHomeOptions({ theme, ...windowSizeClass })
                    : { headerShown: true },
            [theme, windowSizeClass],
        );

        return (
            <Stack.Navigator
                initialRouteName={homeRouteName}
                layout={layout}
                screenOptions={screenOptions}>
                <Stack.Screen
                    name={homeRouteName}
                    component={HomeComponent}
                    options={homeOptions}
                />
                {renderScreens?.(Stack)}
            </Stack.Navigator>
        );
    };

    return TabNativeStack;
};
