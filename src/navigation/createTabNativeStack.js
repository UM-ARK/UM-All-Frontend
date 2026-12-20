import React, { useMemo } from 'react';
import { Platform } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../components/ThemeContext';
import { appShareScreenLayout } from '../contexts/AppShareContext';
import { useAppReducedMotion } from '../contexts/ReducedMotionContext';
import { useWindowSizeClass } from '../utils/windowSizeClass';
import { getNativeStackScreenOptions } from './nativeStackOptions';
import { renderTabStackScreens } from './sharedScreens';
import { isLiquidGlassSupported } from '../utils/glassEffect';
import { TAB_HOME } from './tabRoutes';
import HomeCardDetail, { homeCardDetailOptions } from '../pages/TabbarPages/info/home/HomeCardDetail';

// 手機各分頁共用二級頁定義，分別保存導覽歷史。首頁可沿用自己的工具列。
export const createTabNativeStack = ({
    tab,
    HomeComponent,
    getHomeOptions,
}) => {
    const homeRouteName = TAB_HOME[tab];
    const Stack = createNativeStackNavigator();

    const TabNativeStack = () => {
        const { theme } = useTheme();
        const { t } = useTranslation(['common', 'features', 'event', 'home', 'my']);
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
                isLiquidGlassSupported && getHomeOptions
                    ? getHomeOptions({ theme, ...windowSizeClass })
                    : { headerShown: isLiquidGlassSupported },
            [theme, windowSizeClass],
        );

        return (
            <Stack.Navigator
                initialRouteName={homeRouteName}
                screenLayout={appShareScreenLayout}
                screenOptions={screenOptions}>
                <Stack.Screen
                    name={homeRouteName}
                    component={HomeComponent}
                    options={homeOptions}
                />
                {tab === 'NewsTabbar' && Platform.OS === 'ios' ? (
                    <Stack.Screen
                        name="HomeCardDetail"
                        component={HomeCardDetail}
                        options={homeCardDetailOptions}
                    />
                ) : null}
                {renderTabStackScreens(Stack, { theme, t })}
            </Stack.Navigator>
        );
    };

    return TabNativeStack;
};
