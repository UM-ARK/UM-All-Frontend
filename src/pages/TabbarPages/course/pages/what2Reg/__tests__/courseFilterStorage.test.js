import { dirname } from 'node:path';
import React, { act } from 'react';
import { getLocalStorage, setLocalStorage } from '../../../../../../utils/storageKits';
import useCourseFilterStorage from '../hooks/useCourseFilterStorage';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));
jest.mock('../../../../../../utils/storageKits', () => ({
    getLocalStorage: jest.fn(), setLocalStorage: jest.fn(),
}));

let state;
let root;
const initial = { mode: 'ad', option: 'CMRE', facultyName: 'FST' };
const saved = { ...initial, facultyName: 'FBA' };
const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
function Filters({ storageKey }) {
    state = useCourseFilterStorage(storageKey, initial);
    return null;
}
const open = storageKey => act(async () => root.render(<Filters storageKey={storageKey} />));

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    root = createRoot();
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalAct;
});

test('搵課讀取失敗不把預設值寫回，下次操作先還原舊設定', async () => {
    getLocalStorage.mockResolvedValueOnce(new Error('read')).mockResolvedValueOnce(saved);
    await open('UG');
    expect(state.options).toEqual(initial);
    await act(async () => { expect(await state.save({ ...initial, option: 'GE' })).toBe('retry'); });
    expect(state.options).toEqual(saved);
    expect(setLocalStorage).not.toHaveBeenCalled();
});

test('儲存失敗保留原選項，重試成功才套用', async () => {
    getLocalStorage.mockResolvedValueOnce(saved);
    setLocalStorage.mockResolvedValueOnce(new Error('write')).mockResolvedValueOnce('ok');
    await open('UG');
    await act(async () => { expect(await state.save(initial)).toBe('failed'); });
    expect(state.options).toEqual(saved);
    await act(async () => { expect(await state.save(initial)).toBe('saved'); });
    expect(state.options).toEqual(initial);
});

test('切換學制後到達的本科資料不會覆蓋研究生篩選', async () => {
    let finish;
    getLocalStorage.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(saved);
    await open('UG');
    await open('PG');
    await act(async () => finish(initial));
    expect(state.options).toEqual(saved);
});
