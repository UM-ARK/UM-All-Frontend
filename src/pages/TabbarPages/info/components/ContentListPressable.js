import React from 'react';
import { View } from 'react-native';

import ScalePressable from '../../../../components/ScalePressable';
import { useContentStats } from '../../../../utils/contentStats';

// 量度按壓動畫外的實際列高。預取、捲動取消及轉場副本都不計點擊。
export default function ContentListPressable({ kind, contentId, content, entry, index, active = true, onPress, ...props }) {
    const { ref, onLayout, onClick } = useContentStats(kind, contentId, active, content, entry, index);
    const handlePress = event => {
        onClick();
        onPress(event);
    };

    return (
        <View ref={ref} collapsable={false} onLayout={onLayout}>
            <ScalePressable {...props} onPress={handlePress} />
        </View>
    );
}
