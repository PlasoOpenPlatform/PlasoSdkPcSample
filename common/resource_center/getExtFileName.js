import { getFileUrl } from '../mock.js';

export function httpsUrl(value) {
    try {
        const url = new URL(value);
        if (url.protocol === 'https:') return value;
    } catch {
        // 统一报告返回值不符合资源 URL 契约。
    }
    throw new Error('资源地址须为完整的 HTTPS URL（以 https:// 开头）');
}

export async function getExtFileName(info) {
    // 兼容旧版公开示例已经写入历史课堂的资源标识。
    if (typeof info === 'string' && info.startsWith('https://')) return httpsUrl(info);
    if (info?.[0] === 'url') return httpsUrl(info[1]);
    if (info?.[0] === 'struct') {
        const { host, path, fileName } = info[1];
        return httpsUrl(host + path + fileName);
    }
    return httpsUrl(await getFileUrl(info));
}
