const { signParams } = require('../query.js');

// 在 Express 业务服务中挂载到 POST /demo-api/client/token，由登录中间件提供 req.user.plaso。
// 注意：用户访问 Token 接口的 userType 为 student / teacher / assistant（与课堂 query 的 listener / speaker 不同）。
module.exports = async function clientToken(req, res) {
    res.set('Cache-Control', 'no-store');
    if (!req.user) return res.sendStatus(401);
    const { loginName, userType } = req.user.plaso || {};
    if (typeof loginName !== 'string' || !loginName.trim() || !['student', 'teacher', 'assistant'].includes(userType)) {
        return res.sendStatus(403);
    }
    const { PLASO_APP_ID: appId, PLASO_APP_KEY: key } = process.env;
    if (!appId || !key) return res.status(500).json({ error: '服务端尚未配置伯索机构凭证（PLASO_APP_ID / PLASO_APP_KEY）' });
    const params = signParams({ appId, loginName, userType, validBegin: Math.floor(Date.now() / 1000), validTime: 1200 }, key);
    try {
        const response = await fetch('https://www.plaso.cn/dataentry/user/getToken', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params), redirect: 'error', signal: AbortSignal.timeout(8000),
        });
        if (response.ok) {
            const { code, obj } = await response.json();
            if (code === 0 && typeof obj?.token === 'string' && obj.token.trim()) {
                return res.json({ token: obj.token });
            }
        }
    } catch {
        // 上游响应可能包含敏感信息，仅向前端返回抽象错误。
    }
    return res.status(502).json({ error: '未能从伯索开放平台获取用户访问 Token' });
};
