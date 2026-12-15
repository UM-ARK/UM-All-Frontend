import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { sectionAt } from './wikiSections';

export default function useWikiSections(listRef, article, topInset, bodyHeight) {
    const reducedMotion = useAppReducedMotion();
    const [sections, setSections] = useState([]);
    const [active, setActive] = useState(-1);
    const [visible, setVisible] = useState(false);
    const [previous, setPrevious] = useState(null);
    const offset = useRef(0);
    const registry = useMemo(() => {
        if (!article) {
            return null;
        }
        const headings = new Map();
        let frame = null;
        let version = 0;
        let nextId = 0;
        // 以捲動內容為共同座標，包含標題上方的頁首、引文及圖片。
        const measure = () => {
            if (frame != null) {
                return;
            }
            const current = ++version;
            frame = requestAnimationFrame(() => {
                frame = null;
                const content = listRef.current?.getNativeScrollRef()?.getInnerViewRef();
                if (!content || !headings.size) {
                    return;
                }
                const results = [];
                let pending = headings.size;
                const finish = () => {
                    if (--pending === 0 && current === version) {
                        setSections(results.sort((a, b) => a.y - b.y));
                    }
                };
                headings.forEach((heading, view) => {
                    view.measureLayout(content, (_, y) => {
                        results.push({ ...heading, y });
                        finish();
                    }, finish);
                });
            });
        };
        return {
            measure,
            add(view, heading) {
                headings.set(view, { ...heading, id: String(++nextId) });
                measure();
                return () => {
                    headings.delete(view);
                    measure();
                };
            },
            cancel() {
                version += 1;
                cancelAnimationFrame(frame);
                frame = null;
            },
        };
    }, [article, listRef]);

    useLayoutEffect(() => {
        offset.current = 0;
        setActive(-1);
        setSections([]);
        setPrevious(null);
        setVisible(false);
        return () => registry?.cancel();
    }, [registry]);

    const update = useCallback(y => {
        offset.current = y;
        if (sections.length) {
            setActive(sectionAt(sections, y + topInset + 12));
        }
    }, [sections, topInset]);

    useEffect(() => {
        registry?.measure();
    }, [registry, bodyHeight, topInset]);

    useEffect(() => {
        update(offset.current);
    }, [update]);

    useEffect(() => {
        if (previous == null) {
            return;
        }
        const timer = setTimeout(() => setPrevious(null), 6500);
        return () => clearTimeout(timer);
    }, [previous]);

    const jump = useCallback(y => {
        // 跨頁跳轉直接定位，避免長文快速掃過大量中間章節。
        const viewport = listRef.current?.getWindowSize()?.height || 0;
        listRef.current?.scrollToOffset({
            offset: Math.max(0, y),
            animated: !reducedMotion && Math.abs(y - offset.current) < viewport,
        });
    }, [listRef, reducedMotion]);
    const select = useCallback(id => {
        setVisible(false);
        const target = sections.find(section => section.id === id);
        if (target) {
            setPrevious(offset.current);
            jump(target.y - topInset - 6);
        }
    }, [jump, sections, topInset]);
    const focus = useCallback(id => {
        setVisible(false);
        const target = sections.find(section => section.id === id);
        if (target) {
            jump(target.y - topInset - 6);
        }
    }, [jump, sections, topInset]);
    const goBack = () => {
        jump(previous);
        setPrevious(null);
    };
    const open = useCallback(() => setVisible(true), []);
    return { registry, sections, active, update, open, visible, setVisible, select, focus, previous, goBack };
}
