const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');
const remoteMain = require('@electron/remote/main');
const { initRemoteMain } = require('@plasosdk/plaso-electron-sdk');

remoteMain.initialize();
initRemoteMain(remoteMain);
let host;
let picker;

function createLocalWindow(options) {
    const win = new BrowserWindow({
        ...options,
        webPreferences: { nodeIntegration: true, contextIsolation: false },
    });
    // 启用 Node 的宿主窗口只加载随应用打包的本地界面。
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return win;
}

app.whenReady().then(() => {
    host = createLocalWindow({ width: 1024, height: 780, title: '伯索课堂 SDK 示例' });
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
