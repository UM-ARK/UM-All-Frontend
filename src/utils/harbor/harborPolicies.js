import {Platform} from 'react-native';
import axios from 'axios';
import {nativeApplicationVersion} from 'expo-application';

import {HARBOR_POLICIES_URI, PUBLIC_HARBOR_POLICIES_URI} from '../pathMap';

const api = axios.create({timeout: 10000, headers: {Accept: 'application/json'}});

function options(credentials, signal) {
    if (!HARBOR_POLICIES_URI || (credentials && (!credentials.userApiKey || !credentials.clientId))) {
        throw new Error('無法確認協議服務或登入身份');
    }
    return {
        baseURL: HARBOR_POLICIES_URI,
        signal,
        headers: credentials ? {
            'User-Api-Key': credentials.userApiKey,
            'User-Api-Client-Id': credentials.clientId,
        } : {},
    };
}

function readable(doc) {
    return doc?.id && doc.title && doc.version && typeof doc.body === 'string' && doc.body.trim() &&
        ['accept', 'acknowledge', 'notice'].includes(doc.action);
}

export async function fetchPolicies(credentials, language, signal) {
    const config = credentials ? options(credentials, signal) : {baseURL: PUBLIC_HARBOR_POLICIES_URI, signal};
    const {data} = await api.get(credentials ? 'me' : 'current', {
        ...config, params: {language},
    });
    const {documents, pendingIds = [], records = []} = data;
    if (!Array.isArray(documents) || !documents.every(readable) ||
        (credentials && !Array.isArray(data.pendingIds)) || !Array.isArray(records) ||
        !pendingIds.every(id => documents.some(doc => doc.id === id && doc.action !== 'notice'))) {
        throw new Error('協議內容不完整');
    }
    return {documents, pendingIds, records, pushPaused: data.pushPaused === true};
}

export async function fetchPolicyDocument(id, signal) {
    const {data} = await api.get('documents/' + encodeURIComponent(id), options(null, signal));
    if (data?.document?.id !== id || !readable(data.document)) {
        throw new Error('協議內容不完整');
    }
    return data.document;
}

export async function submitPolicy(credentials, documentId, action, requestId, signal) {
    const {data} = await api.post('events', {
        documentId, action, requestId, platform: Platform.OS,
        appVersion: nativeApplicationVersion || 'unknown',
    }, options(credentials, signal));
    if (data?.ok !== true) {
        throw new Error('未能保存選擇');
    }
}
