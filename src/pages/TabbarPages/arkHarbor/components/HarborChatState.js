import React from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';

import {useHeaderHeight} from '@react-navigation/elements';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {useTheme} from '../../../../components/ThemeContext';
import {TideScrollView} from '../../../../components/TideRefresh';
import {isLiquidGlassSupported} from '../../../../utils/glassEffect';
import HarborBubbleBackground from '../topicDetail/HarborBubbleBackground';
import {HarborFullState} from './HarborListStates';

export default function HarborChatState({
    embedded = false,
    channel = false,
    loading = false,
    icon,
    title,
    description,
    actionLabel,
    onAction,
    busy,
    onRefresh,
    refreshing,
}) {
    const {theme} = useTheme();
    const headerHeight = useHeaderHeight();
    const {bottom} = useSafeAreaInsets();
    const {accent, wallpaper} = theme.harborChat;

    return (
        <View style={[
            styles.page,
            !embedded && {
                backgroundColor: channel ? wallpaper.topLeft : theme.harbor_bg_color,
                paddingTop: channel || isLiquidGlassSupported ? headerHeight : 0,
                paddingBottom: bottom,
            },
        ]}>
            {channel && !embedded ? <HarborBubbleBackground wallpaper={wallpaper} /> : null}
            {loading ? (
                <ActivityIndicator style={styles.page} color={accent} />
            ) : (
                <TideScrollView
                    contentContainerStyle={styles.content}
                    contentInsetAdjustmentBehavior="never"
                    keyboardShouldPersistTaps="handled"
                    onRefresh={onRefresh}
                    refreshing={refreshing}
                    showsVerticalScrollIndicator={false}>
                    <HarborFullState
                        chat
                        bubble={channel}
                        icon={icon}
                        title={title}
                        description={description}
                        actionLabel={actionLabel}
                        onAction={onAction}
                        busy={busy}
                    />
                </TideScrollView>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    page: {flex: 1},
    content: {flexGrow: 1},
});
