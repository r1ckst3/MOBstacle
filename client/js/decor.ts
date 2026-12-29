// Wanduhr und Wandspiegel der Wohnstuben (tools/map/decor.js): reine Rechnung, gezeichnet wird in renderer.ts.
// Alle Masse in Spielpixeln. Ein Eintrag steht in der Wandzeile (col, row); der Boden beginnt bei (row + 1) * 16.

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** So weit vor der Wand (Pixel) spiegelt sich eine Figur noch: das Feld direkt davor und das naechste. */
const REACH = 16;
/** Weiter weg = das Spiegelbild steht etwas hoeher im Glas. */
const DEPTH = 0.25;

/** Obere linke Ecke des Bildausschnitts an der Wand. */
function corner(name: string, col: number, row: number): {x: number; y: number} {
    return name === 'mirror' ? {x: col * 16 - 5, y: row * 16 - 7} : {x: col * 16, y: row * 16 - 6};
}

/** Das Glas innerhalb des Rahmens. */
function glass(col: number, row: number): Rect {
    const at = corner('mirror', col, row);
    return {x: at.x + 2, y: at.y + 2, w: 22, h: 22};
}

/**
 * Wohin das Spiegelbild einer Figur kommt (ihre Kachelecke x, y): gleiches x, die Fuesse knapp unter dem Glasrand
 * und mit dem Abstand zur Wand etwas hoeher. null: die Figur steht nicht vor diesem Spiegel.
 */
function reflection(x: number, y: number, col: number, row: number): {x: number; y: number} | null {
    const depth = y - (row + 1) * 16, pane = glass(col, row);
    // 32 Pixel breite Bilder, um die Kachelmitte
    if(depth < -4 || depth > REACH || x + 24 <= pane.x || x - 8 >= pane.x + pane.w) { return null; }
    // Fuesse liegen 14 Pixel unter der Kachelecke
    return {x: x, y: Math.round(pane.y + pane.h - 12 - Math.max(0, depth) * DEPTH)};
}

/**
 * Welche Animation der Spiegel zeigt: Ruecken wird Gesicht und umgekehrt, seitlich bleibt. Links bleibt links
 * und die Haende bleiben auf ihrer Bildschirmseite, deshalb sind Vorder- und Rueckansicht seitenverkehrt.
 */
function mirrored(animation: string, flipX: boolean): {name: string; flip: boolean} {
    const [action, side] = animation.split('_');
    if(side === 'up') { return {name: action + '_down', flip: true}; }
    if(side === 'down') { return {name: action + '_up', flip: true}; }
    return {name: animation, flip: flipX};
}

/** Zeigerwinkel im Bogenmass ab 12 Uhr im Uhrzeigersinn. */
function hands(hour: number): {hour: number; minute: number} {
    return {hour: hour % 12 / 12 * Math.PI * 2, minute: hour % 1 * Math.PI * 2};
}

/** Pixel eines Zeigers ab der Mitte (ohne sie). */
function handPixels(angle: number, length: number): [number, number][] {
    return Array.from({length: length}, function(_, i): [number, number] {
        return [Math.round(Math.sin(angle) * (i + 1)), Math.round(-Math.cos(angle) * (i + 1))];
    });
}

export default {corner: corner, glass: glass, reflection: reflection, mirrored: mirrored, hands: hands, handPixels: handPixels, REACH: REACH};
