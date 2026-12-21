import React from 'react';
import { View } from 'react-native';
import { scale, verticalScale } from 'react-native-size-matters';
import { t } from 'i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import { TIME_RANGE_PRESETS } from '../constants';
import CourseFilterChip from './CourseFilterChip';

// 搵課與課表共用顯示，各頁自行處理星期、時段及清除操作。
export default function CourseTimeFilter({
    dayList, day, from, to, isTimeRangeDefault, showAll = false,
    onSelectDay, onClearDay, onSelectPreset, onClearTime, onEditTime,
}) {
    const { theme } = useTheme();
    const { black } = theme;
    const renderTime = (label, value) => (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={`${t(label, { ns: 'timetable' })} ${value}`}
            onPress={onEditTime}
            style={{
                backgroundColor: theme.settingSegment.track,
                borderRadius: scale(10),
                paddingHorizontal: scale(12),
                paddingVertical: scale(5),
            }}>
            <Text style={{
                ...uiStyle.defaultText, color: black.second, fontSize: scale(12),
                fontWeight: '500', fontVariant: ['tabular-nums'],
            }}>
                {value}
            </Text>
        </ScalePressable>
    );

    return (
        <View style={{ width: '100%', alignItems: 'center' }}>
            <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', minHeight: scale(22) }}>
                <View style={{ flex: 1 }} />
                <Text style={{ ...uiStyle.defaultText, color: black.second, fontSize: scale(13), fontWeight: '600', textAlign: 'center' }}>
                    {t('上課星期與時段', { ns: 'catalog' })}
                </Text>
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                    {day ? (
                        <ScalePressable
                            accessibilityRole="button"
                            hitSlop={scale(4)}
                            style={{ paddingHorizontal: scale(5), paddingVertical: scale(3) }}
                            onPress={onClearDay}>
                            <Text style={{ ...uiStyle.defaultText, color: black.third, fontSize: scale(11) }}>
                                {t('清除', { ns: 'timetable' })}
                            </Text>
                        </ScalePressable>
                    ) : showAll ? (
                        <CourseFilterChip label={t('全部', { ns: 'timetable' })} selected onPress={onClearDay} />
                    ) : null}
                </View>
            </View>
            <View style={{
                width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between',
                marginVertical: verticalScale(5), rowGap: scale(6),
            }}>
                {dayList.map(item => (
                    <CourseFilterChip
                        key={item}
                        label={item}
                        selected={item === day}
                        onPress={() => onSelectDay(item)}
                    />
                ))}
            </View>
            {day ? (
                <>
                    <View style={{
                        flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center',
                        gap: scale(6), marginBottom: verticalScale(6),
                    }}>
                        {TIME_RANGE_PRESETS.map(preset => {
                            const selected = from === preset.from && to === preset.to;
                            return (
                                <CourseFilterChip
                                    key={preset.id}
                                    label={t(preset.labelKey, { ns: 'timetable' })}
                                    selected={selected}
                                    style={{ paddingHorizontal: scale(12), paddingVertical: scale(4) }}
                                    onPress={() => onSelectPreset(preset, selected)}
                                />
                            );
                        })}
                    </View>
                    <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: scale(8) }}>
                        <View style={{ flex: 1 }} />
                        {renderTime('開始', from)}
                        <Text style={{ ...uiStyle.defaultText, color: black.third, fontSize: scale(12) }}>–</Text>
                        {renderTime('結束', to)}
                        <View style={{ flex: 1, alignItems: 'flex-start' }}>
                            {isTimeRangeDefault ? null : (
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t('清除時段', { ns: 'timetable' })}
                                    hitSlop={scale(4)}
                                    style={{ padding: scale(4) }}
                                    onPress={onClearTime}>
                                    <PhosphorFeatureIcon name="x" weight="regular" size={scale(14)} color={black.third} />
                                </ScalePressable>
                            )}
                        </View>
                    </View>
                </>
            ) : null}
        </View>
    );
}
