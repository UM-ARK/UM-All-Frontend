import {isHarborSystemUsername} from '../harborUsers';

describe('isHarborSystemUsername', () => {
    it('辨識 Discourse 系統帳號', () => {
        expect(isHarborSystemUsername('system')).toBe(true);
        expect(isHarborSystemUsername('System')).toBe(true);
        expect(isHarborSystemUsername('  system  ')).toBe(true);
    });

    it('一般使用者與空值不算系統帳號', () => {
        expect(isHarborSystemUsername('u_2380')).toBe(false);
        expect(isHarborSystemUsername('systembot')).toBe(false);
        expect(isHarborSystemUsername('')).toBe(false);
        expect(isHarborSystemUsername(null)).toBe(false);
        expect(isHarborSystemUsername(undefined)).toBe(false);
    });
});
