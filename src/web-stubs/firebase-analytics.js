// Web 替身：用 Firebase JS SDK 接到與 App 同一個 GA4 Property
import {
    getAnalytics as firebaseGetAnalytics,
    initializeAnalytics,
    logEvent as firebaseLogEvent,
    setAnalyticsCollectionEnabled as firebaseSetAnalyticsCollectionEnabled,
    setDefaultEventParameters,
    setUserId as firebaseSetUserId,
    setUserProperties,
} from 'firebase/analytics';

import {getApp} from './firebase-app';
import {ANALYTICS_CLIENT_WEB} from './firebaseWebConfig';

let analyticsInstance = undefined;

function isLocalhost() {
    if (typeof window === 'undefined' || !window.location?.hostname) {
        return false;
    }
    return /localhost|127\.0\.0\.1/.test(window.location.hostname);
}

function ensureAnalytics() {
    if (analyticsInstance !== undefined) {
        return analyticsInstance;
    }
    analyticsInstance = null;
    if (typeof window === 'undefined') {
        return null;
    }

    try {
        const app = getApp();
        let instance;
        try {
            instance = initializeAnalytics(app, {
                config: {
                    send_page_view: false,
                    debug_mode: isLocalhost(),
                },
            });
        } catch (_alreadyInitialized) {
            instance = firebaseGetAnalytics(app);
        }
        setDefaultEventParameters({client: ANALYTICS_CLIENT_WEB});
        setUserProperties(instance, {client: ANALYTICS_CLIENT_WEB});
        analyticsInstance = instance;
    } catch (_error) {
        analyticsInstance = null;
    }
    return analyticsInstance;
}

function withWebClient(eventParams) {
    const params =
        eventParams && typeof eventParams === 'object' ? {...eventParams} : {};
    params.client = ANALYTICS_CLIENT_WEB;
    return params;
}

export function getAnalytics(_app) {
    return ensureAnalytics();
}

export function logEvent(analytics, eventName, eventParams, options) {
    const instance = analytics || ensureAnalytics();
    if (!instance || !eventName) {
        return;
    }
    const params = withWebClient(eventParams);
    if (eventName === 'screen_view') {
        params.firebase_screen =
            params.firebase_screen || params.screen_name;
        params.firebase_screen_class =
            params.firebase_screen_class ||
            params.screen_class ||
            params.screen_name;
    }
    return firebaseLogEvent(instance, eventName, params, options);
}

export async function setUserProperty(analytics, name, value) {
    const instance = analytics || ensureAnalytics();
    if (!instance || !name) {
        return;
    }
    setUserProperties(instance, {[name]: value});
}

export async function setUserId(analytics, id) {
    const instance = analytics || ensureAnalytics();
    if (!instance) {
        return;
    }
    firebaseSetUserId(instance, id);
}

export async function setAnalyticsCollectionEnabled(analytics, enabled) {
    const instance = analytics || ensureAnalytics();
    if (!instance) {
        return;
    }
    firebaseSetAnalyticsCollectionEnabled(instance, enabled);
}
