import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

import {
    getBundledCourseOfferings,
    getCourseOfferingsRefreshDelay,
    loadCourseOfferings,
} from '../../../../../utils/courseOfferings';
import { PROGRAMME_LEVELS } from '../../../../../utils/courseProgramme';

export default function useStudyPlanOfferings(coursePlan) {
    const focused = useIsFocused();
    const [index, setIndex] = useState(getBundledCourseOfferings);
    const canLookUpSections = coursePlan?.catalogReady && coursePlan.historicalCatalogStatus !== 'loading' &&
        (coursePlan.programmeLevel === PROGRAMME_LEVELS.postgraduate || coursePlan.courseMode === 'ad');
    const period = canLookUpSections ? coursePlan.activeCoursePeriod : null;

    useEffect(() => {
        if (!focused || !period) return;
        let cancelled = false;
        let timer;
        let loading = false;
        const showIndex = offerings => {
            if (!cancelled) setIndex(offerings);
        };
        const refresh = async () => {
            if (cancelled || loading) return;
            clearTimeout(timer);
            loading = true;
            try {
                showIndex(await loadCourseOfferings(period, showIndex));
            } catch {
                // 背景更新失敗時保留現有索引。
            } finally {
                loading = false;
                const delay = getCourseOfferingsRefreshDelay();
                if (!cancelled && delay > 0) timer = setTimeout(refresh, delay);
            }
        };
        refresh();
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') refresh();
        });
        return () => {
            cancelled = true;
            clearTimeout(timer);
            subscription.remove();
        };
    }, [focused, period]);

    return { offeringIndex: index, historyPeriod: period };
}
