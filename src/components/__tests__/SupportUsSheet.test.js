import {dirname} from 'node:path';
import React, {act} from 'react';
import {Platform} from 'react-native';

import SupportUsSheet from '../SupportUsSheet';
import {openLink} from '../../utils/browser';
import {logToFirebase} from '../../utils/firebaseAnalytics';
import {AFD_UMACARK, GITHUB_DONATE} from '../../utils/pathMap';
import {trigger} from '../../utils/trigger';

const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

let mockSheetHide;
let mockSheetProps;
let mockPressablesByLabel;

jest.mock('../ControlledActionSheet', () => {
    const ReactLib = require('react');
    return ReactLib.forwardRef(function MockActionSheet(props, ref) {
        mockSheetProps = props;
        ReactLib.useImperativeHandle(ref, () => ({
            hide: () => mockSheetHide(),
            show: jest.fn(),
        }));
        return ReactLib.createElement('ActionSheet', props, props.children);
    });
});

jest.mock('../AppText', () => {
    const ReactLib = require('react');
    return function MockText(props) {
        return ReactLib.createElement('Text', props, props.children);
    };
});

jest.mock('../ScalePressable', () => {
    const ReactLib = require('react');
    return function MockScalePressable(props) {
        if (props.accessibilityLabel) {
            mockPressablesByLabel.set(props.accessibilityLabel, props);
        }
        return ReactLib.createElement('ScalePressable', props, props.children);
    };
});

jest.mock('../ThemeContext', () => ({
    uiStyle: {defaultText: {}},
    useTheme: () => ({
        theme: {
            bg_color: '#F5F5F7',
            white: '#fff',
            black: {main: '#000', second: '#212121', third: '#666666'},
            tonal: {primary08: '#4796d608'},
            featureIconTones: {
                pink: {
                    foreground: '#E6536C',
                    background: 'rgba(230, 83, 108, 0.1)',
                },
            },
            viewShadow: {},
        },
    }),
}));

jest.mock('../../contexts/ReducedMotionContext', () => ({
    useAppReducedMotion: () => false,
}));

jest.mock('../../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon', () => {
    const ReactLib = require('react');
    return function MockPhosphorFeatureIcon(props) {
        return ReactLib.createElement('PhosphorFeatureIcon', props);
    };
});

jest.mock('@react-native-vector-icons/ionicons', () => {
    const ReactLib = require('react');
    return function MockIonicons(props) {
        return ReactLib.createElement('Ionicons', props);
    };
});

jest.mock('react-i18next', () => ({
    useTranslation: () => ({t: key => key}),
}));

jest.mock('react-native-safe-area-context', () => ({
    useSafeAreaInsets: () => ({top: 0, right: 0, bottom: 20, left: 0}),
}));

jest.mock('../../utils/browser', () => ({
    openLink: jest.fn(),
}));

jest.mock('../../utils/firebaseAnalytics', () => ({
    logToFirebase: jest.fn(),
}));

jest.mock('../../utils/trigger', () => ({
    trigger: jest.fn(),
}));

const originalPlatform = Platform.OS;
const originalRaf = global.requestAnimationFrame;
const originalActEnvironment = global.IS_REACT_ACT_ENVIRONMENT;

describe('SupportUsSheet', () => {
    let root;
    let onClose;

    const findButtonByLabel = label => mockPressablesByLabel.get(label);

    beforeEach(() => {
        jest.clearAllMocks();
        global.IS_REACT_ACT_ENVIRONMENT = true;
        Platform.OS = 'ios';
        mockSheetHide = jest.fn();
        mockSheetProps = null;
        mockPressablesByLabel = new Map();
        onClose = jest.fn();
        global.requestAnimationFrame = cb => {
            cb();
            return 1;
        };
        root = createRoot();
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        Platform.OS = originalPlatform;
        global.requestAnimationFrame = originalRaf;
        global.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
    });

    it('原生端選擇愛發電時先收起 Sheet，待 onClose 後才開啟連結並上報埋點', async () => {
        await act(async () => {
            root.render(
                <SupportUsSheet
                    onClose={onClose}
                    source="home"
                    visible={true}
                />,
            );
        });

        const afdianButton = findButtonByLabel('愛發電');
        expect(afdianButton).toBeDefined();

        await act(async () => {
            afdianButton.onPress();
        });

        expect(trigger).toHaveBeenCalledTimes(1);
        expect(mockSheetHide).toHaveBeenCalledTimes(1);
        expect(openLink).not.toHaveBeenCalled();
        expect(logToFirebase).not.toHaveBeenCalled();

        await act(async () => {
            mockSheetProps.onClose();
        });

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(logToFirebase).toHaveBeenCalledWith('funcUse', {
            funcName: 'donate_afdian',
            source: 'home',
        });
        expect(openLink).toHaveBeenCalledWith({
            URL: AFD_UMACARK,
            mode: 'fullScreen',
        });
    });

    it('原生端選擇 GitHub 捐贈頁時於 onClose 後開啟 GitHub 連結', async () => {
        await act(async () => {
            root.render(
                <SupportUsSheet
                    onClose={onClose}
                    source="my"
                    visible={true}
                />,
            );
        });

        const githubButton = findButtonByLabel('GitHub 捐贈頁');
        expect(githubButton).toBeDefined();

        await act(async () => {
            githubButton.onPress();
        });
        expect(mockSheetHide).toHaveBeenCalledTimes(1);
        expect(openLink).not.toHaveBeenCalled();

        await act(async () => {
            mockSheetProps.onClose();
        });

        expect(logToFirebase).toHaveBeenCalledWith('funcUse', {
            funcName: 'donate_github',
            source: 'my',
        });
        expect(openLink).toHaveBeenCalledWith({
            URL: GITHUB_DONATE,
            mode: 'fullScreen',
        });
    });

    it('Web 端點擊渠道時同步開啟連結以避開瀏覽器彈窗攔截，並收起 Sheet', async () => {
        Platform.OS = 'web';

        await act(async () => {
            root.render(
                <SupportUsSheet
                    onClose={onClose}
                    source="setting"
                    visible={true}
                />,
            );
        });

        const afdianButton = findButtonByLabel('愛發電');
        await act(async () => {
            afdianButton.onPress();
        });

        expect(openLink).toHaveBeenCalledWith({
            URL: AFD_UMACARK,
            mode: 'fullScreen',
        });
        expect(logToFirebase).toHaveBeenCalledWith('funcUse', {
            funcName: 'donate_afdian',
            source: 'setting',
        });
        expect(mockSheetHide).toHaveBeenCalledTimes(1);
    });

    it('點擊關閉按鈕僅收起 Sheet，不會觸發任何外鏈跳轉', async () => {
        await act(async () => {
            root.render(
                <SupportUsSheet
                    onClose={onClose}
                    source="home"
                    visible={true}
                />,
            );
        });

        const closeButton = findButtonByLabel('關閉');
        await act(async () => {
            closeButton.onPress();
            mockSheetProps.onClose();
        });

        expect(mockSheetHide).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(openLink).not.toHaveBeenCalled();
    });
});
