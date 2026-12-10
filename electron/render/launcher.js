import { status } from '../../common/utils.js';

const { ipcRenderer } = window.require('electron');
try {
    const sdk = window.require('@plasosdk/plaso-electron-sdk');
    document.getElementById('version').textContent = '课堂 SDK ' + sdk.getVersion();
} catch {
    // 忽略版本显示失败，避免阻塞模式选择。
}

const buttons = Array.from(document.querySelectorAll('[data-mode]'));
for (const button of buttons) {
    button.addEventListener('click', async () => {
        for (const item of buttons) item.disabled = true;
        status('正在打开所选示例模式…');
        try {
            await ipcRenderer.invoke('demo:switch-mode', button.dataset.mode);
        } catch (error) {
            status('切换示例模式失败：' + error.message, true);
            for (const item of buttons) item.disabled = false;
        }
    });
}
