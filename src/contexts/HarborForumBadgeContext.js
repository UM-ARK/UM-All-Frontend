import { createContext } from 'react';

// 只有論壇首頁可確認「最新」列表，分類、搜尋和熱門分頁不會清除角標。
export const HarborForumBadgeContext = createContext(null);
