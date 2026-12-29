// Haengt die HD-2D-Ebene ins Spiel: ein- und ausschalten, Canvas ueber das Spielbild legen, alte Ebenen abloesen.
// Ist sie aus, bleibt nichts zurueck: kein Canvas, keine Klasse, kein Aufruf je Bild ausser einer Pruefung auf null.
import Compositor, {Governor} from './core.js';
import entries from './registry.js';
import Scene from './scene.js';
import {startQuality} from './options.js';
import type {Entry, Settings} from './core.js';
import type {Choice, EffectName, Status} from './options.js';
import type {SceneGame} from './scene.js';
import type {Quality} from './types.js';
import type {Ctx, GfxHook, Renderer} from '../renderer.js';

export type LayerGame = Omit<SceneGame, 'renderer'> & {renderer: Renderer; nightCovered?: boolean};

const RETRIES = 2, RETRY_MS = 1500;

export function effectNames(list: readonly Entry[] = entries()): EffectName[] {
    return list.map(({effect}) => ({id: effect.id, label: effect.label, minQuality: effect.minQuality}));
}

export default class Layer implements GfxHook {
    readonly labels: Ctx;
    holdsDying = false;
    ownShadows = false;
    private readonly game: LayerGame;
    private readonly report: (status: Status) => void;
    private readonly sharp: HTMLCanvasElement;
    private readonly scene: Scene;
    private readonly calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    private compositor: Compositor | null = null;
    private governor: Governor | null = null;
    private choice: Choice = {mode: 0, off: []};
    private off: ReadonlySet<string> = new Set();
    private quality: Quality = 0;
    private supported: boolean | null = null;
    private losses = 0;
    private reported = '';
    private start = 0;
    private last = 0;

    constructor(game: LayerGame, report: (status: Status) => void) {
        this.game = game;
        this.report = report;
        this.scene = new Scene(game);
        this.sharp = document.createElement('canvas');
        this.sharp.id = 'bq-labels';
        this.labels = this.sharp.getContext('2d')!;
    }

    get handheld(): boolean { return this.game.renderer.mobile || this.game.renderer.tablet; }
    get measure() { return this.compositor?.measure ?? null; }

    /** Uebernimmt die Einstellungen; darf jederzeit gerufen werden, auch mitten im Spiel. */
    apply(choice: Choice): void {
        const same = this.choice.mode === choice.mode;
        this.choice = choice;
        this.off = new Set(choice.off);
        if(!same || !this.compositor) {
            this.losses = 0;
            this.governor = choice.mode === 'auto' ? new Governor(startQuality('auto', this.handheld), 3) : null;
        }
        this.quality = this.governor ? this.governor.quality : startQuality(choice.mode, this.handheld);
        if(!this.quality) { this.stop(); } else if(!this.compositor) { this.begin(); }
        this.tell();
    }

    private begin(): void {
        this.compositor = Compositor.create(entries(), (id, error) => {
            console.error('Grafik-Effekt ' + id + ' abgeschaltet: ' + (error instanceof Error ? error.message : String(error)));
            this.tell();
        });
        this.supported = Boolean(this.compositor);
        if(!this.compositor) { return; }
        this.compositor.canvas.id = 'gfx';
        for(const canvas of [this.compositor.canvas, this.sharp]) {
            canvas.setAttribute('aria-hidden', 'true');
            canvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;image-rendering:pixelated';
        }
        this.last = 0;
        this.game.renderer.setGfx(this);
    }

    /** Zurueck zum alten Bild. */
    private stop(): void {
        const compositor = this.compositor;
        if(!compositor) { return; }
        this.compositor = null;
        this.holdsDying = this.ownShadows = false;
        this.game.nightCovered = false;
        compositor.canvas.remove();
        this.sharp.remove();
        document.body.classList.remove('bq-gfx');
        this.game.renderer.setGfx(null);
        compositor.dispose();
    }

    private tell(): void {
        const status: Status = {quality: this.compositor ? this.quality : 0, supported: this.supported, failed: this.compositor?.failed ?? []}, key = JSON.stringify(status);
        if(key === this.reported) { return; }
        this.reported = key;
        this.report(status);
    }

    private lost(): void {
        this.stop();
        this.losses += 1;
        console.error('Grafik-Ebene verloren (' + this.losses + '), das alte Bild uebernimmt.');
        if(this.losses <= RETRIES) {
            window.setTimeout(() => { if(!this.compositor && this.quality) { this.begin(); this.tell(); } }, RETRY_MS);
        } else {
            this.supported = false;
        }
        this.tell();
    }

    /** Vor dem Zeichnen des Spiels: scharfe Ebene leeren und auf Bildgroesse bringen. */
    prepare(): void {
        const {canvas} = this.game.renderer, sharp = this.sharp;
        if(sharp.width !== canvas.width || sharp.height !== canvas.height) {
            sharp.width = canvas.width;
            sharp.height = canvas.height;
            // Groessenaenderung setzt Schrift und Glaettung zurueck
            this.game.renderer.disableContextSmoothing(this.labels);
            this.game.renderer.initFont();
        } else {
            this.labels.clearRect(0, 0, sharp.width, sharp.height);
        }
    }

    /** Nach dem Zeichnen des Spiels: Szene ablesen und das fertige Bild zeigen. */
    frame(): void {
        const compositor = this.compositor, game = this.game, renderer = game.renderer, now = performance.now();
        if(!compositor) { return; }
        if(!this.start) { this.start = now; }
        const settings: Settings = {quality: this.quality, off: this.off, reducedMotion: Boolean(this.calm?.matches)};
        try {
            const state = this.scene.read((now - this.start) / 1000),
                shown = compositor.render({
                    background: renderer.backcanvas, entities: renderer.canvas, foreground: renderer.forecanvas, version: renderer.staticVersion,
                    night: state.night > 0 ? document.getElementById('bq-night-fx') as HTMLCanvasElement | null : null,
                    weather: state.weather.rain > 0 ? document.getElementById('bq-weather') as HTMLCanvasElement | null : null
                }, state, this.scene.masks, settings);
            if(!shown) { this.lost(); return; }
            const replaced = compositor.replaced(settings, state.night);
            game.nightCovered = replaced.has('night');
            this.ownShadows = replaced.has('shadows');
            this.holdsDying = compositor.runs('dissolve', settings);
        } catch(error) {
            console.error('Grafik-Ebene abgeschaltet: ' + (error instanceof Error ? error.message : String(error)));
            this.supported = false;
            this.stop();
            this.tell();
            return;
        }
        if(!compositor.canvas.parentNode) { this.insert(compositor.canvas); }
        if(this.governor && this.last && this.governor.feed(now - this.last, compositor.measure.gpu)) {
            this.quality = this.governor.quality;
            if(!this.quality) { this.stop(); }
            this.tell();
        }
        this.last = now;
    }

    // Erst einhaengen, wenn ein Bild fertig ist: sonst waere kurz Schwarz zu sehen.
    private insert(canvas: HTMLCanvasElement): void {
        this.game.renderer.forecanvas.after(canvas, this.sharp);
        document.body.classList.add('bq-gfx');
        // Der CSS-Filter der Nacht ist jetzt weg; animierte Kacheln sollen ihn sofort auch nicht mehr bekommen.
        this.game.renderer.filterReadAt = 0;
        this.tell();
    }
}
