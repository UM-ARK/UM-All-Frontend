import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export const LighthouseBeaconIcon = ({ size = 10, color, coreColor = color }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
            d="M12 1.5 L14.2 9.8 L22.5 12 L14.2 14.2 L12 22.5 L9.8 14.2 L1.5 12 L9.8 9.8 Z"
            fill={color}
        />
        <Circle cx={12} cy={12} r={3.4} fill={coreColor} />
    </Svg>
);
