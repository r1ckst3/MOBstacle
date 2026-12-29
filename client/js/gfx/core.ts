// Grundlage der HD-2D-Ebene: uebernimmt die Bilder des Spiels als Texturen, laesst die Effekte der Reihe nach
// darueber laufen und zeigt das Ergebnis. Ein Fehler schaltet nur den betroffenen Effekt ab. Siehe docs/GRAFIK.md.
import type {Effect, Frame, Quality, Stage, Target, Toolkit} from './types.js';
import type {MaskData, SceneState} from './scene.js';

/** Was vom alten Bild ein Effekt uebernimmt: Nachtschleier (nightfx.ts) oder die Schatten des Renderers. */
export type Replaced = 'night' | 'shadows';
export interface Entry {
    effect: Effect;
    /** Gilt nur, solange der Effekt wirklich laeuft. */
    replaces?(quality: Quality, night: number): readonly Replaced[];
    /** Dunkelt die Nacht selbst ab; spaetere Effekte sehen dann `frame.nightDone`. */
    darkens?: boolean;
}
export interface Pictures {
    background: HTMLCanvasElement;
    entities: HTMLCanvasElement;
    foreground: HTMLCanvasElement;
    /** Zaehlt hoch, wenn Boden und hohe Kacheln neu gezeichnet wurden. */
    version: number;
    /** Alte Nacht- und Wetterebene, falls gerade etwas darauf liegt. */
    night: HTMLCanvasElement | null;
    weather: HTMLCanvasElement | null;
}
export interface Settings {
    quality: Quality;
    off: ReadonlySet<string>;
    reducedMotion: boolean;
}
export interface Measure {
    /** Mittlere Rechenzeit je Bild in ms; gpu ist null, wenn der Browser sie nicht verraet. */
    cpu: number;
    gpu: number | null;
}
type Status = 'waiting' | 'starting' | 'ready' | 'failed';
interface Slot extends Entry {
    status: Status;
    drawn: number;
}

const STAGES: readonly Stage[] = ['warp', 'light', 'add', 'post'],
    /** Zielzeit der Effekte je Bild in ms (docs/GRAFIK.md). */
    BUDGET: Readonly<Record<Quality, number>> = {0: 0, 1: 4, 2: 5, 3: 7},
    CHECKED_DRAWS = 3;

const FULLSCREEN = `#version 300 es
out vec2 uv;
void main() {
    uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

const COMPOSE = `#version 300 es
precision highp float;
uniform sampler2D background, entities, foreground;
out vec4 color;
void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec4 middle = texelFetch(entities, p, 0), front = texelFetch(foreground, p, 0);
    vec3 c = texelFetch(background, p, 0).rgb;
    c = c * (1.0 - middle.a) + middle.rgb;
    color = vec4(c * (1.0 - front.a) + front.rgb, 1.0);
}`;

const OVERLAY = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image;
out vec4 color;
void main() { color = texture(image, uv); }`;

// Texturen haben oben Zeile 0, das sichtbare Canvas unten: nur hier wird gedreht.
const PRESENT = `#version 300 es
precision highp float;
uniform sampler2D image;
out vec4 color;
void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    color = vec4(texelFetch(image, ivec2(p.x, textureSize(image, 0).y - 1 - p.y), 0).rgb, 1.0);
}`;

/** Fehlertext des Treibers samt der gemeinten Quelltextzeile. */
export function explain(report: string, source: string): string {
    const line = /ERROR:\s*\d+:(\d+)/.exec(report), text = line && source.split('\n')[Number(line[1]) - 1];
    return report.trim() + (text ? ' | Zeile ' + line[1] + ': ' + text.trim() : '');
}

class Kit implements Toolkit {
    readonly gl: WebGL2RenderingContext;
    readonly fullscreen = FULLSCREEN;
    /** RGBA16F, wenn die Grafikkarte darauf zeichnen kann. */
    readonly hdr: boolean;
    width = 1;
    height = 1;
    private readonly targets = new Map<string, Target>();

    constructor(gl: WebGL2RenderingContext) {
        this.gl = gl;
        const float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
        this.hdr = Boolean(float) && this.renders(gl.RGBA16F);
    }

    private renders(format: number): boolean {
        const gl = this.gl, probe = this.create(4, 4, format), fine = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        this.drop(probe);
        return fine;
    }

    private create(width: number, height: number, format: number): Target {
        const gl = this.gl, texture = gl.createTexture(), framebuffer = gl.createFramebuffer();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
        this.wrap(gl.LINEAR);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        return {texture, framebuffer, width, height};
    }

    private drop(target: Target): void {
        this.gl.deleteFramebuffer(target.framebuffer);
        this.gl.deleteTexture(target.texture);
    }

    /** Filter und Rand der gebundenen Textur. */
    wrap(filter: number): void {
        const gl = this.gl;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    private shader(type: number, source: string): WebGLShader {
        const gl = this.gl, shader = gl.createShader(type);
        if(!shader) { throw new Error('Kein Shader moeglich'); }
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if(!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const report = explain(gl.getShaderInfoLog(shader) || 'Shader fehlerhaft', source);
            gl.deleteShader(shader);
            throw new Error(report);
        }
        return shader;
    }

    program(vertex: string, fragment: string): WebGLProgram {
        const gl = this.gl, first = this.shader(gl.VERTEX_SHADER, vertex);
        let second: WebGLShader;
        try {
            second = this.shader(gl.FRAGMENT_SHADER, fragment);
        } catch(error) {
            gl.deleteShader(first);
            throw error;
        }
        const program = gl.createProgram();
        gl.attachShader(program, first);
        gl.attachShader(program, second);
        gl.linkProgram(program);
        gl.deleteShader(first);
        gl.deleteShader(second);
        if(!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const report = gl.getProgramInfoLog(program) || 'Programm fehlerhaft';
            gl.deleteProgram(program);
            throw new Error(report);
        }
        return program;
    }

    drawFullscreen(): void {
        this.gl.bindVertexArray(null);
        this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    }

    target(name: string, fraction: number): Target {
        const width = Math.max(1, Math.round(this.width * fraction)), height = Math.max(1, Math.round(this.height * fraction)), known = this.targets.get(name);
        if(known && known.width === width && known.height === height) { return known; }
        if(known) { this.drop(known); }
        const made = this.create(width, height, this.hdr ? this.gl.RGBA16F : this.gl.RGBA8);
        this.targets.set(name, made);
        return made;
    }

    image(path: string): Promise<WebGLTexture> {
        return new Promise((resolve, reject) => {
            const image = new Image(), gl = this.gl;
            image.onload = () => {
                const texture = gl.createTexture();
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
                this.wrap(gl.NEAREST);
                resolve(texture);
            };
            image.onerror = () => reject(new Error('Bild fehlt: ' + path));
            image.src = path;
        });
    }

    dispose(): void {
        this.targets.forEach(target => this.drop(target));
        this.targets.clear();
    }
}

/** Textur, die einem Canvas oder einem Byte-Feld folgt. */
interface Picture {
    texture: WebGLTexture;
    width: number;
    height: number;
    version: number;
}

/** Misst die Zeit auf der Grafikkarte, soweit der Browser das erlaubt. */
class Stopwatch {
    private readonly gl: WebGL2RenderingContext;
    private readonly timer: {TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number} | null;
    private readonly waiting: WebGLQuery[] = [];
    private running = false;
    gpu: number | null = null;
    cpu = 0;

    constructor(gl: WebGL2RenderingContext) {
        this.gl = gl;
        this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Stopwatch['timer'];
    }

    begin(): void {
        const gl = this.gl, timer = this.timer;
        if(!timer) { return; }
        const oldest = this.waiting[0];
        if(oldest && gl.getQueryParameter(oldest, gl.QUERY_RESULT_AVAILABLE)) {
            const ms = Number(gl.getQueryParameter(oldest, gl.QUERY_RESULT)) / 1e6;
            if(!gl.getParameter(timer.GPU_DISJOINT_EXT)) { this.gpu = this.gpu === null ? ms : this.gpu * 0.9 + ms * 0.1; }
            gl.deleteQuery(oldest);
            this.waiting.shift();
        }
        this.running = this.waiting.length < 4;
        if(this.running) {
            const query = gl.createQuery();
            gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
            this.waiting.push(query);
        }
    }

    end(cpu: number): void {
        if(this.running) { this.gl.endQuery(this.timer!.TIME_ELAPSED_EXT); }
        this.running = false;
        this.cpu = this.cpu * 0.9 + cpu * 0.1;
    }
}

export default class Compositor {
    readonly canvas: HTMLCanvasElement;
    private readonly gl: WebGL2RenderingContext;
    private readonly kit: Kit;
    private readonly slots: Slot[];
    private readonly pictures = new Map<string, Picture>();
    private readonly programs: Record<'compose' | 'overlay' | 'present', WebGLProgram>;
    private readonly watch: Stopwatch;
    private readonly onError: (id: string, error: unknown) => void;
    private lost = false;

    /** Liefert null, wenn dieses Geraet die Ebene nicht (oder nur in Software) zeichnen kann. */
    static create(entries: readonly Entry[], onError: (id: string, error: unknown) => void, software = false): Compositor | null {
        if(typeof WebGL2RenderingContext === 'undefined' || typeof document === 'undefined') { return null; }
        const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, stencil: false,
            powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !software});
        if(!gl) { return null; }
        try {
            return new Compositor(canvas, gl, entries, onError);
        } catch(error) {
            onError('core', error);
            return null;
        }
    }

    private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, entries: readonly Entry[], onError: (id: string, error: unknown) => void) {
        this.canvas = canvas;
        this.gl = gl;
        this.onError = onError;
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        this.kit = new Kit(gl);
        this.watch = new Stopwatch(gl);
        this.programs = {compose: this.kit.program(FULLSCREEN, COMPOSE), overlay: this.kit.program(FULLSCREEN, OVERLAY), present: this.kit.program(FULLSCREEN, PRESENT)};
        gl.useProgram(this.programs.compose);
        ['background', 'entities', 'foreground'].forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(this.programs.compose, name), unit));
        this.slots = STAGES.flatMap(stage => entries.filter(entry => entry.effect.stage === stage))
            .map(entry => ({...entry, status: 'waiting', drawn: 0}));
        canvas.addEventListener('webglcontextlost', event => {
            event.preventDefault();
            this.lost = true;
        });
    }

    get isLost(): boolean { return this.lost || this.gl.isContextLost(); }
    get measure(): Measure { return {cpu: this.watch.cpu, gpu: this.watch.gpu}; }
    /** Effekte, die auf diesem Geraet nicht laufen. */
    get failed(): string[] { return this.slots.filter(slot => slot.status === 'failed').map(slot => slot.effect.id); }

    private wanted(slot: Slot, settings: Settings): boolean {
        return settings.quality >= slot.effect.minQuality && !settings.off.has(slot.effect.id) && slot.status !== 'failed';
    }

    runs(id: string, settings: Settings): boolean {
        return this.slots.some(slot => slot.effect.id === id && slot.status === 'ready' && this.wanted(slot, settings));
    }

    /** Was die gerade laufenden Effekte vom alten Bild uebernehmen. */
    replaced(settings: Settings, night: number): Set<Replaced> {
        const all = new Set<Replaced>();
        for(const slot of this.slots) {
            if(slot.status === 'ready' && this.wanted(slot, settings)) { slot.replaces?.(settings.quality, night).forEach(part => all.add(part)); }
        }
        return all;
    }

    private fail(slot: Slot, error: unknown): void {
        slot.status = 'failed';
        try { slot.effect.dispose(); } catch { /* halb angelegt: nichts mehr zu retten */ }
        // Bei Kontextverlust ist nicht der Effekt schuld; die Ebene wird ohnehin neu aufgebaut.
        if(!this.isLost) { this.onError(slot.effect.id, error); }
    }

    /** Je Bild hoechstens ein Effekt: Shader uebersetzen dauert, das Spiel soll dabei weiterlaufen. */
    private startNext(settings: Settings): void {
        const slot = this.slots.find(one => one.status === 'waiting' && this.wanted(one, settings));
        if(!slot) { return; }
        slot.status = 'starting';
        try {
            const pending = slot.effect.init(this.kit);
            if(pending) {
                pending.then(() => { if(slot.status === 'starting') { slot.status = 'ready'; } }, error => this.fail(slot, error));
            } else {
                slot.status = 'ready';
            }
        } catch(error) {
            this.fail(slot, error);
        }
        this.tidy();
    }

    private tidy(): void {
        const gl = this.gl;
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.CULL_FACE);
        gl.colorMask(true, true, true, true);
        gl.bindVertexArray(null);
        for(let unit = 0; unit < 8; unit += 1) { gl.bindSampler(unit, null); }
        gl.activeTexture(gl.TEXTURE0);
    }

    private picture(name: string): Picture {
        let picture = this.pictures.get(name);
        if(!picture) {
            picture = {texture: this.gl.createTexture(), width: 0, height: 0, version: -1};
            this.pictures.set(name, picture);
        }
        return picture;
    }

    /** Ohne `version` wird jedes Mal uebertragen. */
    private upload(name: string, source: HTMLCanvasElement | MaskData, version = -1): WebGLTexture {
        const gl = this.gl, picture = this.picture(name), {width, height} = source, fresh = picture.width !== width || picture.height !== height;
        if(!fresh && version >= 0 && picture.version === version) { return picture.texture; }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, picture.texture);
        const bytes = 'data' in source ? source.data : null;
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !bytes);
        if(fresh) {
            // Neue Groesse: Textur neu anlegen, danach nur noch den Inhalt ersetzen.
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            this.kit.wrap(gl.NEAREST);
        }
        if(bytes) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes); }
        else { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source as HTMLCanvasElement); }
        picture.width = width;
        picture.height = height;
        picture.version = version;
        return picture.texture;
    }

    private bind(target: Target): void {
        this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, target.framebuffer);
        this.gl.viewport(0, 0, target.width, target.height);
    }

    /** Alte Ebene (Nacht, Wetter) unveraendert ueber das bisherige Bild legen. */
    private lay(name: string, source: HTMLCanvasElement, target: Target): void {
        const gl = this.gl, texture = this.upload(name, source);
        this.bind(target);
        gl.useProgram(this.programs.overlay);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.kit.drawFullscreen();
        gl.disable(gl.BLEND);
    }

    private run(slot: Slot, frame: Frame, input: Target, output: Target, glow: Target): boolean {
        const gl = this.gl, checked = slot.drawn < CHECKED_DRAWS;
        try {
            if(checked) { while(gl.getError() !== gl.NO_ERROR && !this.isLost) { /* fremde Fehler nicht anrechnen */ } }
            this.bind(output);
            const changed = slot.effect.draw(frame, input, output, glow);
            if(checked) {
                const code = gl.getError();
                if(code !== gl.NO_ERROR) { throw new Error('WebGL-Fehler 0x' + code.toString(16)); }
                if(changed) { slot.drawn += 1; }
            }
            this.tidy();
            return changed;
        } catch(error) {
            this.tidy();
            this.fail(slot, error);
            return false;
        }
    }

    /** Zeichnet ein Bild; false bei Kontextverlust. */
    render(pictures: Pictures, state: SceneState, masks: MaskData, settings: Settings): boolean {
        if(this.isLost) { return false; }
        const gl = this.gl, kit = this.kit, {width, height} = pictures.entities, began = performance.now();
        if(this.canvas.width !== width || this.canvas.height !== height) {
            this.canvas.width = width;
            this.canvas.height = height;
        }
        kit.width = width;
        kit.height = height;
        this.startNext(settings);

        this.watch.begin();
        const frame: Frame = {...state, quality: settings.quality, reducedMotion: settings.reducedMotion, nightDone: false,
                masks: {originX: masks.originX, originY: masks.originY, width: masks.width, height: masks.height, texture: this.upload('masks', masks, masks.version)},
                background: this.upload('background', pictures.background, pictures.version),
                foreground: this.upload('foreground', pictures.foreground, pictures.version),
                entities: this.upload('entities', pictures.entities)},
            replaced = this.replaced(settings, state.night), glow = kit.target('core-glow', 0.5);
        let input = kit.target('core-a', 1), output = kit.target('core-b', 1);

        this.bind(glow);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        this.bind(input);
        gl.useProgram(this.programs.compose);
        [frame.background, frame.entities, frame.foreground].forEach((texture, unit) => {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, texture);
        });
        kit.drawFullscreen();
        gl.activeTexture(gl.TEXTURE0);

        for(const stage of STAGES) {
            for(const slot of this.slots) {
                if(slot.effect.stage !== stage || slot.status !== 'ready' || !this.wanted(slot, settings)) { continue; }
                if(this.run(slot, frame, input, output, glow)) { [input, output] = [output, input]; }
                if(slot.darkens && (slot.status as Status) === 'ready') { frame.nightDone = true; }
            }
            if(stage === 'light' && pictures.night && !replaced.has('night')) { this.lay('night', pictures.night, input); }
        }
        if(pictures.weather) { this.lay('weather', pictures.weather, input); }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this.programs.present);
        gl.bindTexture(gl.TEXTURE_2D, input.texture);
        kit.drawFullscreen();
        this.watch.end(performance.now() - began);
        return !this.isLost;
    }

    dispose(): void {
        const gl = this.gl;
        for(const slot of this.slots) {
            if(slot.status === 'ready') { try { slot.effect.dispose(); } catch { /* Ebene verschwindet ohnehin */ } }
            slot.status = 'failed';
        }
        this.pictures.forEach(picture => gl.deleteTexture(picture.texture));
        this.pictures.clear();
        Object.values(this.programs).forEach(program => gl.deleteProgram(program));
        this.kit.dispose();
        // Speicher sofort freigeben, nicht erst wenn der Browser aufraeumt.
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
}

/** Waehlt bei "Automatisch" die Stufe nach gemessener Bildrate und Rechenzeit. */
export class Governor {
    quality: Quality;
    private max: Quality;
    private warmUp = 90;
    private frames = 0;
    private total = 0;
    private slow = 0;
    private good = 0;

    constructor(start: Quality, max: Quality) {
        this.quality = start;
        this.max = max;
    }

    private change(quality: Quality): true {
        this.quality = quality;
        this.warmUp = 90;
        this.slow = this.good = this.frames = this.total = 0;
        return true;
    }

    /** Abstand zum letzten Bild und Rechenzeit der Grafikkarte in ms; true, wenn die Stufe wechselt. */
    feed(interval: number, gpu: number | null): boolean {
        if(!this.quality) { return false; }
        if(interval > 250) {
            // Tab war im Hintergrund oder das Spiel hat geladen
            this.frames = this.total = this.slow = this.good = 0;
            return false;
        }
        if(this.warmUp > 0) { this.warmUp -= 1; return false; }
        this.frames += 1;
        this.total += interval;
        if(this.total < 2000) { return false; }
        const mean = this.total / this.frames, limit = BUDGET[this.quality];
        this.frames = this.total = 0;
        // Auf Stufe 1 hilft nur noch Abschalten; das erst bei wirklich ruckeligem Bild (Stromsparen mit 30 Bildern ist in Ordnung).
        const bad = this.quality === 1 ? mean > 42 : mean > 26 || (gpu !== null && gpu > limit * 1.6);
        this.slow = bad ? this.slow + 1 : 0;
        this.good = !bad && mean < 18.5 && gpu !== null && gpu < 3.5 ? this.good + 1 : 0;
        if(this.slow >= 2) {
            this.max = (this.quality - 1) as Quality;
            return this.change(this.max);
        }
        if(this.good >= 4 && this.quality === 2 && this.max > 2) { return this.change(3); }
        return false;
    }
}
