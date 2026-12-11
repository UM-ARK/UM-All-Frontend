const withFirebaseScreenReporting = require('../withFirebaseScreenReporting');

jest.mock('expo/config-plugins', () => {
    const actual = jest.requireActual('expo/config-plugins');
    return {
        ...actual,
        withAndroidManifest: (config, action) => action(config),
    };
});

const META_NAME = 'google_analytics_automatic_screen_reporting_enabled';

describe('withFirebaseScreenReporting', () => {
    it('在缺少 meta-data 時新增停用原生自動畫面回報設定', () => {
        const config = {
            modResults: {
                manifest: {
                    application: [
                        {
                            $: { 'android:name': '.MainApplication' },
                        },
                    ],
                },
            },
        };

        withFirebaseScreenReporting(config);

        expect(config.modResults.manifest.application[0]['meta-data']).toEqual([
            {
                $: {
                    'android:name': META_NAME,
                    'android:value': 'false',
                },
            },
        ]);
    });

    it('已存在同名 meta-data 時更新為 false 且不重複新增', () => {
        const config = {
            modResults: {
                manifest: {
                    application: [
                        {
                            $: { 'android:name': '.MainApplication' },
                            'meta-data': [
                                {
                                    $: {
                                        'android:name': META_NAME,
                                        'android:value': 'true',
                                    },
                                },
                            ],
                        },
                    ],
                },
            },
        };

        withFirebaseScreenReporting(config);

        const metaData = config.modResults.manifest.application[0]['meta-data'];
        expect(metaData).toHaveLength(1);
        expect(metaData[0].$).toEqual({
            'android:name': META_NAME,
            'android:value': 'false',
        });
    });

    it('重複執行外掛維持冪等，不會產生重複項目', () => {
        const config = {
            modResults: {
                manifest: {
                    application: [
                        {
                            $: { 'android:name': '.MainApplication' },
                        },
                    ],
                },
            },
        };

        withFirebaseScreenReporting(config);
        withFirebaseScreenReporting(config);

        const metaData = config.modResults.manifest.application[0]['meta-data'];
        expect(metaData).toHaveLength(1);
        expect(metaData[0].$).toEqual({
            'android:name': META_NAME,
            'android:value': 'false',
        });
    });
});
