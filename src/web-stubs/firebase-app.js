// Web 替身：用 Firebase JS SDK 取代沒有 web 實現的 @react-native-firebase/app
import {
    getApp as firebaseGetApp,
    getApps as firebaseGetApps,
    initializeApp,
} from 'firebase/app';

import {FIREBASE_WEB_CONFIG} from './firebaseWebConfig';

export function getApp() {
    if (firebaseGetApps().length === 0) {
        return initializeApp(FIREBASE_WEB_CONFIG);
    }
    return firebaseGetApp();
}

export function getApps() {
    return firebaseGetApps();
}

export function getUtils() {
    return null;
}
