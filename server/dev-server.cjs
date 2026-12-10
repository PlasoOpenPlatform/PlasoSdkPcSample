// 仅用于本机开发联调：同时提供静态示例页面与本地 /demo-api/* 签发接口。
// 生产环境请将签名与鉴权逻辑部署在您的业务服务端，勿直接对外暴露本脚本。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { buildLiveQuery, buildPlayerQuery } = require('../query.js');
const clientToken = require('./client-token.cjs');

const ROOT = path.resolve(__dirname, '..');
const BLOCKED_TOP_DIRS = new Set(['server', 'tests', 'node_modules', '.git']);
const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
    });
    res.end(body);
}

function applyLocalCors(req, res) {
    const origin = req.headers.origin;
    if (!origin) return;
    if (origin === 'null' || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    }
}

async function readJsonBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) throw new Error('请求体过大');
        chunks.push(chunk);
    }
    const text = Buffer.concat(chunks).toString('utf8').trim();
    if (!text) return {};
    try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('请求体须为 JSON 对象');
        }
        return parsed;
    } catch {
        throw new Error('请求体不是有效的 JSON 对象');
    }
}

async function handleApi(req, res, route, env) {
    applyLocalCors(req, res);
    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }
    if (req.method !== 'POST') {
        return sendJson(res, 405, { error: '业务接口仅支持 POST 请求' });
    }

    let body;
    try {
        body = await readJsonBody(req);
    } catch (error) {
        return sendJson(res, 400, { error: error.message });
    }

    try {
        if (route === 'class/query') {
            const query = buildLiveQuery({
                meetingId: body.meetingId,
                userType: body.userType,
                fast: body.d_lowLatencyClass === 1 || body.d_lowLatencyClass === '1',
                preload: body.d_preload === 1 || body.d_preload === '1',
            }, env);
            return sendJson(res, 200, { query });
        }
        if (route === 'cloud-recorder/query') {
            const query = buildLiveQuery({ meetingId: body.meetingId, userType: 'monitor' }, env);
            return sendJson(res, 200, { query });
        }
        if (route === 'player/query') {
            const query = buildPlayerQuery({ recordId: body.recordId }, env);
            return sendJson(res, 200, { query });
        }
        if (route === 'client/token') {
            const loginName = env.PLASO_LOGIN_NAME?.trim();
            const userType = env.PLASO_CLIENT_USER_TYPE?.trim() || 'student';
            if (!loginName) {
                return sendJson(res, 400, {
                    error: '本地联调获取用户访问 Token 须设置环境变量 PLASO_LOGIN_NAME（伯索机构后台已存在的用户账号）',
                });
            }
            if (!['student', 'teacher', 'assistant'].includes(userType)) {
                return sendJson(res, 400, {
                    error: '环境变量 PLASO_CLIENT_USER_TYPE 仅支持 student、teacher 或 assistant',
                });
            }
            // 复用 server/client-token.cjs 的正式签发逻辑。
            let statusCode = 200;
            const headers = {};
            const mockRes = {
                set(name, value) { headers[name] = value; },
                status(code) { statusCode = code; return this; },
                sendStatus(code) { res.writeHead(code, headers); res.end(); },
                json(payload) {
                    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
                    res.end(JSON.stringify(payload));
                },
            };
            const prevId = process.env.PLASO_APP_ID;
            const prevKey = process.env.PLASO_APP_KEY;
            if (env !== process.env) {
                if (env.PLASO_APP_ID === undefined) delete process.env.PLASO_APP_ID; else process.env.PLASO_APP_ID = env.PLASO_APP_ID;
                if (env.PLASO_APP_KEY === undefined) delete process.env.PLASO_APP_KEY; else process.env.PLASO_APP_KEY = env.PLASO_APP_KEY;
            }
            try {
                await clientToken({ user: { plaso: { loginName, userType } } }, mockRes);
            } finally {
                if (env !== process.env) {
                    if (prevId === undefined) delete process.env.PLASO_APP_ID; else process.env.PLASO_APP_ID = prevId;
                    if (prevKey === undefined) delete process.env.PLASO_APP_KEY; else process.env.PLASO_APP_KEY = prevKey;
                }
            }
            return;
        }
        if (route === 'class/preload-files') {
            const files = env.PLASO_PRELOAD_FILES ? JSON.parse(env.PLASO_PRELOAD_FILES) : [];
            return sendJson(res, 200, { files });
        }
        if (route === 'files/list') {
            return sendJson(res, 200, { files: [] });
        }
        return sendJson(res, 501, { error: '本地联调服务未实现 ' + route + '，请参考 README 对接实际业务后端' });
    } catch (error) {
        const missingCreds = error.message.includes('PLASO_APP_ID');
        return sendJson(res, missingCreds ? 500 : 400, { error: error.message });
    }
}

function serveStatic(req, res, pathname, root) {
    if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405);
        res.end('Method Not Allowed');
        return;
    }
    let decoded;
    try {
        decoded = decodeURIComponent(pathname);
    } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
    }
    const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const segments = relative.split('/');
    if (segments.some(seg => seg === '..' || seg.startsWith('.')) || BLOCKED_TOP_DIRS.has(segments[0]) || segments.includes('node_modules')) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
    }
    let filePath = path.resolve(root, relative);
    if (!filePath.startsWith(root + path.sep) && filePath !== root) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
    }
    fs.stat(filePath, (err, stat) => {
        if (err) {
            res.writeHead(404);
            res.end('Not Found');
            return;
        }
        if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
        fs.readFile(filePath, (readErr, data) => {
            if (readErr) {
                res.writeHead(404);
                res.end('Not Found');
                return;
            }
            const mime = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
            res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
            res.end(req.method === 'HEAD' ? undefined : data);
        });
    });
}

function createDevServer({ root = ROOT, env = process.env } = {}) {
    return http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname.startsWith('/demo-api/')) {
            const route = url.pathname.slice('/demo-api/'.length);
            handleApi(req, res, route, env).catch(error => {
                if (!res.headersSent) sendJson(res, 500, { error: error.message });
            });
            return;
        }
        serveStatic(req, res, url.pathname, root);
    });
}

if (require.main === module) {
    const port = Number(process.env.PORT) || 8080;
    const server = createDevServer();
    server.listen(port, '127.0.0.1', () => {
        const hasCreds = !!(process.env.PLASO_APP_ID && process.env.PLASO_APP_KEY);
        const hasLogin = !!process.env.PLASO_LOGIN_NAME;
        console.log(`伯索 PC SDK 本地联调服务已启动：http://127.0.0.1:${port}/`);
        console.log(`- 课堂与回放签发（/demo-api/class/query、player/query）：${hasCreds ? '已就绪' : '未配置 PLASO_APP_ID / PLASO_APP_KEY'}`);
        console.log(`- 模块化 SDK Token（/demo-api/client/token）：${hasCreds && hasLogin ? `已就绪（账号 ${process.env.PLASO_LOGIN_NAME}，角色 ${process.env.PLASO_CLIENT_USER_TYPE || 'student'}）` : '如需测试请额外设置 PLASO_LOGIN_NAME 及可选 PLASO_CLIENT_USER_TYPE'}`);
        console.log('提示：仅监听 127.0.0.1 供本机联调，请勿直接部署到生产公网。');
    });
}

module.exports = { createDevServer };
