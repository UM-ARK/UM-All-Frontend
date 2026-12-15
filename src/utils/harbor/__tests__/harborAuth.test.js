import {constants, generateKeyPairSync, publicEncrypt} from 'crypto';
import {Buffer} from 'buffer';

jest.mock('react-native', () => ({
    Linking: {
        getInitialURL: jest.fn().mockResolvedValue(null),
    },
    Platform: {
        OS: 'android',
        Version: 36,
    },
}));

jest.mock('expo-crypto', () => ({
    getRandomBytes: jest.fn(byteCount => {
        return Uint8Array.from(require('crypto').randomBytes(byteCount));
    }),
    randomUUID: jest.fn(() => '11111111-2222-4333-8444-555555555555'),
}));

jest.mock('expo-web-browser', () => ({
    openAuthSessionAsync: jest.fn(),
    dismissAuthSession: jest.fn(),
    dismissBrowser: jest.fn().mockResolvedValue({type: 'dismiss'}),
    getCustomTabsSupportingBrowsersAsync: jest.fn().mockResolvedValue({
        browserPackages: ['com.android.chrome'],
        preferredBrowserPackage: 'com.android.chrome',
    }),
}));

jest.mock('../../browserPackage', () => ({
    getBestBrowserPackage: jest.fn().mockResolvedValue('com.android.chrome'),
}));

jest.mock('react-native-quick-crypto', () => {
    const nodeCrypto = require('crypto');

    return {
        Buffer: require('buffer').Buffer,
        constants: nodeCrypto.constants,
        generateKeyPair: nodeCrypto.generateKeyPair,
        privateDecrypt: nodeCrypto.privateDecrypt,
    };
});

jest.mock('expo-secure-store', () => ({
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    deleteItemAsync: jest.fn(),
    getItemAsync: jest.fn(),
    setItemAsync: jest.fn(),
}));

jest.mock('../../pathMap', () => ({
    ARK_HARBOR: 'https://harbor.umall.one',
    HARBOR_PUSH_URL: 'https://umall.one/api/v2/push/harbor',
}));

jest.mock('../harborAuthStorage', () => ({
    clearHarborRsaKeyPair: jest.fn().mockResolvedValue(undefined),
    clearPendingHarborAuthorization: jest.fn().mockResolvedValue(undefined),
    loadHarborClientId: jest.fn().mockResolvedValue(null),
    loadHarborRsaKeyPair: jest.fn().mockResolvedValue(null),
    loadPendingHarborAuthorization: jest.fn(),
    saveHarborClientId: jest.fn().mockResolvedValue(undefined),
    saveHarborCredentials: jest.fn().mockResolvedValue(undefined),
    saveHarborRsaKeyPair: jest.fn().mockResolvedValue(undefined),
    savePendingHarborAuthorization: jest.fn().mockResolvedValue(undefined),
}));

const mockAuthStorage = jest.requireMock('../harborAuthStorage');
const mockExpoCrypto = jest.requireMock('expo-crypto');

import {
    AUTH_TTL_MS,
    buildHarborAuthUrl,
    completeHarborAuthorization,
    completeInitialHarborCallback,
    decryptHarborPayload,
    deliverHarborAuthDeepLink,
    ensureHarborRsaKeyPair,
    generateHarborNonce,
    generateHarborRsaKeyPair,
    getHarborAuthRedirect,
    HARBOR_AUTH_ERROR,
    isHarborAuthCallback,
} from '../harborAuth';

const mockBrowserPackage = jest.requireMock('../../browserPackage');

describe('Harbor User API Key 授權工具', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockBrowserPackage.getBestBrowserPackage.mockResolvedValue(
            'com.android.chrome',
        );
    });

    it('產生固定長度的 CSPRNG hex nonce', () => {
        mockExpoCrypto.getRandomBytes.mockReturnValueOnce(
            Uint8Array.from([1, 2, 3, 4]),
        );
        expect(generateHarborNonce(4)).toBe('01020304');
    });

    it('產生 Discourse 可用的 RSA PEM 金鑰', async () => {
        const {publicKey, privateKey} = await generateHarborRsaKeyPair();

        expect(publicKey).toMatch(/^-----BEGIN PUBLIC KEY-----/);
        expect(privateKey).toMatch(/^-----BEGIN PRIVATE KEY-----/);
    });

    it('SecureStore 沒有金鑰時產生並保存新的 RSA key pair', async () => {
        await jest.isolateModulesAsync(async () => {
            const isolatedAuthStorage = require('../harborAuthStorage');
            const isolatedHarborAuth = require('../harborAuth');

            isolatedAuthStorage.loadHarborRsaKeyPair.mockResolvedValue(null);

            const keyPair =
                await isolatedHarborAuth.ensureHarborRsaKeyPair();

            expect(keyPair.publicKey).toMatch(/^-----BEGIN PUBLIC KEY-----/);
            expect(keyPair.privateKey).toMatch(/^-----BEGIN PRIVATE KEY-----/);
            expect(
                isolatedAuthStorage.saveHarborRsaKeyPair,
            ).toHaveBeenCalledWith(keyPair);
        });
    });

    it('重用 SecureStore 內有效的長期 RSA 金鑰', async () => {
        const storedKeyPair = generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: {type: 'spki', format: 'pem'},
            privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
        });
        mockAuthStorage.loadHarborRsaKeyPair.mockResolvedValue(storedKeyPair);

        await expect(ensureHarborRsaKeyPair()).resolves.toEqual(storedKeyPair);
        expect(mockAuthStorage.saveHarborRsaKeyPair).not.toHaveBeenCalled();
    });

    it.each([
        ['ios', '127.0.0.1', 'localhost'],
        ['android', '10.0.2.2', '10.0.2.2'],
        ['ios', '192.168.1.100', '192.168.1.100'],
        ['android', '192.168.1.100', '192.168.1.100'],
    ])('%s 本機授權保留登入主機 %s', (os, host, expected) => {
        jest.isolateModules(() => {
            const paths = require('../../pathMap');
            const {Platform} = require('react-native');
            const original = {...paths};
            const originalOS = Platform.OS;
            try {
                Platform.OS = os;
                paths.ARK_HARBOR_LOCAL = true;
                paths.ARK_HARBOR = `http://${host}:4200`;
                const auth = require('../harborAuth');
                const url = new URL(auth.buildHarborAuthUrl({
                    clientId: 'test', nonce: 'test', publicKey: 'test',
                    redirectUrl: auth.getHarborAuthRedirect(),
                }));
                expect(url.origin).toBe(`http://${expected}:4200`);
                expect(url.searchParams.get('auth_redirect')).toBe('one.umall://auth/discourse');
                expect(url.searchParams.has('push_url')).toBe(false);
            } finally {
                Platform.OS = originalOS;
                delete paths.ARK_HARBOR_LOCAL;
                Object.assign(paths, original);
            }
        });
    });

    it.each([
        ['ios', '17.3', 'one.umall://auth/discourse'],
        ['ios', '17.4', 'https://umall.one/auth/discourse'],
        ['android', 36, 'https://umall.one/auth/discourse'],
    ])('%s %s 正式站回跳地址', (os, version, expected) => {
        const {Platform} = require('react-native');
        const {OS, Version} = Platform;
        try {
            Platform.OS = os;
            Platform.Version = version;
            expect(require('../harborAuth').getHarborAuthRedirect()).toBe(expected);
        } finally {
            Platform.OS = OS;
            Platform.Version = Version;
        }
    });

    it('建立包含 OAEP 與必要參數的授權 URL', () => {
        const authUrl = buildHarborAuthUrl({
            clientId: 'installation-id',
            nonce: 'nonce-value',
            publicKey:
                '-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----',
            redirectUrl: 'https://umall.one/auth/discourse',
        });
        const parsedUrl = new URL(authUrl);

        expect(`${parsedUrl.origin}${parsedUrl.pathname}`).toBe(
            'https://harbor.umall.one/user-api-key/new',
        );
        expect(parsedUrl.searchParams.get('application_name')).toBe('ARK ALL');
        expect(parsedUrl.searchParams.get('client_id')).toBe('installation-id');
        expect(parsedUrl.searchParams.get('scopes')).toBe('read,write,push');
        expect(parsedUrl.searchParams.get('push_url')).toBe(
            'https://umall.one/api/v2/push/harbor',
        );
        expect(parsedUrl.searchParams.get('padding')).toBe('oaep');
        expect(parsedUrl.searchParams.get('nonce')).toBe('nonce-value');
    });

    it('未要求 push scope 時不附帶 push_url', () => {
        const authUrl = buildHarborAuthUrl({
            clientId: 'installation-id',
            nonce: 'nonce-value',
            publicKey:
                '-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----',
            redirectUrl: 'https://umall.one/auth/discourse',
            scopes: ['read', 'write'],
        });
        const parsedUrl = new URL(authUrl);

        expect(parsedUrl.searchParams.get('scopes')).toBe('read,write');
        expect(parsedUrl.searchParams.has('push_url')).toBe(false);
    });

    it('Android 使用已部署網站關聯檔的 HTTPS callback', () => {
        expect(getHarborAuthRedirect()).toBe('https://umall.one/auth/discourse');
    });

    it('只接受 ARK ALL 的 HTTPS 或 custom scheme callback', () => {
        expect(
            isHarborAuthCallback(
                'https://umall.one/auth/discourse?payload=encrypted',
            ),
        ).toBe(true);
        expect(
            isHarborAuthCallback(
                'one.umall://auth/discourse?payload=encrypted',
            ),
        ).toBe(true);
        expect(
            isHarborAuthCallback(
                'https://attacker.example/auth/discourse?payload=encrypted',
            ),
        ).toBe(false);
        expect(isHarborAuthCallback('invalid url')).toBe(false);
    });

    it('冷啟動沒有 callback 時清除逾時的 pending authorization', async () => {
        mockAuthStorage.loadPendingHarborAuthorization.mockResolvedValue({
            createdAt: Date.now() - (AUTH_TTL_MS + 60 * 1000),
            privateKey: 'expired-private-key',
        });

        await expect(completeInitialHarborCallback()).resolves.toBeNull();
        expect(
            mockAuthStorage.clearPendingHarborAuthorization,
        ).toHaveBeenCalled();
    });

    it('未點擊登入時拒絕 deep link callback', async () => {
        mockAuthStorage.loadPendingHarborAuthorization.mockResolvedValue(null);

        await expect(
            completeHarborAuthorization(
                'one.umall://auth/discourse?payload=abc',
            ),
        ).rejects.toMatchObject({code: HARBOR_AUTH_ERROR.NO_PENDING_AUTH});
        expect(mockAuthStorage.saveHarborCredentials).not.toHaveBeenCalled();
    });

    it('deliverHarborAuthDeepLink 只接受合法 auth callback', () => {
        expect(
            deliverHarborAuthDeepLink(
                'one.umall://auth/discourse?payload=encrypted',
            ),
        ).toBe(true);
        expect(
            deliverHarborAuthDeepLink('one.umall://app/somewhere'),
        ).toBe(false);
    });

    it('Auth Session 取消時保留 pending，供 OEM deep link 補完', async () => {
        jest.useFakeTimers();
        try {
            await jest.isolateModulesAsync(async () => {
                const isolatedAuthStorage = require('../harborAuthStorage');
                const isolatedWebBrowser = require('expo-web-browser');
                const isolatedHarborAuth = require('../harborAuth');
                const keyPair = generateKeyPairSync('rsa', {
                    modulusLength: 2048,
                    publicKeyEncoding: {type: 'spki', format: 'pem'},
                    privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
                });

                isolatedAuthStorage.loadHarborRsaKeyPair.mockResolvedValue(
                    keyPair,
                );
                isolatedAuthStorage.loadHarborClientId.mockResolvedValue(
                    'installation-id',
                );
                isolatedAuthStorage.loadPendingHarborAuthorization.mockResolvedValue(
                    null,
                );
                isolatedWebBrowser.openAuthSessionAsync.mockResolvedValue({
                    type: 'dismiss',
                });

                const authPromise =
                    isolatedHarborAuth.startHarborAuthorization();
                // 必須先掛上 rejection 斷言，再推進 grace timer。
                const rejection = expect(authPromise).rejects.toMatchObject({
                    code: isolatedHarborAuth.HARBOR_AUTH_ERROR.CANCELLED,
                });
                await Promise.resolve();
                await jest.advanceTimersByTimeAsync(3000);
                await rejection;

                expect(
                    isolatedAuthStorage.savePendingHarborAuthorization,
                ).toHaveBeenCalled();
                // 取消路徑不得清掉剛寫入的 pending（最後一次 clear 應早於 save）
                const clearOrder =
                    isolatedAuthStorage.clearPendingHarborAuthorization.mock
                        .invocationCallOrder;
                const saveOrder =
                    isolatedAuthStorage.savePendingHarborAuthorization.mock
                        .invocationCallOrder;
                const lastClear = clearOrder[clearOrder.length - 1] ?? -1;
                const lastSave = saveOrder[saveOrder.length - 1];
                expect(lastClear).toBeLessThan(lastSave);
            });
        } finally {
            jest.useRealTimers();
        }
    });

    it('解密 Discourse RSA-OAEP SHA-1 payload', () => {
        const {publicKey, privateKey} = generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: {type: 'spki', format: 'pem'},
            privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
        });
        const sourcePayload = {
            key: 'user-api-key',
            nonce: 'expected-nonce',
            api: 4,
        };
        const encryptedPayload = publicEncrypt(
            {
                key: publicKey,
                padding: constants.RSA_PKCS1_OAEP_PADDING,
                oaepHash: 'sha1',
            },
            Buffer.from(JSON.stringify(sourcePayload), 'utf8'),
        ).toString('base64');

        expect(decryptHarborPayload(encryptedPayload, privateKey)).toEqual(
            sourcePayload,
        );
    });

    it('拒絕舊版 RSA PKCS#1 v1.5 payload', () => {
        const {publicKey, privateKey} = generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: {type: 'spki', format: 'pem'},
            privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
        });
        const encryptedPayload = publicEncrypt(
            {
                key: publicKey,
                padding: constants.RSA_PKCS1_PADDING,
            },
            Buffer.from(
                JSON.stringify({
                    key: 'legacy-user-api-key',
                    nonce: 'expected-nonce',
                }),
                'utf8',
            ),
        ).toString('base64');

        expect(() =>
            decryptHarborPayload(encryptedPayload, privateKey),
        ).toThrow(
            expect.objectContaining({
                code: HARBOR_AUTH_ERROR.INVALID_PAYLOAD,
            }),
        );
    });

    it('拒絕無法解密的 payload', () => {
        const {privateKey} = generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: {type: 'spki', format: 'pem'},
            privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
        });

        expect(() => decryptHarborPayload('not-base64', privateKey)).toThrow(
            expect.objectContaining({
                code: HARBOR_AUTH_ERROR.INVALID_PAYLOAD,
            }),
        );
    });

    it('callback 驗證成功後先保存 key，再清除 pending authorization', async () => {
        const {publicKey, privateKey} = generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: {type: 'spki', format: 'pem'},
            privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
        });
        const encryptedPayload = publicEncrypt(
            {
                key: publicKey,
                padding: constants.RSA_PKCS1_OAEP_PADDING,
                oaepHash: 'sha1',
            },
            Buffer.from(
                JSON.stringify({
                    key: 'persisted-user-api-key',
                    nonce: 'pending-nonce',
                    api: 4,
                    push: true,
                }),
                'utf8',
            ),
        ).toString('base64');
        mockAuthStorage.loadPendingHarborAuthorization.mockResolvedValue({
            clientId: 'installation-id',
            nonce: 'pending-nonce',
            privateKey,
            scopes: ['read', 'write', 'push'],
            createdAt: Date.now(),
        });
        const callbackUrl = new URL('https://umall.one/auth/discourse');
        callbackUrl.searchParams.set('payload', encryptedPayload);

        const credentials = await completeHarborAuthorization(
            callbackUrl.toString(),
        );

        expect(credentials).toEqual(
            expect.objectContaining({
                userApiKey: 'persisted-user-api-key',
                clientId: 'installation-id',
                apiVersion: 4,
                push: true,
                scopes: ['read', 'write', 'push'],
            }),
        );
        expect(mockAuthStorage.saveHarborCredentials).toHaveBeenCalledWith(
            credentials,
        );
        expect(
            mockAuthStorage.saveHarborCredentials.mock.invocationCallOrder[0],
        ).toBeLessThan(
            mockAuthStorage.clearPendingHarborAuthorization.mock
                .invocationCallOrder[0],
        );
    });

    it('nonce 不一致時拒絕 callback 並清除 pending authorization', async () => {
        const {publicKey, privateKey} = generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: {type: 'spki', format: 'pem'},
            privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
        });
        const encryptedPayload = publicEncrypt(
            {
                key: publicKey,
                padding: constants.RSA_PKCS1_OAEP_PADDING,
                oaepHash: 'sha1',
            },
            Buffer.from(
                JSON.stringify({key: 'api-key', nonce: 'wrong-nonce'}),
                'utf8',
            ),
        ).toString('base64');
        mockAuthStorage.loadPendingHarborAuthorization.mockResolvedValue({
            clientId: 'installation-id',
            nonce: 'expected-nonce',
            privateKey,
            createdAt: Date.now(),
        });
        const callbackUrl = new URL('one.umall://auth/discourse');
        callbackUrl.searchParams.set('payload', encryptedPayload);

        await expect(
            completeHarborAuthorization(callbackUrl.toString()),
        ).rejects.toMatchObject({code: HARBOR_AUTH_ERROR.INVALID_PAYLOAD});
        expect(mockAuthStorage.saveHarborCredentials).not.toHaveBeenCalled();
        expect(
            mockAuthStorage.clearPendingHarborAuthorization,
        ).toHaveBeenCalled();
    });

    it('逾時 pending 拒絕 callback', async () => {
        mockAuthStorage.loadPendingHarborAuthorization.mockResolvedValue({
            clientId: 'installation-id',
            nonce: 'pending-nonce',
            privateKey: 'unused',
            createdAt: Date.now() - (AUTH_TTL_MS + 1000),
        });

        await expect(
            completeHarborAuthorization(
                'one.umall://auth/discourse?payload=abc',
            ),
        ).rejects.toMatchObject({code: HARBOR_AUTH_ERROR.EXPIRED});
        expect(mockAuthStorage.saveHarborCredentials).not.toHaveBeenCalled();
    });
});
