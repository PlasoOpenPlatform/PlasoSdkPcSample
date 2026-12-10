import { getClientToken } from '../common/mock.js';
import { status } from '../common/utils.js';

const desktop = window.plasoClientHost;
const authorize = document.getElementById('authorize');
const source = document.getElementById('source');
const tokenInput = document.getElementById('token');
const modules = document.getElementById('modules');
let container = document.getElementById('stage');
let sdk;
let client;

if (location.protocol === 'file:') document.querySelector('.back').hidden = true;

function updateSource() {
    const paste = source.value === 'paste';
    document.getElementById('paste').hidden = !paste;
    tokenInput.disabled = !paste;
    if (!paste) tokenInput.value = '';
}
source.addEventListener('change', updateSource);
updateSource();

async function loadSdk() {
    if (desktop) return desktop.loadSdk();
    if (location.protocol === 'file:') throw new Error('请从本地静态服务或 Electron 示例入口打开此页');
    try {
        return await import('https://cdn.jsdelivr.net/npm/@plasosdk/client-sdk@3.1.0/dist/index.mjs');
    } catch {
        throw new Error('云学堂模块化SDK 加载失败，请检查 jsDelivr 的网络连接并重试');
    }
}

authorize.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = authorize.querySelector('fieldset');
    if (fields.disabled || client) return;
    fields.disabled = true;
    try {
        // 宿主页即使被刷新，旧账号的 Electron 模块窗口仍可能存活。
        if (desktop) {
            status('如有上次打开的模块窗口，请先关闭。');
            await desktop.waitForWindowsClosed();
        }
        status('正在准备云学堂模块化SDK…');
        sdk = await loadSdk();
        const token = source.value === 'paste' ? tokenInput.value.trim() : await getClientToken();
        if (!token) throw new Error('请粘贴用户访问 Token');
        client = new sdk.PlasoClient({
            token, container, platform: 'plaso', env: sdk.Environment.PROD,
            onError: error => status(error.message, true),
        });
        tokenInput.value = '';
        authorize.hidden = true;
        modules.hidden = false;
        status('请选择要打开的模块。');
    } catch (error) {
        status(error.message, true);
    } finally {
        fields.disabled = false;
    }
});

for (const button of modules.querySelectorAll('[data-module]')) {
    button.addEventListener('click', async () => {
        if (!client || modules.disabled) return;
        modules.disabled = true;
        try {
            container.hidden = !!desktop;
            status(desktop ? '已请求打开' + button.textContent + '窗口。' : '已选择' + button.textContent + '。');
            await client.createModule(sdk.PlasoContentType[button.dataset.module]);
        } catch (error) {
            status(error.message, true);
        } finally {
            modules.disabled = false;
        }
    });
}

document.getElementById('leave').addEventListener('click', async () => {
    if (modules.disabled) return;
    modules.disabled = true;
    try {
        if (client) {
            container = client.destroy() || container;
            client = null;
            container.hidden = true;
        }
        if (desktop) {
            status('正在等待模块窗口关闭。如正在上课或备课，请先退出课堂并关闭课堂列表。');
            await desktop.waitForWindowsClosed();
        }
        modules.hidden = true;
        authorize.hidden = false;
        status('');
        source.focus();
    } catch (error) {
        status(error.message, true);
    } finally {
        modules.disabled = false;
    }
});
