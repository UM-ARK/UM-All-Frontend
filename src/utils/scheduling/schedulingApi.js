import axios from 'axios';

import {SCHEDULING_BASE_URI} from '../pathMap';
import {
    clearSchedulingSession,
    ensureSchedulingAccessToken,
    refreshSchedulingAfterUnauthorized,
    signalSchedulingHarborAuthFailure,
} from './schedulingAuth';
import {normalizeSchedulingError} from './schedulingErrors';

export {SCHEDULING_BASE_URI} from '../pathMap';
export {exchangeSchedulingToken} from './schedulingAuth';

const REQUEST_TIMEOUT = 15000;

export const schedulingHttp = axios.create({
    baseURL: SCHEDULING_BASE_URI,
    timeout: REQUEST_TIMEOUT,
    headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
    },
});

function teamEventPath(eventId) {
    return `/team-events/${encodeURIComponent(String(eventId))}`;
}

function shouldReexchangeOnUnauthorized(error) {
    return (
        error?.status === 401 &&
        (error.code === 'invalid_token' ||
            error.code === 'authentication_required')
    );
}

/**
 * 帶 Bearer JWT 的請求；遇 401 invalid_token 時 refresh 並最多重試一次。
 */
export async function requestSchedulingWithAuth(config, hasRetried = false) {
    // 預期帳號只供本機核對，不傳給伺服器。
    const {expectedHarborUserId, ...requestConfig} = config;
    const accessToken = await ensureSchedulingAccessToken(expectedHarborUserId);

    try {
        const response = await schedulingHttp.request({
            ...requestConfig,
            headers: {
                ...(config.headers || {}),
                Authorization: `Bearer ${accessToken}`,
            },
        });
        return response.data;
    } catch (error) {
        const normalized = normalizeSchedulingError(error);
        if (config.signal?.aborted) {
            throw normalized;
        }

        if (
            !hasRetried &&
            shouldReexchangeOnUnauthorized(normalized)
        ) {
            await refreshSchedulingAfterUnauthorized();
            return requestSchedulingWithAuth(config, true);
        }

        if (
            normalized.status === 401 &&
            (normalized.code === 'harbor_auth_failed' ||
                normalized.code === 'harbor_account_mismatch')
        ) {
            clearSchedulingSession();
            signalSchedulingHarborAuthFailure(normalized);
        }

        throw normalized;
    }
}

/** 使用剛完成 reverify 的固定 Bearer；推送操作不可在切帳號後改用新 session。 */
export async function requestSchedulingWithVerifiedSession(config, session) {
    if (!session?.sessionId || !session?.accessToken) {
        const error = new Error('推送 session 尚未準備完成');
        error.code = 'push_session_not_ready';
        error.retryable = false;
        throw error;
    }
    try {
        const response = await schedulingHttp.request({
            ...config,
            headers: {
                ...(config.headers || {}),
                Authorization: `Bearer ${session.accessToken}`,
            },
        });
        return response.data;
    } catch (error) {
        throw normalizeSchedulingError(error);
    }
}

const requestWithAuth = requestSchedulingWithAuth;

export function listMyTeamEvents() {
    return requestWithAuth({
        method: 'get',
        url: '/me/team-events',
    });
}

export function createTeamEvent(payload) {
    return requestWithAuth({
        method: 'post',
        url: '/team-events',
        data: payload,
    });
}

export function getTeamEvent(eventId) {
    return requestWithAuth({
        method: 'get',
        url: teamEventPath(eventId),
    });
}

export function updateTeamEvent(eventId, patch) {
    return requestWithAuth({
        method: 'patch',
        url: teamEventPath(eventId),
        data: patch,
    });
}

export function deleteTeamEvent(eventId) {
    return requestWithAuth({
        method: 'delete',
        url: teamEventPath(eventId),
    });
}

export function getTeamEventSummary(eventId) {
    return requestWithAuth({
        method: 'get',
        url: `${teamEventPath(eventId)}/summary`,
    });
}

export function getMyAvailability(eventId) {
    return requestWithAuth({
        method: 'get',
        url: `${teamEventPath(eventId)}/me/availability`,
    });
}

export function putMyAvailability(eventId, payload) {
    return requestWithAuth({
        method: 'put',
        url: `${teamEventPath(eventId)}/me/availability`,
        data: payload,
    });
}

export function getMySharedTimetable(eventId) {
    return requestWithAuth({
        method: 'get',
        url: `${teamEventPath(eventId)}/me/shared-timetable`,
    });
}

export function putMySharedTimetable(eventId, payload) {
    return requestWithAuth({
        method: 'put',
        url: `${teamEventPath(eventId)}/me/shared-timetable`,
        data: payload,
    });
}

export function deleteMySharedTimetable(eventId) {
    return requestWithAuth({
        method: 'delete',
        url: `${teamEventPath(eventId)}/me/shared-timetable`,
    });
}

export function getTeamSharedTimetables(eventId) {
    return requestWithAuth({
        method: 'get',
        url: `${teamEventPath(eventId)}/shared-timetables`,
    });
}

export function joinTeamEvent(eventId, inviteToken) {
    const data = {};
    if (inviteToken != null && inviteToken !== '') {
        data.inviteToken = inviteToken;
    }
    return requestWithAuth({
        method: 'post',
        url: `${teamEventPath(eventId)}/join`,
        data,
    });
}

export function leaveTeamEvent(eventId) {
    return requestWithAuth({
        method: 'delete',
        url: `${teamEventPath(eventId)}/me/membership`,
    });
}

export function getInviteLink(eventId) {
    return requestWithAuth({
        method: 'get',
        url: `${teamEventPath(eventId)}/invite-link`,
    });
}

export function updateInviteLink(eventId, status) {
    return requestWithAuth({
        method: 'patch',
        url: `${teamEventPath(eventId)}/invite-link`,
        data: {status},
    });
}

export function rotateInviteLink(eventId) {
    return requestWithAuth({
        method: 'post',
        url: `${teamEventPath(eventId)}/invite-link/rotate`,
        data: {},
    });
}
