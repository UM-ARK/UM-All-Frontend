const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const SCREEN_REPORTING_META_NAME = 'google_analytics_automatic_screen_reporting_enabled';

module.exports = function withFirebaseScreenReporting(config) {
    return withAndroidManifest(config, mod => {
        // 停用 Android 原生自動畫面回報，避免與 JS 層集中追蹤產生重複的 screen_view 與 MainActivity 雜訊。
        const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
        AndroidConfig.Manifest.addMetaDataItemToMainApplication(
            mainApplication,
            SCREEN_REPORTING_META_NAME,
            'false',
        );
        return mod;
    });
};
