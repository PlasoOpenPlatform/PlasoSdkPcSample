const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

function run(args, env) {
    return spawnSync(process.execPath, [path.join(__dirname, '../query.js'), ...args], { env, encoding: 'utf8' });
}

test('Node 签名对原始中文和特殊字符计算，编码后可还原，并使用整数秒', () => {
    const env = { PLASO_APP_ID: 'sample', PLASO_APP_KEY: 'test-only', PLASO_USER_NAME: '张老师 & A+B' };
    const result = run(['live', 'class-7', 'speaker', '--fast', '--preload'], env);
    assert.equal(result.status, 0);
    const fields = new URLSearchParams(result.stdout.trim());
    assert.equal(fields.get('userName'), env.PLASO_USER_NAME);
    assert.equal(fields.get('d_lowLatencyClass'), '1');
    assert.equal(fields.get('d_preload'), '1');
    assert.match(fields.get('validBegin'), /^\d+$/);
    const signature = fields.get('signature');
    fields.delete('signature');
    fields.sort();
    const plain = Array.from(fields, ([key, value]) => key + '=' + value).join('&');
    assert.equal(signature, createHmac('sha1', env.PLASO_APP_KEY).update(plain).digest('hex').toUpperCase());
    const playback = run(['player', 'R'], env);
    assert.equal(playback.status, 0);
    assert.equal(new URLSearchParams(playback.stdout).get('recordId'), 'R');
    assert.equal(run(['live', 'C', 'listener', '--preload'], env).status, 1);
    assert.equal(run(['player', 'R'], {}).status, 1);
});
