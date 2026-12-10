const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const httpServer = require('http-server');
const { chromium } = require('playwright');
const { installBrowserFixtures, installDesktopFixtures } = require('./sdk-fixtures.cjs');

let browser, server, origin;
before(async () => {
    server = httpServer.createServer({ root: path.resolve(__dirname, '..'), cache: -1 });
    await new Promise((resolve, reject) => {
        server.server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    origin = 'http://127.0.0.1:' + server.server.address().port;
    browser = await chromium.launch({ executablePath: process.env.PLASO_CHROME_BIN || undefined });
});
after(async () => {
    await browser?.close();
    if (server) server.close();
});

function query({ id = 'class-1', role = 'listener', player = false, fast = false, preload = false, serial = 1 } = {}) {
    const fields = new URLSearchParams({
        appId: 'sample', appType: player ? 'player' : 'liveclassSDK',
        validBegin: Math.floor(Date.now() / 1000), validTime: 3600,
        signature: String(serial).padStart(40, '0'),
    });
    if (player) fields.set('recordId', id);
    else {
        for (const [name, value] of Object.entries({
            meetingId: id, userType: role, mediaType: 'video', meetingType: 'public',
            d_dimension: '1280x720', loginName: 'tester', userName: '测试用户',
        })) fields.set(name, value);
    }
    if (fast) fields.set('d_lowLatencyClass', '1');
    if (preload) fields.set('d_preload', '1');
    return fields + '&topic=A%20%2b%26B';
}

async function fixture(t, { desktop = false } = {}) {
    const context = await browser.newContext();
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));
    await page.addInitScript(desktop ? installDesktopFixtures : installBrowserFixtures);
    const requests = [];
    const replies = {
        'client/token': () => ({ token: 'fixture-from-backend' }),
        'cloud-recorder/query': body => ({ query: query({ id: body.meetingId, serial: requests.length }) }),
        'class/query': body => ({ query: query({ id: body.meetingId, role: body.userType, fast: !!body.d_lowLatencyClass, preload: !!body.d_preload, serial: requests.length }) }),
        'player/query': body => ({ query: query({ id: body.recordId, player: true }) }),
        'files/url': () => ({ url: 'https://files.example.com/private' }),
        'files/parsed-url': () => ({ url: 'https://files.example.com/page' }),
        'files/upload': () => ({}),
        'class/preload-files': () => ({ files: [['org/doc', '讲义.pdf', 1000]] }),
        'mini-lesson/upload': () => ({ query: 'recordId=sample&signature=example', token: {
            accessKeyId: 'example', accessKeySecret: 'example', stsToken: 'temporary-example', uploadPath: 'mini/',
            bucket: 'example', region: 'example', provider: 'OSS', expire: Date.now() / 1000 + 60,
        } }),
    };
    await page.route('**/demo-api/**', async route => {
        const key = new URL(route.request().url()).pathname.slice('/demo-api/'.length);
        const body = key === 'files/upload' ? route.request().postData() : route.request().postDataJSON();
        requests.push({ key, body });
        const reply = replies[key]?.(body);
        if (!reply) return route.fulfill({ status: 403, body: '' });
        await route.fulfill({ json: reply });
    });
    await page.route('https://wwwr.plaso.cn/static/sdk/**', route => {
        const pathname = new URL(route.request().url()).pathname;
        const contentType = pathname.endsWith('.js') ? 'application/javascript' : pathname.endsWith('.css') ? 'text/css' : 'text/html';
        return route.fulfill({ contentType, body: '' });
    });
    return { page, requests, replies, go: suffix => page.goto(origin + '/' + suffix) };
}

async function serveClientSdk(page) {
    await page.route('https://cdn.jsdelivr.net/npm/@plasosdk/client-sdk@3.1.0/dist/index.mjs', route => route.fulfill({
        path: path.join(__dirname, 'client-sdk-fixture.mjs'), contentType: 'application/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
    }));
}

test('云学堂模块化 SDK 使用同一 Token 切换三个模块，退出后用新容器和新账号重新打开', async t => {
    const { page, go, requests } = await fixture(t);
    await serveClientSdk(page);
    await go('');
    await page.getByRole('link', { name: /^云学堂模块化 SDK/ }).click();
    await page.getByRole('heading', { name: '云学堂模块化 SDK', exact: true }).waitFor();
    await page.getByLabel('用户访问 Token').fill('fixture-pasted');
    await page.getByRole('button', { name: '使用此账号' }).click();
    for (const [name, type] of [['作业', 'nhomework'], ['课堂列表', 'liveclass'], ['资料中心', 'resources']]) {
        await page.getByRole('button', { name, exact: true }).click();
        assert.equal(await page.locator('#stage iframe').getAttribute('title'), type);
    }
    assert.deepEqual(await page.evaluate(() => trace.clients.map(c => [c.options.token, c.options.platform, c.options.env, c.modules])),
        [['fixture-pasted', 'plaso', 'prod', ['nhomework', 'liveclass', 'resources']]]);
    assert.equal(requests.length, 0);
    assert.equal(await page.locator('#token').inputValue(), '');
    await page.getByRole('button', { name: '退出并更换账号' }).click();
    await page.getByLabel('Token 来源').selectOption('backend');
    await page.getByRole('button', { name: '使用此账号' }).click();
    await page.getByRole('button', { name: '作业', exact: true }).click();
    assert.deepEqual(requests, [{ key: 'client/token', body: {} }]);
    assert.deepEqual(await page.evaluate(() => [
        trace.clients[0].options.container.isConnected, trace.clients[1].options.container === document.querySelector('#stage'),
        trace.clients[1].options.token, document.querySelectorAll('#stage iframe').length,
    ]), [false, true, 'fixture-from-backend', 1]);
});

test('云学堂模块化 SDK 取 Token 失败或响应缺失时允许重试', async t => {
    const { page, go, replies } = await fixture(t);
    await serveClientSdk(page);
    await go('client-sdk/index.html');
    await page.getByLabel('Token 来源').selectOption('backend');
    for (const [reply, message] of [[null, '403'], [{ token: ' ' }, '未返回有效 Token']]) {
        replies['client/token'] = () => reply;
        await page.getByRole('button', { name: '使用此账号' }).click();
        await page.getByRole('status').filter({ hasText: message }).waitFor();
        assert.equal(await page.locator('#modules').isHidden(), true);
    }
    replies['client/token'] = () => ({ token: 'valid-fixture' });
    await page.getByRole('button', { name: '使用此账号' }).click();
    await page.getByRole('button', { name: '课堂列表' }).click();
    assert.equal(await page.locator('#stage iframe').getAttribute('title'), 'liveclass');
});

test('云录制页按 ID 自动取签、换签、解析资源，并可从失败重试', async t => {
    const { page, requests, replies, go } = await fixture(t);
    await go('cloud-recorder/cloud-recorder.html');
    assert.equal(requests.length, 0);
    assert.match(await page.locator('#setup').innerText(), /meetingId/);
    const answer = replies['cloud-recorder/query'];
    replies['cloud-recorder/query'] = () => null;
    await go('cloud-recorder/cloud-recorder.html?meetingId=A');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('HTTP 403'));
    replies['cloud-recorder/query'] = answer;
    await page.click('#retry');
    await page.waitForFunction(() => window.trace.live);
    assert.deepEqual(requests.at(-1), { key: 'cloud-recorder/query', body: { meetingId: 'A' } });
    assert.deepEqual(await page.evaluate(() => Object.keys(trace.live.options).sort()), ['autoClose', 'query']);
    const first = await page.evaluate(() => trace.live.options.query);
    assert.notEqual(await page.evaluate(() => trace.live.callbacks.getQuery()), first);
    assert.equal(await page.evaluate(() => trace.live.callbacks.getExtFileName(['file', { id: 'a' }])), 'https://files.example.com/private');
    const suffix = '/1.jpg?x-oss-process=a/b&v=1';
    await page.evaluate(suffix => trace.live.callbacks.getPreParseFileName(['parsed', { id: 'p' }], { suffix }), suffix);
    assert.deepEqual(requests.at(-1).body, { info: ['parsed', { id: 'p' }], suffix });
    replies['files/parsed-url'] = () => null;
    await assert.rejects(page.evaluate(() => trace.live.callbacks.getPreParseFileName(['parsed', { id: 'p' }], { suffix: '/2.jpg' })), /403/);
    assert.match(await page.locator('#status').innerText(), /获取预解析资源失败/);
});

test('转视频保持全屏舞台、同步 ready、播放控制、秒级跳转及结束通知', async t => {
    const { page, go, requests } = await fixture(t);
    await go('player-recorder/player-recorder.html');
    assert.equal(requests.length, 0);
    await go('player-recorder/player-recorder.html?recordId=R');
    await page.waitForFunction(() => trace.notifications.includes('Ready'));
    assert.deepEqual(requests[0], { key: 'player/query', body: { recordId: 'R' } });
    const result = await page.evaluate(async () => {
        const player = trace.players[0];
        const controller = window.plasoUpimePlayerController;
        await controller.play();
        controller.seekTo(3.25);
        await controller.pause();
        player.events.ended();
        const stage = document.querySelector('#stage').getBoundingClientRect();
        return { time: player.currentTime, playing: player.isPlaying, events: trace.notifications,
            full: stage.x === 0 && stage.y === 0 && stage.width === innerWidth && stage.height === innerHeight };
    });
    assert.deepEqual(result, { time: 3.25, playing: false, events: ['Ready', 'Start', 'End'], full: true });
});

test('Web 课堂 SDK · 学生上课支持两种接入、角色与模式校验、课堂内上传和插入资源', async t => {
    const { page, go, replies, requests } = await fixture(t);
    await go('');
    await page.getByRole('link', { name: /^Web 课堂 SDK · 学生上课/ }).click();
    await page.getByRole('heading', { name: 'Web 课堂 SDK · 学生上课', exact: true }).waitFor();
    const submit = () => page.click('#launch button');
    await page.fill('[name=query]', query({ role: 'speaker' }));
    await submit();
    assert.match(await page.locator('#status').innerText(), /签名角色/);
    const signed = query({ fast: true });
    await page.fill('[name=query]', signed);
    await submit();
    assert.match(await page.locator('#status').innerText(), /课堂模式/);
    await page.selectOption('[name=mode]', 'fast');
    await submit();
    assert.equal(await page.locator('#stage iframe').getAttribute('src'), 'https://wwwr.plaso.cn/static/sdk/styleupime/1.74.111/?' + signed);
    await page.click('#leave');
    await page.selectOption('[name=access]', 'sdk');
    await submit();
    await page.waitForFunction(() => trace.live);
    assert.equal(await page.evaluate(() => trace.live.options.query), signed);
    assert.equal(await page.evaluate(() => trace.live.callbacks.getQuery), undefined);
    await page.evaluate(() => trace.live.callbacks.showResourceCenter());
    await page.selectOption('[name=storage]', 'plaso');
    await page.fill('[name=title]', '讲义.pdf');
    await page.selectOption('[name=fileType]', '100');
    await page.fill('[name=location]', 'org/doc');
    await page.click('#resources [type=submit]');
    await page.evaluate(() => trace.live.callbacks.showResourceCenter());
    await page.selectOption('[name=storage]', 'parsed');
    replies['files/list'] = () => ({ files: [
        { id: 'f1', name: '讲义.pdf', status: 'completed', totalPages: 12 },
        { id: 'f2', name: '下一章.pdf', status: 'parsing' },
    ] });
    await page.click('[data-library] summary');
    await page.locator('[data-library] input[type=file]').setInputFiles({
        name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from('fixture'),
    });
    await page.click('[data-upload]');
    await page.waitForFunction(() => document.querySelector('[data-library] [role=status]').textContent.includes('文件已提交'));
    assert.match(requests.find(request => request.key === 'files/upload').body, /name="file"; filename="sample.pdf"/);
    assert.equal(await page.getByRole('button', { name: '下一章.pdf · 解析中' }).isDisabled(), true);
    await page.getByRole('button', { name: '讲义.pdf · 可插入' }).click();
    await page.click('#resources [type=submit]');
    assert.deepEqual(await page.evaluate(() => trace.inserted), [
        ['org/doc', '讲义.pdf', 100], { type: 3, title: '讲义.pdf', info: ['parsed', { id: 'f1' }], totalPages: 12 },
    ]);
    await page.evaluate(() => trace.live.callbacks.onExit());
    assert.equal(await page.evaluate(() => trace.destroyed), 1);
    assert.equal(await page.locator('#setup').isVisible(), true);
});

test('Web 课堂 SDK · 监课直达、续签失败与课堂退出', async t => {
    const { page, go, requests, replies } = await fixture(t);
    await go('web/monitor/monitor.html?meetingId=M&d_lowLatencyClass=1');
    await page.waitForFunction(() => trace.live);
    assert.deepEqual(requests[0].body, { meetingId: 'M', userType: 'monitor', d_lowLatencyClass: 1 });
    assert.equal(await page.evaluate(() => trace.live.callbacks.showResourceCenter), undefined);
    replies['class/query'] = () => null;
    await assert.rejects(page.evaluate(() => trace.live.callbacks.getQuery()), /403/);
    await page.evaluate(() => trace.live.callbacks.onExit());
    assert.match(await page.locator('#status').innerText(), /换签失败/);
});

test('签名过期和后端返回错误记录均阻止加载播放器', async t => {
    const { page, go, replies } = await fixture(t);
    replies['player/query'] = () => ({ query: query({ player: true, id: 'other' }) });
    await go('player/player.html?recordId=requested');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('recordId 与请求不符'));
    await page.selectOption('[name=source]', 'paste');
    const expired = new URLSearchParams(query({ player: true, id: 'requested' }));
    expired.set('validBegin', '1');
    await page.fill('[name=query]', expired.toString());
    await page.click('#launch button');
    assert.match(await page.locator('#status').innerText(), /已过期/);
    assert.equal(await page.evaluate(() => trace.players.length), 0);
});

test('回放资源加载可重试，切换记录会销毁旧播放器', async t => {
    const { page, go } = await fixture(t);
    await page.route('**/plaso_upime_player-1.74.111.js', route => route.abort(), { times: 1 });
    await go('player/player.html?recordId=first');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('SDK 资源加载失败'));
    await page.click('#launch button');
    await page.waitForSelector('#controls');
    await page.click('#play');
    assert.equal(await page.locator('#play').innerText(), '暂停');
    await page.selectOption('#speed', '1.5');
    await page.locator('#volume').fill('0.4');
    await page.locator('#seek').fill('12');
    assert.deepEqual(await page.evaluate(() => {
        const p = trace.players[0]; return [p.playbackRate, p.volume, p.currentTime];
    }), [1.5, 0.4, 12]);
    await page.click('#leave');
    assert.equal(await page.evaluate(() => trace.players[0].destroyed), true);
    await page.fill('[name=id]', 'second');
    await page.click('#launch button');
    await page.waitForFunction(() => trace.players.length === 2);
    assert.equal(await page.evaluate(() => new URLSearchParams(trace.players[1].query).get('recordId')), 'second');
});

test('Electron 课堂 SDK 窗口就绪、课件预加载、草稿恢复和关闭前重试上传', async t => {
    const { page, go, replies } = await fixture(t, { desktop: true });
    await go('electron/index.html');
    await page.getByRole('heading', { name: 'Electron 课堂 SDK', exact: true }).waitFor();
    await page.selectOption('[name=source]', 'backend');
    await page.fill('[name=id]', 'E');
    await page.check('[name=preload]');
    await page.click('#launch button');
    await page.waitForSelector('#close');
    assert.deepEqual(await page.evaluate(() => trace.opens[0].onGetPreloadFilesFn()), [['org/doc', '讲义.pdf', 1000]]);
    replies['class/preload-files'] = () => null;
    assert.equal(await page.evaluate(() => trace.opens[0].onGetPreloadFilesFn()), null);
    await page.click('#close');
    await page.selectOption('#view', 'lesson');
    await page.fill('[name=loginName]', 'teacher');
    await page.fill('[name=userName]', '老师');
    await page.click('#lesson button');
    await page.waitForSelector('#close');
    await page.evaluate(() => trace.opens.at(-1).onMiniLessonSaveDraftFn({ topic: '草稿' }));
    await page.click('#close');
    await page.selectOption('[name=draft]', 'lesson-1');
    await page.click('#lesson button');
    await page.waitForSelector('#close');
    await page.evaluate(() => trace.opens.at(-1).onMiniLessonFinishedFn({ topic: '完成的微课' }));
    await page.waitForSelector('#upload');
    assert.match(await page.locator('#status').innerText(), /上传失败/);
    await page.click('#upload');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('微课上传成功'));
    assert.equal(await page.evaluate(() => trace.uploads.length), 2);
    assert.equal(await page.evaluate(() => trace.madeDirectories), 1);
    await page.click('#close');
});
