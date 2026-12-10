const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');
const remoteMain = require('@electron/remote/main');
const { initRemoteMain } = require('@plasosdk/plaso-electron-sdk');

remoteMain.initialize();
initRemoteMain(remoteMain);

const MODES = new Set(['launcher', 'class', 'lesson', 'client-sdk']);
let host;
let picker;
let clientSdkInitialized = false;

function resolveInitialMode(argv) {
    if (argv.includes('--client-sdk')) return 'client-sdk';
    if (argv.includes('--lesson')) return 'lesson';
    if (argv.includes('--class')) return 'class';
    return 'launcher';
}

function createLocalWindow(options, preferences = {}) {
    const win = new BrowserWindow({
        ...options,
        webPreferences: { nodeIntegration: true, contextIsolation: false, ...preferences },
    });
    // 启用 Node 的宿主窗口只加载随应用打包的本地界面。
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return win;
}

function initClientSdk() {
    if (clientSdkInitialized) return;
    clientSdkInitialized = true;
    const { init } = require('@plasosdk/client-sdk/electron');
    const events = init(remoteMain, require('fluent-ffmpeg'), require('ffmpeg-static'));
    events.once('relaunch', args => {
        const relaunchArgs = args.slice(1);
        if (!relaunchArgs.includes('--client-sdk')) relaunchArgs.push('--client-sdk');
        app.once('will-quit', () => app.relaunch({ args: relaunchArgs }));
        app.quit();
    });
    ipcMain.handle('client-sdk:wait-for-windows', async event => {
        if (event.sender !== host?.webContents || event.senderFrame !== host.webContents.mainFrame) {
            throw new Error('仅限示例宿主页调用');
        }
        // destroy() 只发起关闭请求。课堂列表可拒绝关闭，期间也可能打开子窗口。
        for (;;) {
            const windows = BrowserWindow.getAllWindows().filter(win => win !== host);
            if (!windows.length) return;
            await Promise.all(windows.map(win => new Promise(resolve => win.once('closed', resolve))));
        }
    });
}

function openMode(mode) {
    const previous = host;
    if (picker && !picker.isDestroyed()) picker.close();

    let next;
    if (mode === 'client-sdk') {
        initClientSdk();
        next = createLocalWindow({ width: 1024, height: 780, title: '云学堂模块化 SDK · 伯索开放平台' }, {
            webviewTag: true, preload: path.join(__dirname, 'client-preload.cjs'),
        });
        remoteMain.enable(next.webContents);
        next.loadFile(path.join(__dirname, '../client-sdk/index.html'));
    } else if (mode === 'class' || mode === 'lesson') {
        next = createLocalWindow({ width: 1024, height: 780, title: 'Electron 课堂 SDK · 伯索开放平台' });
        remoteMain.enable(next.webContents);
        next.loadFile(path.join(__dirname, 'index.html'), { query: { view: mode } });
    } else {
        next = createLocalWindow({ width: 920, height: 640, title: '伯索 Electron SDK 示例 · 模式选择' });
        remoteMain.enable(next.webContents);
        next.loadFile(path.join(__dirname, 'launcher.html'));
    }

    host = next;
    next.on('closed', () => {
        if (host === next) host = null;
    });
    if (previous && !previous.isDestroyed()) previous.close();
}

ipcMain.handle('demo:switch-mode', (event, mode) => {
    if (event.sender !== host?.webContents || event.senderFrame !== host.webContents.mainFrame) {
        throw new Error('仅限示例宿主页调用');
    }
    if (!MODES.has(mode)) throw new Error('未知示例模式：' + mode);
    const activeChildren = BrowserWindow.getAllWindows().filter(win => win !== host && win !== picker);
    if (activeChildren.length) {
        throw new Error('请先关闭已打开的课堂、微课或业务模块窗口，再切换示例模式');
    }
    openMode(mode);
});

app.whenReady().then(() => {
    openMode(resolveInitialMode(process.argv));
});

ipcMain.on('resources:open', (event, { winId, lesson }) => {
    if (event.sender !== host?.webContents) return;
    if (picker) return picker.focus();
    picker = createLocalWindow({
        parent: BrowserWindow.fromId(winId) || host, modal: true, width: 570, height: 570, title: '资料中心',
    });
    picker.on('closed', () => { picker = null; });
    picker.loadFile(path.join(__dirname, 'render/resource_center/resource_center.html'), {
        query: { lesson: lesson ? '1' : '0' },
    });
});
ipcMain.on('resources:select', (event, resource) => {
    if (event.sender !== picker?.webContents || !host || host.isDestroyed()) return;
    host.webContents.send('resources:selected', resource);
    picker.close();
});
ipcMain.on('resources:close', event => {
    if (event.sender === host?.webContents) picker?.close();
});

app.on('window-all-closed', () => app.quit());
