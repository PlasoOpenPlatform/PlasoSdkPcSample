const CDN = 'https://wwwr.plaso.cn/static/sdk/';
const LIVE_VERSION = '1.74.111';
const PLAYER_VERSION = '1.74.111';
const loading = new Map();

function loadAsset(url, stylesheet = false) {
    if (!loading.has(url)) {
        const promise = new Promise((resolve, reject) => {
            const element = document.createElement(stylesheet ? 'link' : 'script');
            if (stylesheet) {
                element.rel = 'stylesheet';
                element.href = url;
            } else {
                element.src = url;
            }
            element.onload = resolve;
            element.onerror = () => {
                element.remove();
                reject(new Error('SDK 资源加载失败（请检查网络能否访问 wwwr.plaso.cn）：' + url));
            };
            document.head.append(element);
        });
        loading.set(url, promise.catch(error => {
            loading.delete(url);
            throw error;
        }));
    }
    return loading.get(url);
}

export async function loadClassSdk() {
    await loadAsset(CDN + 'js/plaso_style_upime-' + LIVE_VERSION + '.js');
    if (!window.PlasoStyleUpime?.createLiveClient) throw new Error('Web 课堂 SDK 已加载，但未找到入口方法 PlasoStyleUpime.createLiveClient');
    return window.PlasoStyleUpime;
}

export async function loadPlayerSdk() {
    await Promise.all([
        loadAsset(CDN + 'js/hls.js'),
        loadAsset(CDN + 'css/plaso_upime_player-' + PLAYER_VERSION + '.css', true),
    ]);
    await loadAsset(CDN + 'js/plaso_upime_player-' + PLAYER_VERSION + '.js');
    if (!window.PlasoUpimePlayer) throw new Error('播放器 SDK 已加载，但未找到构造函数 PlasoUpimePlayer');
    return window.PlasoUpimePlayer;
}

// 只读取必要字段进行校验，传给 SDK 的始终是原始签名串。
export function signedQuery(value, { player = false, id, userType, fast } = {}) {
    if (typeof value !== 'string' || !value.trim()) {
        throw new Error('缺少已签名 query，请手动粘贴签名或切换为从业务后端获取');
    }
    const query = value.trim().replace(/^\?/, '');
    const params = new URLSearchParams(query);
    const appType = player ? 'player' : 'liveclassSDK';
    const actualAppType = params.get('appType');
    if (actualAppType !== appType) {
        throw new Error('签名类型不匹配：当前场景需要 appType=' + appType + '（实际为 ' + (actualAppType || '空') + '）');
    }
    const field = player ? 'recordId' : 'meetingId';
    for (const name of ['appId', field, 'signature', 'validBegin', 'validTime']) {
        if (!params.get(name)) throw new Error('签名 query 缺少必填参数：' + name);
    }
    if (id && params.get(field) !== id) {
        throw new Error('签名的 ' + field + ' 与请求不符（期望 ' + id + '，实际为 ' + params.get(field) + '）');
    }
    if (userType && params.get('userType') !== userType) {
        throw new Error('签名角色（' + (params.get('userType') || '空') + '）与当前所选角色不符，应为 ' + userType);
    }
    if (fast !== undefined && (params.get('d_lowLatencyClass') === '1') !== fast) {
        throw new Error(fast
            ? '签名与所选课堂模式不符：极速课堂需要服务端在签名前加入 d_lowLatencyClass=1'
            : '签名与所选课堂模式不符：该签名包含 d_lowLatencyClass=1，请将课堂模式切换为「极速课堂」或重新签发实时课堂签名');
    }
    const begin = Number(params.get('validBegin'));
    const duration = Number(params.get('validTime'));
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(begin) || !Number.isInteger(duration) || duration <= 0 || begin > now || begin + duration <= now) {
        throw new Error('签名尚未生效或已过期，请重新生成签名并检查本机系统时间');
    }
    return query;
}

export function mountSignedUrl(stage, query, player = false) {
    const frame = document.createElement('iframe');
    frame.title = player ? '历史课堂回放' : '实时课堂';
    frame.allow = 'camera; microphone; autoplay; fullscreen';
    frame.allowFullscreen = true;
    frame.src = CDN + 'styleupime/' + (player ? PLAYER_VERSION : LIVE_VERSION) + '/?' + query;
    stage.replaceChildren(frame);
    return () => frame.remove();
}
