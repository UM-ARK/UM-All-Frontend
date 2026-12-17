import { resolveCoursePlan } from '../resolveCoursePlan';

const scope = 'ug_history_2026_1';
const item = (code, Section = '001') => ({ 'Course Code': code, Section });
const slot = (row, Day = 'MON') => ({
    ...row, Day, 'Time From': '08:30', 'Time To': '09:45',
});

test('封存七科，只計入有對應班別及有效時間的三科，保留原始選擇', () => {
    const items = [
        item('CSCI3023'), item('GEGA1000', '004'), item('GEST1006'),
        item('MISSING'), item('OTHER'), item('TBA'), item('INVALID'),
    ];
    const saved = { scope, items };
    const catalog = {
        CSCI3023: [slot(items[0]), slot(items[0], 'THU')],
        GEGA1000: [slot(items[1]), slot(items[1], 'THU')],
        GEST1006: [slot(items[2]), slot(items[2], 'THU')],
        OTHER: [slot(item('OTHER', '002'))],
        TBA: [slot(items[5], '')],
        INVALID: [{ ...slot(items[6]), 'Time To': '08:00' }],
    };
    const result = resolveCoursePlan(saved, scope, catalog);
    expect(result.planCourseCodes).toEqual(['CSCI3023', 'GEGA1000', 'GEST1006']);
    expect(result.planList).toEqual(items.slice(0, 3));
    expect(result.planSlots).toHaveLength(6);
    expect(items).toHaveLength(7);
    catalog.MISSING = [slot(items[3])];
    expect(resolveCoursePlan(saved, scope, catalog).planCourseCodes).toHaveLength(4);
});

test('切換學期或學制時，相同課號和班別也不能沿用上一份排課', () => {
    const row = item('CSCI3023');
    const catalog = { CSCI3023: [slot(row)] };
    for (const other of ['ug_current', 'ug_history_2025_1', 'pg_history_2026_1']) {
        expect(resolveCoursePlan({ scope: other, items: [row] }, scope, catalog))
            .toEqual({ planList: [], planSlots: [], planCourseCodes: [] });
    }
    expect(resolveCoursePlan(null, scope, catalog).planSlots).toEqual([]);
});

test('同科多班只計一科，重複選擇及缺時間的課節不重複排入', () => {
    const a = item('A');
    const b = item('A', '002');
    const saved = { scope, items: [a, a, b] };
    expect(resolveCoursePlan(saved, scope, {
        A: [slot(a), { ...slot(a), 'Time From': '' }, slot(b)],
    })).toEqual({ planList: [a, b], planSlots: [slot(a), slot(b)], planCourseCodes: ['A'] });
});
