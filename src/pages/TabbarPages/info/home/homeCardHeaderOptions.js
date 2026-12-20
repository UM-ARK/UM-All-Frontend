import React from 'react';
import { Platform } from 'react-native';
import { getHeaderTitle, Header, HeaderBackButton } from '@react-navigation/elements';
import { scale } from 'react-native-size-matters';

import { isLiquidGlassSupported } from '../../../../utils/glassEffect';

const headerSide = { paddingHorizontal: scale(8) };

export function getHomeCardHeaderOptions({ route, top, goBack, t }) {
    if (!route.params?.fromHomeCard) {return {};}
    if (isLiquidGlassSupported) {
        return {
            headerBackVisible: false,
            unstable_headerLeftItems: () => [{
                type: 'button', label: t('返回'), icon: { type: 'sfSymbol', name: 'chevron.backward' },
                onPress: goBack,
            }],
        };
    }

    // 縮放中的原生頂欄可能漏算安全區，所有非液態玻璃 iOS 卡片首層沿用外層間距。
    return {
        headerBackVisible: false,
        headerLeft: props => <HeaderBackButton {...props} label="" onPress={goBack} />,
        ...(Platform.OS === 'ios' ? {
            header: ({ options }) => (
                <Header
                    {...options}
                    title={getHeaderTitle(options, '')}
                    headerStatusBarHeight={top}
                    headerLeftContainerStyle={headerSide}
                    headerRightContainerStyle={headerSide}
                />
            ),
        } : {}),
    };
}
