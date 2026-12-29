import nextFrame from './frames.js';
// Nebel: eigenes Canvas ueber dem Spielbild, jedes Bild ganz neu (nichts stapelt sich auf Handys).
// Wann es neblig ist, sagt die Uhr (shared/js/daycycle.cts), damit Server und alle Spieler dasselbe sehen.

// Weltpixel um die Spielfigur: bis CLEAR klar, ab EDGE dicht; Namen verschwinden ab HIDE.
const CLEAR = 52, EDGE = 100, HIDE = 80;

function mix(day: number, night: number, dark: number) { return Math.round(day + (night - day) * dark); }

// Liegt der Weltpunkt im dichten Nachtnebel ausserhalb des Fackelscheins?
function hides(game: FogGame, x: number, y: number) {
    const player = game.player;
    return Boolean(player) && (game.fogNow || 0) * (game.nightDark || 0) > 0.5 && Math.hypot(x - player!.x - 8, y - player!.y - 8) > HIDE;
}

// Namen, Lebensbalken und Zahlen fragt der Renderer ab; Sprechblasen sind eigenes HTML.
function hideBubbles(game: FogGame) {
    game.bubbleManager?.forEachBubble(function(bubble) {
        const speaker = game.entities?.[bubble.id];
        bubble.element.style.visibility = speaker && hides(game, speaker.x + 8, speaker.y + 8) ? 'hidden' : '';
    });
}

function paint(game: FogGame, canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
    const renderer = game.renderer!, camera = renderer.camera, scale = renderer.scale, player = game.player!,
        source = renderer.canvas || document.getElementById('entities') as HTMLCanvasElement,
        width = Math.ceil(source.width / scale), height = Math.ceil(source.height / scale),
        f = game.fogNow || 0, dark = game.nightDark || 0;

    if(canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    context.globalCompositeOperation = 'source-over';
    context.clearRect(0, 0, width, height);
    if(!f) { return; }

    // tags leichter Dunst, nachts fast undurchsichtig
    const alpha = f * (0.32 + 0.65 * dark), tone = mix(196, 24, dark) + ',' + mix(204, 30, dark) + ',' + mix(212, 44, dark),
        x = player.x + 8 - camera.x, y = player.y + 8 - camera.y,
        veil = context.createRadialGradient(x, y, CLEAR, x, y, EDGE);
    veil.addColorStop(0, 'rgba(' + tone + ',' + alpha * 0.4 * (1 - dark) + ')');
    veil.addColorStop(1, 'rgba(' + tone + ',' + alpha + ')');
    context.fillStyle = veil;
    context.fillRect(0, 0, width, height);

    // andere Lichter schimmern schwach durch, ohne etwas preiszugeben
    if(dark > 0) {
        for(const light of game.lights || []) {
            const lx = light.x - camera.x, ly = light.y - camera.y, radius = light.radius * 0.6;
            if(Math.hypot(lx - x, ly - y) < CLEAR) { continue; }
            const glow = context.createRadialGradient(lx, ly, 0, lx, ly, radius);
            glow.addColorStop(0, 'rgba(255,176,96,' + 0.2 * f * dark + ')');
            glow.addColorStop(1, 'rgba(255,176,96,0)');
            context.fillStyle = glow;
            context.fillRect(lx - radius, ly - radius, radius * 2, radius * 2);
        }
    }

    // Ohne HD-2D-Ebene liegt der Mauszeiger unter dem Nebel: obenauf noch einmal zeichnen.
    const cursor = game.currentCursor, mouse = game.mouse;
    if(cursor && cursor.isLoaded && mouse && !renderer.mobile && !renderer.tablet && !document.getElementById('bq-labels')) {
        const size = 14;
        context.drawImage(cursor.image!, 0, 0, size, size, mouse.x / scale, mouse.y / scale, 14, 14);
    }
}

function start(game: FogGame) {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d')!;
    let shown = false;
    canvas.id = 'bq-fog';
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
    canvas.setAttribute('aria-hidden', 'true');
    game.fogHides = function(x, y) { return hides(game, x, y); };

    function frame() {
        nextFrame(frame);
        if(!game.started || !game.renderer || !game.player) { canvas.remove(); return; }
        // Haeuser und Hoehlen liegen rechts bzw. unterhalb der Oberwelt: dort kein Nebel.
        const outside = game.player.gridX < 112 && game.player.gridY < (game.map && game.map.outdoor || 314);
        game.fogNow = !outside ? 0 : window.MobstacleFog !== undefined ? window.MobstacleFog : window.BQDayCycle.fog(Date.now());
        if(!game.fogNow && !shown) { return; }
        shown = (game.fogNow || 0) > 0;
        // ueber den hohen Kacheln und der HD-2D-Ebene, unter deren scharfer Schrift
        const labels = document.getElementById('bq-labels'), foreground = document.getElementById('foreground');
        if(labels) {
            if(canvas.nextSibling !== labels) { labels.before(canvas); }
        } else if(foreground && foreground.nextSibling !== canvas) { foreground.after(canvas); }
        paint(game, canvas, context);
        hideBubbles(game);
    }
    nextFrame(frame);
}

interface Placed {
    x: number;
    y: number;
}
interface FogGame {
    started: boolean;
    nightDark?: number;
    fogNow?: number;
    fogHides?: (x: number, y: number) => boolean;
    lights?: {x: number; y: number; radius: number}[];
    player?: Placed & {gridX: number; gridY: number} | null;
    entities?: Record<string, Placed | undefined> | null;
    bubbleManager?: {forEachBubble(callback: (bubble: {id: number | string; element: HTMLElement}) => void): void} | null;
    currentCursor?: {isLoaded?: boolean; image?: CanvasImageSource} | null;
    mouse?: Placed | null;
    map?: {outdoor?: number} | null;
    renderer?: {camera: Placed; scale: number; canvas?: HTMLCanvasElement; mobile?: boolean; tablet?: boolean} | null;
}

export default {start: start, hides: hides};
