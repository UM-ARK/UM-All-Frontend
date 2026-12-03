import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import { useProgrammeLevel } from '../../../../contexts/ProgrammeLevelContext';
import {
    getCourseCatalogUpdateVersion,
    subscribeCourseCatalogUpdate,
} from '../../../../utils/checkCoursesKits';
import {
    attachTimetableStatus,
    extractCourseMentionCandidates,
    getCachedCourseMentionIndex,
    loadCourseMentionIndex,
    resolveCourseMentions,
} from '../../../../utils/harbor/harborCourseMentions';

const EMPTY_COURSES = [];

/**
 * 解析 1 樓提及的澳大課程並附帶「已在課表」狀態。
 * - 非課程帖子於正則預篩即短路，零儲存 I/O
 * - 命中課號時優先同步使用記憶體快取索引，無縫渲染
 * - 從 LocalCourse 返回時於 focus 輕量刷新課表選中標記
 */
const useHarborCourseMentions = ({ topic, firstPost }) => {
    const { programmeLevel } = useProgrammeLevel();
    const topicTitle = topic?.title || '';
    const firstPostCooked = firstPost?.cooked || '';
    const topicTagsKey = useMemo(() => {
        if (!Array.isArray(topic?.tags) || topic.tags.length === 0) {
            return '';
        }
        return topic.tags
            .map(tag => (typeof tag === 'string' ? tag : tag?.name || tag?.slug || ''))
            .filter(Boolean)
            .join('\u0000');
    }, [topic?.tags]);

    const candidates = useMemo(
        () =>
            extractCourseMentionCandidates({
                title: topicTitle,
                cooked: firstPostCooked,
                tags: topicTagsKey ? topicTagsKey.split('\u0000') : [],
            }),
        [firstPostCooked, topicTagsKey, topicTitle],
    );

    const hasCandidates = candidates.length > 0;
    const [focusVersion, setFocusVersion] = useState(0);
    const [catalogVersion, setCatalogVersion] = useState(() =>
        getCourseCatalogUpdateVersion(),
    );
    const hasFocusedOnceRef = useRef(false);

    useEffect(() => {
        if (!hasCandidates) {
            return undefined;
        }
        setCatalogVersion(getCourseCatalogUpdateVersion());
        return subscribeCourseCatalogUpdate(nextVersion => {
            setCatalogVersion(nextVersion);
        });
    }, [hasCandidates]);

    useFocusEffect(
        useCallback(() => {
            if (!hasFocusedOnceRef.current) {
                hasFocusedOnceRef.current = true;
                return;
            }
            if (hasCandidates) {
                setFocusVersion(current => current + 1);
            }
        }, [hasCandidates]),
    );

    // 若索引已在記憶體暖機，先同步得出基礎課程卡，避免重新進入帖子時畫面跳動
    const syncResolvedCourses = useMemo(() => {
        if (!hasCandidates || catalogVersion !== getCourseCatalogUpdateVersion()) {
            return EMPTY_COURSES;
        }
        const warmIndex = getCachedCourseMentionIndex();
        if (!warmIndex) {
            return EMPTY_COURSES;
        }
        return resolveCourseMentions(candidates, warmIndex, {
            preferredProgrammeLevel: programmeLevel,
        });
    }, [candidates, catalogVersion, hasCandidates, programmeLevel]);

    const [resolvedState, setResolvedState] = useState({
        key: '',
        courses: EMPTY_COURSES,
    });

    const requestKey = useMemo(() => {
        if (!hasCandidates) {
            return '';
        }
        const candidateSig = candidates
            .map(item => `${item.courseCode}:${item.section || ''}`)
            .join(',');
        return `${programmeLevel}|${catalogVersion}|${candidateSig}`;
    }, [candidates, catalogVersion, hasCandidates, programmeLevel]);

    useEffect(() => {
        if (!hasCandidates) {
            return undefined;
        }

        let cancelled = false;

        const resolveAll = async () => {
            try {
                const indexMap = await loadCourseMentionIndex();
                if (cancelled) {
                    return;
                }
                const matched = resolveCourseMentions(candidates, indexMap, {
                    preferredProgrammeLevel: programmeLevel,
                });
                if (matched.length === 0) {
                    setResolvedState({
                        key: requestKey,
                        courses: EMPTY_COURSES,
                    });
                    return;
                }
                const enriched = await attachTimetableStatus(matched);
                if (cancelled) {
                    return;
                }
                setResolvedState({
                    key: requestKey,
                    courses: enriched,
                });
            } catch {
                // 課程聯動為增強體驗，失敗時靜默降級不影響閱帖
            }
        };

        resolveAll();

        return () => {
            cancelled = true;
        };
    }, [candidates, focusVersion, hasCandidates, programmeLevel, requestKey]);

    if (!hasCandidates) {
        return EMPTY_COURSES;
    }
    if (resolvedState.key === requestKey) {
        return resolvedState.courses;
    }
    return syncResolvedCourses;
};

export default useHarborCourseMentions;
