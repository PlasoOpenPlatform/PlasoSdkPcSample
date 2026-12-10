const path = require('node:path');
const { chmod } = require('node:fs/promises');

module.exports = async ({ electronPlatformName }) => {
    if (electronPlatformName !== 'darwin') return;
    const lib = path.join(__dirname, 'node_modules/@plasosdk/plaso-electron-sdk/lib');
    await chmod(path.join(lib, 'PlasoALD/PlasoALD.scpt'), 0o755);
    await chmod(path.join(lib, 'flameshot.app/Contents/MacOS/flameshot'), 0o755);
};
