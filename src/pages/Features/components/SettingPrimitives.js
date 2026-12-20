// 設置頁基礎組件：分區標題、分區卡片、設置項。
// 主設置頁與各設置子頁共用
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { scale, verticalScale } from 'react-native-size-matters';
import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../components/ThemeContext';
import { trigger } from '../../../utils/trigger';
import PhosphorFeatureIcon from '../../TabbarPages/info/home/search/components/PhosphorFeatureIcon';

export { default as SettingSegmentControl } from './SettingSegmentControl';

const nativeLayout = Platform.OS !== 'web';
const styles = StyleSheet.create({
    group: {
        marginHorizontal: scale(13),
        overflow: 'hidden',
    },
    first: {
        borderTopLeftRadius: scale(23),
        borderTopRightRadius: scale(23),
    },
    last: {
        borderBottomLeftRadius: scale(23),
        borderBottomRightRadius: scale(23),
    },
    separator: {
        height: StyleSheet.hairlineWidth,
        marginLeft: scale(49),
        marginRight: scale(15),
        opacity: 0.35,
    },
    heading: {
        ...uiStyle.defaultText,
        marginHorizontal: scale(28),
        marginTop: scale(18),
        marginBottom: scale(6),
        fontSize: scale(12),
    },
});

const SettingDivider = ({ hasIcon = true }) => {
    const { theme } = useTheme();
    return (
        <View style={[
            styles.separator,
            { backgroundColor: theme.black.third },
            !hasIcon && { marginLeft: scale(15) },
        ]} />
    );
};

// FlashList 獨立回收每一列，首尾圓角由目前可見的分組決定。
export const SettingGroupRow = ({ first, last, hasIcon, style, children }) => {
    const { theme } = useTheme();
    return (
        <View style={[
            styles.group,
            { backgroundColor: theme.white },
            first && styles.first,
            last && styles.last,
            style,
        ]}>
            {!first && <SettingDivider hasIcon={hasIcon} />}
            {children}
        </View>
    );
};

/**
 * 固定設置項共用一張卡片，手機版分隔線由文字位置開始。
 * @param {React.ReactNode} children - 子節點（通常為多個 SettingItem，需傳 grouped）
 */
export const SettingSectionCard = ({ children, style }) => {
    const { theme } = useTheme();
    const { white, bg_color } = theme;
    const items = React.Children.toArray(children).filter(Boolean);

    return (
        <View
            style={nativeLayout ? [
                styles.group, styles.first, styles.last, { backgroundColor: white }, style,
            ] : {
                marginHorizontal: scale(15),
                marginBottom: verticalScale(4),
                borderRadius: scale(16),
                backgroundColor: white,
                overflow: 'hidden',
            }}>
            {items.map((child, index) => (
                <React.Fragment key={index}>
                    {index > 0 && (nativeLayout ? (
                        <SettingDivider />
                    ) : (
                        <View
                            style={{
                                height: verticalScale(2),
                                width: '100%',
                                backgroundColor: bg_color,
                            }}
                        />
                    ))}
                    {child}
                </React.Fragment>
            ))}
        </View>
    );
};

/**
 * 設置分區標題元件
 * @param {string} title - 分區標題文字
 * @param {string} icon - Phosphor 圖標名稱
 */
export const SettingSection = ({ title, icon }) => {
    const { theme } = useTheme();
    const { black } = theme;

    if (nativeLayout) {
        return (
            <Text accessibilityRole="header" style={[styles.heading, { color: black.third }]}>
                {title}
            </Text>
        );
    }

    return (
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginHorizontal: scale(15),
                marginTop: verticalScale(12),
                marginBottom: verticalScale(6),
            }}>
            {icon && (
                <PhosphorFeatureIcon
                    name={icon}
                    size={scale(14)}
                    color={black.third}
                    style={{ marginRight: scale(6) }}
                />
            )}
            <Text
                style={{
                    ...uiStyle.defaultText,
                    fontSize: scale(12),
                    fontWeight: '600',
                    color: black.third,
                    textTransform: 'uppercase',
                    letterSpacing: scale(0.5),
                }}>
                {title}
            </Text>
        </View>
    );
};

/**
 * 基礎設置項目元件
 * @param {string} icon - Phosphor 圖標名稱
 * @param {string} iconColor - 圖標顏色
 * @param {string} title - 項目標題
 * @param {string} subtitle - 項目副標題（可選）
 * @param {string} value - 右側顯示的目前值
 * @param {boolean} compact - 手機版的緊湊列
 * @param {Function} onPress - 點擊回調函數
 * @param {ReactNode} rightElement - 右側自定義元素（可選）
 * @param {boolean} showArrow - 是否顯示右箭頭，默認為 true
 * @param {boolean} grouped - 是否置於 SettingSectionCard 內（共用外層圓角）
 */
export const SettingItem = ({
    icon,
    iconColor,
    title,
    subtitle,
    value,
    compact = nativeLayout,
    menu = false,
    onPress,
    rightElement,
    showArrow = true,
    grouped = false,
}) => {
    const { theme } = useTheme();
    const { white, black } = theme;
    // 無 onPress 時用 View，供 MenuView 作為觸發錨點（避免內層 Pressable 搶手勢）
    const Container = onPress ? ScalePressable : View;
    const itemStyle = {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: white,
        paddingHorizontal: scale(15),
        paddingVertical: compact ? scale(7) : verticalScale(12),
        ...(compact ? { minHeight: Math.max(48, scale(44)) } : {}),
        ...(grouped
            ? {}
            : {
                borderRadius: scale(16),
                marginHorizontal: scale(15),
                marginBottom: verticalScale(8),
            }),
    };

    return (
        <Container
            {...(menu ? {
                accessible: true,
                accessibilityRole: 'button',
                accessibilityLabel: title,
                accessibilityValue: value ? { text: value } : undefined,
            } : {})}
            {...(onPress
                ? {
                    accessibilityRole: 'button',
                    onPress: () => {
                        trigger();
                        onPress();
                    },
                }
                : {})}
            style={itemStyle}>
            {/* 圖標 */}
            {icon && (
                <View
                    style={{
                        width: scale(compact ? 22 : 32),
                        height: scale(compact ? 22 : 32),
                        justifyContent: 'center',
                        alignItems: 'center',
                        marginRight: scale(12),
                    }}>
                    <PhosphorFeatureIcon name={icon} size={scale(compact ? 22 : 18)} color={iconColor} />
                </View>
            )}

            {/* 內容 */}
            <View style={{ flex: 1 }}>
                <Text
                    style={{
                        ...uiStyle.defaultText,
                        fontSize: scale(compact ? 15 : 14),
                        fontWeight: compact ? '400' : '500',
                        color: black.main,
                    }}>
                    {title}
                </Text>
                {subtitle && (
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            fontSize: scale(11),
                            color: black.third,
                            marginTop: verticalScale(2),
                        }}>
                        {subtitle}
                    </Text>
                )}
            </View>

            {/* 右側元素 */}
            {value ? (
                <Text
                    numberOfLines={1}
                    ellipsizeMode="middle"
                    style={{
                        ...uiStyle.defaultText,
                        maxWidth: '50%',
                        marginLeft: scale(6),
                        fontSize: scale(14),
                        color: black.third,
                        opacity: 0.8,
                        textAlign: 'right',
                    }}>
                    {value}
                </Text>
            ) : null}
            {rightElement}

            {/* 箭頭 */}
            {showArrow && (
                <PhosphorFeatureIcon
                    name="caret-right"
                    size={scale(compact ? 14 : 18)}
                    color={black.third}
                    weight="regular"
                    style={{ marginLeft: scale(compact ? 5 : 8), opacity: compact ? 0.5 : 1 }}
                />
            )}
        </Container>
    );
};

