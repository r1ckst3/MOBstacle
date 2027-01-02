// Vertrag zwischen Grundlage (core.ts) und den einzelnen Effekten, siehe docs/GRAFIK.md.
// Alle Orte sind Weltpixel (16 je Kachel, y nach unten), alle Farben linear 0..1 (HDR darf ueber 1 gehen).
//
// Festgelegt durch die Grundlage:
//  - Zeile 0 JEDER Textur und JEDES Ziels ist der obere Bildrand; clip-space y = -1 ist also oben. Erst die letzte
//    Ausgabe auf das sichtbare Canvas dreht das Bild. Ort in der Welt -> clip: (p - camera.xy) / camera.zw * 2 - 1.
//  - Bildtexturen haben vormultipliziertes Alpha und die Farbwerte des Canvas (nicht linearisiert), NEAREST.
//    `Toolkit.image` laedt unveraendert (kein vormultipliziertes Alpha), NEAREST. Ziele: LINEAR, CLAMP.
//  - Vor jedem `draw` ist `output` gebunden, der Viewport passt, Mischen und Tests sind aus; danach raeumt die
//    Grundlage Mischen, Tests, VAO, Sampler und Textureinheit wieder auf.
//  - `glow` ist zu Beginn jedes Bildes schwarz und halb so gross wie das Bild.
//  - Namen, Zahlen, Lebensbalken und Mauszeiger liegen auf einem eigenen Canvas darueber, nicht in `entities`.
//  - Gluehwuermchen meldet die Grundlage nicht als Quelle: `particles` setzt sie selbst ueber die Pflanzenmaske.

export type Quality = 0 | 1 | 2 | 3;

/** Lichtquelle, je Bild neu aus dem Spiel abgelesen (scene.ts). */
export interface Light {
    x: number;
    y: number;
    radius: number;
    color: readonly [number, number, number];
    intensity: number;
    kind: 'torch' | 'sword' | 'fire' | 'spell' | 'window' | 'cave' | 'lava' | 'comet' | 'lightning';
    /** Ruhige Lichter (Fenster) flackern nicht. */
    flicker: boolean;
    /** Lichter von Fenstern und Hoehlen strahlen in diese Richtung (God Rays); sonst null. */
    direction: readonly [number, number] | null;
}

/** Quelle fuer Partikel; `id` bleibt ueber die Bilder gleich, solange es die Quelle gibt. */
export interface Emitter {
    id: string;
    kind: 'fire' | 'fireball' | 'ice' | 'lightning' | 'comet' | 'heal' | 'lava' | 'splash' | 'explosion' | 'fireflies';
    x: number;
    y: number;
    /** Bewegung in Weltpixeln je Sekunde. */
    vx: number;
    vy: number;
    strength: number;
}

/** Sichtbare Figur mit dem Rechteck ihres Bildes in Weltpixeln. */
export interface Figure {
    id: number;
    x: number;
    y: number;
    width: number;
    height: number;
    kind: 'player' | 'npc' | 'mob' | 'boss';
    /** Fusslinie (Welt-y): daran spiegelt sich die Figur im Wasser. */
    foot: number;
    /** 1 im Moment des Treffers, klingt in etwa 0.15 s auf 0 ab. */
    hit: number;
    /** 0 lebt, steigt nach dem Tod in etwa 0.7 s auf 1; die Grundlage haelt das letzte Bild so lange bereit. */
    dissolve: number;
    /** Beschworenes Hologramm: zerfaellt blau. */
    holo?: boolean;
}

/** Schockwelle; `age` laeuft von 0 bis 1. */
export interface Shock {
    x: number;
    y: number;
    age: number;
    radius: number;
    strength: number;
    color: readonly [number, number, number];
}

/** Sichtbarer Kartenausschnitt als Kachelraster; Texturen haben ein Texel je Kachel, NEAREST. */
export interface TileMasks {
    /** Ursprung in Kacheln, nicht in Weltpixeln. */
    originX: number;
    originY: number;
    width: number;
    height: number;
    /** R Wasser, G Lava, B Pflanze (bewegt sich im Wind), A undurchsichtig fuer Licht (Wand, Haus, Fels, Stamm). Ufer: R bzw. G 0.5. */
    texture: WebGLTexture;
}

export interface Frame {
    /** Sekunden seit Start und seit dem letzten Bild (hoechstens 0.1). */
    time: number;
    dt: number;
    quality: Quality;
    reducedMotion: boolean;
    /** true: ein frueherer Effekt (light) hat die Nacht schon abgedunkelt, siehe registry.ts. */
    nightDone?: boolean;
    /** Linke obere Ecke und Groesse des Bildes in Weltpixeln. */
    camera: {x: number; y: number; width: number; height: number};
    /** Geraetepixel je Weltpixel. */
    scale: number;
    /** 0 Tag bis 1 tiefe Nacht. */
    night: number;
    indoors: boolean;
    /** In einer dunklen Hoehle: `night` ist dann 1, und der Schleier ist viel dichter. */
    cave?: boolean;
    /** Im Boss-Saal: statt des Hoehlenschleiers nur ein duenner. */
    hall?: boolean;
    /** Boss oder Endgegner in der Naehe, 0..1 weich eingeblendet. */
    boss: number;
    weather: {rain: number; storm: number; fog: number; /** Wind in Weltpixeln je Sekunde. */ wind: number; /** 0..1, klingt nach einem Blitz ab. */ flash: number};
    lights: readonly Light[];
    emitters: readonly Emitter[];
    figures: readonly Figure[];
    shocks: readonly Shock[];
    /** Sonne: Richtung, in die das Licht faellt, und Staerke 0..1 (nachts, bei Regen und drinnen 0). */
    sun: {direction: readonly [number, number]; strength: number; color: readonly [number, number, number]};
    masks: TileMasks;
    /** Bilder des Spiels in Bildgroesse: Boden, Figuren samt animierten Kacheln, hohe Kacheln (Kronen, Daecher). */
    background: WebGLTexture;
    entities: WebGLTexture;
    foreground: WebGLTexture;
}

/** Zeichenziel; Farbe ist RGBA16F, wenn moeglich, sonst RGBA8. */
export interface Target {
    framebuffer: WebGLFramebuffer;
    texture: WebGLTexture;
    width: number;
    height: number;
}

export interface Toolkit {
    gl: WebGL2RenderingContext;
    /** Uebersetzt ein Programm; wirft mit Quelltextzeile, die Grundlage schaltet dann nur diesen Effekt ab. */
    program(vertex: string, fragment: string): WebGLProgram;
    /** Vertexshader fuer ein bildfuellendes Dreieck; liefert `in vec2 uv` (0,0 oben links). */
    fullscreen: string;
    drawFullscreen(): void;
    /** Ziel in Bruchteilen der Bildgroesse (1, 0.5, 0.25 ...); wird bei Groessenaenderung neu angelegt. */
    target(name: string, fraction: number): Target;
    image(path: string): Promise<WebGLTexture>;
}

/**
 * Reihenfolge je Bild:
 *  warp  verschiebt Bildpunkte vor dem Zusammensetzen (Wind, Wasser, Lava): schreibt nach `output`.
 *  light multipliziert bzw. addiert Licht (Normal-Mapping, Schatten, Rim, Radiance Cascades).
 *  add   legt leuchtende Dinge darueber (Partikel, God Rays).
 *  post  ganzes Bild (Bloom, Tiefenunschaerfe, Color Grading).
 */
export type Stage = 'warp' | 'light' | 'add' | 'post';

export interface Effect {
    /** Kurzname, zugleich Schluessel in den Einstellungen. */
    id: string;
    /** Deutscher Name fuer die Auswahl. */
    label: string;
    stage: Stage;
    minQuality: Quality;
    init(kit: Toolkit): void | Promise<void>;
    /**
     * Liest `input`, schreibt das ganze Bild nach `output`. `glow` sammelt Leuchtendes fuer den Bloom (additiv).
     * false = nichts zu tun, die Grundlage reicht `input` ohne Kopie weiter.
     */
    draw(frame: Frame, input: Target, output: Target, glow: Target): boolean;
    dispose(): void;
}
