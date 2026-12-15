const {
    computeHalfPeekToolbarLayout,
    clampTooltipLeft,
} = require('../harborToolbarLayout');

describe('computeHalfPeekToolbarLayout', () => {
    it('寬度不足時回傳 baseItemWidth／minGap 且標記無溢出', () => {
        expect(
            computeHalfPeekToolbarLayout({ viewportWidth: 0, itemCount: 12 }),
        ).toEqual({ itemWidth: 36, gap: 2, hasOverflow: false });
        expect(
            computeHalfPeekToolbarLayout({ viewportWidth: 320, itemCount: 0 }),
        ).toEqual({ itemWidth: 36, gap: 2, hasOverflow: false });
    });

    it('寬度足夠時全部收納且標記無溢出', () => {
        const result = computeHalfPeekToolbarLayout({
            viewportWidth: 700,
            itemCount: 12,
        });
        expect(result.hasOverflow).toBe(false);
        expect(result.itemWidth).toBe(36);
        expect(result.gap).toBe(2);
    });

    it.each([240, 260, 275, 290, 310, 340, 400])(
        '手機寬度 %s 下右緣圖示半露（visibleFraction 介於 0.35～0.65）',
        viewportWidth => {
            const result = computeHalfPeekToolbarLayout({
                viewportWidth,
                itemCount: 12,
            });
            expect(result.hasOverflow).toBe(true);
            expect(result.visibleFraction).toBeGreaterThanOrEqual(0.35);
            expect(result.visibleFraction).toBeLessThanOrEqual(0.65);
        },
    );

    it('11 個按鈕（不含圖片）同樣維持半露', () => {
        const result = computeHalfPeekToolbarLayout({
            viewportWidth: 300,
            itemCount: 11,
        });
        expect(result.hasOverflow).toBe(true);
        expect(result.visibleFraction).toBeGreaterThanOrEqual(0.35);
        expect(result.visibleFraction).toBeLessThanOrEqual(0.65);
    });

    it('iPad 寬度下不溢出', () => {
        expect(
            computeHalfPeekToolbarLayout({ viewportWidth: 700, itemCount: 12 })
                .hasOverflow,
        ).toBe(false);
        expect(
            computeHalfPeekToolbarLayout({ viewportWidth: 1024, itemCount: 12 })
                .hasOverflow,
        ).toBe(false);
    });
});

describe('clampTooltipLeft', () => {
    it('靠左錨點時貼齊左邊界', () => {
        expect(
            clampTooltipLeft({
                anchorCenterX: 10,
                tooltipWidth: 200,
                containerWidth: 300,
            }),
        ).toBe(8);
    });

    it('置中錨點時保持置中', () => {
        expect(
            clampTooltipLeft({
                anchorCenterX: 150,
                tooltipWidth: 200,
                containerWidth: 300,
            }),
        ).toBe(50);
    });

    it('靠右錨點時貼齊右邊界', () => {
        expect(
            clampTooltipLeft({
                anchorCenterX: 290,
                tooltipWidth: 200,
                containerWidth: 300,
            }),
        ).toBe(92);
    });

    it('浮窗比容器寬時貼齊左邊界', () => {
        expect(
            clampTooltipLeft({
                anchorCenterX: 150,
                tooltipWidth: 400,
                containerWidth: 300,
            }),
        ).toBe(8);
    });
});
