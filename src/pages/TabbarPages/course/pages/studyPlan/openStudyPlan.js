import { openLink } from '../../../../../utils/browser';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { UM_ISW_NEW } from '../../../../../utils/pathMap';

export default function openStudyPlan(mode) {
    logToFirebase('funcUse', { funcName: 'studyPlan_isw', mode });
    return openLink(`${UM_ISW_NEW}/faces/external_link/studyplan`);
}
