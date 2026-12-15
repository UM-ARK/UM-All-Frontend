import React, {
    createContext,
    useCallback,
    useContext,
    useMemo,
    useRef,
    useState,
} from 'react';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';

const LocalCourseInspectorActionsContext = createContext({
    open: null,
    close: null,
    focus: null,
    closeTop: null,
});

const LocalCourseInspectorStateContext = createContext([]);

export function normalizeLocalCourseParams(params) {
    if (typeof params === 'string') {
        return {courseCode: String(params).trim().toUpperCase()};
    }
    const courseCode = String(params?.courseCode || '').trim().toUpperCase();
    return {
        ...params,
        courseCode,
    };
}

function nextZ(windows) {
    return windows.reduce((max, window) => Math.max(max, window.z), 0) + 1;
}

export function upsertInspectorWindow(windows, params) {
    const normalized = normalizeLocalCourseParams(params);
    if (!normalized.courseCode) {
        return windows;
    }
    const existingIndex = windows.findIndex(
        window => window.courseCode === normalized.courseCode,
    );
    const z = nextZ(windows);
    if (existingIndex >= 0) {
        return windows.map((window, index) =>
            index === existingIndex
                ? {...window, params: normalized, z}
                : window,
        );
    }
    return [
        ...windows,
        {
            courseCode: normalized.courseCode,
            params: normalized,
            z,
            cascadeIndex: windows.length,
        },
    ];
}

export function removeInspectorWindow(windows, courseCode) {
    return windows.filter(window => window.courseCode !== courseCode);
}

export function focusInspectorWindow(windows, courseCode) {
    const target = windows.find(window => window.courseCode === courseCode);
    if (!target || windows.every(window => window.z <= target.z)) {
        return windows;
    }
    const z = nextZ(windows);
    return windows.map(window =>
        window.courseCode === courseCode ? {...window, z} : window,
    );
}

export function LocalCourseInspectorProvider({children}) {
    const [windows, setWindows] = useState([]);
    const windowsRef = useRef(windows);
    windowsRef.current = windows;
    const open = useCallback(nextParams => {
        const normalized = normalizeLocalCourseParams(nextParams);
        if (!normalized.courseCode) {
            return;
        }
        const nextWindows = upsertInspectorWindow(windowsRef.current, normalized);
        windowsRef.current = nextWindows;
        const count = nextWindows.length;
        logToFirebase('local_course_inspector', {
            action: 'open',
            window_count_bucket: count >= 3 ? '3+' : String(count),
        });
        setWindows(nextWindows);
    }, []);
    const close = useCallback(courseCode => {
        const current = windowsRef.current;
        if (!current.some(window => window.courseCode === courseCode)) {
            return;
        }
        const nextWindows = removeInspectorWindow(current, courseCode);
        windowsRef.current = nextWindows;
        setWindows(nextWindows);
    }, []);
    const focus = useCallback(courseCode => {
        const nextWindows = focusInspectorWindow(windowsRef.current, courseCode);
        windowsRef.current = nextWindows;
        setWindows(nextWindows);
    }, []);
    const closeTop = useCallback(() => {
        const current = windowsRef.current;
        if (current.length === 0) {
            return;
        }
        const top = current.reduce((highest, window) =>
            window.z >= highest.z ? window : highest,
        );
        const nextWindows = removeInspectorWindow(current, top.courseCode);
        windowsRef.current = nextWindows;
        setWindows(nextWindows);
    }, []);
    const actions = useMemo(
        () => ({open, close, focus, closeTop}),
        [open, close, focus, closeTop],
    );

    return (
        <LocalCourseInspectorActionsContext.Provider value={actions}>
            <LocalCourseInspectorStateContext.Provider value={windows}>
                {children}
            </LocalCourseInspectorStateContext.Provider>
        </LocalCourseInspectorActionsContext.Provider>
    );
}

export function useLocalCourseInspector() {
    return useContext(LocalCourseInspectorActionsContext);
}

export function useLocalCourseInspectorWindows() {
    return useContext(LocalCourseInspectorStateContext);
}
