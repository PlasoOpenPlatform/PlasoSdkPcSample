import { getClassQuery, getRecordingQuery } from './mock.js';
import { buildLaunchForm } from './launch-form.js';
import { loadClassSdk, mountSignedUrl, signedQuery } from './sdk.js';
import { resourceCallbacks, status } from './utils.js';
import { buildResourceForm, insertResource } from './resource_center/resource_center.js';

export function mountLivePage({ role, recorder = false }) {
    const params = new URLSearchParams(location.search);
    const meetingId = params.get('meetingId')?.trim();
    const form = document.getElementById('launch');
    const readForm = form && buildLaunchForm(form, { roles: [role], id: meetingId, fast: params.get('d_lowLatencyClass') === '1' });
    const stage = document.getElementById('stage');
    const setup = document.getElementById('setup');
    const leave = document.getElementById('leave');
    const dialog = document.getElementById('resources');
    const retry = document.getElementById('retry');
    let active;

    function close() {
        const session = active;
        active = null;
        if (dialog?.open) dialog.close();
        session?.destroy?.();
        stage.replaceChildren();
        stage.hidden = true;
        setup.hidden = false;
        if (leave) leave.hidden = true;
    }

    if (dialog) {
        buildResourceForm(dialog.querySelector('form'), {
            onSelect: resource => {
                if (!active?.client) throw new Error('请先进入课堂后再插入课件');
                insertResource(active.client, resource);
                dialog.close();
            },
        });
        dialog.querySelector('[data-close]').onclick = () => dialog.close();
    }

    async function start() {
        close();
        const input = recorder ? { fromBackend: true, id: meetingId, access: 'sdk' } : readForm();
        const session = {};
        active = session;
        setup.hidden = true;
        stage.hidden = false;
        if (leave) leave.hidden = false;
        const report = (message, error) => {
            if (active === session) status(message, error);
        };

        async function requestQuery() {
            const raw = recorder ? await getRecordingQuery(input.id) :
                await getClassQuery({ meetingId: input.id, userType: role, fast: input.fast });
            return signedQuery(raw, { id: input.id, userType: role, fast: input.fast });
        }

        try {
            if (input.fromBackend && !input.id) throw new Error('请输入课堂 ID（meetingId）');
            report('正在进入课堂…');
            const query = input.fromBackend ? await requestQuery() : signedQuery(input.query, { userType: role, fast: input.fast });
            if (active !== session) return;
            if (input.access === 'url') {
                session.destroy = mountSignedUrl(stage, query);
            } else {
                const sdk = await loadClassSdk();
                if (active !== session) return;
                const options = { query, autoClose: true };
                const callbacks = {
                    ...resourceCallbacks(report),
                    onClassFinished: () => { session.finished = true; report('课堂已结束'); },
                    onExit: () => {
                        if (active !== session) return;
                        close();
                        status(session.refreshError || (session.finished ? '课堂已结束' : '已退出课堂'), !!session.refreshError);
                    },
                };
                if (input.fromBackend) {
                    callbacks.getQuery = async () => {
                        try {
                            return await requestQuery();
                        } catch (error) {
                            session.refreshError = '签名即将过期，自动换签失败：' + error.message;
                            report(session.refreshError, true);
                            throw error;
                        }
                    };
                }
                // 只有 16:9 课堂中有画笔权限的学生，SDK 才会显示并触发资料中心入口。
                if (role === 'listener' && new URLSearchParams(query).get('d_dimension') === '1280x720') {
                    options.supportStudentCloudBox = true;
                    options.openFileMode = 1;
                    callbacks.showResourceCenter = () => {
                        if (active === session && !dialog.open) dialog.showModal();
                    };
                }
                const client = sdk.createLiveClient(stage, options, callbacks);
                if (active !== session) { client.destroy(); return; }
                session.client = client;
                session.destroy = () => client.destroy();
            }
            report('');
        } catch (error) {
            if (active !== session) return;
            close();
            status('进入课堂失败：' + error.message, true);
        }
    }

    if (form) form.onsubmit = event => { event.preventDefault(); start(); };
    if (leave) leave.onclick = () => { close(); status(role === 'monitor' ? '已退出监课' : '已退出课堂'); };
    if (retry) {
        retry.hidden = !meetingId;
        retry.onclick = start;
    }
    window.addEventListener('pagehide', close);
    window.addEventListener('pageshow', event => { if (event.persisted && meetingId) start(); });
    if (meetingId) start();
    else if (recorder) status('等待云录制服务访问：请求地址须包含 meetingId 参数（例如 ?meetingId=class-001）。');
}
