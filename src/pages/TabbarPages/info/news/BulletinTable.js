import React, { createContext, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { TNodeRenderer, useContentWidth } from '@native-html/render';
import { scale } from 'react-native-size-matters';

import { useTheme } from '../../../../components/ThemeContext';

export const CellWidth = createContext(null);

function containsImage(node) {
    return node.tagName === 'img' || node.children?.some(containsImage);
}

function tableRows(node) {
    if (node.tagName === 'tr') {
        return [node.children.filter(child => child.tagName === 'td' || child.tagName === 'th')];
    }
    return (node.children || []).flatMap(tableRows);
}

const span = value => Math.min(32, Math.max(1, Number.parseInt(value, 10) || 1));

// 跨行儲存格在後續行留位，維持時間與欄名的對應。
function layoutRows(rows) {
    const occupied = [];
    let columns = 1;
    const layout = rows.map((row, index) => {
        let column = 0;
        const cells = row.map(node => {
            while (occupied[column] > index) {column++;}
            const start = column;
            const width = span(node.attributes.colspan);
            for (let i = 0; i < width; i++) {
                occupied[column++] = index + span(node.attributes.rowspan);
            }
            return { node, start, width };
        });
        columns = Math.max(columns, column);
        return cells;
    });
    return { columns, layout };
}

export default function BulletinTable({ tnode }) {
    const { theme } = useTheme();
    const available = useContentWidth();
    const { columns, layout } = useMemo(() => layoutRows(tableRows(tnode)), [tnode]);
    const gallery = columns <= 2 && containsImage(tnode);
    const gutter = gallery ? scale(12) : 0;
    const width = gallery ? available : Math.max(available, columns * scale(108));
    const unit = (width + gutter) / columns;
    const padding = gallery ? 0 : scale(8);
    const content = (
        <View style={{ width }}>
            {layout.map((row, index) => {
                const photos = gallery && row.some(cell => containsImage(cell.node));
                return (
                    <View key={index} style={{
                        flexDirection: 'row',
                        alignItems: photos ? 'center' : 'stretch',
                        backgroundColor: gallery || index % 2 ? undefined : theme.tonal.primary15,
                        marginBottom: gallery && !photos ? scale(12) : 0,
                    }}>
                        {row.map(({ node, start, width: units }, i) => {
                            const prev = row[i - 1];
                            const gap = start - (prev ? prev.start + prev.width : 0);
                            const cellWidth = units * unit - gutter;
                            return (
                                <View key={start} style={{
                                    width: cellWidth, marginLeft: gap * unit + (i ? gutter : 0),
                                    padding, overflow: 'hidden',
                                    borderWidth: gallery ? 0 : StyleSheet.hairlineWidth,
                                    borderColor: theme.tonal.primary30,
                                }}>
                                    <CellWidth.Provider value={{ width: cellWidth - padding * 2, photos, gallery }}>
                                        <TNodeRenderer tnode={node} />
                                    </CellWidth.Provider>
                                </View>
                            );
                        })}
                    </View>
                );
            })}
        </View>
    );
    return width > available ? (
        <ScrollView horizontal nestedScrollEnabled style={{ marginVertical: scale(8) }}>{content}</ScrollView>
    ) : content;
}
