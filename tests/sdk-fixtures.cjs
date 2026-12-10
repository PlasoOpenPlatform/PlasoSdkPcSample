// 仅用于浏览器验收。记录宿主传参，模拟 SDK 文档中的事件与录制程序。
exports.installBrowserFixtures = () => {
    const trace = window.trace = { notifications: [], players: [], destroyed: 0, inserted: [] };
    for (const event of ['Ready', 'Start', 'End']) window['upimePlay' + event] = () => trace.notifications.push(event);
    window.PlasoStyleUpime = {
        createLiveClient(_dom, options, callbacks) {
            trace.live = { options, callbacks };
            return {
                insertObject: file => trace.inserted.push(file),
                insertPreParsedDocument: (...args) => trace.inserted.push(args),
                destroy: () => { trace.destroyed++; },
            };
        },
    };
    window.PlasoUpimePlayer = class {
        constructor() {
            this.events = {};
            this.duration = 96;
            this.currentTime = 0;
            trace.players.push(this);
        }
        on(name, fn) { this.events[name] = fn; }
        async setSrc(query, callbacks) {
            this.query = query;
            this.callbacks = callbacks;
            this.events.canplay(); // 同步触发可发现 setSrc 与订阅顺序的回归。
        }
        async play() { this.isPlaying = true; this.events.play?.(); }
        async pause() { this.isPlaying = false; this.events.pause?.(); }
        setVolume(value) { this.volume = value; }
        resize() {}
        destroy() { this.destroyed = true; }
    };
};

exports.installDesktopFixtures = () => {
    const trace = window.trace = { opens: [], uploads: [], madeDirectories: 0 };
    const open = params => { trace.opens.push(params); params.onClassWindowReadyFn(7); return 0; };
    const close = () => { trace.opens.at(-1).onClassWindowLeaveFn(); return 0; };
    const sdk = {
        getVersion: () => '1.3.22', initLogConfig() {},
        createLiveClassWindow: open, createLocalRecordWindow: open,
        closeLiveClassWindow: close, closeLocalRecordWindow: close,
        async uploadMiniLesson(query, dir, options) {
            trace.uploads.push({ dir, query, token: options.token });
            if (trace.uploads.length === 1) throw { code: -99 };
            return { code: 0, path: 'mini/example', cover: 'cover.jpg' };
        },
    };
    const modules = {
        '@plasosdk/plaso-electron-sdk': sdk,
        '@electron/remote': { app: { getPath: () => '/demo/userData' }, dialog: {} },
        electron: { ipcRenderer: { on() {}, send() {} } },
        'node:fs/promises': {
            async mkdir() {}, async access() {},
            async mkdtemp(prefix) { return prefix + String(++trace.madeDirectories); },
        },
        'node:path': { join: (...items) => items.join('/'), basename: full => full.split('/').at(-1) },
    };
    window.require = name => modules[name];
};
