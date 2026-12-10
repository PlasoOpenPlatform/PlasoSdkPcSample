const roleNames = {
    listener: '学生（listener）',
    monitor: '监课（monitor）',
    speaker: '主讲（speaker）',
    assistant: '助教（assistant）',
};

// Web 课堂、历史回放与 Electron 课堂共用的启动表单。URL 携带 ID 时默认切换为后端取签与 JS SDK 嵌入。
export function buildLaunchForm(form, { roles = [], id = '', electron = false, fast = false } = {}) {
    const player = roles.length === 0;
    const monitorOnly = roles.length === 1 && roles[0] === 'monitor';
    const idName = player ? 'recordId' : 'meetingId';
    const queryPlaceholder = player
        ? '粘贴 appType=player 的完整签名 query，例如 appId=...&appType=player&recordId=...&signature=...'
        : '粘贴 appType=liveclassSDK 的完整签名 query，例如 appId=...&appType=liveclassSDK&meetingId=...&signature=...';

    form.innerHTML = `
        <fieldset>
            <div class="fields">
                ${player ? '' : '<label>课堂模式<select name="mode"><option value="normal">实时课堂（标准）</option><option value="fast">极速课堂（低延迟）</option></select></label>'}
                ${roles.length > 1 ? '<label>课堂角色<select name="role"></select></label>' : ''}
                ${electron ? '' : '<label>接入方式<select name="access"><option value="url">URL 接入</option><option value="sdk">JS SDK 嵌入</option></select></label>'}
                <label>签名来源<select name="source"><option value="paste">手动粘贴已签名 query</option><option value="backend">从业务后端获取</option></select></label>
            </div>
            ${electron ? '' : '<p class="hint" data-access-hint></p>'}
            <label data-paste>已签名 query<textarea name="query" spellcheck="false" autocomplete="off" rows="3" placeholder="${queryPlaceholder}"></textarea></label>
            <p class="hint" data-paste-hint></p>
            <label data-backend>${player ? '回放 ID' : '课堂 ID'}（${idName}）<input name="id" autocomplete="off" placeholder="${player ? '例如 record-001' : '例如 class-001'}"></label>
            <p class="hint" data-backend-hint hidden></p>
            ${electron ? '<label data-preload class="check"><input type="checkbox" name="preload">进课自动加载伯索存储预解析课件（需服务端签入 d_preload=1，最多打开前 3 份）</label>' : ''}
            <button type="submit">${player ? '加载回放' : '进入课堂'}</button>
        </fieldset>`;

    const fields = form.elements;
    const accessHint = form.querySelector('[data-access-hint]');
    const pasteHint = form.querySelector('[data-paste-hint]');
    const backendHint = form.querySelector('[data-backend-hint]');

    if (fields.role) {
        for (const role of roles) fields.role.add(new Option(roleNames[role], role));
    }
    if (fields.mode) fields.mode.value = fast ? 'fast' : 'normal';
    if (id) {
        fields.source.value = 'backend';
        fields.id.value = id;
        if (fields.access) fields.access.value = 'sdk';
    }

    function update() {
        const fromBackend = fields.source.value === 'backend';
        const isFast = fields.mode?.value === 'fast';
        const currentRole = fields.role?.value ?? roles[0];

        form.querySelector('[data-paste]').hidden = fromBackend;
        pasteHint.hidden = fromBackend;
        form.querySelector('[data-backend]').hidden = !fromBackend;
        backendHint.hidden = !fromBackend;
        fields.query.required = !fromBackend;
        fields.id.required = fromBackend;

        if (fields.preload) {
            const eligible = fromBackend && currentRole !== 'listener';
            form.querySelector('[data-preload]').hidden = !eligible;
            if (!eligible) fields.preload.checked = false;
        }

        if (accessHint) {
            const isSdk = fields.access.value === 'sdk';
            if (player) {
                accessHint.textContent = isSdk
                    ? 'JS SDK 嵌入：页面自行实现播放控制条（进度、倍速、音量），并支持加载以 info 方式插入的私有资源与自有存储预解析课件。'
                    : 'URL 接入（推荐）：直接使用内置播放页（自带控制条），适合不含私有资源或自有存储预解析课件的历史课堂。';
            } else if (monitorOnly) {
                accessHint.textContent = isSdk
                    ? 'JS SDK 嵌入：支持查看以 info 方式插入的私有/自有存储预解析课件、动态换签及课堂退出回调（监课不支持打开资料中心）。'
                    : 'URL 接入（推荐）：直接加载托管课堂页，适合普通监课（可直接查看公开文件及伯索存储预解析课件）。';
            } else {
                accessHint.textContent = isSdk
                    ? 'JS SDK 嵌入：支持查看私有/自有存储预解析课件、动态换签与退出回调；16:9 课堂中有画笔权限的学生可打开资料中心插入课件。'
                    : 'URL 接入（推荐）：直接加载托管课堂页，适合普通上课（可直接查看公开文件及伯索存储预解析课件）。';
            }
        }

        if (fromBackend) {
            const route = player ? 'player/query' : 'class/query';
            backendHint.innerHTML = electron
                ? `将请求 <code>common/mock.js</code> 中配置的 <code>${route}</code> 接口。Electron 本地页须先将 <code>API_BASE</code> 改为完整地址（如本地联调服务 <code>http://127.0.0.1:8080/demo-api/</code> 或生产 HTTPS 后端）；未对接后端时请切回「手动粘贴」。`
                : `将请求 <code>common/mock.js</code> 中配置的 <code>${route}</code> 接口（默认同源 <code>/demo-api/</code>）。可使用 <code>npm run dev</code> 启动本地联调服务直接体验，或切回「手动粘贴」。`;
        } else if (player) {
            pasteHint.innerHTML = '联调提示：在仓库根目录运行 <code>node query.js player record-001</code> 可生成测试签名（需配置环境变量 <code>PLASO_APP_ID</code> 与 <code>PLASO_APP_KEY</code>）。';
        } else {
            const cmd = `node query.js live class-001 ${currentRole}${isFast ? ' --fast' : ''}`;
            const modeTip = isFast ? '极速课堂须在服务端签入 <code>d_lowLatencyClass=1</code>；' : '';
            pasteHint.innerHTML = `联调提示：${modeTip}本机可运行 <code>${cmd}</code> 生成测试签名（需配置环境变量 <code>PLASO_APP_ID</code> 与 <code>PLASO_APP_KEY</code>）。`;
        }
    }

    form.addEventListener('change', update);
    update();

    return () => ({
        fromBackend: fields.source.value === 'backend',
        id: fields.id.value.trim(),
        query: fields.query.value,
        access: fields.access?.value,
        userType: fields.role?.value ?? roles[0],
        fast: fields.mode?.value === 'fast',
        preload: !!fields.preload?.checked,
    });
}
