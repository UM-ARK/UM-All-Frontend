import moment from 'moment-timezone';

// 包括澳門今天及之前 89 個日曆日，避免按裝置所在時區提早換日。
export function recentBulletins(items, today = moment().utcOffset(8).format('YYYY-MM-DD')) {
    const earliest = moment.utc(today, 'YYYY-MM-DD').subtract(89, 'days').format('YYYY-MM-DD');
    const recent = items.filter(item => {
        const date = item?.date;
        return typeof date === 'string' && date >= earliest && date <= today
            && date.length === 10 && Number.isFinite(Date.parse(date))
            && new Date(date).toISOString().slice(0, 10) === date;
    });
    return recent.length === items.length ? items : recent;
}
