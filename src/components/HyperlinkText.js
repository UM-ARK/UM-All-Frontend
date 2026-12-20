import React from 'react';
import { Linking } from 'react-native';

import { openLink } from '../utils/browser';
import { useOpenAppLink } from '../navigation/useOpenAppLink';
import { logToFirebase } from '../utils/firebaseAnalytics';

import Hyperlink from 'react-native-hyperlink';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import { scale } from 'react-native-size-matters';

const HyperlinkText = ({ children, linkStyle, style, navigation, beforeJump }) => {
    const openAppLink = useOpenAppLink(navigation);

    const handleHyperLink = url => {
        if (beforeJump) {
            beforeJump();
        }
        if (openAppLink(url)) {
            return;
        }
        if (url.startsWith('mailto:')) {
            Linking.openURL(url);
        } else if (/^https?:\/\//i.test(url)) {
            logToFirebase('funcUse', { funcName: 'hyperlink_text' });
            openLink(url);
        }
    };

    const copyToClipboard = (url, text) => {
        Clipboard.setStringAsync(text);
        Toast.show({
            type: 'arkToast',
            text1: '已複製Link到粘貼板！',
            topOffset: scale(100),
            onPress: () => Toast.hide(),
        });
    };

    return (
        <>
            <Hyperlink
                linkStyle={linkStyle}
                linkDefault={false}
                onPress={(url, text) => handleHyperLink(url, text)}
                onLongPress={(url, text) => copyToClipboard(url, text)}
            >
                {/* <Text style={style}>{children}</Text> */}
                {children}
            </Hyperlink>
        </>
    );
};

export default HyperlinkText;
