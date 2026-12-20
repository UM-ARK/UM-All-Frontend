import { openLink } from '../../../../../utils/browser';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { UM_ISW_NEW } from '../../../../../utils/pathMap';
import { trigger } from '../../../../../utils/trigger';

export default function openStudyPlan(mode) {
    trigger();
    logToFirebase('funcUse', { funcName: 'studyPlan_isw', mode });
    return openLink(`${UM_ISW_NEW}/faces/external_link/studyplan`);
}
