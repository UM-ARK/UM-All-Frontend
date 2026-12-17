// 澳大活動用 MongoDB ObjectId，ARK 社團活動用 UUID。
export const isClubEventId = value =>
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export const isDiscussionEventId = value =>
    typeof value === 'string' && (/^[0-9a-f]{24}$/i.test(value) || isClubEventId(value));

export const getReplyContext = eventId =>
    isClubEventId(eventId) ? 'ark_event' : eventId ? 'um_event' : 'topic_reply';
