// 在 Node 业务后端或本机终端运行，生成用于联调的已签名 query。
const { createHmac } = require('node:crypto');

const ROLES = ['listener', 'monitor', 'speaker', 'assistant'];

const USAGE = [
    '用法：',
    '  node query.js live <meetingId> [listener|monitor|speaker|assistant] [--fast] [--preload]',
    '  node query.js player <recordId>',
    '',
    '环境变量：',
    '  PLASO_APP_ID      必填，伯索开放平台分配的 appId',
    '  PLASO_APP_KEY     必填，伯索签名密钥（与开放平台文档中的 signKey 为同一把密钥）',
    '  PLASO_LOGIN_NAME  可选，用户唯一 ID（默认 demo-<角色>；多人同时进课请使用不同值）',
    '  PLASO_USER_NAME   可选，用户昵称（默认「示例用户」）',
    '  PLASO_VALID_TIME  可选，签名有效期秒数（默认 10800，即 3 小时）',
    '',
    '示例：',
    '  node query.js live class-001 listener             # 学生进入实时课堂',
    '  node query.js live class-001 monitor --fast       # 监课进入极速课堂',
    '  node query.js live class-001 speaker --preload    # 主讲进课并开启自动加载课件',
    '  node query.js player record-001                   # 历史课堂回放',
].join('\n');

// 签名使用原始标量值，URL 编码在签名后完成。用户访问 Token 接口同样使用此签名规则。
function signParams(params, key) {
    const entries = Object.keys(params).sort().map(name => [name, params[name]]);
    const plain = entries.map(([name, value]) => name + '=' + value).join('&');
    const signature = createHmac('sha1', key).update(plain, 'utf8').digest('hex').toUpperCase();
    return { ...Object.fromEntries(entries), signature };
}

function encodeQuery(params, key) {
    const signed = signParams(params, key);
    return Object.entries(signed).map(([name, value]) => name + '=' + encodeURIComponent(value)).join('&');
}

function resolveCredentials(env) {
    const appId = env.PLASO_APP_ID?.trim();
    const appKey = env.PLASO_APP_KEY?.trim();
    if (!appId || !appKey) {
        throw new Error('请先设置环境变量 PLASO_APP_ID 和 PLASO_APP_KEY（appKey 与开放平台文档中的 signKey 为同一把密钥）');
    }
    const rawValidTime = Number(env.PLASO_VALID_TIME);
    const validTime = Number.isInteger(rawValidTime) && rawValidTime > 0 ? rawValidTime : 10800;
    return { appId, appKey, validTime };
}

function buildLiveQuery({ meetingId, userType = 'listener', fast = false, preload = false }, env = process.env) {
    const id = typeof meetingId === 'string' ? meetingId.trim() : '';
    if (!id) throw new Error('缺少课堂 ID（meetingId）');
    if (!ROLES.includes(userType)) {
        throw new Error('未知课堂角色 "' + userType + '"，可选值：listener（学生）、monitor（监课）、speaker（主讲）、assistant（助教）');
    }
    if (preload && !['speaker', 'assistant'].includes(userType)) {
        throw new Error('--preload（进课自动加载课件）仅支持主讲（speaker）或有权限的助教（assistant）');
    }
    const { appId, appKey, validTime } = resolveCredentials(env);
    const params = {
        appId,
        appType: 'liveclassSDK',
        validBegin: Math.floor(Date.now() / 1000),
        validTime,
        meetingId: id,
        meetingType: 'public',
        mediaType: 'video',
        d_dimension: '1280x720',
        loginName: env.PLASO_LOGIN_NAME || 'demo-' + userType,
        userName: env.PLASO_USER_NAME || '示例用户',
        userType,
    };
    if (fast) params.d_lowLatencyClass = 1;
    if (preload) params.d_preload = 1;
    return encodeQuery(params, appKey);
}

function buildPlayerQuery({ recordId }, env = process.env) {
    const id = typeof recordId === 'string' ? recordId.trim() : '';
    if (!id) throw new Error('缺少回放 ID（recordId）');
    const { appId, appKey, validTime } = resolveCredentials(env);
    return encodeQuery({
        appId,
        appType: 'player',
        validBegin: Math.floor(Date.now() / 1000),
        validTime,
        recordId: id,
    }, appKey);
}

function makeQuery(args, env) {
    const [scene, id, ...options] = args;
    if (!['live', 'player'].includes(scene) || !id?.trim()) {
        throw new Error(USAGE);
    }
    if (scene === 'player') {
        if (options.length) throw new Error('回放模式只需传入 recordId，不需要额外参数');
        return buildPlayerQuery({ recordId: id }, env);
    }
    const role = options[0] && !options[0].startsWith('--') ? options.shift() : 'listener';
    if (options.some(option => !['--fast', '--preload'].includes(option))) {
        throw new Error('未知选项，仅支持 --fast（极速课堂）与 --preload（进课自动加载课件）');
    }
    return buildLiveQuery({
        meetingId: id,
        userType: role,
        fast: options.includes('--fast'),
        preload: options.includes('--preload'),
    }, env);
}

if (require.main === module) {
    const args = process.argv.slice(2);
    if (args.includes('--help') || args.includes('-h')) {
        console.log(USAGE);
    } else {
        try {
            console.log(makeQuery(args, process.env));
        } catch (error) {
            console.error(error.message);
            process.exitCode = 1;
        }
    }
}

module.exports = { signParams, buildLiveQuery, buildPlayerQuery };
