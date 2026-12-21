import React from 'react';
import { Platform } from 'react-native';

import { useTheme } from '../../../../components/ThemeContext';
import TopScrollEdgeBackdrop from '../../../../components/TopScrollEdgeBackdrop';

export { ScrollEdgeTarget as HarborBlurTarget } from '../../../../components/TopScrollEdgeBackdrop';

// 首頁與氣泡帖共用頂部柔化，iOS 沿用列表或壁紙的底色。
const HarborScrollEdgeBackdrop = ({ headerHeight, scrollY, backgroundColor, blurTarget }) => {
    const { theme } = useTheme();
    return (
        <TopScrollEdgeBackdrop
            headerHeight={headerHeight}
            blurTarget={blurTarget}
            scrollY={scrollY}
            backgroundColor={Platform.OS === 'android' ? theme.harbor_bg_color : backgroundColor}
        />
    );
};

export default HarborScrollEdgeBackdrop;
