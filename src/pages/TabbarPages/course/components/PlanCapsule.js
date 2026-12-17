import React, { useMemo } from 'react';
import { View } from 'react-native';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import { scale, verticalScale } from 'react-native-size-matters';
import {
    GlassView,
    isLiquidGlassSupported,
} from '../../../../utils/glassEffect';
import { t } from 'i18next';

import Text from '../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import TouchableScale from '../../../../components/TouchableScale';
import { useCoursePlan } from '../context/CoursePlanContext';
import { PROGRAMME_LEVELS } from '../../../../utils/courseProgramme';

/**
 * 搵課段落底部的排課摘要膠囊。
 *
 * 讓使用者在挑課時隨時看到「已排幾科、撞了幾節」，點擊切到課表段落。
 * 未排課、或已排課程在當前課表對不到課節時不渲染，避免空狀態或多一塊幽靈摘要。
 *
 * @param {number} bottom 距底部距離（呼叫端需扣掉 Tab Bar 高度）
 * @param {Function} onPress 點擊後的導覽行為
 */
const PlanCapsule = ({ bottom, onPress }) => {
    const { theme } = useTheme();
    const { black, white, unread, viewShadow, floatingShadow } = theme;
    const borderRadius = scale(20);

    const {
        planCourseCodes, planSlots, conflictCount, programmeLevel, preenrollCatalog, activeCatalog,
    } = useCoursePlan();
    const preenrollCredits = useMemo(() => {
        const credits = new Map();
        if (programmeLevel === PROGRAMME_LEVELS.undergraduate) {
            for (const course of preenrollCatalog?.Courses || []) {
                credits.set(course['Course Code'], course['Credit Units']);
            }
        }
        return credits;
    }, [preenrollCatalog, programmeLevel]);

    const { courseCount, knownCount, units, estimated } = useMemo(() => {
        // 同一科可同時排入多個 Section，每科只計一次學分。
        const codes = new Set(planCourseCodes);
        const credits = new Map();
        for (const slot of planSlots) {
            if (String(slot['Credit Units'] ?? '').trim()) {
                credits.set(slot['Course Code'], slot['Credit Units']);
            }
        }
        let total = 0;
        let known = 0;
        let crossTerm = false;
        for (const code of codes) {
            const raw = credits.get(code) ?? preenrollCredits.get(code);
            if (!String(raw ?? '').trim() || !Number.isFinite(Number(raw))) {
                continue;
            }
            total += Number(raw);
            known += 1;
            if (!credits.has(code) && (
                preenrollCatalog.academicYear !== activeCatalog?.academicYear ||
                preenrollCatalog.sem !== activeCatalog?.sem
            )) {
                crossTerm = true;
            }
        }
        return { courseCount: codes.size, knownCount: known, units: total, estimated: crossTerm };
    }, [planCourseCodes, planSlots, preenrollCredits, preenrollCatalog, activeCatalog]);

    if (courseCount === 0 || planSlots.length === 0) {
        return null;
    }

    const creditLabel = estimated
        ? t('約 {{units}} 學分', { ns: 'timetable', units })
        : t('{{units}} 學分', { ns: 'catalog', units });
    const creditSummary = knownCount === courseCount
        ? creditLabel
        : t('已知 {{credits}}', { ns: 'timetable', credits: creditLabel });

    return (
        <View
            style={{
                position: 'absolute',
                bottom,
                alignSelf: 'center',
            }}>
            <TouchableScale
                style={{
                    borderRadius,
                    ...(isLiquidGlassSupported ? viewShadow : floatingShadow),
                }}
                onPress={() => {
                    trigger();
                    onPress?.();
                }}>
                <GlassView
                    isInteractive
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: scale(14),
                        paddingVertical: verticalScale(7),
                        borderRadius,
                        overflow: 'hidden',
                        backgroundColor: isLiquidGlassSupported ? null : white,
                    }}>
                    <PhosphorFeatureIcon
                        name="calendar"
                        size={scale(15)}
                        color={black.third}
                    />
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: black.third,
                            fontWeight: 'bold',
                            fontSize: scale(12),
                            marginLeft: scale(5),
                        }}>
                        {t('已排課程數', {
                            ns: 'timetable',
                            num: courseCount,
                        })}
                        {knownCount > 0 ? ` · ${creditSummary}` : null}
                    </Text>

                    {conflictCount > 0 ? (
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: unread,
                                fontWeight: 'bold',
                                fontSize: scale(12),
                                marginLeft: scale(6),
                            }}>
                            {`· ${t('衝突數', { ns: 'timetable', num: conflictCount })}`}
                        </Text>
                    ) : null}
                </GlassView>
            </TouchableScale>
        </View>
    );
};

export default PlanCapsule;
