const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDevServer } = require('../server/dev-server.cjs');

async function startServer(t, env) {
    const server = createDevServer({ env });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    t.after(() => new Promise(resolve => server.close(resolve)));
    return 'http://127.0.0.1:' + server.address().port;
}

test('本地联调服务托管示例静态页面并阻止访问敏感目录', async t => {
    const origin = await startServer(t, {});
    const home = await fetch(origin + '/');
    assert.equal(home.status, 200);
    assert.match(await home.text(), /伯索 PC SDK 示例/);

    const monitor = await fetch(origin + '/web/monitor/monitor.html');
    assert.equal(monitor.status, 200);

    for (const blocked of ['/server/dev-server.cjs', '/tests/demo.test.cjs', '/node_modules/playwright/package.json']) {
        const res = await fetch(origin + blocked);
        assert.equal(res.status, 403, blocked + ' 应被拦截');
    }
});

test('本地联调服务提供课堂、回放、云录制签发与清晰错误提示', async t => {
    const env = {
        PLASO_APP_ID: 'dev-app',
        PLASO_APP_KEY: 'dev-secret',
        PLASO_LOGIN_NAME: 'dev-user',
        PLASO_CLIENT_USER_TYPE: 'teacher',
        PLASO_VALID_TIME: '600',
    };
    const origin = await startServer(t, env);

    const liveRes = await fetch(origin + '/demo-api/class/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'null' },
        body: JSON.stringify({ meetingId: 'room-1', userType: 'speaker', d_lowLatencyClass: 1, d_preload: 1 }),
    });
    assert.equal(liveRes.status, 200);
    assert.equal(liveRes.headers.get('access-control-allow-origin'), 'null');
    const liveBody = await liveRes.json();
    const liveParams = new URLSearchParams(liveBody.query);
    assert.equal(liveParams.get('appType'), 'liveclassSDK');
    assert.equal(liveParams.get('meetingId'), 'room-1');
    assert.equal(liveParams.get('userType'), 'speaker');
    assert.equal(liveParams.get('d_lowLatencyClass'), '1');
    assert.equal(liveParams.get('d_preload'), '1');
    assert.equal(liveParams.get('validTime'), '600');

    const playerRes = await fetch(origin + '/demo-api/player/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recordId: 'rec-9' }),
    });
    assert.equal(playerRes.status, 200);
    const playerParams = new URLSearchParams((await playerRes.json()).query);
    assert.equal(playerParams.get('appType'), 'player');
    assert.equal(playerParams.get('recordId'), 'rec-9');

    const recorderRes = await fetch(origin + '/demo-api/cloud-recorder/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetingId: 'room-1' }),
    });
    assert.equal(recorderRes.status, 200);
    const recorderParams = new URLSearchParams((await recorderRes.json()).query);
    assert.equal(recorderParams.get('userType'), 'monitor');

    const preloadRes = await fetch(origin + '/demo-api/class/preload-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetingId: 'room-1' }),
    });
    assert.deepEqual(await preloadRes.json(), { files: [] });

    const unimplemented = await fetch(origin + '/demo-api/files/url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ info: ['file', { id: 'a' }] }),
    });
    assert.equal(unimplemented.status, 501);
    assert.match((await unimplemented.json()).error, /未实现/);

    // 拦截外部来源 CORS
    const remoteCors = await fetch(origin + '/demo-api/files/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.com' },
        body: '{}',
    });
    assert.equal(remoteCors.headers.get('access-control-allow-origin'), null);
});

test('本地联调服务未配置凭证或登录名时返回可排查错误', async t => {
    const noCredsOrigin = await startServer(t, {});
    const res1 = await fetch(noCredsOrigin + '/demo-api/class/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetingId: 'room-1', userType: 'listener' }),
    });
    assert.equal(res1.status, 500);
    assert.match((await res1.json()).error, /PLASO_APP_ID/);

    const noLoginOrigin = await startServer(t, { PLASO_APP_ID: 'a', PLASO_APP_KEY: 'b' });
    const res2 = await fetch(noLoginOrigin + '/demo-api/client/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
    });
    assert.equal(res2.status, 400);
    assert.match((await res2.json()).error, /PLASO_LOGIN_NAME/);
});
