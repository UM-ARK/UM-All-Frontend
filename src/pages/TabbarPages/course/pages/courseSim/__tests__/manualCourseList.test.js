import { dirname } from 'node:path';
import React, { act } from 'react';

import ManualCourseList from '../components/ManualCourseList';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));
let mockList;
jest.mock('@shopify/flash-list', () => ({
    FlashList: props => {
        mockList = props;
        return props.ListHeaderComponent;
    },
}));
jest.mock('react-native', () => ({
    View: 'View', Switch: 'Switch', StyleSheet: { create: styles => styles },
}));
jest.mock('react-native-size-matters', () => ({ scale: value => value, verticalScale: value => value }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
jest.mock('phosphor-react-native/src/icons/ArrowsLeftRight', () => ({ ArrowsLeftRight: 'Replace' }));
jest.mock('phosphor-react-native/src/icons/CaretLeft', () => ({ CaretLeft: 'Back' }));
jest.mock('phosphor-react-native/src/icons/CaretRight', () => ({ CaretRight: 'Next' }));
jest.mock('phosphor-react-native/src/icons/Check', () => ({ Check: 'Check' }));
jest.mock('phosphor-react-native/src/icons/Plus', () => ({ Plus: 'Plus' }));
jest.mock('phosphor-react-native/src/icons/Warning', () => ({ Warning: 'Warning' }));
jest.mock('phosphor-react-native/src/icons/X', () => ({ X: 'X' }));
jest.mock('../../../../../../components/AppText', () => 'Text');
jest.mock('../../../../../../components/ScalePressable', () => 'Button');
jest.mock('../../../../../../components/ThemeContext', () => ({
    uiStyle: { defaultText: {} }, useTheme: () => ({ theme: { tonal: {}, black: {}, featuresScreen: {} } }),
}));
jest.mock('../../../../../../utils/firebaseAnalytics', () => ({ logToFirebase: jest.fn() }));
jest.mock('../../../../../../utils/trigger', () => ({ trigger: jest.fn() }));

test('收起加課面板時保留列表及只看可加，再打開時按最新課表更新衝突', async () => {
    const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const root = createRoot();
    const first = { 'Course Code': 'TEST1000', Section: '001', Day: 'MON', 'Time From': '09:00', 'Time To': '10:00' };
    const second = { ...first, 'Course Code': 'TEST2000', Day: 'TUE' };
    const courses = [first, second];
    const sections = { TEST1000: [first], TEST2000: [second] };
    const render = (paused, day) => act(async () => root.render(
        <ManualCourseList
            hasQuery paused={paused} courses={paused ? [] : courses}
            sectionsByCourseCode={sections} planSlots={[{ ...first, 'Course Code': 'OTHER', Day: day }]}
        />,
    ));
    try {
        await render(false, 'MON');
        expect(mockList.data.map(item => item.code)).toEqual(['TEST1000', 'TEST2000']);
        const toggle = () => root.container.queryAll(node => node.type === 'Switch')[0].props;
        await act(async () => toggle().onValueChange(true));
        expect(mockList.data.map(item => item.code)).toEqual(['TEST2000']);
        const before = mockList;
        await render(true, 'TUE');
        expect(mockList).toBe(before);
        await render(false, 'TUE');
        expect(toggle().value).toBe(true);
        expect(mockList.data.map(item => item.code)).toEqual(['TEST1000']);
    } finally {
        await act(async () => root.unmount());
        global.IS_REACT_ACT_ENVIRONMENT = originalAct;
    }
});
