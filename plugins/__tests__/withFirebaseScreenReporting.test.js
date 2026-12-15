const withFirebaseScreenReporting = require('../withFirebaseScreenReporting');

jest.mock('expo/config-plugins', () => {
    const actual = jest.requireActual('expo/config-plugins');
    return {
        ...actual,
        withAndroidManifest: (config, action) => action(config),
    };
});

const META_NAME = 'google_analytics_automatic_screen_reporting_enabled';
const TOOLS_NS = 'http://schemas.android.com/tools';

function makeConfig(applicationExtra = {}) {
    return {
        modResults: {
            manifest: {
                $: {
                    'xmlns:android': 'http://schemas.android.com/apk/res/android',
                },
                application: [
                    {
                        $: { 'android:name': '.MainApplication' },
                        ...applicationExtra,
                    },
                ],
            },
        },
    };
}

function expectDisabledScreenReporting(metaItem) {
    expect(metaItem.$).toEqual({
        'android:name': META_NAME,
        'android:value': 'false',
        'tools:replace': 'android:value',
    });
}

describe('withFirebaseScreenReporting', () => {
    it('在缺少 meta-data 時新增停用原生自動畫面回報設定，並宣告 merger 覆寫', () => {
        const config = makeConfig();

        withFirebaseScreenReporting(config);

        expect(config.modResults.manifest.$['xmlns:tools']).toBe(TOOLS_NS);
        expect(config.modResults.manifest.application[0]['meta-data']).toHaveLength(1);
        expectDisabledScreenReporting(config.modResults.manifest.application[0]['meta-data'][0]);
    });

    it('已存在同名 meta-data 時更新為 false 且不重複新增', () => {
        const config = makeConfig({
            'meta-data': [
                {
                    $: {
                        'android:name': META_NAME,
                        'android:value': 'true',
                    },
                },
            ],
        });

        withFirebaseScreenReporting(config);

        const metaData = config.modResults.manifest.application[0]['meta-data'];
        expect(metaData).toHaveLength(1);
        expectDisabledScreenReporting(metaData[0]);
    });

    it('重複執行外掛維持冪等，不會產生重複項目', () => {
        const config = makeConfig();

        withFirebaseScreenReporting(config);
        withFirebaseScreenReporting(config);

        const metaData = config.modResults.manifest.application[0]['meta-data'];
        expect(metaData).toHaveLength(1);
        expectDisabledScreenReporting(metaData[0]);
        expect(config.modResults.manifest.$['xmlns:tools']).toBe(TOOLS_NS);
    });
});
