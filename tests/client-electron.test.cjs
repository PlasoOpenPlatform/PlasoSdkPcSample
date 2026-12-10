const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { _electron: electron } = require('playwright');

const project = path.resolve(__dirname, '../electron');

async function launchElectron(t, extraArgs = []) {
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'plaso-client-test-'));
    const packaged = process.env.PLASO_ELECTRON_BIN;
    let app;
    t.after(async () => {
        if (app) {
            await app.evaluate(({ BrowserWindow }) => {
                for (const win of BrowserWindow.getAllWindows()) {
                    if (win.webContents.getURL().startsWith('https:')) win.destroy();
                }
            });
            await app.close();
        }
        await fs.rm(profile, { recursive: true, force: true });
    });
    app = await electron.launch({
        executablePath: packaged || require(path.join(project, 'node_modules/electron')),
        args: [...(packaged ? [] : [project]), ...extraArgs, '--user-data-dir=' + profile],
    });
    return { app, profile, clearApp: () => { app = null; } };
}

test('Electron 启动器支持在课堂 SDK、微课与模块化 SDK 之间无重启切换', { timeout: 60000 }, async t => {
    const { app } = await launchElectron(t);
    const launcher = await app.firstWindow();
    launcher.setDefaultTimeout(8000);
    await launcher.getByRole('heading', { name: '伯索 Electron SDK 示例', exact: true }).waitFor();

    const [lessonWin] = await Promise.all([
        app.waitForEvent('window', { timeout: 8000 }),
        launcher.getByRole('button', { name: /本地微课录制/ }).click(),
    ]);
    await lessonWin.getByRole('heading', { name: 'Electron 课堂 SDK', exact: true }).waitFor();
    assert.equal(await lessonWin.locator('#lesson-view').isVisible(), true);
    assert.equal(app.windows().length, 1);

    const [backLauncher1] = await Promise.all([
        app.waitForEvent('window', { timeout: 8000 }),
        lessonWin.getByRole('button', { name: /切换示例模式/ }).click(),
    ]);
    await backLauncher1.getByRole('heading', { name: '伯索 Electron SDK 示例', exact: true }).waitFor();

    const [clientWin] = await Promise.all([
        app.waitForEvent('window', { timeout: 8000 }),
        backLauncher1.getByRole('button', { name: /云学堂模块化 SDK/ }).click(),
    ]);
    await clientWin.getByRole('heading', { name: '云学堂模块化 SDK', exact: true }).waitFor();
    assert.equal(app.windows().length, 1);

    const [backLauncher2] = await Promise.all([
        app.waitForEvent('window', { timeout: 8000 }),
        clientWin.getByRole('button', { name: /切换示例模式/ }).click(),
    ]);
    await backLauncher2.getByRole('heading', { name: '伯索 Electron SDK 示例', exact: true }).waitFor();
    assert.equal(app.windows().length, 1);
});

// 使用真实 SDK 和原生窗口。仅模块业务页由本地响应代替，测试 Token 不发送到线上。
test('Electron 模块独立开窗、再次聚焦、换账号、录音转码和重启', { timeout: 60000 }, async t => {
    const { app, profile, clearApp } = await launchElectron(t, ['--client-sdk']);
    const host = await app.firstWindow();
    host.setDefaultTimeout(8000);
    const installed = await app.evaluate(({ session }) => session.defaultSession.protocol.interceptStringProtocol('https', (req, reply) => {
        const url = new URL(req.url);
        if (url.origin !== 'https://www.plaso.cn' || url.pathname !== '/static/yxt') return reply({ error: -3 });
        reply({ mimeType: 'text/html', data: `<script>
            window.allowClose = true;
            require('electron').ipcRenderer.on('request-close-app', () => {
                window.askedToClose = true;
                require('electron').ipcRenderer.send('response-close-app', window.allowClose);
            });
        </script>` });
    }));
    assert.equal(installed, true);

    async function authorize(token) {
        await host.getByLabel('用户访问 Token').fill(token);
        await host.getByRole('button', { name: '使用此账号' }).click();
        await host.locator('#modules').waitFor();
    }
    async function openModule(label, type, token) {
        const [page] = await Promise.all([
            app.waitForEvent('window', { timeout: 8000 }), host.getByRole('button', { name: label, exact: true }).click(),
        ]);
        await page.waitForFunction(() => window.allowClose === true, null, { timeout: 8000 });
        const url = new URL(page.url());
        assert.equal(url.searchParams.get('appType'), type);
        assert.equal(url.searchParams.get('token'), token);
        return page;
    }

    await authorize('fixture-account-a');
    await openModule('作业', 'nhomework', 'fixture-account-a');
    const list = await openModule('课堂列表', 'liveclass', 'fixture-account-a');
    await openModule('资料中心', 'resources', 'fixture-account-a');
    const listWindow = await app.browserWindow(list);
    if (process.platform === 'darwin') await app.evaluate(({ app }) => { app.show(); app.focus({ steal: true }); });
    const refocused = listWindow.evaluate(win => new Promise(resolve => {
        const timer = setTimeout(() => resolve(win.isFocused()), 3000);
        win.once('focus', () => { clearTimeout(timer); resolve(true); });
    }));
    await host.getByRole('button', { name: '课堂列表', exact: true }).click();
    await host.getByRole('status').filter({ hasText: '打开课堂列表窗口' }).waitFor();
    await host.waitForFunction(() => !document.getElementById('modules').disabled);
    assert.equal(await refocused, true, '原有课堂列表应取得系统焦点');
    assert.equal(app.windows().length, 4);

    await list.evaluate(() => { window.allowClose = false; });
    await host.getByRole('button', { name: '退出并更换账号' }).click();
    await list.waitForFunction(() => window.askedToClose);
    assert.equal(await host.locator('#authorize').isHidden(), true);
    await list.evaluate(() => { window.allowClose = true; });
    await listWindow.evaluate(win => win.close());
    await host.locator('#authorize').waitFor();
    assert.equal(app.windows().length, 1);
    await authorize('fixture-account-b');
    await openModule('课堂列表', 'liveclass', 'fixture-account-b');

    const files = { inputPath: path.join(profile, 'homework.wav'), outputPath: path.join(profile, 'homework.mp3') };
    const ffmpeg = await app.evaluate(() => process.mainModule.require('ffmpeg-static'));
    await promisify(execFile)(ffmpeg, ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc', '-t', '0.1', files.inputPath]);
    assert.equal(await host.evaluate(paths => window.require('electron').ipcRenderer.invoke('convert-audio', paths), files), files.outputPath);
    assert.ok((await fs.stat(files.outputPath)).size > 0);

    // 让宿主实际退出，记录下次启动的参数，避免测试留下新的桌面进程。
    const restart = path.join(profile, 'restart.json');
    await app.evaluate(({ app }, file) => {
        app.relaunch = options => process.mainModule.require('node:fs').writeFileSync(file, JSON.stringify(options.args));
    }, restart);
    const quit = app.waitForEvent('close', { timeout: 8000 });
    await host.evaluate(() => window.require('electron').ipcRenderer.send('synchronous-message', 'relaunch'));
    await quit;
    clearApp();
    assert.ok(JSON.parse(await fs.readFile(restart, 'utf8')).includes('--client-sdk'));
});
