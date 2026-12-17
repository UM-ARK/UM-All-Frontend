import { scale, verticalScale } from 'react-native-size-matters';

import { uiStyle } from '../../../../components/ThemeContext';

export default function courseImportStyles({ black, white, themeColor, themeColorUltraLight, tonal }) {
    return {
        guideTitle: {
            ...uiStyle.defaultText,
            color: black.main,
            fontWeight: 'bold',
            fontSize: scale(22),
            textAlign: 'center',
            marginBottom: scale(16),
        },
        methodCard: {
            backgroundColor: white,
            borderRadius: scale(12),
            padding: scale(16),
            marginBottom: scale(12),
            borderWidth: 1,
            borderColor: themeColorUltraLight,
        },
        stepBadge: {
            backgroundColor: tonal.primary15,
            borderRadius: scale(8),
            paddingHorizontal: scale(10),
            paddingVertical: scale(4),
        },
        stepBadgeText: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontWeight: 'bold',
            fontSize: scale(14),
        },
        cardDescription: {
            ...uiStyle.defaultText,
            color: black.second,
            fontSize: scale(15),
            marginLeft: scale(10),
            flex: 1,
        },
        stepButton: {
            backgroundColor: tonal.primary30,
            borderRadius: scale(10),
            paddingVertical: scale(10),
            paddingHorizontal: scale(16),
            marginBottom: scale(4),
        },
        stepButtonText: {
            ...uiStyle.defaultText,
            color: themeColor,
            fontWeight: 'bold',
            fontSize: scale(15),
        },
        guideDivider: {
            height: 1,
            backgroundColor: themeColorUltraLight,
            marginVertical: scale(12),
        },
        inputLabel: {
            ...uiStyle.defaultText,
            color: black.second,
            fontWeight: '600',
            fontSize: scale(14),
            marginBottom: scale(8),
        },
        guideTextInput: {
            ...uiStyle.defaultText,
            backgroundColor: tonal.primary08,
            borderWidth: 1,
            borderColor: themeColorUltraLight,
            padding: scale(12),
            borderRadius: scale(10),
            width: '100%',
            height: verticalScale(150),
            color: themeColor,
            fontSize: scale(12),
        },
        inputHint: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: scale(11),
            textAlign: 'center',
            marginTop: scale(6),
            marginBottom: scale(10),
        },
        importButton: {
            borderRadius: scale(10),
            paddingVertical: scale(12),
            paddingHorizontal: scale(20),
            alignItems: 'center',
        },
        importButtonText: {
            ...uiStyle.defaultText,
            fontWeight: 'bold',
            fontSize: scale(16),
        },
    };
}
