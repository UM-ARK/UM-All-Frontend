import React, { useRef } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { MenuView } from '@react-native-menu/menu';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';

import { useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';

const symbols = {
    reply: 'arrowshape.turn.up.left',
    copyContent: 'doc.on.doc',
    copy: 'link',
    share: 'square.and.arrow.up',
    bookmark: 'bookmark',
    openOriginal: 'globe',
    notifications: 'bell',
    edit: 'pencil',
    flag: 'flag',
    delete: 'trash',
};

// 沿用帖子權限和操作狀態，只調整原生選單的分組及次序。
const menuGroups = actions => {
    const visible = actions.filter(action => !action.attributes?.hidden);
    const quick = ['reply', 'copyContent', 'copy', 'share', 'bookmark'];
    return [
        quick.map(id => visible.find(action => action.id === id)).filter(Boolean),
        visible.filter(action => !quick.includes(action.id) && !action.attributes?.destructive),
        visible.filter(action => action.attributes?.destructive).reverse(),
    ].filter(group => group.length);
};

export const postHeaderMenuItems = (actions, onAction) => menuGroups(actions).map(group => ({
    type: 'submenu',
    label: '',
    inline: true,
    items: group.map(({ id, title, attributes }) => ({
        type: 'action',
        label: title,
        icon: { type: 'sfSymbol', name: symbols[id] },
        disabled: Boolean(attributes?.disabled),
        destructive: Boolean(attributes?.destructive),
        onPress: () => onAction(id),
    })),
}));

const menuViewActions = actions => {
    const groups = menuGroups(actions);
    // Android 的 subactions 會再開一層選單，直接列出所有操作。
    if (Platform.OS === 'android') {
        return groups.flat();
    }
    return groups.map(group => ({
        id: 'group-' + group[0].id,
        title: '',
        displayInline: true,
        subactions: group.map(action => ({ ...action, image: symbols[action.id] })),
    }));
};

export const HarborPostMenuButton = ({ actions, onAction, style, size = 22 }) => {
    const { t } = useTranslation('harbor');
    const { theme } = useTheme();
    return (
        <MenuView
            actions={menuViewActions(actions)}
            onPressAction={({ nativeEvent }) => onAction(nativeEvent.event)}
            shouldOpenOnLongPress={false}
            preferredMenuElementOrder="fixed"
            themeVariant={theme.isLight ? 'light' : 'dark'}
            isAnchoredToRight
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <View accessible accessibilityRole="button" accessibilityLabel={t('更多')} style={style}>
                <PhosphorFeatureIcon name="dots-three" size={scale(size)} color={theme.black.main} weight="bold" />
            </View>
        </MenuView>
    );
};

export const HarborReplyMenu = ({ actions, onAction, children }) => {
    const { theme } = useTheme();
    const menuRef = useRef(null);
    const items = menuViewActions(actions);
    const select = ({ nativeEvent }) => onAction(nativeEvent.event);
    if (Platform.OS === 'android') {
        // Android MenuView 會攔截子項的觸控，獨立放置錨點，保留正文圖片和連結的點按。
        return (
            <Pressable
                accessible={false}
                onLongPress={() => {
                    trigger('longPress');
                    menuRef.current?.show();
                }}>
                {children}
                <MenuView
                    ref={menuRef}
                    actions={items}
                    onPressAction={select}
                    shouldOpenOnLongPress
                    style={styles.anchor}
                />
            </Pressable>
        );
    }
    return (
        <MenuView
            actions={items}
            onPressAction={select}
            shouldOpenOnLongPress
            preferredMenuElementOrder="fixed"
            themeVariant={theme.isLight ? 'light' : 'dark'}>
            {children}
        </MenuView>
    );
};

const styles = StyleSheet.create({
    anchor: { position: 'absolute', left: 0, bottom: 0, width: 1, height: 1 },
});
