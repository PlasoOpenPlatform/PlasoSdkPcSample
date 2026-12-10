// 仅随本地 Client SDK 宿主页加载，使用 Electron 工程中安装的同一版本。
const { ipcRenderer } = require('electron');

window.plasoClientHost = {
    loadSdk: () => require('@plasosdk/client-sdk'),
    waitForWindowsClosed: () => ipcRenderer.invoke('client-sdk:wait-for-windows'),
    switchMode: mode => ipcRenderer.invoke('demo:switch-mode', mode),
};
