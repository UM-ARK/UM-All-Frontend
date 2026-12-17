import { useMemo } from 'react';

/**
 * 根據課程代碼首字母計算側邊導航資料
 */
const useFirstLetterNav = rows => useMemo(() => {
    const firstLetterList = [];
    const letterTargets = new Map();
    rows.forEach((entries, rowIndex) => {
        entries.forEach(({ item }) => {
            const courseCode = item['Course Code'] || item.New_code;
            const letter = courseCode?.[0];
            if (letter && !letterTargets.has(letter)) {
                firstLetterList.push(letter);
                letterTargets.set(letter, { rowIndex, courseCode });
            }
        });
    });

    return { firstLetterList, letterTargets };
}, [rows]);

export default useFirstLetterNav;
