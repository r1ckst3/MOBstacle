// Selbst gezeichnete Pixel der Kellerarena, in Weltpixeln (Feld = 16). Nur Rechtecke, damit dasselbe Bild auch
// ohne Browser entsteht (tools/render-arena.cts).
import type {MapArena} from '../../shared/js/mapdata.js';

export type Paint = (x: number, y: number, w: number, h: number, color: string) => void;

const OUTLINE = '#1d130e', WOOD = '#8a5230', LIGHT = '#b9794a', DARK = '#5e341f';

// Zuschauerraum: Steinboden, Mauern, Fackeln, Sandring mit Zaun und Lampen, Stuehle.
export function floor(p: Paint, arena: MapArena) {
    const room = arena.room, left = room.x * 16, top = room.y * 16, w = room.w * 16, h = room.h * 16;
    // Mauern: oben zwei Felder hoch
    p(left - 8, top - 32, w + 16, h + 40, '#2a2430');
    for(let row = 0; row < 4; row += 1) {
        for(let x = left - 8 - (row % 2) * 8; x < left + w + 8; x += 16) {
            const from = Math.max(left - 8, x), to = Math.min(left + w + 8, x + 15);
            p(from, top - 32 + row * 8, to - from, 7, '#4a4354');
            p(from, top - 32 + row * 8, to - from, 1, '#5d566a');
        }
    }
    p(left, top, w, h, '#57504c');
    for(let y = 0; y < room.h; y += 1) {
        for(let x = 0; x < room.w; x += 1) {
            const px = left + x * 16, py = top + y * 16, odd = (x * 7 + y * 13) % 5;
            p(px + 1, py + 1, 14, 14, odd === 0 ? '#625a55' : odd === 1 ? '#5d5551' : '#665e58');
            if(odd === 2) { p(px + 4, py + 9, 4, 1, '#4c4541'); }
        }
    }
    const ring = arena.ring, rx = ring.x * 16, ry = ring.y * 16, rw = ring.w * 16, rh = ring.h * 16;
    p(rx + 8, ry + 8, rw - 16, rh - 16, '#d8b476');
    for(let i = 0; i < 90; i += 1) {
        p(rx + 12 + (i * 53) % (rw - 26), ry + 12 + (i * 31) % (rh - 26), 2, 1, i % 3 ? '#c49c5e' : '#ecce92');
    }
    // Mittellinie: links Blau, rechts Rot
    p(rx + 16, ry + 16, 2, rh - 32, '#3d7ae0');
    p(rx + rw - 18, ry + 16, 2, rh - 32, '#d8403a');
    for(const [x, y, facing] of arena.seats.map(s => [s[0], s[1], s[3]] as const)) { chair(p, x * 16, y * 16, facing); }
    stairsUp(p, arena.exit.x * 16, arena.exit.y * 16);
    // Fackeln an der Rueckwand
    for(const x of [2, 5, 9, 12]) {
        const px = left + x * 16 + 6, py = top - 20;
        p(px, py, 4, 8, DARK); p(px - 1, py - 4, 6, 5, '#ff8a1e'); p(px + 1, py - 6, 2, 4, '#ffe27a');
    }
}

function chair(p: Paint, x: number, y: number, facing: string) {
    p(x + 2, y + 8, 12, 7, OUTLINE); p(x + 3, y + 9, 10, 4, WOOD); p(x + 3, y + 9, 10, 1, LIGHT);
    // Lehne auf der dem Ring abgewandten Seite
    if(facing === 'down') { p(x + 3, y + 1, 10, 9, OUTLINE); p(x + 4, y + 2, 8, 7, DARK); }
    else if(facing === 'right') { p(x, y + 1, 4, 13, OUTLINE); p(x + 1, y + 2, 2, 11, DARK); }
    else if(facing === 'left') { p(x + 12, y + 1, 4, 13, OUTLINE); p(x + 13, y + 2, 2, 11, DARK); }
}

// Zaunfeld des Rings: vorne = untere Reihe (liegt ueber den Kaempfern)
export function fence(p: Paint, arena: MapArena, front: boolean) {
    const ring = arena.ring, x0 = ring.x * 16 + 6, y0 = ring.y * 16 + 6, x1 = (ring.x + ring.w) * 16 - 6, y1 = (ring.y + ring.h) * 16 - 6;
    const post = (x: number, y: number) => {
        p(x - 3, y - 12, 6, 14, OUTLINE); p(x - 2, y - 11, 4, 12, WOOD); p(x - 2, y - 11, 1, 12, LIGHT);
    };
    const rail = (x: number, y: number, w: number) => { for(const h of [9, 4]) { p(x, y - h, w, 3, OUTLINE); p(x, y - h, w, 2, LIGHT); } };
    if(front) {
        rail(x0, y1, x1 - x0);
        for(let x = x0; x <= x1; x += 22) { post(Math.min(x, x1), y1); }
        post(x1, y1);
        return;
    }
    rail(x0, y0, x1 - x0);
    for(const x of [x0, x1]) {
        p(x - 1, y0 - 9, 3, y1 - y0, OUTLINE); p(x, y0 - 9, 1, y1 - y0, LIGHT);
        for(let y = y0; y < y1; y += 16) { post(x, y); }
    }
    for(let x = x0; x <= x1; x += 22) { post(Math.min(x, x1), y0); }
    post(x1, y0);
    // Lampen an den Ecken
    for(const [x, y] of [[x0, y0], [x1, y0]] as const) {
        p(x - 3, y - 22, 6, 10, OUTLINE); p(x - 2, y - 21, 4, 8, '#ffb43a'); p(x - 1, y - 20, 2, 5, '#fff2a8');
    }
}

// Treppe nach unten in der Ecke der Taverne
export function stairsDown(p: Paint, x: number, y: number) {
    // Treppenloch: oben das Dunkel, nach unten werden die Stufen heller; betreten wird es von unten
    p(x, y - 8, 16, 24, OUTLINE);
    p(x + 2, y - 6, 12, 6, '#0e0a08');
    ['#2b211a', '#443428', '#5f4936', '#7c6046', '#9a7a58', '#c29a6c'].forEach((color, i) => {
        p(x + 2, y + i * 3 - 2, 12, 3, color); p(x + 2, y + i * 3, 12, 1, OUTLINE);
    });
    // Wangen und Gelaender hinten
    p(x, y - 8, 2, 24, WOOD); p(x + 14, y - 8, 2, 24, WOOD); p(x, y - 9, 16, 2, LIGHT);
    // Gelaender links daneben: dort geht es nicht hinein
    p(x - 3, y - 6, 2, 22, OUTLINE); p(x - 4, y - 8, 4, 3, LIGHT); p(x - 4, y + 11, 4, 3, LIGHT); p(x - 3, y - 5, 2, 16, WOOD);
}

// Treppe nach oben
export function stairsUp(p: Paint, x: number, y: number) {
    for(let i = 0; i < 6; i += 1) {
        const px = x + i * 2, py = y + 12 - i * 4;
        p(px, py, 16 - i * 2, 5, OUTLINE); p(px + 1, py + 1, 14 - i * 2, 2, i % 2 ? '#a88a66' : '#bd9c74'); p(px + 1, py + 3, 14 - i * 2, 1, DARK);
    }
    p(x + 14, y - 14, 2, 28, WOOD); p(x + 2, y - 2, 2, 10, WOOD);
}

// Wettstand neben der Buchmacherin
export function booth(p: Paint, x: number, y: number) {
    p(x - 13, y + 6, 12, 10, OUTLINE); p(x - 12, y + 7, 10, 8, WOOD); p(x - 12, y + 7, 10, 2, LIGHT);
    p(x - 10, y + 3, 6, 4, '#e0b84a'); p(x - 9, y + 2, 4, 1, '#fff2a8');
}

export function exclamation(p: Paint, x: number, y: number) {
    p(x + 5, y, 6, 11, OUTLINE); p(x + 6, y + 1, 4, 9, '#ffd23f'); p(x + 5, y + 12, 6, 6, OUTLINE); p(x + 6, y + 13, 4, 4, '#ffd23f');
}
