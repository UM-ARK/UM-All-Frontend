import {logToFirebase} from '../firebaseAnalytics';

function getErrorKind(error, status) {
    if (status === 429 || error?.code === 'HARBOR_RATE_LIMIT_COOLDOWN') {
        return 'rate_limited';
    }
    if (status === 401 || error?.code === 'HARBOR_SESSION_EXPIRED' ||
        error?.code === 'INVALID_HARBOR_SESSION' ||
        error?.code === 'HARBOR_SIGN_IN_REQUIRED' ||
        error?.code === 'HARBOR_UNAUTHORIZED') {
        return 'auth';
    }
    if (status === 403) {
        return 'permission';
    }
    if (status === 404 || error?.code === 'EVENT_NOT_FOUND') {
        return 'not_found';
    }
    if (status === 408 || error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
        return 'timeout';
    }
    if (error?.code === 'INVALID_ARK_EVENT_ID') {
        return 'invalid_request';
    }
    if (error?.code === 'INVALID_DISCUSSION_RESULT') {
        return 'invalid_response';
    }
    if (status >= 500) {
        return 'server';
    }
    if (status >= 400 || error?.code === 'DISCUSSION_CREATE_FAILED') {
        return 'request';
    }
    if (error?.code === 'ERR_NETWORK') {
        return 'network';
    }
    if (error?.code === 'INVALID_HARBOR_POST_RESULT') {
        return 'invalid_response';
    }
    if (error?.code === 'INVALID_HARBOR_SEARCH_QUERY') {
        return 'invalid_query';
    }
    return 'unknown';
}

export function logHarborOperation(operation, outcome, {stage, mode, error, context, isFirstDiscussion} = {}) {
    if (error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' ||
        error?.name === 'AbortError') {
        return;
    }
    const status = error?.response?.status ?? error?.status;
    logToFirebase('harbor_operation', {
        operation,
        outcome,
        ...(stage ? {stage} : {}),
        ...(mode ? {mode} : {}),
        ...(context ? {context} : {}),
        ...(typeof isFirstDiscussion === 'boolean'
            ? {is_first_discussion: isFirstDiscussion ? 1 : 0}
            : {}),
        ...(error ? {error_kind: getErrorKind(error, status)} : {}),
        ...(Number.isInteger(status) && status >= 100 && status <= 599
            ? {http_status: status}
            : {}),
    });
}
