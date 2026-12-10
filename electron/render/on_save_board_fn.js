const fs = window.require('node:fs/promises');
const path = window.require('node:path');
const { dialog } = window.require('@electron/remote');

export async function onSaveBoardFn(value, callback) {
    let saved = false;
    try {
        const files = (value?.fileInfo || []).flatMap(item => item.filePath || []);
        if (files.length) {
            const { canceled, filePaths } = await dialog.showOpenDialog({ title: '保存板书', properties: ['openDirectory'] });
            if (!canceled && filePaths.length) {
                for (const file of files) await fs.copyFile(file, path.join(filePaths[0], path.basename(file)));
                saved = true;
            }
        }
    } catch (error) {
        console.error('保存板书失败', error.message);
    }
    callback(saved);
}
