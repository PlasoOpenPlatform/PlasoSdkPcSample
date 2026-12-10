const roleNames = { listener: '学生', monitor: '监课', speaker: '主讲', assistant: '助教' };

// 三端共用取签表单。预填 ID 的直达链接沿用后端取签与 JS SDK 嵌入方式。
export function buildLaunchForm(form, { roles = [], id = '', electron = false, fast = false } = {}) {
    const player = roles.length === 0;
    const idName = player ? 'recordId' : 'meetingId';
    form.innerHTML = `
        <fieldset>
            <div class="fields">
                ${player ? '' : '<label>课堂模式<select name="mode"><option value="normal">实时课堂</option><option value="fast">极速课堂</option></select></label>'}
                ${roles.length > 1 ? '<label>课堂角色<select name="role"></select></label>' : ''}
                ${electron ? '' : '<label>接入方式<select name="access"><option value="url">URL 直入</option><option value="sdk">JS SDK 嵌入</option></select></label>'}
                <label>签名来源<select name="source"><option value="paste">粘贴已签 query</option><option value="backend">从业务后端获取</option></select></label>
            </div>
            <label data-paste>已签名 query<textarea name="query" spellcheck="false" autocomplete="off" rows="3" placeholder="粘贴业务后端返回的完整 query"></textarea></label>
            <label data-backend>${player ? '回放 ID' : '课堂 ID'}（${idName}）<input name="id" autocomplete="off"></label>
            ${electron ? '<label data-preload class="check"><input type="checkbox" name="preload">进课自动加载已解析的伯索课件</label>' : ''}
            <button type="submit">${player ? '加载回放' : '进入课堂'}</button>
        </fieldset>`;
    const fields = form.elements;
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
        form.querySelector('[data-paste]').hidden = fromBackend;
        form.querySelector('[data-backend]').hidden = !fromBackend;
        fields.query.required = !fromBackend;
        fields.id.required = fromBackend;
        if (fields.preload) {
            const eligible = fromBackend && fields.role.value !== 'listener';
            form.querySelector('[data-preload]').hidden = !eligible;
            if (!eligible) fields.preload.checked = false;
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
