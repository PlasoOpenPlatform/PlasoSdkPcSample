import { rawTypes, parsedTypes, plasoTypes } from './constants.js';
import { httpsUrl } from './getExtFileName.js';
import { buildParsedFileList } from './parsed_resources_tab.js';

export function insertResource(client, resource) {
    const code = resource.storage === 'plaso'
        ? client.insertPreParsedDocument(resource.targetPath, resource.title, resource.type)
        : client.insertObject(resource.file);
    if (typeof code === 'number' && code !== 0) throw new Error('插入失败，SDK 返回 ' + code);
}

// 业务资料中心可用自己的文件列表替换此表单，选择结果与插入逻辑相同。
export function buildResourceForm(form, { allowPlaso = true, onSelect }) {
    form.innerHTML = `
        <label>资源来源<select name="storage">
            <option value="public">公开文件 URL</option><option value="private">私有文件</option>
            <option value="parsed">自有存储 · 已完成预解析</option>
            ${allowPlaso ? '<option value="plaso">伯索存储 · 已登记并完成预解析</option>' : ''}
        </select></label>
        <div class="fields">
            <label>文件名<input name="title" required placeholder="例如 第一章.pdf"></label>
            <label>类型<select name="fileType"></select></label>
        </div>
        <label><span data-location></span><input name="location" required></label>
        <label data-pages>解析总页数<input name="pages" type="number" min="1" step="1"></label>
        <details data-library hidden></details>
        <p class="error" role="alert"></p><button type="submit">插入课件</button>`;
    const fields = form.elements;
    function pages() {
        const needed = fields.storage.value === 'parsed' && Number(fields.fileType.value) !== 21;
        form.querySelector('[data-pages]').hidden = !needed;
        fields.pages.required = needed;
    }
    function update() {
        const kind = fields.storage.value;
        const types = kind === 'plaso' ? plasoTypes : kind === 'parsed' ? parsedTypes : rawTypes;
        fields.fileType.replaceChildren();
        for (const [name, type] of Object.entries(types)) {
            if (kind === 'private' && ![3, 6, 7].includes(type)) continue;
            fields.fileType.add(new Option(name, type));
        }
        const labels = { public: '文件 HTTPS 地址', private: '业务文件 ID', parsed: '已解析文件 ID', plaso: '已登记的 targetPath' };
        form.querySelector('[data-location]').textContent = labels[kind];
        fields.location.value = '';
        fields.location.type = kind === 'public' ? 'url' : 'text';
        form.querySelector('[data-library]').hidden = kind !== 'parsed';
        pages();
    }
    fields.storage.onchange = update;
    fields.fileType.onchange = pages;
    buildParsedFileList(form.querySelector('[data-library]'), (file, type) => {
        fields.title.value = file.name;
        fields.fileType.value = String(type);
        fields.location.value = file.id;
        fields.pages.value = file.totalPages || '';
        pages();
        form.querySelector('[data-library]').open = false;
    });
    update();
    form.onsubmit = async event => {
        event.preventDefault();
        const storage = fields.storage.value;
        const title = fields.title.value.trim();
        const type = Number(fields.fileType.value);
        const location = fields.location.value.trim();
        const errorText = form.querySelector('[role="alert"]');
        errorText.textContent = '';
        try {
            if (!title || !location) throw new Error('请填写文件名与资源位置');
            if (storage === 'plaso') {
                await onSelect({ storage, targetPath: location, type, title });
            } else {
                const file = { type, title };
                if (storage === 'public') file.url = httpsUrl(location);
                else file.info = [storage === 'parsed' ? 'parsed' : 'file', { id: location }];
                if (storage === 'parsed' && type !== 21) file.totalPages = Number(fields.pages.value);
                await onSelect({ storage, file });
            }
        } catch (error) {
            errorText.textContent = error.message;
        }
    };
}
