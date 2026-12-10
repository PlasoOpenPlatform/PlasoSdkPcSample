// 兼容从原微课目录启动 Electron 的用法。
process.argv.push('--lesson');
require('../live/electron/main.js');
