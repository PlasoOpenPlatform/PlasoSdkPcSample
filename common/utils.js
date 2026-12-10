import { getExtFileName } from './resource_center/getExtFileName.js';
import { getPreParseFileName } from './resource_center/getPreParseFileName.js';

export function status(message, error = false) {
    const output = document.getElementById('status');
    output.textContent = message;
    output.classList.toggle('error', error);
}

// SDK 会等待这些 Promise。既向接入方显示失败原因，也将失败传回 SDK。
export function resourceCallbacks(report = status) {
    function withError(label, callback) {
        return async (...args) => {
            try {
                return await callback(...args);
            } catch (error) {
                report(label + '：' + error.message, true);
                throw error;
            }
        };
    }
    return {
        getExtFileName: withError('获取私有资源失败', getExtFileName),
        getPreParseFileName: withError('获取预解析资源失败', getPreParseFileName),
    };
}

export function formatTime(seconds) {
    const time = Math.max(0, Math.floor(Number(seconds) || 0));
    return Math.floor(time / 3600) + ':' + String(Math.floor(time / 60) % 60).padStart(2, '0') +
        ':' + String(time % 60).padStart(2, '0');
}
