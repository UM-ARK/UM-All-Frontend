import adddropCatalogData from './adddropCatalog';
import postgraduateCatalogData from './adddropCatalogPG';
import preenrollCatalogData from './preenrollCatalog';

export const preenrollCatalog = preenrollCatalogData;
export const adddropCatalog = adddropCatalogData;
export const postgraduateCatalog = postgraduateCatalogData;
// 培養計劃首次查詢才載入，避免在 App 啟動時解析歷史資料。
export const getBundledCourseOfferings = () => require('./courseOfferings.json');
export const getBundledUndergraduateCredits = () => require('./undergraduateCredits.json');
