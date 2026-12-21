import { scheduleOnRN } from 'react-native-worklets';

import { trigger } from '../../../../utils/trigger';

export function trackBubbleMenuRow(lastRow, index, sliding) {
    'worklet';
    // 滑出選單或經過停用項時保留上一行，避免在邊界來回震動。
    if (sliding && (index < 0 || index === lastRow.value)) {
        return;
    }
    lastRow.value = index;
    if (sliding) {
        scheduleOnRN(trigger, 'menuTick');
    }
}
