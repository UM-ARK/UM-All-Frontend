import React from 'react';
import { View } from 'react-native';
import { scale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import { useCoursePlan } from '../context/CoursePlanContext';
import { TAB_LABEL_FONT_SIZE } from '../constants';

/**
 * 純顯示版課表角標，供原生導覽列 headerTitle（位於 CoursePlanProvider 外層）直接傳值渲染。
 *
 * @param {boolean} [anchored=false] 為 true 時不自行絕對定位。
 *   自訂分段／寬屏標題把角標疊在「課表」文字上，要用負位移；
 *   原生 SegmentedControl 沒有分段錨點，角標已掛在控制項的 overlay 上，
 *   再套負位移會漂到膠囊外（iOS 26+）。
 */
export const TimetableTabBadgeView = ({
    conflictCount = 0,
    planCount = 0,
    anchored = false,
}) => {
    const { theme } = useTheme();
    const { unread, trueWhite } = theme;
    const overlayStyle = anchored
        ? null
        : conflictCount > 0
            ? { position: 'absolute', top: scale(-4), right: scale(-10) }
            : { position: 'absolute', top: scale(-2), right: scale(-6) };

    if (conflictCount > 0) {
        return (
            <View
                pointerEvents="none"
                style={[
                    {
                        minWidth: scale(13),
                        paddingHorizontal: scale(3),
                        borderRadius: scale(7),
                        backgroundColor: unread,
                        alignItems: 'center',
                        justifyContent: 'center',
                    },
                    overlayStyle,
                ]}>
                <Text
                    style={{
                        ...uiStyle.defaultText,
                        color: trueWhite,
                        fontSize: scale(8),
                        fontWeight: 'bold',
                    }}>
                    {conflictCount}
                </Text>
            </View>
        );
    }

    if (planCount === 0) {
        return (
            <View
                pointerEvents="none"
                style={[
                    {
                        width: scale(7),
                        height: scale(7),
                        borderRadius: scale(4),
                        backgroundColor: unread,
                    },
                    overlayStyle,
                ]}
            />
        );
    }

    return null;
};

/**
 * 課表段落 Tab 角標：
 * - 有衝突 → 顯示衝突數
 * - 尚未選課 → 小紅點提示去排課
 *
 * 分段切換器與寬屏標題都將角標疊加在「課表」文字右上角，維持文字居中。
 */
export const TimetableTabBadge = ({ anchored = false }) => {
    const { conflictCount, planList, planSlots } = useCoursePlan();
    return (
        <TimetableTabBadgeView
            conflictCount={conflictCount}
            planCount={planSlots.length > 0 ? planList.length : 0}
            anchored={anchored}
        />
    );
};

/**
 * 寬屏分屏的「課表」標題及角標。
 *
 * @param {{ color: string }} props 標題顏色
 * @returns {React.ReactElement}
 */
const TimetableTabLabel = ({ color }) => {
    const { t } = useTranslation('common');

    return (
        <View>
            <Text
                style={{
                    ...uiStyle.defaultText,
                    color,
                    fontSize: TAB_LABEL_FONT_SIZE,
                    fontWeight: 'bold',
                }}>
                {t('課表')}
            </Text>
            <TimetableTabBadge />
        </View>
    );
};

export default TimetableTabLabel;
