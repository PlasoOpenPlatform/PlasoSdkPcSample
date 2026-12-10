export const Environment = { PROD: 'prod' };
export const PlasoContentType = { NHOMEWORK: 'nhomework', LIVECLASS: 'liveclass', RESOURCES: 'resources' };

export class PlasoClient {
    constructor(options) {
        this.options = options;
        this.modules = [];
        (window.trace.clients ||= []).push(this);
    }
    async createModule(type) {
        this.modules.push(type);
        const frame = document.createElement('iframe');
        frame.title = type;
        this.options.container.replaceChildren(frame);
    }
    destroy() {
        const next = this.options.container.cloneNode(false);
        this.options.container.replaceWith(next);
        return next;
    }
}
