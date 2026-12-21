import React from 'react';
import { StyleSheet, View } from 'react-native';

import { scale } from 'react-native-size-matters';
import Svg, { Path } from 'react-native-svg';

import Text from '../../../../components/AppText';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { bubblePadding } from '../topicDetail/harborBubbleLayout';

const HarborBubbleFrame = ({ own, backgroundColor, showTail = true, style, children }) => (
    <View style={[s.bubble, showTail && (own ? s.ownCorner : s.peerCorner), style, { backgroundColor }]}>
        {showTail ? (
            <Svg
                pointerEvents="none"
                width={scale(13)}
                height={scale(14)}
                viewBox="0 0 13 14"
                style={[s.tail, own ? s.ownTail : s.peerTail]}>
                <Path fill={backgroundColor} d="M5 0 C5 7 5 10 0 14 Q8 14 13 9 L13 0 Z" />
            </Svg>
        ) : null}
        {children}
    </View>
);

export const HarborBubbleLabel = ({ children, backgroundColor }) => {
    const { theme } = useTheme();
    return (
        <View style={[s.label, { backgroundColor: backgroundColor ?? (theme.isLight ? theme.accentForeground + '80' : theme.trueBlack + '99') }]}>
            <Text style={[s.labelText, { color: theme.trueWhite }]}>{children}</Text>
        </View>
    );
};

const s = StyleSheet.create({
    bubble: {
        paddingHorizontal: bubblePadding,
        paddingVertical: scale(5),
        borderRadius: scale(13),
    },
    peerCorner: { borderBottomLeftRadius: scale(8) },
    ownCorner: { borderBottomRightRadius: scale(8) },
    tail: { position: 'absolute', bottom: 0 },
    peerTail: { left: -scale(5) },
    ownTail: { right: -scale(5), transform: [{ scaleX: -1 }] },
    label: {
        alignSelf: 'center',
        marginVertical: scale(4),
        paddingHorizontal: scale(10),
        paddingVertical: scale(3),
        borderRadius: scale(12),
    },
    labelText: { ...uiStyle.defaultText, fontSize: scale(10), fontWeight: '500' },
});

export default HarborBubbleFrame;
