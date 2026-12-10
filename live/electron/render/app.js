import { getClassQuery, getPreloadFiles, getMiniLessonUpload } from '../../../common/mock.js';
import { buildLaunchForm } from '../../../common/launch-form.js';
import { signedQuery } from '../../../common/sdk.js';
import { insertResource } from '../../../common/resource_center/resource_center.js';
import { status, resourceCallbacks } from '../../../common/utils.js';
import { onSaveBoardFn } from './on_save_board_fn.js';

const sdk = window.require('@plasosdk/plaso-electron-sdk');
const { ipcRenderer } = window.require('electron');
const remote = window.require('@electron/remote');
const fs = window.require('node:fs/promises');
const path = window.require('node:path');
const root = remote.app.getPath('userData');
sdk.initLogConfig(path.join(root, 'logs'));
document.getElementById('version').textContent = 'SDK ' + sdk.getVersion();

const view = document.getElementById('view');
const classForm = document.getElementById('launch');
const lessonForm = document.getElementById('lesson');
const lesson = lessonForm.elements;
const closeButton = document.getElementById('close');
const uploadButton = document.getElementById('upload');
const readClass = buildLaunchForm(classForm, { roles: ['speaker', 'assistant', 'listener'], electron: true });
let active;

function update() {
    document.getElementById('class-view').hidden = view.value !== 'class';
    document.getElementById('lesson-view').hidden = view.value !== 'lesson';
    view.disabled = !!active;
    classForm.querySelector('fieldset').disabled = !!active;
    lessonForm.querySelector('fieldset').disabled = !!active;
    closeButton.hidden = !active?.winId;
    closeButton.disabled = !!active?.uploading;
    uploadButton.hidden = !active?.finished || active.uploaded || active.uploading;
}
view.value = new URLSearchParams(location.search).get('view') === 'lesson' ? 'lesson' : 'class';
view.onchange = () => { status(''); update(); };
update();

function loadDrafts() {
    try { return JSON.parse(localStorage.getItem('mini-lesson-drafts')) || {}; } catch { return {}; }
}
const drafts = loadDrafts();
function refreshDrafts() {
    lesson.draft.replaceChildren(new Option('新建微课', ''));
    for (const [id, draft] of Object.entries(drafts)) {
        if (draft.loginName === lesson.loginName.value.trim()) lesson.draft.add(new Option(draft.topic, id));
    }
}
lesson.loginName.oninput = refreshDrafts;
lesson.draft.onchange = () => { lesson.topic.value = drafts[lesson.draft.value]?.topic || '微课录制'; };
refreshDrafts();

function remember(session, info) {
    drafts[session.id] = { loginName: session.loginName, topic: info.topic || session.topic };
    localStorage.setItem('mini-lesson-drafts', JSON.stringify(drafts));
    refreshDrafts();
}

async function upload(session) {
    if (active !== session || !session.finished || session.uploading || session.uploaded) return;
    session.uploading = true;
    update();
    try {
        status('正在获取微课上传签名与临时凭证…');
        const { query, token } = await getMiniLessonUpload(session.id, session.loginName, session.finished.topic || session.topic);
        if (active !== session) return;
        const result = await sdk.uploadMiniLesson(query, session.dir, {
            token, autoDelete: false,
            uploadStatus: { onUploadProgress: (sent, total) => {
                if (active === session) status('正在上传微课文件 ' + sent + ' / ' + total);
            } },
        });
        if (result.code !== 0) throw new Error('SDK 返回 ' + result.code);
        session.uploaded = true;
        delete drafts[session.id];
        localStorage.setItem('mini-lesson-drafts', JSON.stringify(drafts));
        refreshDrafts();
        session.outcome = '微课上传成功：' + result.path;
        if (active === session) status(session.outcome);
    } catch (error) {
        if (active === session) status('上传失败，本地录制已保留。' + (error.message || 'SDK 返回 ' + error.code), true);
    } finally {
        session.uploading = false;
        update();
    }
}

function windowCallbacks(session) {
    const resources = resourceCallbacks((message, error) => { if (active === session) status(message, error); });
    return {
        onClassWindowReadyFn: winId => {
            if (active !== session) return;
            session.winId = winId;
            status('SDK 窗口已就绪');
            update();
        },
        onClassWindowLeaveFn: () => {
            if (active !== session) return;
            ipcRenderer.send('resources:close');
            active = null;
            status(session.outcome || 'SDK 窗口已关闭');
            update();
        },
        onOpenResourceCenterFn: () => {
            if (active === session && session.winId) ipcRenderer.send('resources:open', { winId: session.winId, lesson: session.lesson });
        },
        onGetExtFileNameFn: resources.getExtFileName,
        onGetPreParseFileNameFn: resources.getPreParseFileName,
    };
}
ipcRenderer.on('resources:selected', (_event, resource) => {
    if (!active?.winId || (active.lesson && resource.storage === 'plaso')) return;
    try { insertResource(sdk, resource); } catch (error) { status(error.message, true); }
});

async function openClass(session) {
    const input = readClass();
    if (input.fromBackend && !input.id) throw new Error('请填写课堂 ID');
    const raw = input.fromBackend ? await getClassQuery({
        meetingId: input.id, userType: input.userType, fast: input.fast, preload: input.preload,
    }) : input.query;
    const query = signedQuery(raw, { id: input.fromBackend ? input.id : undefined, userType: input.userType, fast: input.fast });
    const params = new URLSearchParams(query);
    const callbacks = windowCallbacks(session);
    if (input.preload && params.get('d_preload') !== '1') throw new Error('请由业务后端将 d_preload=1 签入 query');
    const eligible = input.userType === 'speaker' || (input.userType === 'assistant' && params.get('d_restrictAssistantPerm') !== '1');
    if (eligible && params.get('d_preload') === '1') {
        callbacks.onGetPreloadFilesFn = async () => {
            try { return await getPreloadFiles(params.get('meetingId')); }
            catch (error) { if (active === session) status('获取预加载清单失败：' + error.message, true); return null; }
        };
    }
    return sdk.createLiveClassWindow({
        classOptions: {
            query, supportShowResourceCenter: true,
            supportStudentCloudBox: input.userType === 'listener' && params.get('d_dimension') === '1280x720',
        },
        ...callbacks,
        onSaveBoardFn,
        onClassFinishedFn: () => {
            session.outcome = '课堂已结束';
            if (active === session) status(session.outcome);
        },
    });
}

async function openLesson(session) {
    session.loginName = lesson.loginName.value.trim();
    session.topic = lesson.topic.value.trim();
    const userName = lesson.userName.value.trim();
    if (!session.loginName || !userName || !session.topic) throw new Error('请填写用户 ID、显示名和微课标题');
    const base = path.join(root, 'mini-lessons');
    await fs.mkdir(base, { recursive: true });
    const id = lesson.draft.value;
    if (id) {
        if (!/^lesson-[a-zA-Z0-9]+$/.test(id) || drafts[id]?.loginName !== session.loginName) throw new Error('草稿不可用');
        session.dir = path.join(base, id);
        await fs.access(session.dir);
    } else {
        session.dir = await fs.mkdtemp(path.join(base, 'lesson-'));
    }
    session.id = path.basename(session.dir);
    return sdk.createLocalRecordWindow({
        classOptions: {
            loginName: session.loginName, userName, topic: session.topic, path: session.dir,
            enableDraft: true, supportShowResourceCenter: true,
        },
        ...windowCallbacks(session),
        onMiniLessonSaveDraftFn: info => {
            remember(session, info);
            session.outcome = '已保存草稿：' + (info.topic || session.topic);
            status(session.outcome);
        },
        onMiniLessonCancelFn: () => { session.outcome = '已取消微课录制'; status(session.outcome); },
        onMiniLessonFinishedFn: info => {
            session.finished = info;
            remember(session, info);
            upload(session);
        },
    });
}

async function open(event) {
    event.preventDefault();
    if (active) return;
    const session = { lesson: event.currentTarget === lessonForm };
    active = session;
    update();
    status('正在创建 SDK 窗口…');
    try {
        const code = session.lesson ? await openLesson(session) : await openClass(session);
        if (code !== 0) throw new Error('SDK 返回 ' + code);
    } catch (error) {
        active = null;
        update();
        status('打开失败：' + error.message, true);
    }
}
classForm.onsubmit = open;
lessonForm.onsubmit = open;
uploadButton.onclick = () => { if (active) upload(active); };
closeButton.onclick = () => {
    if (!active?.winId || active.uploading) return;
    const code = active.lesson ? sdk.closeLocalRecordWindow() : sdk.closeLiveClassWindow();
    if (code !== 0) status('关闭 SDK 窗口失败：' + code, true);
};
