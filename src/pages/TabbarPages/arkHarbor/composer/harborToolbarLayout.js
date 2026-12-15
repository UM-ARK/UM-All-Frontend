const roundHalf = value => Math.round(value * 2) / 2;

// 計算工具列在有限寬度下的半露排版：
// 寬度足夠時全部置中／靠左展示；寬度不足時微調間距與按鈕寬度，
// 讓壓在右緣的圖示恰好露出一半，提示後面還可以橫滑。
const computeHalfPeekToolbarLayout = ({
    viewportWidth,
    itemCount,
    baseItemWidth = 36,
    minGap = 2,
    maxGap = 14,
    paddingLeft = 0,
}) => {
    if (!(viewportWidth > 0) || !(itemCount > 0)) {
        return { itemWidth: baseItemWidth, gap: minGap, hasOverflow: false };
    }
    const totalMin =
        paddingLeft +
        itemCount * baseItemWidth +
        Math.max(0, itemCount - 1) * minGap;
    if (totalMin <= viewportWidth) {
        return { itemWidth: baseItemWidth, gap: minGap, hasOverflow: false };
    }
    const usable = viewportWidth - paddingLeft;
    const gapSteps = Math.max(0, Math.round((maxGap - minGap) * 2));
    const widthSteps = Math.round(((baseItemWidth + 4) - (baseItemWidth - 2)) * 2);
    let best = null;
    for (let i = 0; i <= gapSteps; i += 1) {
        const gap = roundHalf(minGap + i * 0.5);
        for (let j = 0; j <= widthSteps; j += 1) {
            const itemWidth = roundHalf(baseItemWidth - 2 + j * 0.5);
            if (!(itemWidth > 0)) {
                continue;
            }
            const pitch = itemWidth + gap;
            if (!(pitch > 0)) {
                continue;
            }
            const peekingIndex = Math.floor(usable / pitch);
            if (peekingIndex < 2 || peekingIndex >= itemCount) {
                continue;
            }
            const visiblePx = usable - peekingIndex * pitch;
            if (!(visiblePx > 0) || !(visiblePx < itemWidth)) {
                continue;
            }
            const visibleFraction = visiblePx / itemWidth;
            const distance = Math.abs(visibleFraction - 0.5);
            if (!best || distance < best.distance) {
                best = { itemWidth, gap, visibleFraction, distance };
            }
        }
    }
    if (!best) {
        const pitch = baseItemWidth + minGap;
        const peekingIndex = Math.floor(usable / pitch);
        const visiblePx = usable - peekingIndex * pitch;
        return {
            itemWidth: baseItemWidth,
            gap: minGap,
            hasOverflow: true,
            visibleFraction: visiblePx / baseItemWidth,
        };
    }
    return {
        itemWidth: best.itemWidth,
        gap: best.gap,
        hasOverflow: true,
        visibleFraction: best.visibleFraction,
    };
};

// 長按浮窗以按鈕中心為錨點置中，並完整收進容器左右內縮邊界。
const clampTooltipLeft = ({
    anchorCenterX,
    tooltipWidth,
    containerWidth,
    margin = 8,
}) => {
    const left = anchorCenterX - tooltipWidth / 2;
    const maxLeft = Math.max(margin, containerWidth - tooltipWidth - margin);
    return Math.min(Math.max(left, margin), maxLeft);
};

module.exports = {
    computeHalfPeekToolbarLayout,
    clampTooltipLeft,
};
