const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const SCREEN_REPORTING_META_NAME = 'google_analytics_automatic_screen_reporting_enabled';

function applyScreenReportingOverride(androidManifest) {
    androidManifest.manifest.$ = androidManifest.manifest.$ || {};
    AndroidConfig.Manifest.ensureToolsAvailable(androidManifest);

    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
        mainApplication,
        SCREEN_REPORTING_META_NAME,
        'false',
    );

    const metaItem = (mainApplication['meta-data'] || []).find(
        item => item.$['android:name'] === SCREEN_REPORTING_META_NAME,
    );
    if (metaItem) {
        // @react-native-firebase/analytics 套件本身也宣告此 meta-data 為 true，
        // 必須加上 tools:replace 才能在 Manifest merger 覆寫，否則 assembleDebug 會失敗。
        metaItem.$['tools:replace'] = 'android:value';
    }

    return androidManifest;
}

module.exports = function withFirebaseScreenReporting(config) {
    return withAndroidManifest(config, mod => {
        // 停用 Android 原生自動畫面回報，避免與 JS 層集中追蹤產生重複的 screen_view 與 MainActivity 雜訊。
        applyScreenReportingOverride(mod.modResults);
        return mod;
    });
};
