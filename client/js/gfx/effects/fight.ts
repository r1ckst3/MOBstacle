// Gemeinsames der Kampf-Effekte (dissolve, hitflash, shockwave): Rechtecke zeichnen statt ganzer Bilder.
// Grundlage: Zeile 0 aller Texturen und Ziele ist der obere Bildrand, Blending ist aus, Bild-Texturen haben
// vormultipliziertes Alpha und dieselben (nicht linearisierten) Farbwerte wie `input`.
import type {Figure, Frame, Target, Toolkit} from '../types.js';

export const MAX_FIGURES = 32;
const NEIGHBOURS = 4,
    /** Rechteck, Angaben, Nachbarn: je vier Zahlen. */
    VECTORS = 2 + NEIGHBOURS,
    FLOATS = VECTORS * 4;

/** Eine Figur samt den Nachbarn, deren Pixel unberuehrt bleiben. */
export interface Spot {
    figure: Figure;
    info: readonly [number, number, number, number];
}

/** Rand um das Bild einer Figur in Weltpixeln: seitlich, oben, unten. */
export interface Margin {
    side: number;
    top: number;
    bottom: number;
}

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aRect;
layout(location = 1) in vec4 aInfo;
layout(location = 2) in mat4 aNear;   // vier Nachbarn, je Mitte und halbe Groesse
uniform vec4 uCamera;
uniform vec3 uMargin;
out vec2 vWorld;
flat out vec4 vRect;
flat out vec4 vInfo;
flat out mat4 vNear;
void main() {
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    vec2 low = aRect.xy - uMargin.xy, high = aRect.xy + aRect.zw + uMargin.xz;
    vWorld = mix(low, high, corner);
    vRect = aRect;
    vInfo = aInfo;
    vNear = aNear;
    gl_Position = vec4((vWorld - uCamera.xy) / uCamera.zw * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Kopf fuer die Fragmentshader der Figuren. */
export const FIGURE_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vWorld;
flat in vec4 vRect;
flat in vec4 vInfo;
flat in mat4 vNear;
uniform vec4 uCamera;
uniform bool uGlow;
uniform sampler2D uInput;
uniform sampler2D uEntities;
out vec4 color;

// Figuren-Ebene in der Mitte des Weltpixels.
vec4 entity(vec2 cell) {
    return texelFetch(uEntities, ivec2((cell + 0.5 - uCamera.xy) / uCamera.zw * vec2(textureSize(uEntities, 0))), 0);
}

// Gehoert der Weltpixel zu dieser Figur oder eher zu einem Nachbarn?
bool owned(vec2 cell) {
    vec2 p = cell + 0.5, half_ = vRect.zw * 0.5, d = abs(p - vRect.xy - half_) / half_;
    float own = max(d.x, d.y);
    // Auch angeschnittene Weltpixel am Rand krummer Rechtecke gehoeren dazu.
    if(any(greaterThan(d, 1.0 + 0.5 / half_))) { return false; }
    for(int i = 0; i < ${NEIGHBOURS}; i += 1) {
        vec4 near = vNear[i];
        if(near.z <= 0.0) { break; }
        d = abs(p - near.xy) / near.zw;
        // Wer weiter vorn steht, verdeckt und bekommt etwas mehr.
        if(max(d.x, d.y) * (near.y + near.w >= vRect.y + vRect.w ? 0.85 : 1.1) <= own) { return false; }
    }
    return true;
}

// Schrift hat geglaettete Kanten: einzelne Geraetepixel, die sich von beiden Seiten unterscheiden. Figuren sind
// hart vergroessert (auch Bosse mit 1.25), dort ist jede Farbe mindestens zwei Geraetepixel breit.
// So bleiben Namen und Zahlen stehen. Bei Massstab 1 ist beides nicht zu unterscheiden.
bool thin(vec4 a, vec4 b, vec4 c) {
    vec4 p = abs(b - a), q = abs(b - c);
    return b.a > 0.5 && max(a.a, max(b.a, c.a)) > 0.97 &&
        max(max(p.r, p.g), max(p.b, p.a)) > 0.012 && max(max(q.r, q.g), max(q.b, q.a)) > 0.012;
}
bool lettering(vec2 cell) {
    vec2 size = vec2(textureSize(uEntities, 0));
    if(size.x < uCamera.z * 1.5) { return false; }
    ivec2 at = ivec2((cell + 0.5 - uCamera.xy) / uCamera.zw * size);
    for(int line = -3; line <= 3; line += 3) {
        vec4 a = texelFetch(uEntities, at + ivec2(-5, line), 0), b = texelFetch(uEntities, at + ivec2(-4, line), 0),
             d = texelFetch(uEntities, at + ivec2(line, -5), 0), e = texelFetch(uEntities, at + ivec2(line, -4), 0);
        for(int k = -3; k <= 5; k += 1) {
            vec4 c = texelFetch(uEntities, at + ivec2(k, line), 0), f = texelFetch(uEntities, at + ivec2(line, k), 0);
            if(thin(a, b, c) || thin(d, e, f)) { return true; }
            a = b; b = c; d = e; e = f;
        }
    }
    return false;
}
`;

function overlap(a: Figure, b: Figure): number {
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
        h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
}

export function onScreen(frame: Frame, figure: Figure, margin: Margin): boolean {
    const camera = frame.camera;
    return figure.width > 0 && figure.height > 0 &&
        figure.x - margin.side < camera.x + camera.width && figure.x + figure.width + margin.side > camera.x &&
        figure.y - margin.top < camera.y + camera.height && figure.y + figure.height + margin.bottom > camera.y;
}

/** Kopiert `input` unveraendert nach `output`; danach wird nur noch ueberschrieben, was sich aendert. */
export function copy(gl: WebGL2RenderingContext, input: Target, output: Target): void {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, input.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, output.framebuffer);
    gl.blitFramebuffer(0, 0, input.width, input.height, 0, 0, output.width, output.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
}

export function bindTexture(gl: WebGL2RenderingContext, unit: number, texture: WebGLTexture): void {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
}

/** Zeichnet nach `output` und dasselbe Programm (uGlow = 1) additiv nach `glow`. */
export function drawTwice(gl: WebGL2RenderingContext, glowFlag: WebGLUniformLocation | null,
        output: Target, glow: Target, paint: () => void): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, output.framebuffer);
    gl.viewport(0, 0, output.width, output.height);
    gl.uniform1i(glowFlag, 0);
    paint();
    gl.bindFramebuffer(gl.FRAMEBUFFER, glow.framebuffer);
    gl.viewport(0, 0, glow.width, glow.height);
    gl.uniform1i(glowFlag, 1);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    paint();
    gl.disable(gl.BLEND);
}

/** Zeichnet bis zu 32 Figuren in einem Aufruf. */
export class FigurePainter {
    private readonly gl: WebGL2RenderingContext;
    private readonly program: WebGLProgram;
    private readonly array: WebGLVertexArrayObject | null;
    private readonly buffer: WebGLBuffer | null;
    private readonly data = new Float32Array(MAX_FIGURES * FLOATS);
    private readonly margin: Margin;
    private readonly uniforms: Record<'camera' | 'margin' | 'glow', WebGLUniformLocation | null>;

    constructor(kit: Toolkit, fragment: string, margin: Margin, samplers: readonly string[]) {
        const gl = this.gl = kit.gl;
        this.margin = margin;
        this.program = kit.program(VERTEX, fragment);
        this.uniforms = {camera: this.uniform('uCamera'), margin: this.uniform('uMargin'), glow: this.uniform('uGlow')};
        gl.useProgram(this.program);
        samplers.forEach((name, unit) => gl.uniform1i(this.uniform(name), unit));
        this.array = gl.createVertexArray();
        this.buffer = gl.createBuffer();
        gl.bindVertexArray(this.array);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
        for(let i = 0; i < VECTORS; i += 1) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
            gl.vertexAttribDivisor(i, 1);
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    uniform(name: string): WebGLUniformLocation | null {
        return this.gl.getUniformLocation(this.program, name);
    }

    /** `others` sind die Figuren, deren Pixel stehen bleiben sollen. */
    draw(frame: Frame, spots: readonly Spot[], others: readonly Figure[], textures: readonly WebGLTexture[],
            input: Target, output: Target, glow: Target): void {
        const gl = this.gl, data = this.data, camera = frame.camera, count = Math.min(spots.length, MAX_FIGURES);
        data.fill(0);
        for(let i = 0; i < count; i += 1) {
            const {figure, info} = spots[i]!, at = i * FLOATS;
            data.set([figure.x, figure.y, figure.width, figure.height, ...info], at);
            others.map(other => ({other, area: other === figure ? 0 : overlap(figure, other)}))
                .filter(near => near.area > 0)
                .sort((a, b) => b.area - a.area)
                .slice(0, NEIGHBOURS)
                .forEach(({other}, n) => {
                    const w = other.width / 2, h = other.height / 2;
                    data.set([other.x + w, other.y + h, w, h], at + 8 + n * 4);
                });
        }
        copy(gl, input, output);
        gl.useProgram(this.program);
        gl.bindVertexArray(this.array);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * FLOATS);
        gl.uniform4f(this.uniforms.camera, camera.x, camera.y, camera.width, camera.height);
        gl.uniform3f(this.uniforms.margin, this.margin.side, this.margin.top, this.margin.bottom);
        textures.forEach((texture, unit) => bindTexture(gl, unit, texture));
        drawTwice(gl, this.uniforms.glow, output, glow, () => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count));
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    use(): void {
        this.gl.useProgram(this.program);
    }

    dispose(): void {
        this.gl.deleteProgram(this.program);
        this.gl.deleteVertexArray(this.array);
        this.gl.deleteBuffer(this.buffer);
    }
}
