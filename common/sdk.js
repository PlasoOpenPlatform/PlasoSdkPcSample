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
                reject(new Error('SDK 资源加载失败：' + url));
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
    if (!window.PlasoStyleUpime?.createLiveClient) throw new Error('Web 课堂SDK 加载后未找到 createLiveClient');
    return window.PlasoStyleUpime;
}

export async function loadPlayerSdk() {
    await Promise.all([
        loadAsset(CDN + 'js/hls.js'),
        loadAsset(CDN + 'css/plaso_upime_player-' + PLAYER_VERSION + '.css', true),
    ]);
    await loadAsset(CDN + 'js/plaso_upime_player-' + PLAYER_VERSION + '.js');
    if (!window.PlasoUpimePlayer) throw new Error('播放器 SDK 加载后未找到 PlasoUpimePlayer');
    return window.PlasoUpimePlayer;
}

// 只读取必要字段进行检查，传给 SDK 的始终是原签名串。
export function signedQuery(value, { player = false, id, userType, fast } = {}) {
    if (typeof value !== 'string' || !value.trim()) throw new Error('缺少签名 query，请粘贴签名或配置业务后端');
    const query = value.trim().replace(/^\?/, '');
    const params = new URLSearchParams(query);
    const appType = player ? 'player' : 'liveclassSDK';
    if (params.get('appType') !== appType) throw new Error('当前场景需要 appType=' + appType + ' 的签名');
    const field = player ? 'recordId' : 'meetingId';
    for (const name of ['appId', field, 'signature', 'validBegin', 'validTime']) {
        if (!params.get(name)) throw new Error('签名 query 缺少 ' + name);
    }
    if (id && params.get(field) !== id) throw new Error('签名的 ' + field + ' 与请求不符');
    if (userType && params.get('userType') !== userType) throw new Error('签名角色与所选角色不符，应为 ' + userType);
    if (fast !== undefined && (params.get('d_lowLatencyClass') === '1') !== fast) {
        throw new Error('签名与所选课堂模式不符，极速课堂需要服务端签入 d_lowLatencyClass=1');
    }
    const begin = Number(params.get('validBegin'));
    const duration = Number(params.get('validTime'));
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(begin) || !Number.isInteger(duration) || duration <= 0 || begin > now || begin + duration <= now) {
        throw new Error('签名未生效或已过期，请从业务后端获取新签名，并检查本机时间');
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
