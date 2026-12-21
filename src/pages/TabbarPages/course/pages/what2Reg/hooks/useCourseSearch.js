import { useDeferredValue, useMemo, useState } from 'react';
import { hasChinese } from '../../../../../../utils/text';
import { buildSearchResults, createCourseSearchIndex } from '../utils/search';

/**
 * 管理搜尋輸入與候選結果
 * - 中文：輸入長度 > 0 即開始搜尋
 * - 非中文：輸入長度 > 2 才開始搜尋
 */
const useCourseSearch = ({
    offerCourseList,
    sectionsByCourseCode,
    activeCourseList,
}) => {
    const [inputText, setInputText] = useState('');

    const inputOK = inputText.length > 0;

    const canSearch = inputText.length > 2 || hasChinese(inputText);
    const deferred = useDeferredValue(canSearch ? inputText : '');
    // 清空或退回搜尋門檻以下時立即還原篩選列表。
    const query = canSearch ? deferred : '';
    // 首次搜尋才整理目錄，清空再搜尋時沿用同一份索引。
    const search = useMemo(() => {
        let index;
        return text => {
            index ??= createCourseSearchIndex(offerCourseList, sectionsByCourseCode, activeCourseList);
            return buildSearchResults(text, index);
        };
    }, [offerCourseList, sectionsByCourseCode, activeCourseList]);
    const searchFilterCourse = useMemo(() => query ? search(query) : null, [query, search]);

    const clearInput = () => {
        setInputText('');
    };

    return {
        inputText,
        inputOK,
        canSearch,
        setInputText,
        clearInput,
        searchFilterCourse,
    };
};

export default useCourseSearch;
