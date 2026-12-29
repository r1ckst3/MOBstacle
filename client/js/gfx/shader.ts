// Kleiner Helfer fuer bloom, grade und depth: Programm mit gemerkten Uniform-Orten.
import type {Target, Toolkit} from './types.js';

/** Rasterschwelle 0..1 je Weltpixel (4x4), damit Verlaeufe zu Pixelart passen. */
export const BAYER = `
float bayer(vec2 world) {
    ivec2 p = ivec2(mod(world, 4.0));
    int m = p.x ^ p.y;
    return (float(((m & 1) << 3) | ((p.y & 1) << 2) | (m & 2) | ((p.y & 2) >> 1)) + 0.5) / 16.0;
}`;

export default class Shader {
    private readonly kit: Toolkit;
    private readonly program: WebGLProgram;
    private readonly places = new Map<string, WebGLUniformLocation | null>();

    constructor(kit: Toolkit, fragment: string) {
        this.kit = kit;
        this.program = kit.program(kit.fullscreen, fragment);
    }

    at(name: string): WebGLUniformLocation | null {
        let place = this.places.get(name);
        if(place === undefined) {
            place = this.kit.gl.getUniformLocation(this.program, name);
            this.places.set(name, place);
        }
        return place;
    }

    /** Ziel und Texturen binden, Werte setzen, bildfuellend zeichnen. */
    run(target: Target, textures: Record<string, WebGLTexture>, values: Record<string, number | readonly number[]> = {}): void {
        this.prepare(target, textures, values);
        this.kit.drawFullscreen();
    }

    prepare(target: Target, textures: Record<string, WebGLTexture>, values: Record<string, number | readonly number[]> = {}): void {
        const gl = this.kit.gl;
        let unit = 0;
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        gl.viewport(0, 0, target.width, target.height);
        gl.useProgram(this.program);
        for(const name in textures) {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, textures[name]!);
            gl.uniform1i(this.at(name), unit);
            unit += 1;
        }
        for(const name in values) {
            const value = values[name]!, place = this.at(name);
            if(typeof value === 'number') { gl.uniform1f(place, value); }
            else if(value.length === 2) { gl.uniform2fv(place, value); }
            else if(value.length === 3) { gl.uniform3fv(place, value); }
            else { gl.uniform4fv(place, value); }
        }
    }

    dispose(): void { this.kit.gl.deleteProgram(this.program); }
}
