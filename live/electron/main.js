const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');
const remoteMain = require('@electron/remote/main');
const { initRemoteMain } = require('@plasosdk/plaso-electron-sdk');

remoteMain.initialize();
initRemoteMain(remoteMain);
const clientMode = process.argv.includes('--client-sdk');
let host;
let picker;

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
    const { init } = require('@plasosdk/client-sdk/electron');
    const events = init(remoteMain, require('fluent-ffmpeg'), require('ffmpeg-static'));
    events.once('relaunch', args => {
        app.once('will-quit', () => app.relaunch({ args: args.slice(1) }));
        app.quit();
    });
    ipcMain.handle('client-sdk:wait-for-windows', async event => {
        if (event.sender !== host.webContents || event.senderFrame !== host.webContents.mainFrame) {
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

app.whenReady().then(() => {
    if (clientMode) {
        initClientSdk();
        host = createLocalWindow({ width: 1024, height: 780, title: '云学堂模块化SDK' }, {
            webviewTag: true, preload: path.join(__dirname, 'client-preload.cjs'),
        });
        remoteMain.enable(host.webContents);
        return host.loadFile(path.join(__dirname, '../../client-sdk/index.html'));
    }
    host = createLocalWindow({ width: 1024, height: 780, title: 'Electron 课堂SDK' });
    remoteMain.enable(host.webContents);
    host.loadFile(path.join(__dirname, 'index.html'), {
        query: { view: process.argv.includes('--lesson') ? 'lesson' : 'class' },
    });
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
    if (event.sender !== picker?.webContents || host.isDestroyed()) return;
    host.webContents.send('resources:selected', resource);
    picker.close();
});
ipcMain.on('resources:close', event => {
    if (event.sender === host?.webContents) picker?.close();
});

app.on('window-all-closed', () => app.quit());
