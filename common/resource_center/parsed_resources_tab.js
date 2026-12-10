import { listParsedFiles, uploadForParsing } from '../mock.js';

const typesByExtension = { ppt: 21, pptx: 21, pdf: 3, doc: 14, docx: 14, xls: 15, xlsx: 15 };
const states = { uploaded: '已上传', parsing: '解析中', completed: '可插入', failed: '解析失败' };

export function buildParsedFileList(container, choose) {
    container.innerHTML = `
        <summary>从业务后端选择或上传课件</summary>
        <p>读取已解析的文件，或上传新文件交由业务后端发起预解析。</p>
        <button type="button" class="quiet" data-refresh>刷新文件列表</button>
        <ul data-files></ul>
        <label>待解析文件<input type="file" accept=".ppt,.pptx,.pdf,.doc,.docx,.xls,.xlsx"></label>
        <button type="button" class="quiet" data-upload>上传并解析</button>
        <p role="status" aria-live="polite"></p>`;
    const refresh = container.querySelector('[data-refresh]');
    const upload = container.querySelector('[data-upload]');
    const input = container.querySelector('input');
    const list = container.querySelector('[data-files]');
    const output = container.querySelector('[role="status"]');
    function message(text, error = false) {
        output.textContent = text;
        output.classList.toggle('error', error);
    }

    async function load() {
        const files = await listParsedFiles();
        list.replaceChildren();
        for (const file of files) {
            const type = typesByExtension[String(file.name).split('.').pop().toLowerCase()];
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'quiet';
            button.textContent = file.name + ' · ' + (states[file.status] || '状态未知');
            button.disabled = file.status !== 'completed' || !type || !file.id || (type !== 21 && !(file.totalPages > 0));
            button.onclick = () => choose(file, type);
            item.append(button);
            list.append(item);
        }
        return files.length;
    }

    async function run(submitFile) {
        const file = input.files[0];
        if (submitFile && !file) return message('请先选择待解析文件');
        refresh.disabled = upload.disabled = true;
        try {
            if (submitFile) {
                message('正在上传…');
                await uploadForParsing(file, percent => message('上传进度 ' + percent + '%'));
                input.value = '';
            }
            const count = await load();
            message(submitFile ? '文件已提交，请刷新列表查看解析状态' : '共 ' + count + ' 份文件');
        } catch (error) {
            message(error.message, true);
        } finally {
            refresh.disabled = upload.disabled = false;
        }
    }
    refresh.onclick = () => run(false);
    upload.onclick = () => run(true);
}
