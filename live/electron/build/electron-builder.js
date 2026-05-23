const extraResourcesFor1_3_7To1_3_11 = [
    {
        from: 'node_modules/@plasosdk/plaso-electron-sdk/node_modules/agora-electron-sdk-v4',
        to: 'app/node_modules/@plasosdk/plaso-electron-sdk/node_modules/agora-electron-sdk-v4',
        filter: ['**/*'],
    },
    {
        from: 'node_modules/@plasosdk/plaso-electron-sdk/node_modules/agora-electron-sdk-v4/node_modules',
        to: 'app/node_modules/@plasosdk/plaso-electron-sdk/node_modules/agora-electron-sdk-v4/node_modules',
        filter: ['**/*'],
    },
];

const extraResourcesFor1_3_12ToLatest = [
    {
        from: 'node_modules/@plasosdk/plaso-electron-sdk/lib/agora-v4',
        to: 'app/node_modules/@plasosdk/plaso-electron-sdk/lib/agora-v4',
        filter: ['**/*'],
    },
    {
        from: 'node_modules/@plasosdk/plaso-electron-sdk/lib/agora-v4/node_modules',
        to: 'app/node_modules/@plasosdk/plaso-electron-sdk/lib/agora-v4/node_modules',
        filter: ['**/*'],
    },
];

module.exports = {
    appId: 'com.plasoelectron.demo',
    productName: 'PlasoElectronSDKDemo',
    asar: false,
    files: ['!node_modules/@plasosdk/plaso-electron-sdk/lib/agora-v4/*'],
    extraResources: [
        ...extraResourcesFor1_3_12ToLatest,
        {
            from: '../src',
            to: 'src',
            filter: ['**/*'],
        },
    ],
    extraFiles: [
        {
            from: '../../common',
            to: 'common',
            filter: ['**/*'],
        },
    ],
    mac: {
        target: ['dmg', 'pkg'],
        hardenedRuntime: true,
        entitlements: 'build/entitlements.plist',
        // 让 electron-builder 自动做 Apple 公证（需要提供环境变量）
        notarize: true,
        // 如果本机 Keychain 里只有一张合适的 Developer ID 证书，electron-builder 通常会自动找。也可以显式指定：
        // identity: 'Developer ID Application: Your Name (TEAMID)',
    },
    win: {
        signtoolOptions: {
            certificateSha1: process.env.CERTIFICATE_SHA1,
            rfc3161TimeStampServer: process.env.RFC3161_TIME_STAMP_SERVER,
            signingHashAlgorithms: [process.env.SIGNING_HASH_ALGORITHMS],
        },
    },
};
