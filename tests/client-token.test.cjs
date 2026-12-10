const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const clientToken = require('../server/client-token.cjs');

test('Token 接口只使用会话身份签名，返回用户 Token 并处理拒绝与上游错误', async t => {
    const credentials = { PLASO_APP_ID: 'fixture-app', PLASO_APP_KEY: 'fixture-key' };
    for (const [name, value] of Object.entries(credentials)) {
        const previous = process.env[name];
        process.env[name] = value;
        t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
    }
    const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.equal(url, 'https://www.plaso.cn/dataentry/user/getToken');
        assert.equal(options.method, 'POST');
        const { signature, ...fields } = JSON.parse(options.body);
        assert.equal(fields.loginName, '学员 A');
        assert.equal(fields.userType, 'student');
        const message = Object.keys(fields).sort().map(key => key + '=' + fields[key]).join('&');
        assert.equal(signature, createHmac('sha1', credentials.PLASO_APP_KEY).update(message).digest('hex').toUpperCase());
        return Response.json({ code: 0, obj: { token: 'fixture-token', expire: 1200 } });
    });
    const res = {
        set(name, value) { assert.equal(name, 'Cache-Control'); assert.equal(value, 'no-store'); },
        sendStatus(code) { return code; }, status(code) { this.code = code; return this; }, json(body) { return body; },
    };
    const req = { body: { loginName: 'other', userType: 'teacher' } };
    assert.equal(await clientToken(req, res), 401);
    req.user = {};
    assert.equal(await clientToken(req, res), 403);
    assert.equal(upstream.mock.callCount(), 0);
    req.user.plaso = { loginName: '学员 A', userType: 'student' };
    assert.deepEqual(await clientToken(req, res), { token: 'fixture-token' });
    upstream.mock.mockImplementation(async () => Response.json({ code: 1, msg: 'no such user' }));
    await clientToken(req, res);
    assert.equal(res.code, 502);
});
