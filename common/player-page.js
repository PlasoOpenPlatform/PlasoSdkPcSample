import { getPlayerQuery } from './mock.js';
import { buildLaunchForm } from './launch-form.js';
import { loadPlayerSdk, mountSignedUrl, signedQuery } from './sdk.js';
import { formatTime, resourceCallbacks, status } from './utils.js';

export function mountPlayerPage({ recorder = false } = {}) {
    const recordId = new URLSearchParams(location.search).get('recordId')?.trim();
    const form = document.getElementById('launch');
    const readForm = form && buildLaunchForm(form, { id: recordId });
    const setup = document.getElementById('setup');
    const stage = document.getElementById('stage');
    const leave = document.getElementById('leave');
    const retry = document.getElementById('retry');
    const controls = document.getElementById('controls');
    const playButton = document.getElementById('play');
    const seek = document.getElementById('seek');
    const speed = document.getElementById('speed');
    const volume = document.getElementById('volume');
    const clock = document.getElementById('clock');
    let active;

    function close() {
        const session = active;
        active = null;
        session?.player?.destroy();
        stage.replaceChildren();
        setup.hidden = false;
        stage.hidden = true;
        if (controls) controls.hidden = true;
        if (leave) leave.hidden = true;
    }
    function updateControls() {
        if (!controls || !active?.player) return;
        const player = active.player;
        playButton.textContent = player.isPlaying ? '暂停' : '播放';
        seek.max = player.duration || 0;
        seek.value = player.currentTime || 0;
        clock.textContent = formatTime(player.currentTime) + ' / ' + formatTime(player.duration);
    }
    async function play() {
        const session = active;
        if (!session?.ready) return;
        if (session.player.ended) session.player.currentTime = 0;
        try {
            await session.player.play();
            if (recorder && active === session) window.upimePlayStart?.();
        } catch (error) {
            if (recorder && active === session) status('开始回放失败：' + error.message, true);
            throw error;
        }
    }
    async function pause() {
        if (active?.ready) await active.player.pause();
    }
    function seekTo(seconds) {
        if (active?.ready && Number.isFinite(seconds)) {
            active.player.currentTime = Math.max(0, Math.min(seconds, active.player.duration));
        }
    }

    const controller = { play, pause, seekTo };
    if (recorder) {
        // 转码程序既有的页面协议。seekTo 使用秒，与播放器的 currentTime 单位相同。
        window.plasoUpimePlayerController = controller;
    } else {
        playButton.onclick = async () => {
            try {
                if (active?.player?.isPlaying) await pause();
                else await play();
            } catch (error) {
                status('播放控制失败：' + error.message, true);
            }
        };
        seek.oninput = () => seekTo(Number(seek.value));
        speed.onchange = () => { if (active?.ready) active.player.playbackRate = Number(speed.value); };
        volume.oninput = () => { if (active?.ready) active.player.setVolume(Number(volume.value)); };
    }

    async function start() {
        close();
        const input = recorder ? { fromBackend: true, id: recordId, access: 'sdk' } : readForm();
        const session = {};
        active = session;
        setup.hidden = true;
        stage.hidden = false;
        if (leave) leave.hidden = false;
        const report = (message, error) => {
            if (active === session) status(message, error);
        };

        try {
            if (input.fromBackend && !input.id) throw new Error('请输入回放 ID（recordId）');
            report('正在加载历史课堂回放…');
            const raw = input.fromBackend ? await getPlayerQuery(input.id) : input.query;
            const query = signedQuery(raw, { player: true, id: input.fromBackend ? input.id : undefined });
            if (active !== session) return;
            if (input.access === 'url') {
                mountSignedUrl(stage, query, true);
                report('');
                return;
            }
            const Player = await loadPlayerSdk();
            if (active !== session) return;
            const player = new Player(stage);
            session.player = player;
            player.on('canplay', () => {
                if (active !== session || session.ready) return;
                session.ready = true;
                report('');
                if (controls) {
                    controls.hidden = false;
                    player.playbackRate = Number(speed.value);
                    player.setVolume(Number(volume.value));
                    updateControls();
                }
                if (recorder) window.upimePlayReady?.();
            });
            player.on('ended', () => {
                if (active !== session) return;
                updateControls();
                if (recorder) window.upimePlayEnd?.();
            });
            if (controls) {
                for (const name of ['play', 'pause', 'timeupdate']) player.on(name, updateControls);
                player.on('click', () => playButton.click());
            }
            await player.setSrc(query, resourceCallbacks(report));
        } catch (error) {
            if (active !== session) return;
            close();
            status('加载回放失败：' + error.message, true);
        }
    }
    if (form) form.onsubmit = event => { event.preventDefault(); start(); };
    if (leave) leave.onclick = () => { close(); status('已关闭当前回放，可加载其他历史课堂。'); };
    if (retry) { retry.hidden = !recordId; retry.onclick = start; }
    window.addEventListener('resize', () => active?.player?.resize());
    window.addEventListener('pagehide', close);
    window.addEventListener('pageshow', event => { if (event.persisted && recordId) start(); });
    if (recordId) start();
    else if (recorder) status('等待转视频服务访问：请求地址须包含 recordId 参数（例如 ?recordId=record-001）。');
}
