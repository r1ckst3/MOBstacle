// Globale Namen aus den klassischen Skripten, die index.html vor den Modulen laedt.


// shared/js/gametypes.js
declare const Types: typeof import('../../shared/js/gametypes');

// js/detect.ts
interface DetectApi {
    userAgentContains(string: string): boolean;
    isTablet(screenWidth: number): boolean;
    isWindows(): boolean;
    hasLocalStorage: boolean;
}
declare const Detect: DetectApi;
declare function isInt(n: number): boolean;

interface Window {
    /** Cache-Stand, siehe boot-config.ts. */
    MOBSTACLE_CLIENT_BUILD?: string;
    MobstacleSunnysideLayout?: {
        active(map: object): boolean;
        solidCells(map: object): {x: number; y: number}[];
        furnitureAt(x: number, y: number): {x: number; y: number; kind: string; solid: boolean} | null;
    };
    MobstacleSunnysideArt?: {
        decorate(renderer: {scale?: number; game?: {map?: object | null}} | null | undefined,
            ctx: CanvasRenderingContext2D | null | undefined, tileIndex: number, gridWidth: number): boolean;
    };
    fitGameViewport?: () => void;
    StoryProtocol: typeof import('../../shared/js/storyprotocol');
    BQDayCycle: typeof import('../../shared/js/daycycle');
    BQAuthReady?: Promise<unknown>;
    BQAuthState?: {session?: {loggedIn?: boolean; character?: {id: number | string}} | null};
    BQAuth?: {openLogin(): void; getCharacterName(): string | null; isLoggedIn(): boolean};
    MobstacleWeather?: 'rain' | 'storm';
    /** Zum Ansehen: Gegend erzwingen, solange das Schneegebiet noch fehlt. */
    MobstacleZone?: 'lava' | 'snow';
    MobstacleNight?: number;
    /** Nebel zum Testen erzwingen, 0..1. */
    MobstacleFog?: number;
    // Testschalter: Sonnenstand 0..1 festhalten.
    MobstacleSun?: number;
    MobstaclePublishedSprites?: Record<string, import('./sprites.js').SpriteData>;
    webkitAudioContext?: typeof AudioContext;
}

interface Navigator {
    standalone?: boolean;
    audioSession?: {type: string};
}
