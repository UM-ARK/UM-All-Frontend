import React, { useMemo } from 'react';
import { View } from 'react-native';

import NativeHeaderSegmentControl from '../../../../components/NativeHeaderSegmentControl';
import { SEGMENTED_TOP_TAB_BAR_HEIGHT } from '../../../../components/SegmentedTopTabBar';
import { useTheme } from '../../../../components/ThemeContext';
import CourseMoreMenu from './CourseMoreMenu';
import TimetableTabLabel from './TimetableTabLabel';

/**
 * 寬屏分屏時左欄顯示分段切換器，右欄顯示課表標題；
 * 給了 menuProps 的那一欄在右側放 ⋯ 選單。
 *
 * 高度、底色與 CourseTabBar 一致，讓瀏覽器拖窗口跨過斷點時頂欄不跳動。
 *
 * @param {'search'|'timetable'} segment 標題對應的段落；課表會帶衝突數／空課表角標
 * @param {object} [menuProps] 有值時渲染 CourseMoreMenu，透傳其全部 props
 */
const CoursePaneHeader = ({
    segment,
    options,
    selectedIndex,
    onSelect,
    menuProps,
    topInset = 0,
    floating = false,
}) => {
    const { theme } = useTheme();
    const { bg_color, themeColor } = theme;

    const styles = useMemo(
        () => ({
            wrapper: {
                paddingTop: topInset,
                height: topInset + SEGMENTED_TOP_TAB_BAR_HEIGHT,
                backgroundColor: floating ? 'transparent' : bg_color,
                flexDirection: 'row',
                alignItems: 'center',
                ...(floating ? {
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    zIndex: 10,
                } : null),
            },
            labelCell: {
                flex: 1,
                alignItems: 'center',
            },
        }),
        [bg_color, floating, topInset],
    );

    return (
        <View pointerEvents={floating ? 'box-none' : 'auto'} style={styles.wrapper}>
            <View pointerEvents={options ? 'box-none' : 'none'} style={styles.labelCell}>
                {segment === 'timetable' ? (
                    <TimetableTabLabel color={themeColor} />
                ) : (
                    <NativeHeaderSegmentControl
                        values={options.map(option => option.label)}
                        options={options}
                        selectedIndex={selectedIndex}
                        onChange={onSelect}
                        compact
                    />
                )}
            </View>
            {menuProps ? <CourseMoreMenu {...menuProps} /> : null}
        </View>
    );
};

export default CoursePaneHeader;
