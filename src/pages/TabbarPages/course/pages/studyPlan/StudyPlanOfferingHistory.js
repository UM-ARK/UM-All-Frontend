import React, { useRef } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { scale } from 'react-native-size-matters';

import ControlledActionSheet, { ScrollView } from '../../../../../components/ControlledActionSheet';
import { useTheme } from '../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../contexts/ReducedMotionContext';
import CourseOfferingHistory from '../../components/CourseOfferingHistory';
import { openAliasReviews } from '../../utils/courseInfoMenu';

export default function StudyPlanOfferingHistory({ history, onClose, ...props }) {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const sheet = useRef(null);
    const pending = useRef(null);
    const { height } = useWindowDimensions();
    const afterClose = action => {
        if (pending.current) return;
        pending.current = action;
        sheet.current?.hide();
    };

    return (
        <ControlledActionSheet
            ref={sheet}
            visible={Boolean(history)}
            animated={!reducedMotion}
            gestureEnabled
            containerStyle={{ borderTopLeftRadius: scale(18), borderTopRightRadius: scale(18), backgroundColor: theme.bg_color }}
            indicatorStyle={{ backgroundColor: theme.black.third }}
            onClose={() => {
                const action = pending.current;
                pending.current = null;
                onClose(action?.period ?? null);
                if (action?.alias) openAliasReviews(action.alias);
            }}>
            {history && (
                <View style={{ height: Math.min(height * 0.82, scale(175) + ((props.period?.year ?? 2018) - 2018 + 1) * 44) }}>
                    <CourseOfferingHistory
                        {...props}
                        history={history}
                        renderScrollComponent={ScrollView}
                        onSelect={period => afterClose({ period })}
                        onOpenAlias={alias => afterClose({ alias })}
                    />
                </View>
            )}
        </ControlledActionSheet>
    );
}
