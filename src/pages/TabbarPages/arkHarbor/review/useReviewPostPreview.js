import {useCallback, useEffect, useMemo, useState} from 'react';

import {fetchHarborUploadUrls} from '../../../../utils/harbor/harborApi';
import {renderHarborMarkdownPreviewHtml} from '../composer/harborProEditorUtils';
import {extractPostImages} from '../topicDetail/harborTopicModels';

const getUploadUrls = raw => {
    const urls = new Set();
    const pattern = /!\[[^\]\n]*\]\((upload:\/\/[^\s)]+)/g;
    let match;
    while ((match = pattern.exec(raw)) !== null) {
        urls.add(match[1]);
    }
    return [...urls];
};

export function useReviewPostPreview(reviewable) {
    const html = reviewable?.target?.cooked || reviewable?.cooked || reviewable?.payload?.cooked;
    const cooked = typeof html === 'string' ? html.trim() : '';
    const raw = reviewable?.target?.raw || reviewable?.raw || reviewable?.payload?.raw;
    // 只有未經 Harbor 排版、含 Markdown 圖片的正文需要本機預覽。
    const markdown = !cooked && typeof raw === 'string' && /!\[[^\]\n]*\]\(/.test(raw)
        ? raw
        : '';
    const [attempt, setAttempt] = useState(0);
    const [lookup, setLookup] = useState(null);
    const [failedRequest, setFailedRequest] = useState(null);
    const request = useMemo(() => ({
        attempt,
        reviewable,
        shortUrls: getUploadUrls(markdown),
    }), [attempt, markdown, reviewable]);

    useEffect(() => {
        if (!request.shortUrls.length) {
            return;
        }
        const controller = new AbortController();
        const finish = uploads => {
            if (!controller.signal.aborted) {
                const urls = Object.fromEntries(uploads.map(item => [item.shortUrl, item.url]));
                setLookup({request, urls});
            }
        };
        fetchHarborUploadUrls(request.shortUrls, {signal: controller.signal})
            .then(finish, () => finish([]));
        return () => controller.abort();
    }, [request]);

    const urls = lookup?.request === request ? lookup.urls : null;
    const loading = request.shortUrls.length > 0 && !urls;
    const preview = useMemo(() => {
        if (loading || !markdown) {
            return cooked;
        }
        return renderHarborMarkdownPreviewHtml(markdown, urls);
    }, [cooked, loading, markdown, urls]);
    const imageUrls = useMemo(() => extractPostImages(preview), [preview]);
    const onImageError = useCallback(() => setFailedRequest(request), [request]);
    const retry = useCallback(() => setAttempt(current => current + 1), []);

    return {
        cooked: preview,
        imageUrls,
        loading,
        failed: failedRequest === request || (!loading && request.shortUrls.some(url => !urls?.[url])),
        onImageError,
        retry,
        attempt,
    };
}
