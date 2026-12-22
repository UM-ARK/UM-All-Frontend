import React from 'react';

import Text from '../../../../components/AppText';

// 兩行各自用盡課卡內寬，避免字母換行後擠走整行數字。
const lineStyle = { alignSelf: 'stretch', textAlign: 'center' };

export default function TimetableCourseCode({ code, singleLine = false, style }) {
    const textStyle = [style, lineStyle];
    const split = !singleLine && code.length > 4;

    return (
        <>
            <Text style={textStyle} numberOfLines={1} adjustsFontSizeToFit>
                {split ? code.substring(0, 4) : code}
            </Text>
            {split ? (
                <Text style={textStyle} numberOfLines={1} adjustsFontSizeToFit>
                    {code.substring(4)}
                </Text>
            ) : null}
        </>
    );
}
