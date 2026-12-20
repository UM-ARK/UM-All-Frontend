import React from 'react';
import { G, Path, Pattern } from 'react-native-svg';

import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';

// 圖示、中心座標、大小、角度。大小圖案共用同一塊底紋，主題切換時只換墨色。
const motifs = [
    ['ark', 27, 26, 36, -14],
    ['sparkles', 60, 14, 14, 19],
    ['basketball', 92, 24, 30, 28],
    ['ticket', 133, 19, 23, -31],
    ['map', 176, 31, 39, 15],
    ['clock', 213, 16, 17, -10],
    ['graduation-cap', 254, 24, 42, -17],
    ['anchor', 302, 19, 25, 26],
    ['sparkles', 329, 34, 15, -8],
    ['burger', 359, 23, 32, -18],
    ['search', 13, 62, 18, 14],
    ['book-open', 56, 59, 38, 17],
    ['badge-verified', 101, 58, 17, -16],
    ['bus', 131, 65, 35, -21],
    ['sparkles', 177, 67, 13, 25],
    ['megaphone', 212, 57, 31, -12],
    ['utensils', 252, 66, 21, 29],
    ['compass', 294, 64, 38, -9],
    ['wallet', 343, 65, 27, 22],
    ['sparkles', 373, 53, 12, -12],
    ['globe', 31, 102, 32, 12],
    ['alarm-clock', 75, 104, 24, -22],
    ['dumbbell', 110, 95, 20, 27],
    ['sparkles', 147, 102, 15, 4],
    ['ark', 182, 105, 37, 13],
    ['messages-square', 229, 101, 33, -14],
    ['trophy', 270, 99, 21, 25],
    ['calendar-check', 317, 107, 32, 17],
    ['award', 366, 102, 22, -18],
    ['sparkles', 13, 137, 13, 17],
    ['luggage', 54, 148, 34, -24],
    ['message-circle', 91, 136, 16, 14],
    ['desktop', 131, 141, 36, 12],
    ['sparkles', 170, 151, 14, -8],
    ['images', 202, 145, 25, -21],
    ['anchor', 250, 151, 37, 16],
    ['search-sparkle', 290, 139, 21, -8],
    ['ark', 349, 149, 40, -18],
    ['package', 21, 181, 27, -15],
    ['sparkles', 62, 185, 17, 27],
    ['graduation-cap', 100, 181, 40, 19],
    ['map', 149, 182, 19, -23],
    ['basketball', 186, 188, 32, -16],
    ['ticket', 224, 181, 17, 30],
    ['sparkles', 268, 186, 12, 6],
    ['printer', 302, 186, 32, -14],
    ['clock', 350, 194, 25, 21],
    ['book-open', 36, 227, 41, -16],
    ['alarm-clock', 78, 216, 19, 24],
    ['sparkles', 115, 220, 14, 13],
    ['compass', 150, 225, 36, 22],
    ['passport', 197, 230, 21, -31],
    ['bus', 244, 223, 32, 17],
    ['burger', 283, 219, 21, -8],
    ['megaphone', 327, 232, 35, -10],
    ['sparkles', 370, 224, 16, 15],
    ['utensils', 17, 266, 18, -25],
    ['ark', 71, 265, 39, 16],
    ['wrench', 107, 256, 20, 14],
    ['calendar', 137, 274, 31, -21],
    ['sparkles', 177, 265, 18, -12],
    ['landmark', 220, 269, 35, 13],
    ['message-circle', 266, 264, 25, -24],
    ['award', 303, 271, 19, 25],
    ['globe', 361, 265, 33, -22],
    ['trophy', 31, 310, 36, 18],
    ['sparkles', 74, 303, 13, -10],
    ['dumbbell', 106, 312, 33, -27],
    ['anchor', 160, 316, 28, 18],
    ['clock', 195, 302, 17, -8],
    ['briefcase', 233, 319, 28, -16],
    ['sparkles', 271, 300, 14, 12],
    ['book-open', 313, 316, 40, 19],
    ['basketball', 360, 311, 19, -24],
    ['map', 15, 353, 22, 22],
    ['messages-square', 61, 351, 35, -18],
    ['sparkles', 111, 351, 14, 8],
    ['clipboard-check', 142, 361, 29, -18],
    ['burger', 194, 350, 38, 12],
    ['search', 239, 361, 20, -15],
    ['ark', 272, 353, 33, -12],
    ['sparkles', 318, 350, 13, 15],
    ['graduation-cap', 352, 358, 40, -17],
    ['sparkles', 20, 399, 16, 22],
    ['compass', 61, 400, 31, 10],
    ['ticket', 102, 385, 25, -27],
    ['clock', 127, 414, 17, 17],
    ['megaphone', 170, 399, 35, -24],
    ['sparkles', 209, 390, 14, -8],
    ['desktop', 239, 409, 29, 11],
    ['calendar', 286, 395, 27, -16],
    ['bus', 326, 406, 32, 16],
    ['utensils', 366, 397, 18, -25],

    // 留白處穿插小圖示，讓相鄰的船帆和校園圖案不會排成直線。
    ['sparkles', 39, 81, 10, 16],
    ['search', 116, 43, 13, 12],
    ['sparkles', 235, 40, 11, -8],
    ['ticket', 320, 84, 13, -28],
    ['sparkles', 54, 114, 13, 15],
    ['clock', 119, 114, 13, 8],
    ['sparkles', 222, 127, 12, -9],
    ['basketball', 306, 155, 14, 29],
    ['sparkles', 42, 201, 12, -14],
    ['badge-verified', 199, 211, 12, 7],
    ['sparkles', 226, 201, 11, 21],
    ['search', 292, 242, 14, 9],
    ['sparkles', 94, 285, 11, 16],
    ['clock', 247, 289, 14, -23],
    ['anchor', 335, 287, 16, 24],
    ['sparkles', 211, 324, 11, -21],
    ['globe', 261, 326, 14, 14],
    ['sparkles', 31, 377, 12, -9],
    ['sparkles', 138, 387, 11, 19],
    ['award', 311, 374, 16, -29],
    ['clock', 39, 421, 13, -20],
    ['sparkles', 92, 416, 15, 24],
    ['anchor', 202, 416, 17, -16],
    ['sparkles', 275, 420, 12, -14],
    ['message-circle', 369, 421, 14, 19],
    ['sparkles', 371, 177, 12, -11],
    ['search', 376, 339, 11, 24],
];

// 沿用 Profile 的雙帆船和小旗，主帆留白，船身與其他服務圖示同色。
const ArkBoat = ({ size, ink }) => (
    <G transform={`scale(${size / 64})`} fill={ink}>
        <Path d="M33 9 3 48h30Z" fillOpacity={0.2} stroke={ink} strokeWidth="3" strokeLinejoin="round" />
        <Path d="M36 16v32h24Z" fillOpacity={0.6} />
        <Path d="M33 9V0L17 5ZM0 51h64L54 62H11Z" />
    </G>
);

// 只旋轉圖示，避免原生 SVG 將旋轉後的圖塊裁出空白。線框字重直接填色，
// 雙色版的 currentColor 在 iOS 的巢狀 SVG 內會變成不透明黑色。
const HarborWallpaperPattern = ({ ink }) => (
    <Pattern
        id="harborIcons"
        width={384}
        height={432}
        viewBox="0 0 384 432"
        patternUnits="userSpaceOnUse">
        {motifs.map(([name, x, y, size, angle]) => (
            <G
                key={`${x}-${y}`}
                transform={`translate(${x} ${y}) rotate(${angle}) translate(${-size / 2} ${-size / 2})`}>
                {name === 'ark'
                    ? <ArkBoat size={size} ink={ink} />
                    : <PhosphorFeatureIcon name={name} size={size} color={ink} weight={size >= 30 ? 'light' : 'regular'} />}
            </G>
        ))}
    </Pattern>
);

export default HarborWallpaperPattern;
