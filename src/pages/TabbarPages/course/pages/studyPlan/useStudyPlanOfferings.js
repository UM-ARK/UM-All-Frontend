import { useEffect, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';

import {
    getBundledCourseOfferings,
    loadCourseOfferings,
} from '../../../../../utils/courseOfferings';

export default function useStudyPlanOfferings(period) {
    const focused = useIsFocused();
    const [index, setIndex] = useState(getBundledCourseOfferings);

    useEffect(() => {
        if (!focused || !period) return;
        let cancelled = false;
        const showIndex = offerings => {
            if (!cancelled) setIndex(offerings);
        };
        loadCourseOfferings(period, showIndex).then(showIndex).catch(() => {
            // 背景更新失敗時保留現有索引，由學期覆蓋範圍決定可顯示的紀錄。
        });
        return () => { cancelled = true; };
    }, [focused, period]);

    return index;
}
