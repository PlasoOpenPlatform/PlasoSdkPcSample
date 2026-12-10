// 客户业务后端接口示例约定，详情见 README。Electron 本地页面请将 API_BASE 配置为完整的 HTTPS 地址。
const API_BASE = '/demo-api/';

function endpoint(route) {
    const url = new URL(route, new URL(API_BASE, location.href));
    if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('Electron 本地页面无法使用相对路径请求后端，请在 common/mock.js 中将 API_BASE 配置为完整的 HTTPS 地址');
    }

    return url;
}

async function post(route, body) {
    const url = endpoint(route);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
        const response = await fetch(url, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        if (!response.ok) {
            let detail = '';
            try {
                const errData = await response.json();
                if (typeof errData?.error === 'string' && errData.error.trim()) detail = '：' + errData.error.trim();
            } catch {
                // 非 JSON 错误体忽略，仅保留状态码。
            }
            throw new Error('HTTP ' + response.status + detail);
        }
        const data = await response.json();
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('接口响应须为 JSON 对象');
        return data;
    } catch (error) {
        const reason = error.name === 'AbortError' ? '请求超时' : error.message;
        throw new Error('业务接口 ' + route + ' 请求失败（' + reason + '）。若尚未对接后端请使用「手动粘贴」，否则请检查 common/mock.js 与服务端配置');
    } finally {
        clearTimeout(timer);
    }
}

export async function getClassQuery({ meetingId, userType, fast, preload }) {
    const params = { meetingId, userType };
    if (fast) params.d_lowLatencyClass = 1;
    if (preload) params.d_preload = 1;
    return (await post('class/query', params)).query;
}

export async function getClientToken() {
    const { token } = await post('client/token', {});
    if (typeof token !== 'string' || !token.trim()) throw new Error('业务接口 client/token 未返回有效 Token');
    return token.trim();
}

export async function getRecordingQuery(meetingId) {
    return (await post('cloud-recorder/query', { meetingId })).query;
}

export async function getPlayerQuery(recordId) {
    return (await post('player/query', { recordId })).query;
}

export async function getFileUrl(info) {
    return (await post('files/url', { info })).url;
}

export async function getParsedUrl(info, suffix) {
    return (await post('files/parsed-url', { info, suffix })).url;
}

export async function listParsedFiles() {
    const { files } = await post('files/list', {});
    if (!Array.isArray(files)) throw new Error('业务接口 files/list 响应缺少 files 数组');
    return files;
}

export async function uploadForParsing(file, onProgress) {
    const url = endpoint('files/upload');
    const data = new FormData();
    data.append('file', file);
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        xhr.withCredentials = true;
        xhr.timeout = 120000;
        xhr.upload.onprogress = event => {
            if (event.lengthComputable) onProgress(Math.round(100 * event.loaded / event.total));
        };
        xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('上传接口 files/upload 返回 HTTP ' + xhr.status));
        xhr.onerror = () => reject(new Error('无法连接上传接口 files/upload，请检查 common/mock.js 与后端配置'));
        xhr.ontimeout = () => reject(new Error('上传接口 files/upload 请求超时'));
        xhr.send(data);
    });
}

export async function getPreloadFiles(meetingId) {
    const { files } = await post('class/preload-files', { meetingId });
    if (files === null) return null;
    if (!Array.isArray(files) || !files.every(item => Array.isArray(item) && item.length === 3 &&
        typeof item[0] === 'string' && item[0].trim() && typeof item[1] === 'string' && item[1].trim() &&
        [210, 1000, 1010, 1100, 1110, 1200].includes(item[2]))) {
        throw new Error('业务接口 class/preload-files 返回的课件清单格式不正确');
    }
    return files;
}

export async function getMiniLessonUpload(lessonId, loginName, topic) {
    const result = await post('mini-lesson/upload', { lessonId, loginName, topic });
    const params = typeof result.query === 'string' ? new URLSearchParams(result.query) : new URLSearchParams(result.query || {});
    const tokenFields = ['accessKeyId', 'accessKeySecret', 'stsToken', 'uploadPath', 'bucket', 'region', 'provider'];
    if (!params.get('recordId') || !params.get('signature') || tokenFields.some(key => !result.token?.[key]) ||
        !(Number(result.token.expire) > Date.now() / 1000)) {
        throw new Error('业务接口 mini-lesson/upload 缺少上传签名或有效的 OSS 临时凭证');
    }
    return result;
}
