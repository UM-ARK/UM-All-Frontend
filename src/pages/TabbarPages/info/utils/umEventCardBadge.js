import moment from 'moment-timezone';

const MACAU_OFFSET = 8;

/** 取顯示用的日曆日：只認字串開頭的 YYYY-MM-DD，避免後端全天活動推到隔日 00:00 的影響。 */
const readDisplayDay = value => {
    if (typeof value !== 'string') {
        return null;
    }
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
        return null;
    }
    const parsed = moment(match[1], 'YYYY-MM-DD', true).utcOffset(MACAU_OFFSET, true);
    return parsed.isValid() ? parsed : null;
};

const formatStartDay = (startDisplay, nowMoment, t) => {
    if (startDisplay.isSame(nowMoment, 'day')) {
        return t('今天');
    }
    if (startDisplay.isSame(moment(nowMoment).add(1, 'day'), 'day')) {
        return t('明天');
    }
    return startDisplay.format('M/D');
};

/**
 * 推薦流學校活動（um_event）卡片的狀態徽章。
 * 狀態一律用精確時間戳比較；顯示用的起止日優先取 umEvent.common.dateFrom／dateTo 的日期。
 */
export const getUMEventCardBadge = ({ startdatetime, enddatetime, umEvent, now = new Date(), t = key => key } = {}) => {
    const start = moment(startdatetime).utcOffset(MACAU_OFFSET);
    const end = moment(enddatetime).utcOffset(MACAU_OFFSET);
    const nowMoment = moment(now).utcOffset(MACAU_OFFSET);
    const startDisplay = readDisplayDay(umEvent?.common?.dateFrom) || start.clone();
    const endDisplay = readDisplayDay(umEvent?.common?.dateTo) || end.clone();
    const isSingleDay = startDisplay.isSame(endDisplay, 'day');

    if (nowMoment.isAfter(end)) {
        return { state: 'ended', label: t('已結束') };
    }
    if (nowMoment.isSameOrAfter(start) && nowMoment.isSameOrBefore(end)) {
        if (isSingleDay) {
            return { state: 'ongoing', label: t('進行中') };
        }
        return { state: 'ongoing', label: t('進行中 · 至 {{date}}', { date: endDisplay.format('M/D') }) };
    }
    const startText = formatStartDay(startDisplay, nowMoment, t);
    if (isSingleDay) {
        return { state: 'upcoming', label: startText };
    }
    return { state: 'upcoming', label: `${startText}–${endDisplay.format('M/D')}` };
};

export default getUMEventCardBadge;
