// Die roten Zauberer: ihr Feuerball samt Explosion und die beschworenen Hologramm-Skelette.

export interface Hex {
    x: number; y: number; tx: number; ty: number;
    /** Ab hier waechst der Ball, ab `launch` fliegt er, bei `impact` platzt er. */
    from: number; launch: number; impact: number;
    /** 1 bis 3: Groesse und Wucht. */
    level: number;
    burst?: boolean;
}

export interface Rise { from: number; until: number }

/** Wie lange die Explosion zu sehen ist. */
export const BURST_MS = 700;

const FIRE = ['#b02010', '#e85210', '#ff9a1c', '#ffde5c', '#fffad6'];

/** Wo der Ball gerade ist (Weltpixel) und wie gross er ist. */
export function ball(hex: Hex, now: number): {x: number; y: number; radius: number; flying: boolean} {
    const part = Math.max(0, Math.min(1, (now - hex.launch) / Math.max(1, hex.impact - hex.launch))),
        charge = Math.max(0, Math.min(1, (now - hex.from) / Math.max(1, hex.launch - hex.from))),
        radius = Math.max(1, Math.round((2 + hex.level * 2) * charge));
    return {x: hex.x * 16 + 8 + (hex.tx - hex.x) * 16 * part, y: hex.y * 16 + 2 + ((hex.ty - hex.y) * 16 + 8) * part,
        radius: radius, flying: now >= hex.launch};
}

/** Radius der Explosion in Weltpixeln; entspricht den getroffenen Feldern des Servers. */
export function blastRadius(level: number): number { return (level - 1) * 16 + 11; }

export function draw(context: CanvasRenderingContext2D, scale: number, hex: Hex, now: number): void {
    function dot(x: number, y: number, radius: number, color: string): void {
        context.fillStyle = color;
        for(let row = -radius; row <= radius; row += 1) {
            const half = Math.round(Math.sqrt(radius * radius - row * row + radius * 0.8));
            context.fillRect((Math.round(x) - half) * scale, (Math.round(y) + row) * scale, (half * 2 + 1) * scale, scale);
        }
    }
    if(now < hex.impact) {
        const at = ball(hex, now), r = at.radius, tick = Math.floor(now / 50),
            length = Math.hypot(hex.tx - hex.x, hex.ty - hex.y) || 1, ux = (hex.tx - hex.x) / length, uy = (hex.ty - hex.y) / length;
        if(at.flying) {
            for(let i = 2 + hex.level; i >= 1; i -= 1) {
                const wobble = ((tick + i) % 3 - 1) * hex.level;
                dot(at.x - ux * i * (r - 1) + wobble * Math.abs(uy), at.y - uy * i * (r - 1) + wobble * Math.abs(ux),
                    Math.max(1, r - i), FIRE[i > 2 ? 0 : 1]!);
            }
        }
        dot(at.x, at.y, r, FIRE[1]!);
        dot(at.x, at.y, Math.max(1, r - 2), FIRE[2]!);
        dot(at.x + ux, at.y + uy, Math.max(1, Math.round(r / 2)), FIRE[3]!);
        dot(at.x + ux, at.y + uy, Math.max(0, Math.round(r / 4)), FIRE[4]!);
        return;
    }
    const age = (now - hex.impact) / BURST_MS;
    if(age > 1) { return; }
    const cx = hex.tx * 16 + 8, cy = hex.ty * 16 + 8, reach = blastRadius(hex.level),
        spread = reach * Math.min(1, age * 2.5), count = 18 * hex.level * hex.level;
    context.save();
    context.globalAlpha *= 1 - age;
    dot(cx, cy, Math.round(spread * (1 - age * 0.5) * 0.7), FIRE[age < 0.2 ? 3 : 1]!);
    if(age < 0.25) { dot(cx, cy, Math.round(spread * 0.4), FIRE[4]!); }
    for(let i = 0; i < count; i += 1) {
        // fester Zufall je Funke, damit nichts flimmert
        const a = i * 2.39996, far = spread * (0.35 + 0.65 * ((i * 0.6180339) % 1));
        dot(cx + Math.cos(a) * far, cy + Math.sin(a) * far - age * 10 * (i % 3), 1 + (i % 4 === 0 ? 1 : 0), FIRE[1 + i % 4]!);
    }
    context.restore();
}

let sheet: HTMLCanvasElement | null = null;

const noise = (i: number, j: number): number => Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;

/** Zeichnet ein Hologramm-Bild: blaeulich, und beim Beschwoeren Pixel fuer Pixel von unten nach oben. */
export function drawHologram(context: CanvasRenderingContext2D, image: CanvasImageSource, x: number, y: number, w: number, h: number,
        ox: number, oy: number, dw: number, dh: number, os: number, now: number, rise?: Rise | null): void {
    if(!sheet) { sheet = document.createElement('canvas'); }
    if(sheet.width !== w || sheet.height !== h) { sheet.width = w; sheet.height = h; }
    const paint = sheet.getContext('2d', {willReadFrequently: true})!;
    paint.globalCompositeOperation = 'source-over';
    paint.clearRect(0, 0, w, h);
    paint.drawImage(image, x, y, w, h, 0, 0, w, h);
    paint.globalCompositeOperation = 'source-atop';
    paint.fillStyle = 'rgba(70, 165, 255, 0.5)';
    paint.fillRect(0, 0, w, h);
    // Abtastzeilen, die langsam durch die Figur wandern
    paint.fillStyle = 'rgba(190, 235, 255, 0.28)';
    for(let line = Math.floor(now / 90) % 4; line < h / os; line += 4) { paint.fillRect(0, line * os, w, os); }

    const progress = rise ? Math.max(0, (now - rise.from) / Math.max(1, rise.until - rise.from)) : 1,
        columns = Math.round(w / os), rows = Math.round(h / os), sparks: [number, number][] = [];
    if(progress < 1) {
        // Nur die Figur selbst zaehlt, nicht der durchsichtige Rand des Bildes.
        const data = paint.getImageData(0, 0, w, h).data,
            solid = (i: number, j: number): boolean => data[((j * os + (os >> 1)) * w + i * os + (os >> 1)) * 4 + 3]! > 0;
        let top = rows, bottom = 0;
        for(let j = 0; j < rows; j += 1) {
            for(let i = 0; i < columns; i += 1) {
                if(solid(i, j)) { top = Math.min(top, j); bottom = Math.max(bottom, j); }
            }
        }
        for(let j = top; j <= bottom; j += 1) {
            for(let i = 0; i < columns; i += 1) {
                if(!solid(i, j)) { continue; }
                // unten zuerst, mit rauem Rand
                const moment = (bottom - j) / Math.max(1, bottom - top) * 0.75 + noise(i, j) * 0.23, left = moment - progress;
                if(left > 0) {
                    paint.clearRect(i * os, j * os, os, os);
                    if(left < 0.22 && noise(j, i) < 0.22) { sparks.push([i, j - Math.round(left * 55)]); }
                } else if(left > -0.08) {
                    paint.globalCompositeOperation = 'source-atop';
                    paint.fillStyle = '#d6f6ff';
                    paint.fillRect(i * os, j * os, os, os);
                }
            }
        }
    }
    context.save();
    context.globalAlpha *= 0.82 + 0.06 * Math.sin(now / 110);
    context.shadowColor = '#5cbcff';
    context.shadowBlur = dw / columns * 3;
    context.drawImage(sheet, 0, 0, w, h, ox, oy, dw, dh);
    context.shadowBlur = 0;
    // Funken schweben von oben an ihren Platz (das Zerfallen rueckwaerts)
    context.fillStyle = '#a8e6ff';
    for(const [i, j] of sparks) { context.fillRect(ox + i * dw / columns, oy + j * dh / rows, dw / columns, dh / rows); }
    context.restore();
}
