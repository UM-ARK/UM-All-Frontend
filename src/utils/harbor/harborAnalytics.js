import {logToFirebase} from '../firebaseAnalytics';

function getErrorKind(error, status) {
    if (status === 429 || error?.code === 'HARBOR_RATE_LIMIT_COOLDOWN') {
        return 'rate_limited';
    }
    if (status === 401 || error?.code === 'HARBOR_SESSION_EXPIRED' ||
        error?.code === 'INVALID_HARBOR_SESSION') {
        return 'auth';
    }
    if (status === 403) {
        return 'permission';
    }
    if (status === 404) {
        return 'not_found';
    }
    if (status === 408 || error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
        return 'timeout';
    }
    if (status >= 500) {
        return 'server';
    }
    if (status >= 400) {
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

export function logHarborOperation(operation, outcome, {stage, mode, error} = {}) {
    if (error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' ||
        error?.name === 'AbortError') {
        return;
    }
    const status = error?.response?.status;
    logToFirebase('harbor_operation', {
        operation,
        outcome,
        ...(stage ? {stage} : {}),
        ...(mode ? {mode} : {}),
        ...(error ? {error_kind: getErrorKind(error, status)} : {}),
        ...(Number.isInteger(status) && status >= 100 && status <= 599
            ? {http_status: status}
            : {}),
    });
}
