// 在 Node 业务后端或本机终端运行。所有输入均为公开协议中的标量字段。
const { createHmac } = require('node:crypto');

// 签名使用原始标量值，URL 编码在签名后完成。Token 接口也使用这套签名规则。
function signParams(params, key) {
    const entries = Object.keys(params).sort().map(name => [name, params[name]]);
    const plain = entries.map(([name, value]) => name + '=' + value).join('&');
    const signature = createHmac('sha1', key).update(plain, 'utf8').digest('hex').toUpperCase();
    return { ...Object.fromEntries(entries), signature };
}

function makeQuery(args, env) {
    const [scene, id, ...options] = args;
    if (!['live', 'player'].includes(scene) || !id?.trim()) {
        throw new Error('用法：node query.js live <meetingId> [listener|monitor|speaker|assistant] [--fast] [--preload]，或 node query.js player <recordId>');
    }
    if (!env.PLASO_APP_ID || !env.PLASO_APP_KEY) throw new Error('请在运行 Node 的环境中设置 PLASO_APP_ID 和 PLASO_APP_KEY');
    const params = {
        appId: env.PLASO_APP_ID,
        appType: scene === 'player' ? 'player' : 'liveclassSDK',
        validBegin: Math.floor(Date.now() / 1000),
        validTime: 10800,
    };
    if (scene === 'player') {
        if (options.length) throw new Error('回放命令只需 recordId');
        params.recordId = id;
    } else {
        const role = options[0] && !options[0].startsWith('--') ? options.shift() : 'listener';
        if (!['listener', 'monitor', 'speaker', 'assistant'].includes(role)) throw new Error('未知课堂角色');
        if (options.some(option => !['--fast', '--preload'].includes(option))) throw new Error('未知课堂选项');
        Object.assign(params, {
            meetingId: id, meetingType: 'public', mediaType: 'video', d_dimension: '1280x720',
            loginName: env.PLASO_LOGIN_NAME || 'demo-' + role,
            userName: env.PLASO_USER_NAME || '示例用户', userType: role,
        });
        if (options.includes('--fast')) params.d_lowLatencyClass = 1;
        if (options.includes('--preload')) {
            if (!['speaker', 'assistant'].includes(role)) throw new Error('预加载需要有权限的主讲或助教');
            params.d_preload = 1;
        }
    }
    const signed = signParams(params, env.PLASO_APP_KEY);
    return Object.entries(signed).map(([name, value]) => name + '=' + encodeURIComponent(value)).join('&');
}

if (require.main === module) {
    try {
        console.log(makeQuery(process.argv.slice(2), process.env));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { signParams };
