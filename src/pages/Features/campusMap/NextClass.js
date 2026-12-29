import React, {useCallback, useMemo, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {GraduationCap} from 'phosphor-react-native/src/icons/GraduationCap';
import {useTranslation} from 'react-i18next';
import {scale} from 'react-native-size-matters';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {getCourseProgrammeLevel, getCourseWeekPlanStorageKey} from '../../../utils/courseProgramme';
import {getLocalStorage} from '../../../utils/storageKits';
import {getWalkingRoute} from './walking';

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const clock = minutes => [Math.floor(minutes / 60), minutes % 60]
    .map(value => String(value).padStart(2, '0')).join(':');

function nextClass(plan, now, places) {
    const time = new Date(now.getTime() + 8 * 3600000);
    const today = plan?.[DAYS[time.getUTCDay()]];
    if (!Array.isArray(today)) return null;
    const minute = time.getUTCHours() * 60 + time.getUTCMinutes();
    // 課表可能有重疊課節，或只寫了 E21 而未指定 A、B 座。
    const upcoming = today.flatMap(slot => {
        const match = /^(\d{1,2}):([0-5]\d)$/.exec(slot?.['Time From']);
        const start = match && Number(match[1]) * 60 + Number(match[2]);
        if (!start || start <= minute || start >= 1440) return [];
        return [{start, room: String(slot.Classroom || '').trim().toUpperCase()}];
    }).sort((a, b) => a.start - b.start);
    const next = upcoming[0];
    if (!next || upcoming.some(slot => slot.start === next.start && slot.room !== next.room)) return null;
    const code = next.room.match(/^([ENSW]\d+[A-Z]?)(?:[-\s]|$)/)?.[1];
    if (!code) return null;
    const buildings = places.filter(place => place.isBuilding && place.code === code);
    return buildings.length === 1 ? {...next, minute, building: buildings[0]} : null;
}

export default function NextClass({places, network, now, position, onPress}) {
    const {t} = useTranslation('features');
    const {theme} = useTheme();
    const [plan, setPlan] = useState(null);
    useFocusEffect(useCallback(() => {
        let active = true;
        getCourseProgrammeLevel()
            .then(level => getLocalStorage(getCourseWeekPlanStorageKey(level)))
            .then(value => { if (active) setPlan(value); });
        return () => { active = false; };
    }, []));
    const next = useMemo(() => nextClass(plan, now, places), [now, plan, places]);
    const walk = useMemo(() => next && position && !(position.accuracy > 80)
        ? getWalkingRoute(position, next.building, {network}) : null, [next, position, network]);
    if (!next) return null;
    const leave = walk && next.start - walk.minutes;
    return (
        <ScalePressable accessibilityRole="button" onPress={() => onPress(next.building, !!walk)}
            style={[styles.banner, {backgroundColor: theme.white}, theme.viewShadow]}>
            <GraduationCap weight="duotone" color={theme.accentForeground} size={scale(22)} />
            <View style={styles.body}>
                <Text numberOfLines={1} style={[styles.title, {color: theme.black.main}]}>
                    {t('模擬課表 · {{time}} {{room}}', {time: clock(next.start), room: next.room})}
                </Text>
                {walk && (
                    <Text style={[styles.meta, {color: theme.black.second}]}>
                        {leave > next.minute
                            ? t('只計室外步程，{{time}} 前出發', {time: clock(leave)})
                            : t('步行約 {{minutes}} 分鐘', {minutes: walk.minutes})}
                    </Text>
                )}
            </View>
        </ScalePressable>
    );
}

const styles = StyleSheet.create({
    banner: {
        position: 'absolute', left: 14, top: 12, maxWidth: '88%', flexDirection: 'row',
        alignItems: 'center', paddingVertical: scale(10), paddingHorizontal: scale(13),
        borderRadius: scale(15), gap: scale(8),
    },
    body: {flexShrink: 1},
    title: {...uiStyle.defaultText, fontWeight: '600', fontSize: scale(13)},
    meta: {...uiStyle.defaultText, fontSize: scale(12), marginTop: 3},
});
