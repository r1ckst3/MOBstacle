import {isDark} from './gfx/tiles.js';
import {tr} from './i18n/i18n.js';
import Class from './lib/class.js';
import Decor from './decor.js';
import Camera from './camera.js';
import Item from './item.js';
import Character from './character.js';
import Player from './player.js';
import Timer from './timer.js';
import * as KingFx from './kingfx.js';
import * as HexFx from './hexfx.js';
import {closeEyes} from './sleepfx.js';
import type {Entity} from './entity.js';
import type {Character as CharacterType} from './character.js';
import type {Sprite, SpriteVariant} from './sprite.js';
import type Animation from './animation.js';
import type AnimatedTile from './tile.js';
import type {Flame} from './flame.js';
import type {Fireball} from './fireball.js';
import type InfoManager from './infomanager.js';
import type {GameMap} from './map.js';
import type {Coast, MapHome} from '../../shared/js/mapdata.js';

export type Ctx = CanvasRenderingContext2D & {
    mozImageSmoothingEnabled?: boolean;
    webkitImageSmoothingEnabled?: boolean;
    msImageSmoothingEnabled?: boolean;
};
export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
}
type Point = {x: number; y: number};
type Span = {from: number; until: number};
// Zusatzfelder, die der Renderer selbst an die Sprites haengt.
export type DrawnSprite = Sprite & {
    tints?: Record<string, TintCanvas>;
    shadowImage?: TintCanvas;
    roomAbove?: number;
};
type TintCanvas = HTMLCanvasElement & {source?: HTMLImageElement | HTMLCanvasElement};
// Eine Figur mit allem, was Spiel und Server zum Zeichnen an sie haengen.
export type Drawn = Entity & {
    sprite: DrawnSprite;
    frog?: boolean;
    slant?: number;
    label?: boolean;
    proc?: (Span & {kind: number}) | null;
    dance?: {until: number} | null;
    sizeFactor?: number;
    crown?: boolean;
    boss?: boolean;
    healthShare?: number;
    sign?: number;
    fist?: Span | null;
    ice?: Span | null;
    slash?: Span | null;
    spin?: Span | null;
    flame?: Flame | null;
    armorTint?: string | null;
    weaponTint?: string | null;
    isDead?: boolean;
    orientation?: number;
    nameOffsetY?: number;
    hopSpot?: string;
    itemKind?: string;
    // Fuer die Effekte (gfx/scene.ts): Zeitpunkt von Treffer, Heilung und Tod, letztes Bild vor dem Tod.
    hitAt?: number;
    healAt?: number;
    diedAt?: number;
    lastLook?: Look;
    isMoving?(): boolean;
};
type Look = {sprite: DrawnSprite; name: string; currentFrame: {x: number; y: number; index: number}};
// HD-2D-Ebene (gfx/layer.ts), solange sie laeuft.
export interface GfxHook {
    /** Scharfe Ebene ueber den Effekten: Namen, Zahlen, Lebensbalken, Mauszeiger. */
    labels: Ctx;
    /** Sterbende behalten ihr letztes Bild, ein Effekt laesst es zerfallen. */
    holdsDying: boolean;
    /** Ein Effekt zeichnet die Schatten selbst. */
    ownShadows: boolean;
    prepare(): void;
    frame(): void;
}
interface Mark {
    x: number;
    y: number;
    impact: number;
    flames: {x: number; y: number; flame: Flame}[];
}
export interface Blast {x: number; y: number; ice: boolean; at: number; ms: number}
export interface WitchPotion {x: number; y: number; tx: number; ty: number; ms: number; at: number}
type CoastCache = {canvas: HTMLCanvasElement; top: number; coast: Coast; tileset: HTMLImageElement; key?: string};
// Die Teile der Karte, die der Renderer liest.
type DrawnMap = Pick<GameMap, 'width' | 'height' | 'tilesize' | 'isLoaded' | 'data' | 'grid' | 'doors' | 'dayNight' | 'coast'
    | 'dock' | 'homes' | 'clinic' | 'furniture' | 'saloon' | 'arena' | 'witch' | 'dragon' | 'sheepPen' | 'isHighTile' | 'isAnimatedTile'>;
// Was der Renderer vom Spiel braucht (game.ts).
export interface RendererGame {
    forEachEntity(callback: (entity: Drawn) => void): void;
    renderer: unknown;
    map: DrawnMap;
    camera: {isVisiblePosition(x: number, y: number): boolean; setPosition(x: number, y: number): void};
    started: boolean;
    currentTime: number;
    player?: (CharacterType & {getArmorSprite(): Sprite; getWeaponName(): string | null}) | null;
    playerId?: number;
    mouse: Point;
    cursors: Record<string, Sprite | undefined>;
    currentCursor: Sprite | null;
    sprites: Record<string, DrawnSprite | undefined>;
    shadows: Record<string, Sprite | undefined>;
    targetAnimation?: Animation;
    sparksAnimation?: Animation;
    selectedX: number;
    selectedY: number;
    selectedCellVisible: boolean;
    targetCellVisible: boolean;
    targetColor: string;
    debugPathing: boolean;
    entityGrid: Record<string, Entity>[][] | null;
    pathingGrid: number[][] | null;
    audioManager: {playSound(name: string): void} | null;
    infoManager: InfoManager;
    fireballs: Fireball[];
    marks: Mark[];
    hexes?: HexFx.Hex[];
    blasts?: Blast[];
    witchPotions?: WitchPotion[];
    questSpots?: (Point & {icon: number})[];
    lights?: (Point & {radius: number})[];
    nightDark?: number;
    caveDark?: boolean;
    litArea?: boolean;
    updater?: {updateCameraView?(x: number, y: number): boolean} | null;
    /** Nebel: an dieser Weltstelle nichts beschriften (fog.ts). */
    fogHides?: (x: number, y: number) => boolean;
    getMouseGridPosition(): Point;
    getEntityAt(x: number, y: number): Entity | null | undefined;
    forEachVisibleEntityByDepth(callback: (entity: Drawn) => void): void;
    forEachAnimatedTile(callback: (tile: AnimatedTile) => void): void;
    forEachVisibleTile(callback: (id: number, index: number) => void, extra?: number): void;
    forEachVisibleTileIndex(callback: (index: number) => void, extra?: number): void;
}
type ShadowStamp = {stamp: number; col: number; row: number};
type ShadowFoot = {x: number; y: number};
type ShadowObject = {image: HTMLCanvasElement; x: number; y: number; w: number; h: number; foot: ShadowFoot};
type NightShadow = {ux: number; uy: number; power: number; length: number};
type Sun = {lean: number; length: number; alpha: number};

export interface Renderer {
    game: RendererGame;
    context: Ctx;
    background: Ctx;
    foreground: Ctx;
    canvas: HTMLCanvasElement;
    backcanvas: HTMLCanvasElement;
    forecanvas: HTMLCanvasElement;
    tilesize: number;
    canFilter: boolean;
    scale: number;
    lastTime: Date;
    frameCount: number;
    maxFPS: number;
    realFPS: number;
    FPS: number;
    isDebugInfoVisible: boolean;
    animatedTileCount: number;
    highTileCount: number;
    mobile: boolean;
    tablet: boolean;
    camera: Camera;
    tileset?: HTMLImageElement;
    terrainChunks: Record<string, HTMLCanvasElement>;
    terrainChunkOrder: string[];
    terrainCacheMap: DrawnMap | null;
    terrainCacheData: DrawnMap['data'] | null;
    terrainCacheTileset: HTMLImageElement | null | undefined;
    terrainCacheScale: number | null;
    gfx: GfxHook | null;
    staticVersion: number;
    dayFilter?: string;
    filterReadAt: number;
    coastCache?: CoastCache;
    coastCanvas?: HTMLCanvasElement;
    coastStrip?: HTMLCanvasElement;
    dockImages?: Record<string, HTMLImageElement>;
    bedHomes?: MapHome[];
    bedCells: Record<string, boolean>;
    clinicDoor?: {doors: DrawnMap['doors']; x?: number; y?: number};
    fence?: HTMLImageElement;
    furniture?: HTMLImageElement;
    witchHouse?: HTMLImageElement;
    dragon?: HTMLImageElement;
    stampIndex?: Record<number, ShadowStamp>;
    objectKey?: string;
    objectData?: DrawnMap['data'];
    objectList: ShadowObject[];
    shapeTileset?: HTMLImageElement;
    shapeSize?: number;
    shapes: Record<string, HTMLCanvasElement>;
    shapeFeet: Record<string, ShadowFoot>;
    shadeLayer?: HTMLCanvasElement;

    getWidth(): number;
    getHeight(): number;
    setTileset(tileset: HTMLImageElement | undefined): void;
    invalidateTerrainCache(): void;
    getScaleFactor(): number;
    getCameraGrid(): {width: number; height: number};
    disableContextSmoothing(ctx: Ctx | null | undefined): void;
    disableSmoothing(): void;
    rescale(factor?: number): void;
    createCamera(): void;
    initFPS(): void;
    initFont(): void;
    setFontSize(size: number): void;
    drawText(text: string | number, x: number, y: number, centered?: boolean, color?: string, strokeColor?: string): void;
    drawCellRect(x: number, y: number, color: string): void;
    drawCellHighlight(x: number, y: number, color: string): void;
    drawTargetCell(): void;
    drawAttackTargetCell(): void;
    drawOccupiedCells(): void;
    drawPathingCells(): void;
    drawSelectedCell(): void;
    clearScaledRect(ctx: Ctx, x: number, y: number, w: number, h: number): void;
    drawCursor(): void;
    drawScaledImage(ctx: Ctx, image: CanvasImageSource, x: number, y: number, w: number, h: number, dx: number, dy?: number): void;
    drawTile(ctx: Ctx, tileid: number, tileset: HTMLImageElement, setW: number, gridW: number, cellid: number): void;
    clearTile(ctx: Ctx, gridW: number, cellid: number): void;
    drawCrown(entity: Drawn): void;
    drawCoast(): void;
    shadeWater(): void;
    paintCoast(coast: Coast, left: number, right: number, foam: number, deep: number, src: number): CoastCache;
    drawDock(): void;
    drawEntity(entity: Drawn): void;
    drawEntities(): void;
    veil(entity: Drawn): number;
    drawSlash(entity: Drawn): void;
    drawIce(entity: Drawn): void;
    drawBlasts(): void;
    drawQuestSpots(): void;
    drawMarks(): void;
    drawComets(): void;
    drawFrog(entity: Drawn): void;
    drawClinicSign(target?: Ctx): void;
    drawPen(front: boolean): void;
    drawHomes(covers: boolean): void;
    saloonImage?: HTMLImageElement;
    saloonArt(): HTMLImageElement | null;
    drawSaloonItem?(name: string, col: number, row: number): boolean;
    drawSaloonFront?(): void;
    /** arenaui.ts haengt das an: vor (false) und nach (true) den Figuren. */
    drawArena?(above: boolean): void;
    drawClock(col: number, row: number): void;
    drawReflections(col: number, row: number): void;
    drawWitch(): void;
    drawWebs(): void;
    caveFloor(): Set<number>;
    drawDragon(): void;
    drawProc(entity: Drawn): void;
    drawSign(entity: Drawn): void;
    drawFist(entity: Drawn): void;
    drawFireballs(): void;
    transformGiant(entity: Drawn, s: number): void;
    holdLook(entity: Drawn): boolean;
    drawPlayerNames(): void;
    drawEntityName(entity: Drawn): void;
    drawTerrainUncached(): void;
    drawOpenDoors(ctx: Ctx, m: DrawnMap): void;
    createTerrainChunk(m: DrawnMap, chunkX: number, chunkY: number, tilesetwidth: number): HTMLCanvasElement | null;
    getTerrainChunk(m: DrawnMap, chunkX: number, chunkY: number, tilesetwidth: number): HTMLCanvasElement | null;
    drawTerrain(): void;
    drawAnimatedTiles(): void;
    nightShadows(x: number, y: number): NightShadow[];
    figureShadow(x: number, y: number): {alpha: number; a: number; b: number; c: number; d: number} | null;
    drawTorch(entity: Drawn): void;
    tinted(sprite: DrawnSprite, color: string | null | undefined): HTMLImageElement | HTMLCanvasElement;
    sun(): Sun;
    headRoom(sprite: DrawnSprite): number;
    drawCastShadow(entity: Drawn, sprite: DrawnSprite, x: number, y: number, w: number, h: number,
        dx: number, dy: number, ox: number, oy: number, dw: number, dh: number): void;
    shadowStamps(): Record<number, ShadowStamp>;
    shadowObjects(): ShadowObject[];
    drawShades(): void;
    drawHighTiles(ctx: Ctx): void;
    drawWitchHouse?(roof: boolean): void;
    drawBackground(ctx: Ctx, color: string): void;
    drawFPS(): void;
    drawDebugInfo(): void;
    drawCombatInfo(): void;
    setCameraView(ctx: Ctx): void;
    clearScreen(ctx: Ctx): void;
    getPlayerImage(): string;
    renderStaticCanvases(): void;
    syncCameraToPlayer(): boolean;
    setGfx(gfx: GfxHook | null): void;
    paintFrame(): void;
    renderFrame(): void;
    recoverContexts(): void;
}

    // Eigene Pixelbilder der Sammelstuecke (Nummern wie in server/daily/pool.js).
    var QUEST_COLORS = {k: '#2b1d14', w: '#fff6e0', r: '#d8392b', o: '#f08a24', y: '#ffd23a', d: '#b07a12', g: '#4fa83a',
            G: '#2f6b2a', b: '#8a5a2e', B: '#c08a52', p: '#f49ac1', c: '#7fe3f0', C: '#3a9fd0', s: '#8d8d99', S: '#5d5d6b'},
        QUEST_ART = {
            1: ['...kkkk...', '.kkrrrrkk.', '.krwrrrwk.', 'krrrrwrrrk', 'krwrrrrrrk', '.kkkkkkkk.', '...kwwk...', '..kwwwwk..', '..kkkkkk..'],
            2: ['.SSsss..SSs...', 'SssyyysSssssS.', 'SsyywyyssyySSS', 'sSyyyyydsywysS', 'SssdyyyyyyydsS', 'sSSsydddyyddSs', '.SssssSsddsSs.',
                '..SSsSSSSsSS..'],
            3: ['.....kk.....', '..kk.kgk.kk.', '.kggkkgkkggk.', '.kgGgkGkgGgk', '..kggGGGggk.', '...kkgGgkk..', '.....kGk....', '.....kGk....'],
            4: ['..kk....', '.kppk.kk', 'kpyypkyk', '.kppkkGk', '..kGk.gk', '.kgGkkGk', '..kkGgk.', '....kk..'],
            5: ['....kk....', '..kkppkk..', '.kpwpwpwk.', 'kpwpwpwpwk', 'kwpwpwpwpk', '.kpwpwpwk.', '..kkppkk..', '...kkkk...'],
            6: ['....kkkk....', '..kkCCCCkk.k', '.kCcccccCkkk', 'kCkcccccccCk', '.kccwwwccCkk', '..kkccccck.k', '....kkkk....'],
            7: ['..kkkkkkkk..', '.kBbbbbbbbk.', '.kkkkkkkkkk.', 'kBbbbkkBbbbk', 'kkkkrrkkkkkk', '.kBbbbbbbbk.', '..kkkkkkkk..'],
            8: ['...kkk...', '..kwwwk..', '.kwwwwwk.', '.kwwwwwk.', 'kwwwwwwBk', 'kwwwwwBBk', '.kwwBBBk.', '..kkkkk..'],
            9: ['...kck...', '..kcCck..', '..kkckk..', '.kyykyyk.', 'kyk...kyk', 'kyk...kyk', '.kdk.kdk.', '..kdddk..', '...kkk...'],
            10: ['.....k....', '....kck...', '.k..kcCk..', 'kck.kwcCk.', 'kcCkkcccCk', '.kcCkcccCk', '..kcccCCk.', '..kkkkkkk.'],
            11: ['.....kbk.....', '.....kbk.....', '....kcCCk....', '...kcwwcCk...', '...kcwwcCk...', '...kcwwcCk...', '...kCCCCCk...',
                '....kkkkk....']
        };

    var Renderer = Class.extend<Renderer, [game: RendererGame, canvas: HTMLCanvasElement,
        background: HTMLCanvasElement, foreground: HTMLCanvasElement]>({
        init: function(this: Renderer, game, canvas, background, foreground) {
            this.game = game;
            this.gfx = null;
            this.staticVersion = 0;
            this.context = ((canvas && canvas.getContext) ? canvas.getContext("2d") : null)!;
            this.background = ((background && background.getContext) ? background.getContext("2d") : null)!;
            this.foreground = ((foreground && foreground.getContext) ? foreground.getContext("2d") : null)!;

            this.canvas = canvas;
            this.backcanvas = background;
            this.forecanvas = foreground;

            this.initFPS();
            this.tilesize = 16;

            // Safari kennt ctx.filter nicht; vor der ersten Zuweisung pruefen.
            this.canFilter = 'filter' in this.context;

            this.rescale(this.getScaleFactor());

            this.lastTime = new Date();
            this.frameCount = 0;
            this.maxFPS = this.FPS;
            this.realFPS = 0;
            this.isDebugInfoVisible = false;

            this.animatedTileCount = 0;
            this.highTileCount = 0;

        },

        getWidth: function() {
            return this.canvas.width;
        },

        getHeight: function() {
            return this.canvas.height;
        },

        setTileset: function(tileset) {
            if(this.tileset !== tileset) {
                this.tileset = tileset;
                this.invalidateTerrainCache();
            }
        },

        invalidateTerrainCache: function() {
            this.terrainChunks = Object.create(null);
            this.terrainChunkOrder = [];
            this.terrainCacheMap = null;
            this.terrainCacheData = null;
            this.terrainCacheTileset = null;
            this.terrainCacheScale = null;
        },

        getScaleFactor: function() {
            var w = window.innerWidth,
                h = window.innerHeight,
                scale;

            this.mobile = false;
            this.tablet = Detect.isTablet(w);

            if(w <= 1000) {
                scale = 2;
                this.mobile = true;
            }
            else if(w <= 1500 || h <= 870) {
                scale = 2;
            }
            else {
                scale = 3;
            }

            return scale;
        },

        getCameraGrid: function() {
            var width = Math.max(1, window.innerWidth || 960),
                height = Math.max(1, (window.visualViewport ? window.visualViewport.height : window.innerHeight) || 540),
                aspect = width / Math.max(1, height - 52),
                gridW = 30,
                gridH = Math.round(gridW / aspect);
            if(gridH > 22) {
                gridH = 22;
                gridW = Math.round(gridH * aspect);
            }
            return {width: Math.max(14, Math.min(30, gridW)),
                    height: Math.max(10, Math.min(22, gridH))};
        },

        disableContextSmoothing: function(ctx) {
            if(!ctx) { return; }
            ctx.imageSmoothingEnabled = false;
            ctx.mozImageSmoothingEnabled = false;
            ctx.webkitImageSmoothingEnabled = false;
            ctx.msImageSmoothingEnabled = false;
        },

        disableSmoothing: function() {
            var self = this;
            [this.context, this.background, this.foreground].forEach(function(ctx) {
                self.disableContextSmoothing(ctx);
            });
        },

        rescale: function(factor) {
            this.scale = this.getScaleFactor();
            this.invalidateTerrainCache();

            this.createCamera();

            this.disableSmoothing();

            this.initFont();
            this.initFPS();

        },

        createCamera: function() {
            this.camera = new Camera(this);
            this.camera.rescale();

            this.canvas.width = this.camera.gridW * this.tilesize * this.scale;
            this.canvas.height = this.camera.gridH * this.tilesize * this.scale;

            this.backcanvas.width = this.canvas.width;
            this.backcanvas.height = this.canvas.height;

            this.forecanvas.width = this.canvas.width;
            this.forecanvas.height = this.canvas.height;

            if(typeof document !== 'undefined' && document.getElementById) {
                var frame = document.getElementById('container'),
                    stage = document.getElementById('canvas'),
                    border = document.getElementById('canvasborder');
                if(frame && stage) {
                    frame.style.width = (this.canvas.width + this.scale * 10) + 'px';
                    stage.style.height = this.canvas.height + 'px';
                    if(border) { border.style.padding = (this.scale * 5) + 'px'; }
                    if(frame.style.setProperty) {
                        frame.style.setProperty('--bq-playercount-display', this.canvas.width < 700 ? 'none' : 'block');
                    }
                    var bubbles = document.getElementById('bubbles');
                    if(bubbles) {
                        bubbles.style.width = this.canvas.width + 'px';
                        bubbles.style.height = this.canvas.height + 'px';
                        bubbles.style.top = -this.canvas.height + 'px';
                        bubbles.style.marginBottom = -this.canvas.height + 'px';
                    }
                }
            }
            if(typeof window !== 'undefined' && window.fitGameViewport) { window.fitGameViewport(); }

            [this.canvas, this.backcanvas, this.forecanvas].forEach(function(canvas) {
                canvas.style.imageRendering = 'pixelated';
            });
        },

        initFPS: function() {
            this.FPS = this.mobile ? 50 : 50;
        },

        initFont: function() {
            var fontsize: number | undefined;

            switch(this.scale) {
                case 1:
                    fontsize = 10; break;
                case 2:
                    fontsize = Detect.isWindows() ? 10 : 13; break;
                case 3:
                    fontsize = 20;
            }
            this.setFontSize(fontsize!);
        },

        setFontSize: function(size) {
            var font = size+"px GraphicPixel";

            this.context.font = font;
            this.background.font = font;
            if(this.gfx) { this.gfx.labels.font = font; }
        },

        drawText: function(text, x, y, centered, color, strokeColor) {
            var ctx = this.gfx ? this.gfx.labels : this.context;

            var strokeSize: number | undefined;

            switch(this.scale) {
                case 1:
                    strokeSize = 3; break;
                case 2:
                    strokeSize = 3; break;
                case 3:
                    strokeSize = 5;
            }

            if(text && x && y) {
                ctx.save();
                if(centered) {
                    ctx.textAlign = "center";
                }
                ctx.strokeStyle = strokeColor || "#373737";
                ctx.lineWidth = strokeSize!;
                ctx.strokeText(text as string, x, y);
                ctx.fillStyle = color || "white";
                ctx.fillText(text as string, x, y);
                // schliesst die Luecken der Pixelschrift, durch die sonst der dunkle Rand scheint
                ctx.strokeStyle = color || "white";
                ctx.lineWidth = 0.4;
                ctx.strokeText(text as string, x, y);
                ctx.restore();
            }
        },

        drawCellRect: function(x, y, color) {
            this.context.save();
            this.context.lineWidth = 2*this.scale;
            this.context.strokeStyle = color;
            this.context.translate(x+2, y+2);
            this.context.strokeRect(0, 0, (this.tilesize * this.scale) - 4, (this.tilesize * this.scale) - 4);
            this.context.restore();
        },

        drawCellHighlight: function(x, y, color) {
            var s = this.scale,
                ts = this.tilesize,
                tx = x * ts * s,
                ty = y * ts * s;

            this.drawCellRect(tx, ty, color);
        },

        drawTargetCell: function() {
            var mouse = this.game.getMouseGridPosition();

            if(this.game.targetCellVisible && !(mouse.x === this.game.selectedX && mouse.y === this.game.selectedY)) {
                this.drawCellHighlight(mouse.x, mouse.y, this.game.targetColor);
            }
        },

        drawAttackTargetCell: function() {
            var mouse = this.game.getMouseGridPosition(),
                entity = this.game.getEntityAt(mouse.x, mouse.y),
                s = this.scale;

            if(entity) {
                this.drawCellRect(entity.x * s, entity.y * s, "rgba(255, 0, 0, 0.5)");
            }
        },

        drawOccupiedCells: function() {
            var positions = this.game.entityGrid;

            if(positions) {
                for(var i=0; i < positions.length; i += 1) {
                    for(var j=0; j < positions[i]!.length; j += 1) {
                        if(positions[i]![j] !== null) {
                            this.drawCellHighlight(i, j, "rgba(50, 50, 255, 0.5)");
                        }
                    }
                }
            }
        },

        drawPathingCells: function() {
            var grid = this.game.pathingGrid;

            if(grid && this.game.debugPathing) {
                for(var y=0; y < grid.length; y += 1) {
                    for(var x=0; x < grid[y]!.length; x += 1) {
                        if(grid[y]![x] === 1 && this.game.camera.isVisiblePosition(x, y)) {
                            this.drawCellHighlight(x, y, "rgba(50, 50, 255, 0.5)");
                        }
                    }
                }
            }
        },

        drawSelectedCell: function() {
            var sprite = this.game.cursors["target"],
                anim = this.game.targetAnimation,
                os = 1,
                ds = this.scale;

            if(this.game.selectedCellVisible) {
                if(this.mobile || this.tablet) {
                    this.drawCellHighlight(this.game.selectedX, this.game.selectedY, "rgb(51, 255, 0)");
                } else {
                    if(sprite && anim) {
                        var	frame = anim.currentFrame,
                            s = this.scale,
                            x = frame.x * os,
                            y = frame.y * os,
                            w = sprite.width * os,
                            h = sprite.height * os,
                            ts = 16,
                            dx = this.game.selectedX * ts * s,
                            dy = this.game.selectedY * ts * s,
                            dw = w * ds,
                            dh = h * ds;

                        this.context.save();
                        this.context.translate(dx, dy);
                        this.context.drawImage(sprite.image, x, y, w, h, 0, 0, dw, dh);
                        this.context.restore();
                    }
                }
            }
        },

        clearScaledRect: function(ctx, x, y, w, h) {
            var s = this.scale;

            ctx.clearRect(x * s, y * s, w * s, h * s);
        },

        drawCursor: function() {
            var mx = this.game.mouse.x,
                my = this.game.mouse.y,
                s = this.scale,
                os = 1,
                context = this.gfx ? this.gfx.labels : this.context;

            context.save();
            if(this.game.currentCursor && this.game.currentCursor.isLoaded) {
                context.drawImage(this.game.currentCursor.image, 0, 0, 14 * os, 14 * os, mx, my, 14*s, 14*s);
            }
            context.restore();
        },

        drawScaledImage: function(ctx, image, x, y, w, h, dx, dy) {
            var s = 1;
            Array.from(arguments as unknown as ArrayLike<unknown>).forEach(function(arg) {
                if(arg === undefined || Number.isNaN(arg) || arg === null || (arg as number) < 0) {
                    console.error("x:"+x+" y:"+y+" w:"+w+" h:"+h+" dx:"+dx+" dy:"+dy, new Error().stack);
                    throw Error("A problem occured when trying to draw on the canvas");
                }
            });

            ctx.drawImage(image,
                          x * s,
                          y * s,
                          w * s,
                          h * s,
                          dx * this.scale,
                          dy! * this.scale,
                          w * this.scale,
                          h * this.scale);
        },

        drawTile: function(ctx, tileid, tileset, setW, gridW, cellid) {
            var s = 1;
            if(tileid !== -1) {
                this.drawScaledImage(ctx,
                                     tileset,
                                     getX(tileid + 1, (setW / s)) * this.tilesize,
                                     Math.floor(tileid / (setW / s)) * this.tilesize,
                                     this.tilesize,
                                     this.tilesize,
                                     getX(cellid + 1, gridW) * this.tilesize,
                                     Math.floor(cellid / gridW) * this.tilesize);
            }
        },

        clearTile: function(ctx, gridW, cellid) {
            var s = this.scale,
                ts = this.tilesize,
                x = getX(cellid + 1, gridW) * ts * s,
                y = Math.floor(cellid / gridW) * ts * s,
                w = ts * s,
                h = w;

            ctx.clearRect(x, y, h, w);
        },

        drawCrown: function(entity) {
            var context = this.context, s = this.scale, x = entity.x + 4,
                // Kroete: direkt auf den Augen, huepft mit
                y = entity.frog ? entity.y + 3 - Math.round(entity.isMoving && entity.isMoving() ? Math.abs(Math.sin(this.game.currentTime / 550 * Math.PI)) * 6 : 0) : entity.y - 8;
            ['o.o.o.o', 'goggogg', 'gggrggg', 'ggggggg'].forEach(function(row, j) {
                for(var i = 0; i < row.length; i += 1) {
                    if(row[i] === '.') { continue; }
                    context.fillStyle = ({o: '#ffe98a', g: '#f2b417', r: '#d6262f'} as Record<string, string>)[row[i]!]!;
                    context.fillRect((x + i) * s, (y + j) * s, s, s);
                }
            });
        },

        // Kueste am Suedstrand: das gerade Ufer des Kachelblatts, je Pixelspalte verschoben (tools/map/beach.js).
        drawCoast: function() {
            var coast = this.game.map && this.game.map.coast, camera = this.camera, context = this.context, tileset = this.tileset;
            if(!coast || !tileset || typeof document === 'undefined' ||
               camera.gridY + camera.gridH + 2 < coast.row - 8 || camera.gridY > coast.row + 6) { return; }
            var src = 1, s = this.scale, frame = Date.now() / 100 | 0,
                left = Math.max(coast.left, camera.gridX - 1), right = Math.min(coast.right, camera.gridX + camera.gridW + 1),
                key = [frame % 19, frame % 15, left, right].join(), cache = this.coastCache;
            if(right < left) { return; }
            if(!cache || cache.key !== key || cache.coast !== coast || cache.tileset !== tileset) {
                cache = this.coastCache = this.paintCoast(coast, left, right, frame % 19, frame % 15, src);
                cache.key = key;
            }
            // Wie die animierten Kacheln: Tag/Nacht-Filter des Bodens mitnehmen.
            context.save();
            if(this.dayFilter && this.dayFilter !== 'none') { context.filter = this.dayFilter; }
            context.drawImage(cache.canvas, 0, 0, cache.canvas.width, cache.canvas.height,
                left * 16 * s, cache.top * s, cache.canvas.width / src * s, cache.canvas.height / src * s);
            context.restore();
        },

        // Ohne ctx.filter: Wasser nachts abdunkeln. Zu diesem Zeitpunkt liegen nur Wasser und
        // animierte Kacheln auf der Ebene, 'source-atop' trifft also nur diese.
        shadeWater: function() {
            var match = /brightness\(([\d.]+)\)/.exec(this.dayFilter || '');
            if(this.canFilter !== false || !match || +match[1]! >= 1) { return; }
            var context = this.context;
            context.save();
            context.globalCompositeOperation = 'source-atop';
            context.fillStyle = 'rgba(0,0,0,' + (1 - (match[1] as unknown as number)) + ')';
            context.fillRect(this.camera.x * this.scale, this.camera.y * this.scale, this.canvas.width, this.canvas.height);
            context.restore();
        },

        paintCoast: function(coast, left, right, foam, deep, src) {
            var tileset = this.tileset!, sheetW = tileset.width / (16 * src), off = coast.off.slice(left * 16, (right + 1) * 16),
                top = Math.floor(((coast.row - 1) * 16 + Math.min.apply(null, off)) / 16) * 16,
                // wiederverwendet (iOS-Canvas-Speicher); das Setzen der Groesse leert die Flaeche
                canvas = this.coastCanvas || (this.coastCanvas = document.createElement('canvas'));
            canvas.width = off.length * src;
            canvas.height = (Math.ceil(((coast.row + 2) * 16 + Math.max.apply(null, off)) / 16) * 16 - top) * src;
            var paint = canvas.getContext('2d')!;
            // Ausschnitt einer Kachel (id wie in den Kartendaten)
            var tile = function(ctx: CanvasRenderingContext2D, id: number, x: number, y: number, sx: number, sy: number, w: number, h: number) {
                ctx.drawImage(tileset, ((id - 1) % sheetW * 16 + sx) * src, (Math.floor((id - 1) / sheetW) * 16 + sy) * src,
                    w * src, h * src, x * src, y * src, w * src, h * src);
            };
            // nasser Sand, Brandung, flaches Wasser: zwei Kacheln breit, drei hoch
            var strip = this.coastStrip || (this.coastStrip = document.createElement('canvas'));
            strip.width = 32 * src;
            strip.height = 48 * src;
            var band = strip.getContext('2d')!;
            [[319, 0, 0], [320, 16, 0], [1781 + foam, 0, 0], [1781 + foam, 16, 0], [1801 + foam, 0, 16], [1801 + foam, 16, 16],
                [1800, 0, 32], [1800, 16, 32], [1921 + deep, 0, 32], [1921 + deep, 16, 32]].forEach(function(t) {
                tile(band, t[0]!, t[1]!, t[2]!, 0, 0, 16, 16);
            });
            for(var column = 0; column < off.length; column += 16) {
                var values = off.slice(column, column + 16),
                    first = Math.floor(((coast.row - 1) * 16 + Math.min.apply(null, values)) / 16) * 16,
                    last = Math.ceil(((coast.row + 2) * 16 + Math.max.apply(null, values)) / 16) * 16;
                for(var p = 0; p < 16; p += 1) {
                    var x = column + p, shore = (coast.row - 1) * 16 + values[p]!, y;
                    // Sand (359) oberhalb, tiefes Wasser (1820) unterhalb des Ufers
                    for(y = first; y < shore; y += 16) { tile(paint, 359, x, y - top, p, 0, 1, Math.min(16, shore - y)); }
                    for(y = shore + 48; y < last; y += 16) { tile(paint, 1820, x, y - top, p, 0, 1, Math.min(16, last - y)); }
                    paint.drawImage(strip, (left * 16 + x) % 32 * src, 0, src, 48 * src, x * src, (shore - top) * src, src, 48 * src);
                }
            }
            return {canvas: canvas, top: top, coast: coast, tileset: tileset};
        },

        // Steg und Segelschiff am Suedstrand, unter den Figuren.
        drawDock: function() {
            var s = this.scale, camera = this.camera, dock = this.game.map && this.game.map.dock, context = this.context, self = this;
            if(typeof Image === 'undefined' || !dock || camera.gridY + camera.gridH + 2 < dock.y || camera.gridX > dock.x + 20 ||
               camera.gridX + camera.gridW + 2 < dock.x) { return; }
            // Kein Schaukeln: an Deck stehen Figuren.
            [['ship', (dock.x + 3) * 16, dock.y * 16, 224, 176] as const, ['pier', dock.x * 16, dock.y * 16, 48, 160] as const].forEach(function(part) {
                var images = self.dockImages || (self.dockImages = {}), image = images[part[0]];
                if(!image) {
                    image = images[part[0]] = new Image();
                    image.src = 'img/common/' + part[0] + '.png?v=2';
                }
                if(image.width) { context.drawImage(image, part[1] * s, part[2] * s, part[3] * s, part[4] * s); }
            });
        },

        drawEntity: function(entity) {
            if(entity.frog && this.drawFrog) { return this.drawFrog(entity); }
            var sprite = entity.sprite,
                shadow = this.game.shadows["small"]!,
                anim: Pick<Animation, 'currentFrame' | 'name'> | null | undefined = entity.currentAnimation,
                os = 1,
                ds = this.scale,
                held: Look | undefined;

            if(this.gfx && entity instanceof Character) {
                if(this.holdLook(entity)) { return; }
                held = entity.isDead && this.gfx.holdsDying ? (entity as Drawn).lastLook : undefined;
                if(held) { sprite = held.sprite; anim = held; }
            }
            // In der Faust des Koenigs: erst ueber allen Figuren zeichnen (kingfx.ts)
            if(entity.caught?.kind === 'held' && !entity.lifted) { return; }
            if(anim && sprite) {
                var	frame = anim.currentFrame,
                    s = this.scale,
                    x = frame.x * os,
                    y = frame.y * os,
                    w = sprite.width * os,
                    h = sprite.height * os,
                    ox = sprite.offsetX * s,
                    oy = sprite.offsetY * s,
                    dx = entity.x * s,
                    dy = entity.y * s,
                    dw = w * ds,
                    dh = h * ds;

                // unsichtbar: weder Wurf- noch Fussschatten
                var unseen = this.veil ? this.veil(entity) : 0;
                if(this.drawCastShadow && !unseen && !held && !entity.hologram && !(this.gfx && this.gfx.ownShadows)) { this.drawCastShadow(entity, sprite, x, y, w, h, dx, dy, ox, oy, dw, dh); }

                if(entity.isFading) {
                    this.context.save();
                    this.context.globalAlpha = entity.fadingAlpha!;
                }

                // Spielernamen zeichnet drawPlayerNames ueber alles andere
                if(entity.label) {
                    this.drawEntityName(entity);
                }

                this.context.save();
                if(entity.proc && entity.proc.kind === Types.Effects.ZAP) {
                    this.context.translate((Math.floor(this.game.currentTime / 35) % 2 ? 2 : -2) * s, 0);
                }
                if(entity.dance && this.game.currentTime < entity.dance.until) {
                    // Freudenspruenge beim Siegesfest
                    this.context.translate(0, -Math.round(Math.abs(Math.sin(this.game.currentTime / 140 + entity.x)) * 5) * s);
                }
                if(entity.sizeFactor! > 1) {
                    this.transformGiant(entity, s);
                }
                if(entity.act || entity.caught || entity.flung) { KingFx.pose(this, entity); }
                // Greifen und Rundumschlag zeichnen den Koenig selbst (kingfx.ts)
                const rigged = Boolean(entity.act || entity.spin || entity.guard) && KingFx.body(this, entity);
                if(entity.flipSpriteX) {
                    this.context.translate(dx + this.tilesize*s, dy);
                    this.context.scale(-1, 1);
                }
                else if(entity.flipSpriteY) {
                    this.context.translate(dx, dy + dh);
                    this.context.scale(1, -1);
                }
                else {
                    this.context.translate(dx, dy);
                }

                if(entity.isVisible() && !rigged) {
                    var homes = this.game.map && this.game.map.homes;
                    if(homes && this.bedHomes !== homes) {
                        var cells = this.bedCells = Object.create(null);
                        this.bedHomes = homes;
                        homes.forEach(function(home) {
                            (home.beds || []).forEach(function(bed) { cells[bed.x + ',' + bed.y] = true; });
                        });
                    }
                    var asleep = Boolean(homes && this.bedCells[entity.gridX + ',' + entity.gridY]);
                    if(entity.hasShadow() && !asleep && !held && !unseen && !entity.hologram) {
                        this.context.drawImage(shadow.image, 0, 0, shadow.width * os, shadow.height * os,
                                               0,
                                               entity.shadowOffsetY * ds,
                                               shadow.width * os * ds, shadow.height * os * ds);
                    }

                    if(entity.hologram) {
                        HexFx.drawHologram(this.context, sprite.image, x, y, w, h, ox, oy, dw, dh, os, this.game.currentTime, entity.rise);
                    } else {
                        this.context.drawImage(this.tinted ? this.tinted(sprite, entity.armorTint) : sprite.image, x, y, w, h, ox, oy, dw, dh);
                    }
                    // Wer im Bett liegt, hat die Augen zu (nur die Vorderansicht zeigt ein Gesicht).
                    if(asleep && !entity.hologram && anim!.name === 'idle_down') {
                        closeEyes(this.context, (entity.normalSprite || sprite).name, ox, oy, dw / sprite.width);
                    }

                    if(entity instanceof Item && entity.kind !== Types.Entities.CAKE) {
                        var sparks = this.game.sprites["sparks"]!,
                            anim: Pick<Animation, 'currentFrame' | 'name'> | null | undefined = this.game.sparksAnimation!,
                            frame = anim!.currentFrame,
                            sx = sparks.width * frame.index * os,
                            sy = sparks.height * (anim as Animation).row * os,
                            sw = sparks.width * os,
                            sh = sparks.width * os;

                        this.context.drawImage(sparks.image, sx, sy, sw, sh,
                                               sparks.offsetX * s,
                                               sparks.offsetY * s,
                                               sw * ds, sh * ds);
                    }
                }

                if(entity instanceof Character && (!entity.isDead || held) && entity.hasWeapon()) {
                    var weapon = this.game.sprites[(entity as CharacterType & {getWeaponName(): string}).getWeaponName()];

                    if(weapon) {
                        var weaponAnimData = (weapon.animationData[anim!.name] || weapon.animationData[anim!.name.replace('right', '')])!,
                            index = frame.index < weaponAnimData.length ? frame.index : frame.index % weaponAnimData.length;
                        // Strikter Modus: frueher stillschweigend globale Variablen.
                        var wx = weapon.width * index * os,
                            wy = weapon.height * (held || !weapon.animationData[anim!.name] ? weaponAnimData : anim as Animation).row * os,
                            ww = weapon.width * os,
                            wh = weapon.height * os;

                        this.context.drawImage(this.tinted ? this.tinted(weapon, (entity as CharacterType & {weaponTint?: string | null}).weaponTint) : weapon.image, wx, wy, ww, wh,
                                               weapon.offsetX * s,
                                               weapon.offsetY * s,
                                               ww * ds, wh * ds);
                    }
                }

                this.context.restore();

                if(entity.healthShare !== undefined && !entity.isDead && (entity.boss || entity.healthShare < 1) && !this.game.fogHides?.(entity.x + 8, entity.y + 8)) {
                    var size = entity.boss ? entity.sizeFactor || 2 : 1,
                        bw = entity.boss ? Math.round(13 * size) : 20,
                        bx = Math.round(entity.x + 8 - bw / 2) * this.scale,
                        by = Math.round(entity.y + 14 - (entity.boss ? (14 - sprite.offsetY - (this.headRoom ? this.headRoom(sprite) : 0)) * size + 4 : 38)) * this.scale,
                        bar = this.gfx ? this.gfx.labels : this.context;
                    bar.fillStyle = '#1b1a1f';
                    bar.fillRect(bx, by, bw * this.scale, (entity.boss ? 4 : 3) * this.scale);
                    bar.fillStyle = '#e23b3b';
                    bar.fillRect(bx + this.scale, by + this.scale, (bw - 2) * entity.healthShare * this.scale, (entity.boss ? 2 : 1) * this.scale);
                }

                if(entity.proc) {
                    this.drawProc(entity);
                }

                if(entity.sign && !this.game.fogHides?.(entity.x + 8, entity.y + 8)) {
                    this.drawSign(entity);
                }

                if(entity.fist) {
                    this.drawFist(entity);
                }

                if(entity.ice) {
                    this.drawIce(entity);
                }

                if(entity.slash) {
                    this.drawSlash(entity);
                }

                if(entity.flame) {
                    entity.flame.draw(this.context, entity, this.scale, this.game.currentTime);
                }

                if(entity.isFading) {
                    this.context.restore();
                }

                if((this.game.caveDark || this.game.nightDark! > 0.5) && entity.kind === Types.Entities.WARRIOR && !entity.isDead && !entity.frog && this.drawTorch) {
                    this.drawTorch(entity);
                }
            }
        },

        // Deckkraft einer unsichtbaren Figur (0 = ganz normal); in den letzten 2 s blinkt sie.
        veil: function(entity) {
            var left = entity.unseenUntil! - this.game.currentTime;
            if(!(left > 0)) { return 0; }
            return left < 2000 && Math.floor(left / 200) % 2 ? 0.85 : 0.5;
        },

        drawEntities: function() {
            var self = this;
            function draw(entity: Drawn) {
                var unseen = self.veil ? self.veil(entity) : 0;
                if(unseen) {
                    self.context.save();
                    self.context.globalAlpha = unseen;
                }
                self.drawEntity(entity);
                if(entity.crown && self.drawCrown) { self.drawCrown(entity); }
                if(unseen) { self.context.restore(); }
            }

            this.game.forEachVisibleEntityByDepth(function(entity) {
                if(entity.isLoaded) {
                    draw(entity);
                }
            });
        },

        // Schwerthieb eines Waechters: heller Bogen ueber dem Monster.
        drawSlash: function(entity) {
            var context = this.context, s = this.scale,
                part = Math.min(1, (this.game.currentTime - entity.slash!.from) / (entity.slash!.until - entity.slash!.from));
            context.save();
            context.lineWidth = 2 * s;
            context.strokeStyle = 'rgba(255, 250, 214, ' + (1 - part * 0.6) + ')';
            context.beginPath();
            context.arc((entity.x + 8) * s, (entity.y + 6) * s, 9 * s, -2.4 + part * 2, -0.9 + part * 2.4);
            context.stroke();
            context.restore();
        },

        // Von unten angefroren: Eiszacken wachsen wie Flammen an der Figur hoch und schmelzen am Ende.
        drawIce: function(entity) {
            var context = this.context, s = this.scale, now = this.game.currentTime, grow = entity.sizeFactor || 1,
                size = Math.max(0, Math.min(1, (now - entity.ice!.from) / 250, (entity.ice!.until - now) / 500)),
                cx = entity.x + 8, base = entity.y + 14,
                // Zacken: Versatz, Breite, Hoehe
                shards: [number, number, number][] = [[-7, 3, 7], [-4, 5, 11], [0, 5, 8], [4, 5, 12], [7, 3, 6]],
                glint = Math.floor(now / 160) % shards.length;

            function px(x: number, y: number, w: number, h: number, color: string) {
                context.fillStyle = color;
                context.fillRect(Math.round(x) * s, Math.round(y) * s, w * s, h * s);
            }
            if(size <= 0) { return; }
            context.save();
            px(cx - 8 * grow, base - 1, Math.round(16 * grow), 2, 'rgba(190, 232, 255, .75)');
            shards.forEach(function(shard, n) {
                var height = Math.round(shard[2] * grow * size), width = shard[1] * grow, row, half;
                for(row = 0; row < height; row += 1) {
                    half = Math.max(0.5, width / 2 * (1 - row / height));
                    px(cx + shard[0] * grow - half, base - row, Math.max(1, Math.round(half * 2)), 1,
                       row > height * 0.65 ? 'rgba(235, 250, 255, .95)' : row > height * 0.3 ? 'rgba(150, 214, 255, .85)' : 'rgba(70, 150, 225, .85)');
                    px(cx + shard[0] * grow - half, base - row, 1, 1, 'rgba(255, 255, 255, .8)');
                }
                if(n === glint && height > 4) { px(cx + shard[0] * grow, base - height - 2, 1, 1, '#fff'); }
            });
            context.restore();
        },

        // Rotes, schimmerndes Kreuz am Einschlag; danach brennen die neun Felder.
        // Explosion, danach Flammen bzw. Eiskristalle auf neun Feldern.
        drawBlasts: function() {
            var context = this.context, s = this.scale, now = Date.now();
            if(!this.game.blasts) { return; }
            this.game.blasts = this.game.blasts.filter(function(b) {
                var age = now - b.at, cx = b.x * 16 + 8, cy = b.y * 16 + 8, i, x, y, flick, fade;
                if(age > b.ms) { return false; }
                function box(px: number, py: number, w: number, h: number, color: string) {
                    context.fillStyle = color;
                    context.fillRect(Math.round(px) * s, Math.round(py) * s, w * s, h * s);
                }
                if(age < 320) {
                    context.fillStyle = (b.ice ? 'rgba(170, 225, 255, ' : 'rgba(255, 170, 40, ') + (0.8 * (1 - age / 320)) + ')';
                    context.beginPath();
                    context.arc(cx * s, cy * s, (8 + age / 12) * s, 0, Math.PI * 2);
                    context.fill();
                }
                fade = Math.min(1, (b.ms - age) / 700);
                context.globalAlpha = fade;
                for(i = 0; i < 18; i += 1) {
                    x = cx - 22 + (i * 29) % 44;
                    y = cy - 18 + (i * 17) % 38;
                    if(b.ice) {
                        box(x, y - 5, 2, 8, '#bfe9ff');
                        box(x - 2, y - 1, 6, 2, '#6fc0ff');
                        box(x, y - 2, 2, 3, '#ffffff');
                    } else {
                        flick = Math.floor(now / 90 + i) % 3;
                        box(x - 2, y - 2, 6, 4, '#d8380f');
                        box(x - 1, y - 4 - flick, 4, 4 + flick, '#ff8c1a');
                        box(x, y - 2 - flick, 2, 3, '#ffe25a');
                    }
                }
                context.globalAlpha = 1;
                return true;
            });
        },

        // Sammelstuecke und Funkeln an den Stellen, die die eigene Aufgabe sucht.
        drawQuestSpots: function() {
            var context = this.context, s = this.scale, now = this.game.currentTime;
            this.game.questSpots?.forEach(function(spot) {
                var art = (QUEST_ART as Record<number, string[]>)[spot.icon],
                    // Gold steckt in der Wand ueber dem Feld, von dem aus man es abbaut.
                    top = spot.y * 16 - (spot.icon === 2 ? 14 : 0);
                if(art) {
                    var left = spot.x * 16 + Math.floor((16 - art[0]!.length) / 2), up = top + 15 - art.length;
                    art.forEach(function(row, j) {
                        for(var i = 0; i < row.length; i += 1) {
                            if(row[i] !== '.') {
                                context.fillStyle = (QUEST_COLORS as Record<string, string>)[row[i]!]!;
                                context.fillRect((left + i) * s, (up + j) * s, s, s);
                            }
                        }
                    });
                }
                (art ? [[13, 3] as const] : [[8, 8] as const, [3, 4] as const, [13, 11] as const]).forEach(function(at, i) {
                    var size = Math.round(1.5 + 1.5 * Math.sin(now / 160 + i * 2)),
                        x = spot.x * 16 + at[0], y = top + at[1];
                    context.fillStyle = i ? '#fff4b0' : '#ffd23a';
                    context.fillRect((x - size) * s, y * s, (2 * size + 1) * s, s);
                    context.fillRect(x * s, (y - size) * s, s, (2 * size + 1) * s);
                });
            });
        },

        drawMarks: function() {
            if(this.drawBlasts) { this.drawBlasts(); }
            if(this.drawQuestSpots) { this.drawQuestSpots(); }
            var context = this.context, s = this.scale, now = this.game.currentTime;
            this.game.marks?.forEach(function(mark) {
                var cx = mark.x * 16 + 8, cy = mark.y * 16 + 8;
                if(now < mark.impact) {
                    var glow = 0.55 + 0.45 * Math.sin(now / 90), ring, phase;
                    context.save();
                    context.translate(cx * s, cy * s);
                    context.fillStyle = 'rgba(255, 40, 40, ' + 0.14 * glow + ')';
                    context.beginPath();
                    context.ellipse(0, 0, 27 * s, 25 * s, 0, 0, Math.PI * 2);
                    context.fill();
                    // Zwei Ringe ziehen sich zum Einschlag zusammen, der aeussere dreht sich.
                    context.lineWidth = s;
                    for(ring = 0; ring < 2; ring += 1) {
                        phase = ((now / 700) + ring / 2) % 1;
                        context.strokeStyle = 'rgba(255, 80, 60, ' + phase + ')';
                        context.beginPath();
                        context.arc(0, 0, (30 - 24 * phase) * s, 0, Math.PI * 2);
                        context.stroke();
                    }
                    context.strokeStyle = 'rgba(255, 170, 140, ' + (0.4 + 0.5 * glow) + ')';
                    for(ring = 0; ring < 4; ring += 1) {
                        context.beginPath();
                        context.arc(0, 0, 27 * s, now / 350 + ring * Math.PI / 2, now / 350 + ring * Math.PI / 2 + 0.8);
                        context.stroke();
                    }
                    context.rotate(Math.PI / 4);
                    context.fillStyle = 'rgba(225, 25, 35, ' + (0.6 + 0.4 * glow) + ')';
                    context.fillRect(-28 * s, -1.5 * s, 56 * s, 3 * s);
                    context.fillRect(-1.5 * s, -28 * s, 3 * s, 56 * s);
                    context.fillStyle = 'rgba(255, 200, 180, ' + glow + ')';
                    context.fillRect(-26 * s, -0.5 * s, 52 * s, s);
                    context.fillRect(-0.5 * s, -26 * s, s, 52 * s);
                    context.restore();
                    return;
                }
                context.fillStyle = 'rgba(60, 20, 10, .45)';
                context.beginPath();
                context.ellipse(cx * s, cy * s, 22 * s, 18 * s, 0, 0, Math.PI * 2);
                context.fill();
                mark.flames?.forEach(function(spot) {
                    spot.flame.update(now);
                    spot.flame.draw(context, spot, s, now);
                });
            });
        },

        // Der fallende Komet und der Einschlagblitz liegen ueber den Figuren.
        drawComets: function() {
            var context = this.context, s = this.scale, now = this.game.currentTime;
            function ball(x: number, y: number, radius: number, color: string) {
                context.fillStyle = color;
                context.beginPath();
                context.arc(x * s, y * s, radius * s, 0, Math.PI * 2);
                context.fill();
            }
            this.game.marks?.forEach(function(mark) {
                var cx = mark.x * 16 + 8, cy = mark.y * 16 + 8, left = mark.impact - now, i, height;
                if(left > 0 && left < 700) {
                    height = left / 700 * 170;
                    for(i = 6; i >= 1; i -= 1) {
                        ball(cx + (height + i * 7) * 0.45, cy - height - i * 7, 8 - i, 'rgba(255, ' + (190 - i * 22) + ', 30, ' + (1 - i / 7) + ')');
                    }
                    ball(cx + height * 0.45, cy - height, 9, '#b02010');
                    ball(cx + height * 0.45, cy - height, 7, '#ff9a1c');
                    ball(cx + height * 0.45 - 1, cy - height + 1, 4, '#ffde5c');
                } else if(left <= 0 && left > -350) {
                    ball(cx, cy, 8 + -left / 9, 'rgba(255, 220, 120, ' + (1 + left / 350) * 0.8 + ')');
                }
            });
        },

        // Gereckte Knochenfaust ueber dem Kopf, mit rotem Schimmer.
        // Drachenschaedel um das Tor (71,21, mit der Karte verschoben) zur Traenkehoehle vor dem Koenig.
        // Froschfigur je Blickrichtung (1 hoch, 2 runter, 3 links, 4 rechts); bei jedem Sprung ein Quaken.
        drawFrog: function(entity) {
            var context = this.context, s = this.scale, x = entity.x, y = entity.y,
                moving = entity.isMoving && entity.isMoving(),
                hop = moving ? Math.abs(Math.sin(this.game.currentTime / 550 * Math.PI)) * 6 : 0,
                views = {
                    front: ['..ee....ee..', '.ewke..ekwe.', '.eggeggegge.', '..gggggggg..', '.gggllllggg.', 'ggdgllllgdgg', 'gdd.gllg.ddg', 'dd........dd'],
                    back: ['..ee....ee..', '.egge..egge.', '.eggeggegge.', '..ggdggdgg..', '.ggggggggdg.', 'ggdggddggdgg', 'gddggggggddg', 'dd........dd'],
                    side: ['.......ee...', '......ewke..', '....gggeggg.', '..ggdggggggg', '.gggggggllll', 'ggddddgglll.', 'gdddddg..g..', 'ddd..dd..dd.'],
                    // schraeg nach rechts: ein Auge vorn, das andere am Rand; Bauch bzw. Ruecken nur halb zu sehen
                    downright: ['.....ee..ee.', '....ewke.ewk', '...geggeggeg', '..gdggggggg.', '.ggggggllll.', 'ggddggglllg.', 'gdddggll.dd.', 'ddd..dd...dd'],
                    upright: ['......ee..ee', '.....eggeegw', '....ggeggegg', '..ggdggdggg.', '.gggggggdgg.', 'ggdggddgggg.', 'gddgggggddd.', 'dd..dd....dd']
                },
                side = entity.orientation === 3 || entity.orientation === 4, flip = entity.orientation === 3,
                rows = side && entity.slant ? (entity.slant > 0 ? views.downright : views.upright) :
                    side ? views.side : entity.orientation === 1 ? views.back : views.front,
                colors = {e: '#2f6b1c', w: '#ffffff', k: '#101010', g: '#5fbf2f', l: '#c8e86a', d: '#3f8f22'},
                spot = entity.gridX + ',' + entity.gridY;
            if(entity.hopSpot !== spot) {
                if(entity.hopSpot !== undefined && this.game.audioManager) { this.game.audioManager.playSound('quack'); }
                entity.hopSpot = spot;
            }
            if(!(this.veil && this.veil(entity))) {
                context.fillStyle = 'rgba(0,0,0,.3)';
                context.fillRect((x + 3) * s, (y + 13) * s, 10 * s, 2 * s);
            }
            rows.forEach(function(row, j) {
                for(var i = 0; i < row.length; i += 1) {
                    var mark = row[flip ? row.length - 1 - i : i];
                    if(mark !== '.') {
                        context.fillStyle = (colors as Record<string, string>)[mark!]!;
                        context.fillRect((x + 2 + i) * s, (y + 7 + j - Math.round(hop)) * s, s, s);
                    }
                }
            });
        },

        // Rotes Kreuz an der Heilerstube, ueber der Tuer (51, 205).
        drawClinicSign: function(target) {
            var context = target || this.context, s = this.scale, camera = this.camera, map = this.game.map, door = this.clinicDoor;
            if(!map || !map.doors) { return; }
            if(!door || door.doors !== map.doors) {
                door = this.clinicDoor = {doors: map.doors};
                Object.keys(map.doors).forEach(function(key) {
                    var to = map.doors[key]!;
                    if(to.x === 154 && to.y === 143) {
                        door!.x = ((key as unknown as number) - 1) % map.width;
                        door!.y = Math.floor(((key as unknown as number) - 1) / map.width);
                    }
                });
            }
            var tx = door.x!, ty = door.y!, x = tx * 16 + 8, y = ty * 16 - 16;
            if(tx === undefined || tx < camera.gridX - 2 || tx > camera.gridX + camera.gridW + 2 || ty < camera.gridY - 2 || ty > camera.gridY + camera.gridH + 3) { return; }
            function box(dx: number, dy: number, w: number, h: number, color: string) {
                context.fillStyle = color;
                context.fillRect((x + dx) * s, (y + dy) * s, w * s, h * s);
            }
            box(-8, -7, 16, 15, '#3a2010');
            box(-7, -6, 14, 13, '#f4f1e8');
            box(-2, -5, 4, 11, '#c8262e');
            box(-5, -2, 10, 5, '#c8262e');
        },

        // Zaun des Schafgeheges; die vordere Reihe liegt ueber den Figuren.
        drawPen: function(front) {
            var context = this.context, s = this.scale, camera = this.camera, map = this.game.map,
                pen = map && map.sheepPen;
            if(typeof Image === 'undefined' || !pen || pen.x > camera.gridX + camera.gridW + 2 || pen.x + pen.w < camera.gridX - 2 ||
               pen.y > camera.gridY + camera.gridH + 2 || pen.y + pen.h < camera.gridY - 2) { return; }
            var image = this.fence;
            if(!image) {
                image = this.fence = new Image();
                image.src = 'img/common/fence.png?v=1';
            }
            if(!image.width) { return; }
            var names = this;
            var fence = function(x: number, y: number) {
                return x >= pen!.x && x < pen!.x + pen!.w && y >= pen!.y && y < pen!.y + pen!.h &&
                    (x === pen!.x || x === pen!.x + pen!.w - 1 || y === pen!.y || y === pen!.y + pen!.h - 1) &&
                    !pen!.gate.some(function(g) { return g[0] === x && g[1] === y; });
            };
            // Bild: 16 Felder je nach Nachbarn (N 1, O 2, S 4, W 8), 16x24 Pixel
            for(var y = pen.y; y < pen.y + pen.h; y += 1) {
                if((y === pen.y + pen.h - 1) !== front) { continue; }
                for(var x = pen.x; x < pen.x + pen.w; x += 1) {
                    if(!fence(x, y)) { continue; }
                    var mask = (fence(x, y - 1) ? 1 : 0) + (fence(x + 1, y) ? 2 : 0) + (fence(x, y + 1) ? 4 : 0) + (fence(x - 1, y) ? 8 : 0);
                    context.drawImage(image, mask * 16, 0, 16, 24, x * 16 * s, (y * 16 - 8) * s, 16 * s, 24 * s);
                }
            }
            // Namen (Bauer, Schafe) wieder ueber den vorderen Zaun legen.
            if(front && !this.gfx && this.game.forEachVisibleEntityByDepth) {
                this.game.forEachVisibleEntityByDepth(function(entity) {
                    if(entity.label && entity.isLoaded) { names.drawEntityName(entity); }
                });
            }
        },

        // Moebel der Wohnstuben; covers = Bettdecken ueber den Schlafenden (nach den Figuren).
        drawHomes: function(covers) {
            var context = this.context, s = this.scale, camera = this.camera, game = this.game, map = game.map,
                homes = map && map.homes, set = map && map.furniture, image = this.furniture;
            if(typeof Image === 'undefined' || !set || !homes) { return; }
            function put(name: string, x: number, y: number) {
                var part = set!.sprites[name]!;
                context.drawImage(image!, part[0], part[1], part[2], part[3],
                    x * 16 * s, (y - 1) * 16 * s, part[2] * s, part[3] * s);
            }
            if(!covers) {
                homes.forEach(function(home) {
                    // der Saloon hat Schild und rote Laternen statt der kleinen Hauslaterne
                    if(home.bar) { return; }
                    var x = home.arch.x + 14, y = home.arch.y - 15;
                    function box(dx: number, dy: number, w: number, h: number, color: string) {
                        context.fillStyle = color;
                        context.fillRect((x + dx) * s, (y + dy) * s, w * s, h * s);
                    }
                    box(0, 0, 3, 1, '#2b1d14');
                    box(1, 1, 1, 2, '#2b1d14');
                    box(-1, 3, 5, 7, '#2b1d14');
                    box(0, 4, 3, 5, '#ffb43a');
                    box(1, 5, 1, 3, '#fff2a8');
                });
            }
            if(!covers) { this.drawSaloonFront?.(); }
            // die Heilerstube wird wie eine Stube moebliert (ohne Laterne an der Tuer)
            (map!.clinic ? [map!.clinic].concat(homes) : homes).forEach(function(this: Renderer, home) {
                var room = home.room;
                if(room.x > camera.gridX + camera.gridW + 3 || room.x + room.w < camera.gridX - 3 ||
                   room.y > camera.gridY + camera.gridH + 3 || room.y + room.h < camera.gridY - 3) { return; }
                if(!image) {
                    image = this.furniture = new Image();
                    image.src = 'img/common/furniture.png?v=5';
                }
                if(!image.width) { return; }
                if(!covers) {
                    home.items.forEach(function(this: Renderer, item) {
                        if(this.drawSaloonItem?.(item[0], item[1], item[2])) { return; }
                        // Betten sind zwei Felder hoch und beginnen am Kopfende
                        var part = set!.sprites[item[0]]!, wall = item[0] === 'mirror' || item[0] === 'wallclock',
                            at = wall ? Decor.corner(item[0], item[1], item[2]) :
                                {x: item[1] * 16, y: item[2] * 16 - (item[0] === 'shelf' ? part[3] - 16 : 0)};
                        context.drawImage(image!, part[0], part[1], part[2], part[3], at.x * s, at.y * s, part[2] * s, part[3] * s);
                        if(item[0] === 'wallclock') { this.drawClock(item[1], item[2]); }
                        if(item[0] === 'mirror') { this.drawReflections(item[1], item[2]); }
                    }, this);
                    return;
                }
                home.beds.forEach(function(bed) {
                    var row = game.entityGrid && game.entityGrid[bed.y], cell = (row && row[bed.x]) || {};
                    // das Gitter fuehrt auch das naechste Feld laufender Figuren
                    var sleeping = Object.keys(cell).some(function(id) {
                        return (cell)[id]!.gridX === bed.x && (cell)[id]!.gridY === bed.y;
                    });
                    if(sleeping) { put(bed.cover, bed.x, bed.y); }
                });
            }, this);
        },

        // Bild des Saloons; erst laden, wenn es gebraucht wird
        saloonArt: function() {
            var image = this.saloonImage;
            if(!image) {
                image = this.saloonImage = new Image();
                image.src = 'img/common/saloon.png?v=4';
            }
            return image.width ? image : null;
        },

        // Moebel aus dem Saloonbild; false: gehoert zu den gewoehnlichen Moebeln. Pianist und Geberin bewegen sich.
        drawSaloonItem: function(name, col, row) {
            var set = this.game.map && this.game.map.saloon, part = set && set.sprites[name];
            if(!part) { return false; }
            var image = this.saloonArt(), s = this.scale;
            if(!image) { return true; }
            var x = col * 16, y = row * 16 - (part[3] - 16), now = Date.now();
            // der Pianist sitzt mittig vor dem zwei Felder breiten Klavier
            if(name === 'pianist') {
                x += 8;
                y -= 2;
                if(Math.floor(now / 260) % 2) { part = set!.sprites['pianist2']!; }
            }
            if(name === 'dealer' && now % 2600 < 500) { part = set!.sprites['dealer2']!; }
            if(name === 'pk_dealer' && (now + 1300) % 2600 < 500) { part = set!.sprites['pk_dealer2']!; }
            // der Wirt steht mittig hinter der Theke und poliert Glaeser
            if(name === 'barkeeper') {
                x += 8;
                if(now % 3000 < 900 && Math.floor(now / 150) % 2) { part = set!.sprites['barkeeper2']!; }
            }
            // ab und zu ein Schluck
            if(name === 'guest_left' && now % 5200 < 900) { part = set!.sprites['guest_left2']!; }
            this.context.drawImage(image, part[0], part[1], part[2], part[3], x * s, y * s, part[2] * s, part[3] * s);
            // Noten steigen vom Klavier auf
            if(name === 'piano') {
                this.context.fillStyle = '#fce045';
                for(var i = 0; i < 2; i += 1) {
                    var t = (now / 1800 + i / 2) % 1, nx = x + 6 + i * 18 + Math.round(Math.sin(t * 6) * 2), ny = y + 2 - Math.round(t * 14);
                    this.context.fillRect((nx + 2) * s, ny * s, s, 5 * s);
                    this.context.fillRect(nx * s, (ny + 4) * s, 3 * s, 2 * s);
                    this.context.fillRect((nx + 3) * s, ny * s, 2 * s, s);
                }
            }
            return true;
        },

        // Von aussen erkennbar: Schild, Schwingtueren und zwei rote Laternen am Eingang.
        drawSaloonFront: function() {
            var map = this.game.map, set = map && map.saloon, context = this.context, s = this.scale, camera = this.camera;
            if(!set) { return; }
            (map!.homes || []).forEach(function(this: Renderer, home) {
                var door = home.arch;
                if(!home.bar || Math.abs(door.x / 16 - camera.gridX - camera.gridW / 2) > camera.gridW ||
                   Math.abs(door.y / 16 - camera.gridY - camera.gridH / 2) > camera.gridH) { return; }
                var image = this.saloonArt();
                if(!image) { return; }
                function put(name: string, x: number, y: number) {
                    var part = set!.sprites[name]!;
                    context.drawImage(image!, part[0], part[1], part[2], part[3], x * s, y * s, part[2] * s, part[3] * s);
                }
                put('batwing', door.x - 12, door.y - 8);
                put('sign', door.x - 24, door.y - 40);
                put('lantern', door.x - 22, door.y - 19);
                put('lantern', door.x + 14, door.y - 19);
            }, this);
        },

        // Zeiger der Wanduhr: alle Spieler leiten dieselbe Zeit aus der Uhr ab (wie Nacht und Wetter).
        drawClock: function(col, row) {
            var context = this.context, s = this.scale, at = Decor.corner('wallclock', col, row),
                hour = window.BQDayCycle.clock(Date.now(), this.game.map && this.game.map.dayNight), angle = Decor.hands(hour);
            function dot(x: number, y: number, color: string) {
                context.fillStyle = color;
                context.fillRect((at.x + x) * s, (at.y + y) * s, s, s);
            }
            Decor.handPixels(angle.minute, 5).forEach(function(p) { dot(8 + p[0], 8 + p[1], '#2c1a12'); });
            Decor.handPixels(angle.hour, 3).forEach(function(p) { dot(8 + p[0], 8 + p[1], '#b0302a'); });
            dot(8, 8, '#e0b84a');
            // Fenster darunter: Sonne von 6 bis 18 Uhr, sonst Mond
            var day = hour >= 6 && hour < 18;
            (day ? ['.yy.', 'yyyy', 'yyyy', '.yy.'] : ['.ww.', 'ww..', 'ww..', '.ww.']).forEach(function(line, j) {
                for(var i = 0; i < line.length; i += 1) {
                    if(line[i] !== '.') { dot(6 + i, 17 + j, day ? '#ffd23f' : '#cfd8ff'); }
                }
            });
        },

        // Wer vor dem Spiegel steht, erscheint darin: auf das Glas beschnitten, mit Ruestung, Waffe und Krone.
        // Wird mit den Moebeln gezeichnet, also unter den echten Figuren.
        drawReflections: function(col, row) {
            var context = this.context, s = this.scale, os = 1,
                ds = this.scale, pane = Decor.glass(col, row), game = this.game, self = this,
                near: [Drawn, {x: number; y: number}][] = [];
            if(!game.forEachVisibleEntityByDepth) { return; }
            game.forEachVisibleEntityByDepth(function(entity) {
                if(!(entity instanceof Character) || !entity.isLoaded || entity.isDead || !entity.isVisible() ||
                   (self.veil && self.veil(entity as Drawn))) { return; }
                var spot = Decor.reflection(entity.x, entity.y, col, row);
                // wer im Bett liegt, spiegelt sich nicht
                if(spot && !(self.bedCells && self.bedCells[entity.gridX + ',' + entity.gridY])) { near.push([entity as Drawn, spot]); }
            });
            if(!near.length) { return; }
            context.save();
            context.beginPath();
            context.rect(pane.x * s, pane.y * s, pane.w * s, pane.h * s);
            context.clip();
            // wer weiter von der Wand weg steht, liegt im Spiegel hinten
            near.sort(function(a, b) { return b[0].y - a[0].y; });
            near.forEach(function(found) {
                var entity = found[0], sprite = entity.sprite, anim = entity.currentAnimation;
                context.save();
                // alles Weitere zeichnet an den Koordinaten der Figur
                context.translate((found[1].x - entity.x) * s, (found[1].y - entity.y) * s);
                if(entity.frog) {
                    var o = entity.orientation;
                    self.drawFrog({x: entity.x, y: entity.y, gridX: entity.gridX, gridY: entity.gridY, hopSpot: entity.gridX + ',' + entity.gridY,
                        orientation: o === 1 ? 2 : o === 2 ? 1 : o, slant: -(entity.slant || 0), isMoving: function() { return Boolean(entity.isMoving && entity.isMoving()); }} as Drawn);
                } else if(anim && sprite) {
                    var view = Decor.mirrored(anim.name, Boolean(entity.flipSpriteX));
                    var part = function(of: DrawnSprite, tint: string | null | undefined) {
                        var data = of.animationData[view.name];
                        if(!data) { return; }
                        var index = anim!.currentFrame.index % data.length, w = of.width * os, h = of.height * os;
                        context.drawImage(self.tinted ? self.tinted(of, tint) : of.image, w * index, h * data.row, w, h,
                            of.offsetX * s, of.offsetY * s, w * ds, h * ds);
                    };
                    context.save();
                    if(entity.sizeFactor! > 1) { self.transformGiant(entity, s); }
                    if(view.flip) {
                        context.translate((entity.x + self.tilesize) * s, entity.y * s);
                        context.scale(-1, 1);
                    } else {
                        context.translate(entity.x * s, entity.y * s);
                    }
                    part(sprite, entity.armorTint);
                    if((entity as CharacterType & Drawn).hasWeapon()) {
                        var weapon = game.sprites[(entity as CharacterType & {getWeaponName(): string}).getWeaponName()];
                        if(weapon) { part(weapon, (entity as CharacterType & {weaponTint?: string | null}).weaponTint); }
                    }
                    context.restore();
                }
                if(entity.crown && self.drawCrown) { self.drawCrown(entity); }
                if((game.caveDark || game.nightDark! > 0.5) && entity.kind === Types.Entities.WARRIOR && !entity.frog && self.drawTorch) { self.drawTorch(entity); }
                context.restore();
            });
            // Glanz auf dem Glas
            context.fillStyle = 'rgba(150, 200, 230, .14)';
            context.fillRect(pane.x * s, pane.y * s, pane.w * s, pane.h * s);
            context.fillStyle = 'rgba(255, 255, 255, .35)';
            for(var i = 0; i < 6; i += 1) {
                context.fillRect((pane.x + 1 + i) * s, (pane.y + 7 - i) * s, s, s);
                context.fillRect((pane.x + 15 + i) * s, (pane.y + pane.h - 3 - i) * s, s, s);
            }
            context.restore();
        },

        // Hexenhaus, Kessel und fliegende Traenke.
        // Spinnweben an den Hoehlenwaenden; dieselbe Streuung wie server/js/spiders.cts.
        drawWebs: function() {
            var map = this.game.map as unknown as {dark?: {x: number; y: number; w: number; h: number}[]; isColliding(x: number, y: number): boolean} | null | undefined, camera = this.camera, context = this.context, s = this.scale;
            if(!map || !map.dark || !camera) { return; }
            context.save();
            context.strokeStyle = 'rgba(225, 230, 240, .55)';
            context.lineWidth = Math.max(1, s / 2);
            for(var y = camera.gridY - 1; y <= camera.gridY + camera.gridH; y += 1) {
                for(var x = camera.gridX - 1; x <= camera.gridX + camera.gridW; x += 1) {
                    var h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
                    if(h % 9 > 1 || !map.isColliding(x, y) || !this.caveFloor().has((y + 1) * 4096 + x)) { continue; }
                    var flip = h % 2 ? -1 : 1, ox = (x * 16 + (flip < 0 ? 16 : 0)) * s, oy = y * 16 * s,
                        angles = [0, .39, .79, 1.18, 1.57];
                    context.beginPath();
                    angles.forEach(function(a) {
                        context.moveTo(ox, oy);
                        context.lineTo(ox + flip * Math.cos(a) * 17 * s, oy + Math.sin(a) * 17 * s);
                    });
                    [5, 10, 15].forEach(function(r) {
                        angles.forEach(function(a, i) {
                            var px = ox + flip * Math.cos(a) * r * s, py = oy + Math.sin(a) * r * s;
                            if(i) { context.lineTo(px, py); } else { context.moveTo(px, py); }
                        });
                    });
                    context.stroke();
                }
            }
            context.restore();
        },

        // Das Hexenhaus ist ein einziges Bild: ganz unter den Figuren (wer davor steht, bleibt sichtbar),
        // nur das Dach (die begehbaren oberen Reihen) noch einmal darueber (wer dahinter steht, ist verdeckt).
        drawWitchHouse: function(roof) {
            var witch = this.game.map && this.game.map.witch, camera = this.camera, s = this.scale, image = this.witchHouse;
            if(typeof Image === 'undefined' || !witch) { return; }
            var house = witch.house;
            if(!(house.x < camera.gridX + camera.gridW + 2 && house.x + 7 > camera.gridX - 2 &&
                 house.y < camera.gridY + camera.gridH + 2 && house.y + 9 > camera.gridY - 2)) { return; }
            if(!image) {
                image = this.witchHouse = new Image();
                image.src = 'img/common/witchhouse.png?v=3';
            }
            if(!image.width) { return; }
            var h = roof ? 32 : 144;
            this.context.drawImage(image, 0, 0, image.width, image.height * h / 144,
                house.x * 16 * s, house.y * 16 * s, 112 * s, h * s);
        },

        // Boden der Hoehlen: von den Toren aus erreichbar, einmal je Karte berechnet.
        caveFloor: function() {
            var map = this.game.map as unknown as {dark: {x: number; y: number; w: number; h: number}[]; doors?: Record<string, {x: number; y: number}>;
                    isColliding(x: number, y: number): boolean; isOutOfBounds(x: number, y: number): boolean},
                self = this as unknown as {floorOf?: unknown; floorTiles?: Set<number>};
            if(self.floorOf === map && self.floorTiles) { return self.floorTiles; }
            var seen = new Set<number>(), queue: [number, number][] = [];
            function add(x: number, y: number) {
                var key = y * 4096 + x;
                if(!seen.has(key) && !map.isOutOfBounds(x, y) && !map.isColliding(x, y) && isDark(map, x, y)) { seen.add(key); queue.push([x, y]); }
            }
            Object.values(map.doors || {}).forEach(function(door) { add(door.x, door.y); });
            for(var i = 0; i < queue.length; i += 1) {
                var at = queue[i]!;
                add(at[0] - 1, at[1]); add(at[0] + 1, at[1]); add(at[0], at[1] - 1); add(at[0], at[1] + 1);
            }
            self.floorOf = map;
            self.floorTiles = seen;
            return seen;
        },

        drawWitch: function() {
            var context = this.context, s = this.scale, camera = this.camera, witch = this.game.map && this.game.map.witch,
                now = Date.now(), list = this.game.witchPotions;
            if(typeof Image !== 'undefined' && witch) {
                var pot = witch.cauldron, i;
                if(pot.x > camera.gridX - 2 && pot.x < camera.gridX + camera.gridW + 2 && pot.y > camera.gridY - 2 && pot.y < camera.gridY + camera.gridH + 2) {
                    var px = pot.x * 16, py = pot.y * 16, box = function(x: number, y: number, w: number, h: number, color: string) {
                        context.fillStyle = color;
                        context.fillRect((px + x) * s, (py + y) * s, w * s, h * s);
                    };
                    box(3, 13, 2, 3, '#1a1a20'); box(11, 13, 2, 3, '#1a1a20'); box(2, 5, 12, 9, '#24242c'); box(1, 7, 14, 5, '#24242c');
                    box(1, 3, 14, 3, '#3a3a46'); box(3, 4, 10, 2, '#6ee04a'); box(4, 8, 2, 3, '#4a4a58');
                    for(i = 0; i < 3; i += 1) { box(4 + i * 3, 2 - Math.floor((now / 110 + i * 7) % 9), 2, 2, 'rgba(150,255,110,.75)'); }
                }
            }
            if(!list) { return; }
            this.game.witchPotions = list.filter(function(p) {
                var t = (now - p.at) / p.ms, x, y;
                if(t > 1.5) { return false; }
                if(t < 1) {
                    x = (p.x + (p.tx - p.x) * t) * 16 + 8;
                    y = (p.y + (p.ty - p.y) * t) * 16 + 4 - Math.sin(t * Math.PI) * 24;
                    context.fillStyle = '#e8e8f0';
                    context.fillRect((x - 1) * s, (y - 5) * s, 3 * s, 2 * s);
                    context.fillStyle = '#4fd62a';
                    context.fillRect((x - 3) * s, (y - 3) * s, 7 * s, 6 * s);
                    context.fillStyle = '#c4ff9a';
                    context.fillRect((x - 2) * s, (y - 2) * s, 2 * s, 2 * s);
                } else {
                    x = p.tx * 16 + 8;
                    y = p.ty * 16 + 10;
                    context.fillStyle = 'rgba(110,235,70,' + (1.5 - t) * 1.4 + ')';
                    context.beginPath();
                    context.arc(x * s, y * s, (4 + (t - 1) * 22) * s, 0, Math.PI * 2);
                    context.fill();
                }
                return true;
            });
        },

        drawDragon: function() {
            var context = this.context, s = this.scale, camera = this.camera, spot = this.game.map && this.game.map.dragon || {x: 71, y: 21}, image = this.dragon;
            if(typeof Image === 'undefined' || spot.x < camera.gridX - 9 || spot.x > camera.gridX + camera.gridW + 9 ||
               spot.y < camera.gridY - 8 || spot.y > camera.gridY + camera.gridH + 8) { return; }
            if(!image) {
                image = this.dragon = new Image();
                image.src = 'img/common/dragon.png?v=2';
            }
            if(!image.width) { return; }
            var left = spot.x * 16 + 8 - 64, top = spot.y * 16 + 16 - 96;
            context.drawImage(image, left * s, top * s, 128 * s, 96 * s);
            context.fillStyle = 'rgba(255, 140, 20, ' + (0.16 + 0.12 * Math.sin(Date.now() / 300)) + ')';
            [44, 84].forEach(function(x) {
                context.beginPath();
                context.arc((left + x) * s, (top + 44) * s, 9 * s, 0, Math.PI * 2);
                context.fill();
            });
        },

        // Stacheln bohren sich von unten hoch, Gift blubbert, Lebensraub zieht rote Tropfen.
        drawProc: function(entity) {
            var context = this.context, s = this.scale, now = this.game.currentTime, age = now - entity.proc!.from,
                grow = entity.sizeFactor || 1, cx = entity.x + 8, base = entity.y + 14, i: number, t: number, x: number, y: number;
            function px(dx: number, dy: number, w: number, h: number, color: string) {
                context.fillStyle = color;
                context.fillRect(Math.round(dx) * s, Math.round(dy) * s, w * s, h * s);
            }
            if(entity.proc!.kind === Types.Effects.ZAP) {
                for(i = 0; i < 6; i += 1) {
                    x = cx + Math.sin(now / 30 + i * 2.1) * 9 * grow;
                    y = base - 9 * grow + Math.cos(now / 23 + i * 1.3) * 9 * grow;
                    px(x, y, 1, 3, '#cfe8ff');
                    px(x - 1, y + 1, 3, 1, '#7ab8ff');
                }
            } else if(entity.proc!.kind === Types.Effects.SPIKES) {
                t = Math.min(1, age / 120, (entity.proc!.until - now) / 200);
                [-7, -3, 1, 5].forEach(function(offset, n) {
                    var height = Math.round((n % 2 ? 11 : 8) * grow * t), row, half;
                    for(row = 0; row < height; row += 1) {
                        half = Math.max(0, Math.round((1 - row / height) * 1.5));
                        px(cx + offset * grow - half, base - row, half * 2 + 1, 1, row > height - 3 ? '#ffffff' : '#9aa3b5');
                        px(cx + offset * grow + half + 1, base - row, 1, 1, '#3a3f4e');
                    }
                });
            } else if(entity.proc!.kind === Types.Effects.POISON) {
                for(i = 0; i < 5; i += 1) {
                    t = ((age / 700) + i / 5) % 1;
                    x = cx + Math.sin(i * 2.4 + age / 250) * 6 * grow;
                    y = base - 4 - t * 16 * grow;
                    px(x - 1, y - 1, 3, 3, 'rgba(60, 130, 30, ' + (1 - t) + ')');
                    px(x, y, 1, 1, 'rgba(190, 255, 90, ' + (1 - t) + ')');
                }
            } else {
                for(i = 0; i < 6; i += 1) {
                    t = Math.min(1, Math.max(0, age / 700 - i * 0.05));
                    x = cx + Math.cos(i * 1.05) * 12 * grow * (1 - t);
                    y = base - 8 * grow + Math.sin(i * 1.05) * 9 * grow * (1 - t) - 8 * t;
                    px(x, y, 2, 2, 'rgba(225, 30, 45, ' + (1 - t * 0.6) + ')');
                }
            }
        },

        drawSign: function(entity) {
            var context = this.gfx ? this.gfx.labels : this.context, s = this.scale, x = Math.round(entity.x), y = Math.round(entity.y),
                bob = Math.round(Math.sin(Date.now() / 250));
            function px(dx: number, dy: number, w: number, h: number, color: string) {
                context.fillStyle = color;
                context.fillRect((x + dx) * s, (y + dy) * s, w * s, h * s);
            }
            px(5, -19 + bob, 6, 9, '#2a1a10');
            if(entity.sign === 1) {
                px(7, -18 + bob, 2, 4, '#ffd23a'); px(7, -13 + bob, 2, 2, '#ffd23a');
            } else {
                px(6, -17 + bob, 1, 2, '#7fe0ff'); px(9, -17 + bob, 1, 2, '#7fe0ff');
                px(6, -14 + bob, 4, 1, '#7fe0ff'); px(7, -13 + bob, 2, 1, '#7fe0ff');
            }
        },

        drawFist: function(entity) {
            var context = this.context, s = this.scale, now = this.game.currentTime,
                rise = Math.min(1, (now - entity.fist!.from) / 300),
                x = entity.x + 17, y = entity.y - 14 - 16 * rise;
            function px(dx: number, dy: number, w: number, h: number, color: string) {
                context.fillStyle = color;
                context.fillRect(Math.round(x + dx) * s, Math.round(y + dy) * s, w * s, h * s);
            }
            context.save();
            context.fillStyle = 'rgba(255, 50, 40, ' + (0.25 + 0.2 * Math.sin(now / 80)) + ')';
            context.beginPath();
            context.arc((x + 4) * s, (y + 4) * s, 10 * s, 0, Math.PI * 2);
            context.fill();
            px(1, 8, 6, 14, '#4a3f38'); px(2, 8, 4, 13, '#cfc6ae');
            px(-1, -1, 11, 10, '#4a3f38'); px(0, 0, 9, 8, '#e8e0c8');
            px(2, 0, 1, 4, '#4a3f38'); px(4, 0, 1, 4, '#4a3f38'); px(6, 0, 1, 4, '#4a3f38');
            px(0, 5, 6, 1, '#8d8470');
            context.restore();
        },

        drawFireballs: function() {
            var self = this;
            this.game.fireballs?.forEach(function(ball) {
                ball.draw(self.context, self.scale, self.game.currentTime);
            });
            this.game.hexes?.forEach(function(hex) {
                HexFx.draw(self.context, self.scale, hex, self.game.currentTime);
            });
        },

        // Riese: Glut am Boden, um den Fusspunkt vergroessert; beim Rundumschlag Drehung und Druckwelle.
        transformGiant: function(entity, s) {
            var context = this.context,
                x = (entity.x + 8) * s,
                y = (entity.y + 13) * s,
                spin = entity.spin,
                now = this.game.currentTime,
                turn = 1;

            context.beginPath();
            context.ellipse(x, y, 15 * s, 6 * s, 0, 0, Math.PI * 2);
            context.fillStyle = entity.kind === Types.Entities.CHAMPION ? 'rgba(255, 210, 90, .35)' : 'rgba(190, 40, 20, .28)';
            context.fill();
            if(spin) {
                var passed = (now - spin.from) / (spin.until - spin.from),
                    hit = 2 / 3;
                // Der Koenig dreht seine Arme (kingfx.ts), die kleinen Riesen ihr ganzes Bild.
                turn = entity.kind === Types.Entities.BOSS ? 1 : Math.cos((now - spin.from) / 55);
                context.beginPath();
                context.ellipse(x, y, 40 * s, 30 * s, 0, 0, Math.PI * 2);
                context.lineWidth = s;
                if(passed < hit) {
                    context.strokeStyle = 'rgba(255, 154, 28, ' + (0.35 + 0.5 * passed) + ')';
                    context.stroke();
                } else {
                    var burst = (passed - hit) / (1 - hit);
                    context.beginPath();
                    context.ellipse(x, y, (12 + 28 * burst) * s, (9 + 21 * burst) * s, 0, 0, Math.PI * 2);
                    context.lineWidth = 3 * s;
                    context.strokeStyle = 'rgba(255, 222, 92, ' + (1 - burst) + ')';
                    context.stroke();
                }
            }
            context.translate(x, y);
            context.scale(entity.sizeFactor! * turn, entity.sizeFactor!);
            context.translate(-x, -y);
        },

        // Merkt sich das Bild lebender Figuren; true, wenn eine zerfallene Figur nicht mehr gezeichnet wird.
        holdLook: function(entity) {
            var anim = entity.currentAnimation, look = entity.lastLook;
            if(entity.isDead) {
                if(!this.gfx!.holdsDying || !look) { return false; }
                if(entity.diedAt === undefined) { entity.diedAt = this.game.currentTime; }
                return this.game.currentTime - entity.diedAt >= (entity.boss || entity.kind === Types.Entities.BOSS ? 1500 : 700);
            }
            // die weisse Trefferkopie (hurt) zaehlt nicht
            if(anim && entity.sprite && !entity.frog && (entity.sprite as unknown) !== entity.hurtSprite) {
                if(!look) { look = entity.lastLook = {sprite: entity.sprite, name: '', currentFrame: {x: 0, y: 0, index: 0}}; }
                look.sprite = entity.sprite;
                look.name = anim.name;
                look.currentFrame.x = anim.currentFrame.x;
                look.currentFrame.y = anim.currentFrame.y;
                look.currentFrame.index = anim.currentFrame.index;
            }
            return false;
        },

        // Nach allen Figuren und Daechern: andere Spieler im Umkreis von 5 Feldern, am PC wie bisher alle samt eigenem.
        drawPlayerNames: function() {
            var self = this, game = this.game, hero = game.player, desktop = !this.mobile && !this.tablet;
            game.forEachVisibleEntityByDepth(function(entity) {
                if(!(entity instanceof Player) || !entity.isLoaded || entity.isDead || entity.caught?.kind === 'held') { return; }
                var own = entity.id === game.playerId;
                if(!own && self.veil && self.veil(entity)) { return; }
                if(desktop || (!own && hero && Math.max(Math.abs(entity.gridX - hero.gridX), Math.abs(entity.gridY - hero.gridY)) <= 5)) {
                    self.drawEntityName(entity);
                }
            });
        },

        drawEntityName: function(entity) {
            if(this.game.fogHides?.(entity.x + 8, entity.y + 8)) { return; }
            this.context.save();
            // Die eigene Figur blendet mit NaN ein (die Uhr laeuft beim Beitritt noch nicht); das Canvas uebergeht den Wert.
            if(this.gfx && entity.isFading) { this.gfx.labels.globalAlpha = entity.fadingAlpha!; }
            var unseen = this.veil ? this.veil(entity) : 0;
            if(unseen) {
                this.context.globalAlpha = unseen;
                if(this.gfx) { this.gfx.labels.globalAlpha = unseen; }
            }
            if(entity.name && (entity instanceof Player || entity.label)) {
                var color = (entity.id === this.game.playerId) ? "#fcda5c" : "white";
                this.drawText(entity instanceof Player ? entity.name : tr(entity.name),
                              (entity.x + 8) * this.scale,
                              // nur Spieler haben nameOffsetY; bei Figuren und Schafen ueber dem Bild
                              (entity.y + (entity.nameOffsetY === undefined ? (entity.sprite ? entity.sprite.offsetY : -8) : entity.nameOffsetY)) * this.scale,
                              true,
                              color);
            }
            if(this.gfx) { this.gfx.labels.globalAlpha = 1; }
            this.context.restore();
        },

        drawTerrainUncached: function() {
            var self = this,
                m = this.game.map,
                tilesetwidth = this.tileset!.width / m.tilesize;

            this.game.forEachVisibleTile(function(id, index) {
                if(!m.isHighTile(id) && !m.isAnimatedTile(id)) {
                    self.drawTile(self.background, id, self.tileset!, tilesetwidth, m.width, index);
                }
            }, 1);
            if(typeof window !== 'undefined' && window.MobstacleSunnysideArt &&
               typeof this.game.forEachVisibleTileIndex === 'function') {
                this.game.forEachVisibleTileIndex(function(index) {
                    window.MobstacleSunnysideArt!.decorate(self, self.background, index, m.width);
                }, 1);
            }
            this.drawOpenDoors(this.background, m);
        },

        // Offene Haustueren: der dunkle Torbogen aus dem Kachelblatt (Portal 1681-1703, Mitte x 24,
        // Grundlinie y 1352) genau ueber das Tuerblatt kopiert, Zeile fuer Zeile in Bogenform.
        drawOpenDoors: function(ctx, m) {
            var tileset = this.tileset, s = this.scale, unit = 1,
                half = [2, 4, 6, 7, 8, 9, 10, 10, 11, 11];
            (m.homes || []).forEach(function(home) {
                var door = home.arch, row, h;
                if(!door) { return; }
                for(row = -21; row <= 7; row += 1) {
                    h = row === 7 ? 11 : half[row + 21] || 12;
                    ctx.drawImage(tileset!, (24 - h) * unit, (1352 + row) * unit, 2 * h * unit, unit,
                                  (door.x - h) * s, (door.y + row) * s, 2 * h * s, s);
                }
            });
        },

        createTerrainChunk: function(m, chunkX, chunkY, tilesetwidth) {
            var canvas: HTMLCanvasElement, ctx: Ctx | null,
                size = 8,
                startX = chunkX * size,
                startY = chunkY * size,
                self = this;

            try {
                canvas = document.createElement('canvas');
                if(!canvas || !canvas.getContext) { return null; }
                canvas.width = size * this.tilesize * this.scale;
                canvas.height = size * this.tilesize * this.scale;
                ctx = canvas.getContext('2d');
            } catch(error) {
                return null;
            }
            if(!ctx) { return null; }
            this.disableContextSmoothing(ctx);

            ctx.save();
            ctx.translate(-startX * this.tilesize * this.scale,
                -startY * this.tilesize * this.scale);
            function paint(id: unknown, tileIndex: number) {
                var tile = Number(id) - 1;
                if(!isFinite(tile) || tile === -1 ||
                    m.isHighTile(tile) || m.isAnimatedTile(tile)) { return; }
                self.drawTile(ctx!, tile, self.tileset!, tilesetwidth, m.width, tileIndex);
            }
            for(var y = startY; y < Math.min(m.height, startY + size); y += 1) {
                for(var x = startX; x < Math.min(m.width, startX + size); x += 1) {
                    var index = y * m.width + x,
                        cell = m.data[index];
                    if(Array.isArray(cell)) {
                        cell.forEach(function(id) { paint(id, index); });
                    } else {
                        paint(cell, index);
                    }
                    if(typeof window !== 'undefined' && window.MobstacleSunnysideArt)
                        window.MobstacleSunnysideArt.decorate(self, ctx, index, m.width);
                }
            }
            this.drawOpenDoors(ctx, m);
            ctx.restore();
            return canvas;
        },

        getTerrainChunk: function(m, chunkX, chunkY, tilesetwidth) {
            var key = chunkX + ':' + chunkY,
                chunk = this.terrainChunks[key],
                order = this.terrainChunkOrder;
            if(chunk) {
                order.splice(order.indexOf(key), 1);
                order.push(key);
                return chunk;
            }
            chunk = this.createTerrainChunk(m, chunkX, chunkY, tilesetwidth)!;
            if(!chunk) { return null; }
            this.terrainChunks[key] = chunk;
            order.push(key);
            if(order.length > 24) {
                delete this.terrainChunks[order.shift()!];
            }
            return chunk;
        },

        drawTerrain: function() {
            var m = this.game.map;
            if(!m || !m.isLoaded || !this.tileset) { return; }
            if(typeof document === 'undefined' || !document.createElement) {
                this.drawTerrainUncached();
                return;
            }
            if(this.terrainCacheMap !== m || this.terrainCacheData !== m.data ||
                this.terrainCacheTileset !== this.tileset ||
                this.terrainCacheScale !== this.scale) {
                this.invalidateTerrainCache();
                this.terrainCacheMap = m;
                this.terrainCacheData = m.data;
                this.terrainCacheTileset = this.tileset;
                this.terrainCacheScale = this.scale;
            }

            var size = 8,
                camera = this.camera,
                firstX = Math.max(0, camera.gridX - 1),
                firstY = Math.max(0, camera.gridY - 1),
                lastX = Math.min(m.width - 1, camera.gridX + camera.gridW),
                lastY = Math.min(m.height - 1, camera.gridY + camera.gridH),
                tilesetwidth = this.tileset.width / m.tilesize;

            for(var cy = Math.floor(firstY / size); cy <= Math.floor(lastY / size); cy += 1) {
                for(var cx = Math.floor(firstX / size); cx <= Math.floor(lastX / size); cx += 1) {
                    var chunk = this.getTerrainChunk(m, cx, cy, tilesetwidth);
                    if(!chunk) {
                        this.drawTerrainUncached();
                        return;
                    }
                    this.background.drawImage(chunk,
                        cx * size * this.tilesize * this.scale,
                        cy * size * this.tilesize * this.scale);
                }
            }
        },

        drawAnimatedTiles: function() {
            var self = this,
                m = this.game.map,
                tilesetwidth = this.tileset!.width / m.tilesize;

            this.animatedTileCount = 0;
            // Animierte Kacheln liegen auf der Figuren-Ebene: Tag/Nacht-Filter des Bodens mitnehmen,
            // sonst leuchten Wasserobjekte heller als das Wasser.
            var background = this.background && this.background.canvas;
            this.context.save();
            if(background && typeof window !== 'undefined' && window.getComputedStyle) {
                if(!(Date.now() - this.filterReadAt < 500)) {
                    this.filterReadAt = Date.now();
                    this.dayFilter = window.getComputedStyle(background).filter || 'none';
                }
                if(this.dayFilter !== 'none') { this.context.filter = this.dayFilter!; }
            }
            this.game.forEachAnimatedTile(function (tile) {
                self.drawTile(self.context, tile.id, self.tileset!, tilesetwidth, m.width, tile.index);
                self.animatedTileCount += 1;
            });
            this.context.restore();
        },

        // Sonnenstand: morgens faellt der Schatten nach links, abends nach rechts; nachts kurz und schwach.
        // Die zwei staerksten Lichter am Punkt; Schatten zeigen von ihnen weg.
        nightShadows: function(x, y) {
            var found: NightShadow[] = [];
            (this.game.lights || []).forEach(function(light) {
                var dx = x - light.x, dy = y - light.y, d = Math.sqrt(dx * dx + dy * dy), power = 1 - d / (light.radius * 1.15);
                if(power <= 0.05) { return; }
                // Das eigene Licht wirft nur einen kurzen Schatten, fremde Fackeln zaehlen mehr.
                if(d < 10) { power *= 0.45; }
                found.push({ux: d < 10 ? -0.7 : dx / d, uy: d < 10 ? 0.7 : dy / d, power: power, length: 0.45 + Math.min(0.75, d / 70)});
            });
            return found.sort(function(p, q) { return q.power - p.power; }).slice(0, 2);
        },

        // Kleine flackernde Fackel in der freien Hand.
        drawTorch: function(entity) {
            var context = this.context, s = this.scale, o = entity.orientation,
                hand = o === Types.Orientations.UP ? [1, 4] : o === Types.Orientations.LEFT ? [2, 5] :
                    o === Types.Orientations.RIGHT ? [13, 5] : [15, 4],
                x = Math.round(entity.x) + hand[0]!, y = Math.round(entity.y) + hand[1]!,
                beat = Math.floor((Date.now() + (entity.id || 0) * 97) / 110) % 3;
            function px(dx: number, dy: number, w: number, h: number, color: string) {
                context.fillStyle = color;
                context.fillRect((x + dx) * s, (y + dy) * s, w * s, h * s);
            }
            context.save();
            px(-1, 0, 3, 7, '#2a1a12');
            px(0, 0, 1, 6, '#9a6a35');
            px(-1, -1, 3, 2, '#5a4632');
            px(-2, -4 - (beat === 1 ? 1 : 0), 5, 3 + (beat === 1 ? 1 : 0), '#e2551c');
            px(-1, -5 - (beat === 2 ? 2 : 1), 3, 4, '#ff9a1c');
            px(beat - 1, -7 - (beat === 0 ? 1 : 0), 1, 2, '#ff9a1c');
            px(-1, -4, 2, 3, '#ffd94a');
            px(0, -3, 1, 2, '#fff6c0');
            context.restore();
        },

        // Eingefaerbte Kopie eines Sprites (Frost blau, Feuer rot), je Farbe einmal erzeugt.
        tinted: function(sprite, color) {
            var image = sprite.image, cache: NonNullable<DrawnSprite['tints']>, copy: NonNullable<DrawnSprite['shadowImage']> | undefined, paint: CanvasRenderingContext2D;
            if(!color || !image || !image.width || typeof document === 'undefined' || !document.createElement) { return image; }
            cache = sprite.tints || (sprite.tints = {});
            copy = cache[color];
            if(!copy || copy.source !== image) {
                copy = cache[color] = document.createElement('canvas');
                copy.source = image;
                copy.width = image.width;
                copy.height = image.height;
                paint = copy.getContext('2d')!;
                paint.drawImage(image, 0, 0);
                paint.globalCompositeOperation = 'source-atop';
                paint.globalAlpha = 0.38;
                paint.fillStyle = color;
                paint.fillRect(0, 0, copy.width, copy.height);
            }
            return copy;
        },

        sun: function() {
            var config = ((this.game.map && this.game.map.dayNight) || {}),
                day = (config.dayMinutes || 20) * 60000, total = day + (config.nightMinutes || 10) * 60000,
                t = Date.now() % total;
            var k = 2 * (window.MobstacleSun !== undefined ? window.MobstacleSun : t / day) - 1;
            return t < day || window.MobstacleSun !== undefined ?
                {lean: k * 1.3, length: 0.28 + 0.8 * Math.pow(Math.abs(k), 1.5), alpha: 0.3} : {lean: 0.35, length: 0.45, alpha: 0.18};
        },

        // Figuren werfen ihre eigene Silhouette flach auf den Boden.
        // Leerer Rand ueber dem Kopf im ersten Bild von "idle_down" (in Spielpixeln).
        headRoom: function(sprite) {
            var image = sprite.image, anim = sprite.animationData && sprite.animationData.idle_down;
            if(sprite.roomAbove !== undefined) { return sprite.roomAbove; }
            if(!anim || !image || !image.width || typeof document === 'undefined') { return 0; }
            var probe = document.createElement('canvas'), paint = probe.getContext('2d')!,
                unit = 1, w = sprite.width * unit, h = sprite.height * unit, data: Uint8ClampedArray, i: number;
            probe.width = w;
            probe.height = h;
            paint.drawImage(image, 0, anim.row * h, w, h, 0, 0, w, h);
            data = paint.getImageData(0, 0, w, h).data;
            for(i = 3; i < data.length; i += 4) {
                if(data[i]! > 128) { break; }
            }
            sprite.roomAbove = Math.floor(i / 4 / w / unit);
            return sprite.roomAbove;
        },

        drawCastShadow: function(entity, sprite, x, y, w, h, dx, dy, ox, oy, dw, dh) {
            var context = this.context, s = this.scale, image = sprite.image, footX: number, footY: number, dark: NonNullable<DrawnSprite['shadowImage']> | undefined;
            if(!image || !image.width || entity.isFading || typeof document === 'undefined' || !document.createElement) { return; }
            dark = sprite.shadowImage;
            if(!dark || dark.source !== image) {
                dark = sprite.shadowImage = document.createElement('canvas');
                dark.source = image;
                dark.width = image.width;
                dark.height = image.height;
                var paint = dark.getContext('2d')!;
                paint.drawImage(image, 0, 0);
                paint.globalCompositeOperation = 'source-in';
                paint.fillStyle = '#10101c';
                paint.fillRect(0, 0, dark.width, dark.height);
            }
            footX = dx + 8 * s;
            footY = dy + 13 * s;
            function cast(alpha: number, a: number, b: number, c: number, d: number) {
                context.save();
                context.globalAlpha = alpha;
                context.translate(footX, footY);
                context.transform(a, b, c, d, 0, 0);
                if(entity.flipSpriteX) { context.scale(-1, 1); }
                context.drawImage(dark!, x, y, w, h, entity.flipSpriteX ? -(dx + ox - footX) - dw : dx + ox - footX, dy + oy - footY, dw, dh);
                context.restore();
            }
            var one = this.figureShadow(entity.x + 8, entity.y + 11);
            if(one) { cast(one.alpha, one.a, one.b, one.c, one.d); }
        },

        // Jede Figur hat hoechstens einen Schatten: Sonne und fremde Lichter werden als Richtungen addiert.
        // So kippt er weich mit; heben sich zwei Seiten auf, verblasst er, statt doppelt zu erscheinen.
        figureShadow: function(x, y) {
            if(this.game.litArea) { return null; }
            var night = this.game.caveDark ? 1 : this.game.nightDark || 0, sun = this.sun(), day = sun.alpha * (1 - night),
                reach = Math.hypot(sun.lean, sun.length) || 1,
                // nach hinten (oben), wie bei Haeusern und Baeumen
                vx = day * sun.lean / reach, vy = -day * sun.length / reach,
                total = day, lamps = 0, length = day * reach, alpha: number, ux: number, uy: number, share: number;
            (night > 0 && this.game.lights || []).forEach(function(light) {
                var dx = x - light.x, dy = y - light.y, d = Math.sqrt(dx * dx + dy * dy),
                    // Das getragene Licht (dicht an der Figur) wirft keinen Schatten; weich, damit nichts springt.
                    power = night * Math.max(0, 1 - d / (light.radius * 1.15)) * Math.min(1, Math.max(0, (d - 8) / 12)) * 0.85;
                if(power <= 0) { return; }
                vx += power * dx / d;
                vy += power * dy / d;
                total += power;
                lamps += power;
                length += power * (0.45 + Math.min(0.75, d / 70));
            });
            alpha = Math.min(0.6, Math.hypot(vx, vy));
            if(alpha < 0.02) { return null; }
            ux = vx / Math.hypot(vx, vy);
            uy = vy / Math.hypot(vx, vy);
            length /= total;
            share = lamps / total;
            // x-Achse: bei Sonne waagerecht, bei Lampen quer zum Licht; die Hoehe der Figur faellt vom Licht weg.
            return {alpha: alpha, a: 1 - share - share * uy, b: share * ux, c: -ux * length, d: -uy * length};
        },

        // Stehende Gegenstaende im Kachelblatt (20 Spalten): [erste Kachel, Breite, Hoehe].
        shadowStamps: function() {
            if(!this.stampIndex) {
                var index: Record<number, ShadowStamp> = this.stampIndex = {};
                [[18, 3, 4], [44, 8, 8], [204, 8, 10], [1452, 8, 10], [213, 4, 5], [312, 2, 4], [98, 1, 1], [61, 1, 4], [141, 2, 4],
                 [281, 3, 5], [381, 3, 5], [601, 3, 5], [481, 2, 2], [617, 4, 5], [701, 4, 4], [737, 3, 2], [757, 3, 4], [794, 3, 6],
                 [781, 4, 5], [921, 5, 4], [885, 3, 2], [1561, 3, 5]].forEach(function(stamp, n) {
                    for(var row = 0; row < stamp[2]!; row += 1) {
                        for(var col = 0; col < stamp[1]!; col += 1) {
                            index[stamp[0]! + row * 20 + col] = {stamp: n, col: col, row: row};
                        }
                    }
                });
            }
            return this.stampIndex;
        },

        // Gegenstaende rund um die Kamera, je einer als eigene Silhouette.
        shadowObjects: function() {
            var m = this.game.map, camera = this.camera, key = camera.gridX + ',' + camera.gridY, index = this.shadowStamps(),
                size = m.tilesize * this.scale, unit = m.tilesize * (1),
                columns = this.tileset!.width / unit, found: Record<string, [number, number, number][]> = {}, self = this, gx: number, gy: number;
            if(this.objectKey === key && this.objectData === m.data) { return this.objectList; }
            this.objectKey = key;
            this.objectData = m.data;
            function collect(id: number) {
                var part = index[id];
                if(!part) { return; }
                var name = part.stamp + ':' + (gx - part.col) + ':' + (gy - part.row);
                (found[name] || (found[name] = [])).push([gx, gy, id]);
            }
            for(gy = Math.max(0, camera.gridY - 10); gy < Math.min(m.height, camera.gridY + camera.gridH + 10); gy += 1) {
                for(gx = Math.max(0, camera.gridX - 8); gx < Math.min(m.width, camera.gridX + camera.gridW + 8); gx += 1) {
                    var tile = m.data[gy * m.width + gx];
                    if(Array.isArray(tile)) { tile.forEach(collect); } else if(tile) { collect(tile); }
                }
            }
            // Silhouetten je Kachelkombination nur einmal bauen (iOS-Canvas-Speicher)
            if(this.shapeTileset !== this.tileset || this.shapeSize !== size) {
                this.shapeTileset = this.tileset;
                this.shapeSize = size;
                this.shapes = Object.create(null);
                this.shapeFeet = Object.create(null);
            }
            this.objectList = Object.keys(found).map(function(name) {
                var cells = found[name]!, xs = cells.map(function(c) { return c[0]; }), ys = cells.map(function(c) { return c[1]; }),
                    x0 = Math.min.apply(Math, xs), y0 = Math.min.apply(Math, ys),
                    w = Math.max.apply(Math, xs) - x0 + 1, h = Math.max.apply(Math, ys) - y0 + 1,
                    combo = cells.map(function(c) { return (c[0] - x0) + ':' + (c[1] - y0) + ':' + c[2]; }).join(),
                    shape = self.shapes[combo], paint: CanvasRenderingContext2D;
                if(shape) { return {image: shape, x: x0 * 16, y: y0 * 16, w: w * 16, h: h * 16, foot: self.shapeFeet[combo]!}; }
                shape = self.shapes[combo] = document.createElement('canvas');
                shape.width = w * size;
                shape.height = h * size;
                paint = shape.getContext('2d')!;
                paint.imageSmoothingEnabled = false;
                cells.forEach(function(c) {
                    paint.drawImage(self.tileset!, ((c[2] - 1) % columns) * unit, Math.floor((c[2] - 1) / columns) * unit, unit, unit,
                                    (c[0] - x0) * size, (c[1] - y0) * size, size, size);
                });
                paint.globalCompositeOperation = 'source-in';
                paint.fillStyle = '#0a0a18';
                paint.fillRect(0, 0, shape.width, shape.height);
                // Fusspunkt am sichtbaren Bild: unter vielen Baeumen ist die Kachel leer, der Schatten hinge sonst in der Luft.
                // Haeuser (ab 6x6 Kacheln) behalten die Blockkante.
                var foot = self.shapeFeet[combo] = {x: w * 8, y: h * 16 - 3};
                if((w < 6 || h < 6) && paint.getImageData) {
                    var alpha = paint.getImageData(0, 0, shape.width, shape.height).data, px: number, py: number,
                        low = -1, from = shape.width, to = -1;
                    // von unten: die untersten 6 Kunstpixel bestimmen die Mitte des Stamms
                    for(py = shape.height - 1; py >= 0 && (low < 0 || py > low - 6 * self.scale); py -= 1) {
                        for(px = 0; px < shape.width; px += 1) {
                            if(alpha[(py * shape.width + px) * 4 + 3]! > 127) {
                                if(low < 0) { low = py; }
                                from = Math.min(from, px);
                                to = Math.max(to, px);
                            }
                        }
                    }
                    if(low >= 0) {
                        foot.x = (from + to + 1) / 2 / self.scale;
                        foot.y = (low + 1) / self.scale - 3;
                    }
                }
                return {image: shape, x: x0 * 16, y: y0 * 16, w: w * 16, h: h * 16, foot: foot};
            });
            return this.objectList;
        },

        drawShades: function() {
            var self = this, m = this.game.map, camera = this.camera, s = this.scale, layer: HTMLCanvasElement, paint: CanvasRenderingContext2D, sun: Sun, night: boolean, objects: ShadowObject[], left: number, top: number;
            if(!m || !m.grid || !this.tileset || typeof document === 'undefined' || !document.createElement) { return; }
            night = !!this.game.caveDark || this.game.nightDark! > 0.5;
            sun = this.sun();
            objects = this.shadowObjects();
            layer = this.shadeLayer || (this.shadeLayer = document.createElement('canvas'));
            if(layer.width !== this.canvas.width || layer.height !== this.canvas.height) {
                layer.width = this.canvas.width;
                layer.height = this.canvas.height;
            }
            paint = layer.getContext('2d')!;
            paint.imageSmoothingEnabled = false;
            paint.setTransform(1, 0, 0, 1, 0, 0);
            paint.globalCompositeOperation = 'source-over';
            paint.clearRect(0, 0, layer.width, layer.height);
            left = camera.x;
            top = camera.y;
            objects.forEach(function(o) {
                var footX = o.x + o.foot.x, footY = o.y + o.foot.y;
                function cast(alpha: number, a: number, b: number, c: number, d: number) {
                    paint.save();
                    paint.translate((footX - left) * s, (footY - top) * s);
                    paint.transform(a, b, c, d, 0, 0);
                    paint.drawImage(o.image, -o.foot.x * s, -o.foot.y * s, o.w * s, o.h * s);
                    paint.restore();
                }
                // Gebaeude: immer nur ein kurzer Schatten hinter dem Haus, leicht vom Licht weg.
                // Gekippt wuerde ihre breite Silhouette als harte Flaeche davor und daneben liegen.
                if(o.w >= 96 && o.h >= 96) {
                    var light = night && self.nightShadows(footX, footY - 4)[0];
                    cast(night ? 0.4 : sun.alpha, 1, 0, -0.12 * (night ? (light ? light.ux : 0) : sun.lean), 1.1);
                } else if(night) {
                    self.nightShadows(footX, footY - 4).forEach(function(l) {
                        cast(Math.min(0.55, 0.8 * l.power), -l.uy, l.ux, -l.ux * l.length * 0.7, -l.uy * l.length * 0.7);
                    });
                } else {
                    // hinter dem Gegenstand: nach oben gekippt, ragt ueber Dach bzw. Krone und zur Sonnenseite hinaus
                    cast(sun.alpha, 1, 0, -sun.lean * 0.4, 1 + sun.length * 0.22);
                }
            });
            paint.globalCompositeOperation = 'destination-out';
            objects.forEach(function(o) {
                paint.drawImage(o.image, (o.x - left) * s, (o.y - top) * s, o.w * s, o.h * s);
            });
            // die Silhouetten sind voll deckend: einmal stanzen genuegt
            this.context.save();
            this.context.globalAlpha = night ? 0.42 : sun.alpha;
            this.context.drawImage(layer, left * s, top * s);
            this.context.restore();
        },

        drawHighTiles: function(ctx) {
            var self = this,
                m = this.game.map,
                tilesetwidth = this.tileset!.width / m.tilesize;

            this.highTileCount = 0;
            this.game.forEachVisibleTile(function (id, index) {
                if(m.isHighTile(id)) {
                    self.drawTile(ctx, id, self.tileset!, tilesetwidth, m.width, index);
                    self.highTileCount += 1;
                }
            }, 1);
        },

        drawBackground: function(ctx, color) {
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        },

        drawFPS: function() {
            var nowTime = new Date(),
                diffTime = nowTime.getTime() - this.lastTime.getTime();

            if (diffTime >= 1000) {
                this.realFPS = this.frameCount;
                this.frameCount = 0;
                this.lastTime = nowTime;
            }
            this.frameCount++;

            this.drawText("FPS: " + this.realFPS, 30, 30, false);
        },

        drawDebugInfo: function() {
            if(this.isDebugInfoVisible) {
                this.drawFPS();
                this.drawText("A: " + this.animatedTileCount, 100, 30, false);
                this.drawText("H: " + this.highTileCount, 140, 30, false);
            }
        },

        drawCombatInfo: function() {
            var self = this;

            switch(this.scale) {
                case 2: this.setFontSize(20); break;
                case 3: this.setFontSize(30); break;
            }
            var context = this.gfx ? this.gfx.labels : this.context;
            this.game.infoManager.forEachInfo(function(info) {
                if(self.game.fogHides?.(info.x + 8, info.y)) { return; }
                context.save();
                context.globalAlpha = info.opacity;
                self.drawText(info.value, (info.x + 8) * self.scale, Math.floor(info.y * self.scale), true, info.fillColor, info.strokeColor);
                context.restore();
            });
            this.initFont();
        },

        setCameraView: function(ctx) {
            ctx.translate(-this.camera.x * this.scale, -this.camera.y * this.scale);
        },

        clearScreen: function(ctx) {
            ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        },

        getPlayerImage: function() {
            var canvas = document.createElement('canvas'),
                ctx = canvas.getContext('2d')!,
                os = 1,
                player = this.game.player!,
                sprite = player.getArmorSprite(),
                spriteAnim = sprite.animationData["idle_down"]!,
                row = spriteAnim.row,
                w = sprite.width * os,
                h = sprite.height * os,
                y = row * h,
                // unbewaffnet: nur die Figur
                weapon = this.game.sprites[this.game.player!.getWeaponName()!],
                shadow = this.game.shadows["small"]!,
                sw = shadow.width * os,
                sh = shadow.height * os,
                ox = -sprite.offsetX * os,
                oy = -sprite.offsetY * os;

            canvas.width = w;
            canvas.height = h;

            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(shadow.image, 0, 0, sw, sh, ox, oy, sw, sh);
            ctx.drawImage(sprite.image, 0, y, w, h, 0, 0, w, h);
            if(weapon) {
                var ww = weapon.width * os, wh = weapon.height * os;
                ctx.drawImage(weapon.image, 0, wh * row, ww, wh,
                    (weapon.offsetX - sprite.offsetX) * os, (weapon.offsetY - sprite.offsetY) * os, ww, wh);
            }

            return canvas.toDataURL("image/png");
        },

        // HD-2D-Ebene an oder ab: danach liegen die hohen Kacheln wieder dort, wo das alte Bild sie erwartet.
        setGfx: function(gfx) {
            this.gfx = gfx;
            this.filterReadAt = 0;
            this.initFont();
            this.clearScreen(this.foreground);
            if(this.game.started) { this.renderStaticCanvases(); }
        },

        renderStaticCanvases: function() {
            this.staticVersion += 1;
            this.clearScreen(this.background);
            if(this.background && typeof this.background.fillRect === 'function') {
                this.drawBackground(this.background, '#263c30');
            }
            this.background.save();
                this.setCameraView(this.background);
                this.drawTerrain();
            this.background.restore();

            if(this.mobile || this.tablet || this.gfx) {
                this.clearScreen(this.foreground);
                this.foreground.save();
                    this.setCameraView(this.foreground);
                    this.drawHighTiles(this.foreground);
                    // mobil auf der Vordergrund-Ebene, sonst verdecken die hohen Kacheln das Kreuz
                    this.drawClinicSign(this.foreground);
                this.foreground.restore();
            }
        },

        syncCameraToPlayer: function() {
            var game = this.game, camera = this.camera;
            if(!game || !game.started || !game.player || game.player.isDead ||
               !camera || !camera.getCenteredPosition) { return false; }
            if(game.camera !== camera) { game.camera = camera; }
            var centered = camera.getCenteredPosition(game.player);
            if(camera.x === centered.x && camera.y === centered.y) { return false; }
            if(game.updater && typeof game.updater.updateCameraView === 'function') {
                return game.updater.updateCameraView(centered.x, centered.y);
            }
            camera.setPosition(centered.x, centered.y);
            this.renderStaticCanvases();
            return true;
        },

        // Nach einem Abbruch mitten im Bild: offene save() schliessen, sonst verschiebt sich jedes weitere Bild.
        recoverContexts: function() {
            [this.context, this.gfx && this.gfx.labels].forEach(function(context) {
                for(var i = 0; context && i < 16; i++) { context.restore(); }
            });
        },

        renderFrame: function() {
            this.syncCameraToPlayer();
            if(!this.gfx) {
                this.paintFrame();
                return;
            }
            var labels = this.gfx.labels;
            this.gfx.prepare();
            labels.save();
            this.setCameraView(labels);
            this.paintFrame();
            labels.restore();
            // frame() kann die Ebene abschalten
            if(!this.mobile && !this.tablet) {
                this.drawCursor();
                this.drawDebugInfo();
            }
            this.gfx.frame();
        },

        paintFrame: function() {
            // Schmale und Tablet-Bildschirme: hohe Kacheln liegen auf der Vordergrund-Ebene, kein Mauszeiger.
            var small = this.mobile || this.tablet;
            this.clearScreen(this.context);

            this.context.save();
                this.setCameraView(this.context);
                this.drawAnimatedTiles();
                this.drawCoast();
                this.shadeWater();
                if(this.game.started) {
                    this.drawSelectedCell();
                    if(!small) { this.drawTargetCell(); }
                }
                if(!small) { this.drawPathingCells(); }
                this.drawDock();
                if((!this.gfx || !this.gfx.ownShadows) && !this.game.litArea) { this.drawShades(); }
                this.drawHomes(false);
                this.drawArena?.(false);
                this.drawPen(false);
                this.drawMarks();
                this.drawWebs();
                this.drawWitchHouse?.(false);
                this.drawEntities();
                KingFx.draw(this);
                this.drawHomes(true);
                this.drawArena?.(true);
                this.drawPen(true);
                this.drawDragon();
                this.drawWitchHouse?.(true);
                this.drawWitch();
                this.drawComets();
                this.drawFireballs();
                this.drawCombatInfo();
                if(!small && !this.gfx) {
                    this.drawHighTiles(this.context);
                    this.drawClinicSign();
                }
                this.drawPlayerNames();
            this.context.restore();

            // mit Effekten zeichnet renderFrame beides auf die scharfe Ebene
            if(small || this.gfx) { return; }
            this.drawCursor();
            this.drawDebugInfo();
        }
    });

    var getX = function(id: number, w: number) {
        if(id == 0) {
            return 0;
        }
        return (id % w == 0) ? w - 1 : (id % w) - 1;
    };

export default Renderer;
