export class UpdateSystem {

    constructor(application) {
        this._render = this._render.bind(this);

        this.application = application;
        this.running = false;
    }

    start() {
        if (this.running) {
            return;
        }

        this.application.start?.();

        this._time = performance.now() / 1000;
        this.running = true;
        this._renderFrame = requestAnimationFrame(this._render);
    }

    stop() {
        if (!this.running) {
            return;
        }

        this.application.stop?.();

        this.running = false;
        cancelAnimationFrame(this._renderFrame);
        this._renderFrame = null;
    }

    _render() {
        if (!this.running) return;

        const time = performance.now() / 1000;
        const dt = Math.min(time - this._time, 0.1);
        this._time = time;

        this.application.update?.(time, dt);
        this.application.render?.();
        this._renderFrame = requestAnimationFrame(this._render);
    }

}
