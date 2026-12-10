import { getClientToken } from '../common/mock.js';
import { status } from '../common/utils.js';

const desktop = window.plasoClientHost;
const authorize = document.getElementById('authorize');
const source = document.getElementById('source');
const sourceHint = document.getElementById('source-hint');
const moduleHint = document.getElementById('module-hint');
const tokenInput = document.getElementById('token');
const modules = document.getElementById('modules');
const switchModeButton = document.getElementById('switch-mode');
let container = document.getElementById('stage');
let sdk;
let client;

if (location.protocol === 'file:') {
    document.querySelector('.mast-links').hidden = true;
}
if (desktop) {
    moduleHint.textContent = '请选择要打开的模块（各模块将以独立窗口打开，重复点击同一模块会聚焦已有窗口）：';
    if (typeof desktop.switchMode === 'function') {
        switchModeButton.hidden = false;
        switchModeButton.onclick = async () => {
            if (client) return;
            try {
                await desktop.switchMode('launcher');
            } catch (error) {
                status('切换示例模式失败：' + error.message, true);
            }
        };
    }
}

function updateSource() {
    const paste = source.value === 'paste';
    document.getElementById('paste').hidden = !paste;
    tokenInput.disabled = !paste;
    if (!paste) tokenInput.value = '';
    if (paste) {
        sourceHint.innerHTML = 'Token 须由业务服务端调用伯索 <code>POST /dataentry/user/getToken</code> 接口签发，请勿在前端存放 <code>appKey</code> / <code>signKey</code>。';
    } else if (desktop) {
        sourceHint.innerHTML = '将请求 <code>common/mock.js</code> 中配置的 <code>client/token</code> 接口。Electron 本地页须先将 <code>API_BASE</code> 配置为完整的 HTTPS 后端地址。';
    } else {
        sourceHint.innerHTML = '将携带登录 Cookie 请求 <code>POST /demo-api/client/token</code>（可在 <code>common/mock.js</code> 修改地址）。如用 <code>npm run dev</code> 启动本地联调服务，配置 <code>PLASO_APP_ID</code>、<code>PLASO_APP_KEY</code> 与 <code>PLASO_LOGIN_NAME</code> 即可直接获取。';
    }
}
source.addEventListener('change', updateSource);
updateSource();

async function loadSdk() {
    if (desktop) return desktop.loadSdk();
    if (location.protocol === 'file:') {
        throw new Error('请通过本地静态服务（npm start）或 Electron 示例入口打开此页，不要直接双击打开 HTML 文件');
    }
    try {
        return await import('https://cdn.jsdelivr.net/npm/@plasosdk/client-sdk@3.1.0/dist/index.mjs');
    } catch {
        throw new Error('云学堂模块化 SDK 加载失败，请检查网络能否访问 jsDelivr CDN 后重试');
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
            status('检测到上次打开的模块窗口尚未关闭，请先关闭后再继续。');
            await desktop.waitForWindowsClosed();
        }
        status('正在加载云学堂模块化 SDK…');
        sdk = await loadSdk();
        const token = source.value === 'paste' ? tokenInput.value.trim() : await getClientToken();
        if (!token) throw new Error('请输入用户访问 Token');
        client = new sdk.PlasoClient({
            token, container, platform: 'plaso', env: sdk.Environment.PROD,
            onError: error => status(error.message, true),
        });
        tokenInput.value = '';
        authorize.hidden = true;
        modules.hidden = false;
        if (desktop) switchModeButton.hidden = true;
        status('账号已就绪，请选择要打开的业务模块。');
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
        const name = button.textContent;
        try {
            container.hidden = !!desktop;
            status(desktop ? '正在打开' + name + '窗口…' : '正在加载' + name + '模块…');
            await client.createModule(sdk.PlasoContentType[button.dataset.module]);
            status(desktop ? '已打开' + name + '窗口。' : '已切换到' + name + '模块。');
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
            status('正在关闭模块窗口… 如正在上课或备课，请先退出课堂再关闭课堂列表窗口。');
            await desktop.waitForWindowsClosed();
        }
        modules.hidden = true;
        authorize.hidden = false;
        if (desktop && typeof desktop.switchMode === 'function') switchModeButton.hidden = false;
        status('');
        source.focus();
    } catch (error) {
        status(error.message, true);
    } finally {
        modules.disabled = false;
    }
});
