import {useEffect, useState} from 'react';

import {ARK_HARBOR} from '../pathMap';
import {getLocalStorage, setLocalStorageSilently} from '../storageKits';
import {invalidateHarborFilteredList} from './harborTopicUpdates';

const listeners = new Set();
let queue = Promise.resolve();

const storageKey = userId => `ARK_Harbor_Unread_v1:${ARK_HARBOR}:${userId}`;

// Discourse 重設 timings 會一併刪除 TopicUser（含關注設定）。只另存待看的話題 ID。
export async function readManualUnread(userId) {
    if (!userId) {
        return [];
    }
    const value = await getLocalStorage(storageKey(userId));
    if (value instanceof Error) {
        throw value;
    }
    return Array.isArray(value) ? value.filter(id => Number.isInteger(id) && id > 0) : [];
}

export function setManualUnread(userId, topicId, unread) {
    const task = queue.then(async () => {
        if (!userId || !Number.isInteger(topicId) || topicId <= 0) {
            throw new Error('Invalid Harbor unread marker');
        }
        const ids = await readManualUnread(userId);
        if (ids.includes(topicId) === unread) {
            return;
        }
        const next = unread ? [topicId, ...ids] : ids.filter(id => id !== topicId);
        const result = await setLocalStorageSilently(storageKey(userId), next);
        if (result instanceof Error) {
            throw result;
        }
        invalidateHarborFilteredList('unseen');
        listeners.forEach(listener => listener(userId, next));
    });
    queue = task.catch(() => {});
    return task;
}

export function useManualUnread(userId) {
    const [markers, setMarkers] = useState(null);
    useEffect(() => {
        if (!userId) {
            return;
        }
        let current = true;
        const update = (owner, ids) => {
            if (owner === userId) {
                current = false;
                setMarkers({owner, ids: new Set(ids)});
            }
        };
        listeners.add(update);
        readManualUnread(userId).then(ids => {
            if (current) {
                update(userId, ids);
            }
        }).catch(() => {});
        return () => {
            current = false;
            listeners.delete(update);
        };
    }, [userId]);
    return markers?.owner === userId ? markers?.ids : undefined;
}
