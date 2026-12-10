import { rawTypes, parsedTypes, plasoTypes } from './constants.js';
import { httpsUrl } from './getExtFileName.js';
import { buildParsedFileList } from './parsed_resources_tab.js';

export function insertResource(client, resource) {
    const code = resource.storage === 'plaso'
        ? client.insertPreParsedDocument(resource.targetPath, resource.title, resource.type)
        : client.insertObject(resource.file);
    if (typeof code === 'number' && code !== 0) throw new Error('插入课件失败，SDK 返回错误码 ' + code);
}

// 接入方可用自有资料中心的文件列表替换此表单，选中后的插入调用逻辑保持一致。
export function buildResourceForm(form, { allowPlaso = true, onSelect }) {
    form.innerHTML = `
        <label>资源来源<select name="storage">
            <option value="public">公开文件（HTTPS URL）</option>
            <option value="private">私有文件（回调换取短时 URL）</option>
            <option value="parsed">自有存储预解析课件</option>
            ${allowPlaso ? '<option value="plaso">伯索存储预解析课件</option>' : ''}
        </select></label>
        <p class="hint" data-storage-hint></p>
        <div class="fields">
            <label>文件名<input name="title" required placeholder="例如 第一章.pdf（建议保留扩展名）"></label>
            <label>文件类型<select name="fileType"></select></label>
        </div>
        <label><span data-location></span><input name="location" required></label>
        <label data-pages>解析总页数<input name="pages" type="number" min="1" step="1" placeholder="例如 12（PDF / Word / Excel 必填）"></label>
        <details data-library hidden></details>
        <p class="error" role="alert"></p><button type="submit">插入课件</button>`;

    const fields = form.elements;
    const storageHint = form.querySelector('[data-storage-hint]');

    const storageDescriptions = {
        public: '直接传入公开可访问的 HTTPS 文件链接，通过 insertObject(url) 插入，无需业务后端回调。',
        private: '传入业务文件 ID（info），课堂加载时通过 getExtFileName 回调向业务后端换取短时 HTTPS URL。',
        parsed: '课件存放在自有对象存储。传入已解析文件 ID（info），PDF / Word / Excel 须填总页数，加载时通过 getPreParseFileName 获取产物 URL。',
        plaso: '课件存放在伯索存储并已完成预解析。传入已登记的 targetPath（通过 insertPreParsedDocument 插入），无需总页数，也无需 URL 回调。',
    };
    const locationMeta = {
        public: { label: '文件 HTTPS 地址', placeholder: '例如 https://cdn.example.com/courseware/chapter-1.pdf' },
        private: { label: '业务文件 ID', placeholder: '例如 video-001（将写入 info 传给业务后端换取短时 URL）' },
        parsed: { label: '已解析文件 ID', placeholder: '例如 pdf-001（也可展开下方列表从业务后端直接选择）' },
        plaso: { label: '伯索存储目录路径（targetPath）', placeholder: '例如 myApp/doc123（不含 http(s)://）' },
    };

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
        storageHint.textContent = storageDescriptions[kind];
        form.querySelector('[data-location]').textContent = locationMeta[kind].label;
        fields.location.placeholder = locationMeta[kind].placeholder;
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
            if (!title || !location) throw new Error('请填写文件名和资源地址 / ID');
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
