// Android 和 Web 沿用一般容器，不載入 StoreKit、監聽前景或保存使用紀錄。
export { View as StoreReviewRoot } from 'react-native';

export function startStoreReview() {}
export function setReviewOverlay() {}
export function noteReviewReading() {}
export function maybeRequestReview() {}
