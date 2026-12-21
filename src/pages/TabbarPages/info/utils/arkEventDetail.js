import axios from 'axios';

import { isClubEventId } from '../../../../utils/eventDiscussionId';
import { BASE_URI, CAMPUS_SANDBOX, GET } from '../../../../utils/pathMap';
import { createPressPrefetch } from '../../../../utils/pressPrefetch';

const requestEvent = (id, signal) =>
    axios.get(BASE_URI + GET.EVENT_INFO_EVENT_ID + id, { signal });

export const arkEventPrefetch = createPressPrefetch(
    requestEvent,
    id => !CAMPUS_SANDBOX && isClubEventId(id),
);

export function fetchArkEventDetail(id, refreshing) {
    return (!refreshing && arkEventPrefetch.take(id)) || requestEvent(id);
}
