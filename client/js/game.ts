import nextFrame from './frames.js';
import {markBubble} from './i18n/i18n.js';
import Class from './lib/class.js';
import InfoManager from './infomanager.js';
import BubbleManager, {bubbleTime} from './bubble.js';
import Renderer from './renderer.js';
import Map from './map.js';
import Animation from './animation.js';
import Sprite from './sprite.js';
import AnimatedTile from './tile.js';
import Warrior from './warrior.js';
import GameClient from './gameclient.js';
import AudioManager from './audio.js';
import Updater from './updater.js';
import Transition from './transition.js';
import Pathfinder from './pathfinder.js';
import Item from './item.js';
import Mob from './mob.js';
import Npc from './npc.js';
import Player from './player.js';
import Character from './character.js';
import Chest from './chest.js';
import Mobs from './mobs.js';
import Exceptions from './exceptions.js';
import config from './config.js';
import Flame from './flame.js';
import * as KingFx from './kingfx.js';
import * as HexFx from './hexfx.js';
import Fireball from './fireball.js';
import Reconnect from './reconnect.js';
import type {App, Achievement, Jewels} from './app.js';
import type {Controls} from './controls.js';
import type {GameClient as GameClientType, QuestSpot} from './gameclient.js';
import type {Player as PlayerType} from './player.js';
import type {Character as CharacterType, Point as PathStep} from './character.js';
import type {Entity} from './entity.js';
import type {Item as ItemType} from './item.js';
import type {Npc as NpcType} from './npc.js';
import type {Mob as MobType} from './mob.js';
import type {Chest as ChestType} from './chest.js';
import type {GameMap, Checkpoint} from './map.js';
import type {Sprite as SpriteType} from './sprite.js';
import type {BubbleManager as BubbleManagerType} from './bubble.js';
import type {AudioManager as AudioManagerType} from './audio.js';
import type {Updater as UpdaterType} from './updater.js';
import type {Renderer as RendererType, Drawn, DrawnSprite, Box, Blast, WitchPotion} from './renderer.js';
import type Storage from './storage.js';

type Point = {x: number; y: number};
type Span = {from: number; until: number};
// Zusatzfelder, die Spiel und Server an die Figuren haengen.
interface Extras {
    serverPosition?: Point;
    isDying?: boolean;
    passable?: boolean;
    wasDropped?: boolean;
    dropX?: number;
    dropY?: number;
    voiced?: boolean;
    jewels?: Jewels;
}
// Irgendetwas auf der Karte. Welche Methoden es wirklich hat, klaeren die instanceof-Abfragen.
export type Thing = CharacterType & Drawn & Extras;
export type GamePlayer = PlayerType & Drawn & Extras & {
    isOnPlateau?: boolean;
    lastCheckpoint?: Checkpoint | null;
};
type Grid<T> = T[][];
type Cell = Record<string, Thing>;
type Items = Record<string, ItemType & Thing>;
// x/y setzt initAnimatedTiles direkt nach dem Anlegen.
type Tile = AnimatedTile & {x: number; y: number};
type FlameSpot = {x: number; y: number; flame: InstanceType<typeof Flame>};
type Mark = {x: number; y: number; from: number; impact: number; until: number; flames: FlameSpot[]};
type Ball = InstanceType<typeof Fireball>;
type AchievementEntry = Achievement & {id: number; hidden?: boolean};

export interface Game {
    app: App;
    ready: boolean;
    started: boolean;
    hasNeverStarted: boolean;
    isStopped?: boolean;
    renderer: RendererType;
    updater: UpdaterType;
    pathfinder: Pathfinder;
    chatinput: HTMLElement | null;
    bubbleManager: BubbleManagerType;
    audioManager: AudioManagerType;
    client: GameClientType;
    controls: Controls;
    storage: Storage;
    camera: RendererType['camera'];
    map: GameMap;
    player: GamePlayer;
    playerId: number;
    username: string;
    host: string;
    port: number | string;
    entities: Record<string, Thing>;
    deathpositions: Record<string, Point>;
    // Die Gitter legt run() an, sobald die Karte da ist.
    entityGrid: Grid<Cell>;
    pathingGrid: Grid<number>;
    renderingGrid: Grid<Cell>;
    itemGrid: Grid<Items>;
    currentCursor: SpriteType | null;
    currentCursorOrientation?: number;
    mouse: Point;
    zoningQueue: Point[];
    previousClickPosition: Partial<Point>;
    selectedX: number;
    selectedY: number;
    selectedCellVisible: boolean;
    targetColor: string;
    targetCellVisible: boolean;
    hoveringTarget: boolean;
    hoveringMob: boolean;
    hoveringItem: boolean;
    hoveringNpc?: boolean;
    hoveringChest?: boolean;
    hoveringCauldron?: boolean;
    hoveringCollidingTile: boolean;
    hoveringPlateauTile?: boolean;
    lastHovered?: Thing | null;
    infoManager: InfoManager;
    currentZoning: Transition | null;
    zoningOrientation: number;
    cursors: Record<string, SpriteType | undefined>;
    sprites: Record<string, DrawnSprite | undefined>;
    shadows: Record<string, SpriteType | undefined>;
    spriteNames: string[];
    targetAnimation: Animation;
    sparksAnimation: Animation;
    animatedTiles: Tile[] | null;
    animatedTilesMap?: GameMap;
    animatedTilesData?: GameMap['data'];
    debugPathing: boolean;
    fireballs: Ball[];
    marks: Mark[];
    hexes: HexFx.Hex[];
    blasts?: Blast[];
    witchPotions?: WitchPotion[];
    questSpots?: QuestSpot[];
    lights?: (Point & {radius: number})[];
    nightDark?: number;
    caveDark?: boolean;
    litArea?: boolean;
    nightCovered?: boolean;
    /** Nebel am Ort der eigenen Figur, 0..1 (fog.ts). */
    fogNow?: number;
    /** Liegt der Weltpunkt unsichtbar im Nebel? */
    fogHides?: (x: number, y: number) => boolean;
    currentTime: number;
    mana: number;
    potionCount?: number;
    jewelCount?: number;
    jewels?: Jewels | null;
    spellName?: string | null;
    reloadTimer?: ReturnType<typeof setInterval>;
    obsoleteEntities?: Thing[] | null;
    achievements: Record<string, AchievementEntry>;
    gamestart_callback: () => void;
    disconnect_callback?: (message: string | undefined, canResume: boolean) => void;
    playerdeath_callback: () => void;
    playerhp_callback?: (hp: number, maxHp: number) => void;
    playerhurt_callback?: () => void;
    equipment_callback?: () => void;
    nbplayers_callback?: (worldPlayers: number, totalPlayers: number | null | undefined) => void;
    notification_callback?: (message: string) => void;
    invincible_callback: () => void;
    unlock_callback?: (id: number, name: string, description: string) => void;

    setup(bubbleContainer: string, canvas: HTMLElement | null, background: HTMLElement | null,
        foreground: HTMLElement | null, input: HTMLElement | null): void;
    setStorage(storage: Storage): void;
    setRenderer(renderer: RendererType): void;
    setUpdater(updater: UpdaterType): void;
    setPathfinder(pathfinder: Pathfinder): void;
    setChatInput(element: HTMLElement | null): void;
    setBubbleManager(bubbleManager: BubbleManagerType): void;
    loadMap(): void;
    initPlayer(): void;
    savePicture(): void;
    initShadows(): void;
    initCursors(): void;
    initAnimations(): void;
    initHurtSprites(): void;
    initSilhouettes(): void;
    initAchievements(): void;
    getAchievementById(id: number | string): AchievementEntry | null;
    loadSprite(name: string): void;
    loadSprites(): void;
    spritesLoaded(): boolean;
    setCursor(name: string, orientation?: number): void;
    updateCursorLogic(): void;
    reportedErrors?: Record<string, boolean>;
    reportError(error: unknown): void;
    guard(step: () => void): void;
    focusPlayer(): void;
    // Die Truhe uebergibt noch Feld x/y; beides wird nicht ausgewertet.
    addEntity(entity: Thing, x?: number, y?: number): void;
    removeEntity(entity: Thing): void;
    discardEntity(entity: Thing): void;
    settleEntity(entity: Thing): void;
    refreshKnownEntity(entity: Thing, x: number, y: number): void;
    syncPlayerPosition(x: number, y: number): void;
    addItem(item: ItemType & Thing, x: number, y: number): void;
    removeItem(item: ItemType & Thing): void;
    initPathingGrid(): void;
    initEntityGrid(): void;
    initRenderingGrid(): void;
    initItemGrid(): void;
    initAnimatedTiles(): void;
    addToRenderingGrid(entity: Thing, x: number, y: number): void;
    removeFromRenderingGrid(entity: Thing, x: number, y: number): void;
    removeFromEntityGrid(entity: Thing, x: number, y: number): void;
    removeFromItemGrid(item: ItemType & Thing, x: number, y: number): void;
    removeFromPathingGrid(x: number, y: number): void;
    registerEntityDualPosition(entity: Thing): void;
    unregisterEntityPosition(entity: Thing): void;
    registerEntityPosition(entity: Thing): void;
    setServerOptions(host: string, port: number, username: string): void;
    loadAudio(): void;
    initMusicAreas(): void;
    run(started_callback: () => void): void;
    tick(): void;
    start(): void;
    stop(): void;
    entityIdExists(id: number): boolean;
    getEntityById(id: number): Thing | undefined;
    connect(started_callback: () => void): void;
    moveRemoteCharacter(entity: Thing, x: number, y: number): void;
    isReservedByServer(x: number, y: number): boolean;
    setMana(points: number): void;
    castFireball(dx?: number, dy?: number): boolean;
    castFireballAtCursor(): boolean;
    addFireball(x: number, y: number, dirX: number, dirY: number, length: number, spell?: string): void;
    updateSpins(): void;
    updateMarks(): void;
    updateFireballs(): void;
    burnEntity(entity: Thing, duration: number): void;
    createAttackLink(attacker: CharacterType, target: CharacterType): void;
    sendHello(player?: GamePlayer): void;
    getMouseGridPosition(): Point;
    makeCharacterGoTo(character: CharacterType, x: number, y: number): void;
    bumpInto(x: number, y: number): void;
    makeCharacterTeleportTo(character: Thing, x: number, y: number): void;
    faceChessBoard(character: Thing, x: number, y: number): void;
    makePlayerGoTo(x: number, y: number): void;
    makePlayerGoToItem(item: ItemType | null | undefined): void;
    makePlayerTalkTo(npc: NpcType | null | undefined): void;
    makePlayerOpenChest(chest: ChestType | null | undefined): void;
    makePlayerAttack(mob: MobType): void;
    attackMobInRange(mob: MobType | null): boolean;
    castAtTap(): boolean;
    attackAtCursor(): boolean;
    attackNearestAdjacentMob(): boolean;
    swingSword(): boolean;
    makeNpcTalk(npc: NpcType & Thing): void;
    forEachEntity(callback: (entity: Thing) => void): void;
    forEachMob(callback: (mob: MobType & Thing) => void): void;
    forEachVisibleEntityByDepth(callback: (entity: Thing) => void): void;
    forEachVisibleTileIndex(callback: (index: number) => void, extra?: number): void;
    forEachVisibleTile(callback: (id: number, index: number) => void, extra?: number): void;
    forEachAnimatedTile(callback: (tile: Tile) => void): void;
    getEntityAt(x: number, y: number): Thing | null;
    getMobAt(x: number, y: number): (MobType & Thing) | null;
    getNpcAt(x: number, y: number): (NpcType & Thing) | null;
    getChestAt(x: number, y: number): (ChestType & Thing) | null;
    getItemAt(x: number, y: number): (ItemType & Thing) | null;
    isEntityAt(x: number, y: number): boolean;
    isMobAt(x: number, y: number): boolean;
    isItemAt(x: number, y: number): boolean;
    isNpcAt(x: number, y: number): boolean;
    isChestAt(x: number, y: number): boolean;
    isCauldronAt(x: number, y: number): boolean;
    drinkFromCauldron(): boolean;
    findPath(character: CharacterType, x: number, y: number, ignoreList?: (Entity | null)[]): PathStep[];
    togglePathingGrid(): void;
    toggleDebugInfo(): void;
    movecursor(): void;
    click(): boolean;
    onCharacterUpdate(character: CharacterType): void;
    isZoningTile(x: number, y: number): boolean;
    getZoningOrientation(x: number, y: number): number;
    startZoningFrom(x: number, y: number): void;
    enqueueZoningFrom(x: number, y: number): void;
    endZoning(): void;
    isZoning(): boolean;
    resetZone(): void;
    resetCamera(): void;
    say(message: string): void;
    createBubble(id: number, message: string, typed?: unknown): void;
    destroyBubble(id: number): void;
    assignBubbles(): void;
    assignBubbleTo(character: {id: number; x: number; y: number}): void;
    restart(): void;
    onGameStart(callback: () => void): void;
    onDisconnect(callback: (message: string | undefined, canResume: boolean) => void): void;
    onPlayerDeath(callback: () => void): void;
    onPlayerHealthChange(callback: (hp: number, maxHp: number) => void): void;
    onPlayerHurt(callback: () => void): void;
    onPlayerEquipmentChange(callback: () => void): void;
    onNbPlayersChange(callback: (worldPlayers: number, totalPlayers: number | null | undefined) => void): void;
    onNotification(callback: (message: string) => void): void;
    onPlayerInvincible(callback: () => void): void;
    resize(): void;
    updateBars(): void;
    getDeadMobPosition(mobId: number): Point | undefined;
    onAchievementUnlock(callback: (id: number, name: string, description: string) => void): void;
    showProgress(counters: number[], unlocked: number[], fresh: number[]): void;
    showNotification(message: string): void;
    removeObsoleteEntities(): void;
    updateCursor(): void;
    updatePlateauMode(): void;
    updatePlayerCheckpoint(): void;
    forEachEntityAround(x: number, y: number, r: number, callback: (entity: Thing) => void): void;
}


    var Game = Class.extend<Game, [app: App]>({
        init: function(this: Game, app) {
            this.app = app;
            this.app.config = config;
            this.ready = false;
            this.started = false;
            this.hasNeverStarted = true;

            this.renderer = null!;
            this.updater = null!;
            this.pathfinder = null!;
            this.chatinput = null;
            this.bubbleManager = null!;
            this.audioManager = null!;

            this.player = new Warrior("player", "") as GamePlayer;

            this.entities = {};
            this.deathpositions = {};
            this.entityGrid = null!;
            this.pathingGrid = null!;
            this.renderingGrid = null!;
            this.itemGrid = null!;
            this.currentCursor = null;
            this.mouse = { x: 0, y: 0 };
            this.zoningQueue = [];
            this.previousClickPosition = {};

            this.selectedX = 0;
            this.selectedY = 0;
            this.selectedCellVisible = false;
            this.targetColor = "rgba(255, 255, 255, 0.5)";
            this.targetCellVisible = true;
            this.hoveringTarget = false;
            this.hoveringMob = false;
            this.hoveringItem = false;
            this.hoveringCollidingTile = false;

            this.infoManager = new InfoManager(this);

            this.currentZoning = null;

            this.cursors = {};

            this.sprites = {};

            this.animatedTiles = null;

            this.debugPathing = false;
            this.fireballs = [];
            this.hexes = [];
            this.marks = [];
            this.mana = 0;

            this.spriteNames = ["hand", "sword", "loot", "target", "talk", "sparks", "shadow16", "rat", "skeleton", "skeleton2", "spectre", "boss", "deathknight",
                                "ogre", "crab", "snake", "eye", "bat", "spider", "spiderboss", "goblin", "witch", "wizard", "guard", "king", "villagegirl", "villager", "coder", "agent", "rick", "scientist", "nyan", "priest",
                                "sorcerer", "octocat", "beachnpc", "forestnpc", "desertnpc", "lavanpc", "sheep", "blacksheep", "lumberjack", "log", "wood", "leo", "leobeach", "leosword", "leoarmor", "chick", "hen", "rooster", "clotharmor", "leatherarmor", "mailarmor",
                                "platearmor", "redarmor", "goldenarmor", "firefox", "death", "sword1", "axe", "chest",
                                "sword2", "redsword", "bluesword", "goldensword", "item-sword2", "item-axe", "item-redsword", "item-bluesword", "item-goldensword", "item-leatherarmor", "item-mailarmor",
                                "item-platearmor", "item-redarmor", "item-goldenarmor", "item-flask", "item-gold", "item-cake", "item-burger", "morningstar", "item-morningstar", "item-firepotion", "item-invispotion", "item-manapotion", "champion", "chainarmor", "steelarmor", "spikedarmor", "item-chainarmor", "item-steelarmor", "item-spikedarmor", "item-ring-health", "item-ring-mana", "item-ring-knockback", "item-ring-speed", "item-amulet-health", "item-amulet-mana", "item-amulet-knockback", "item-amulet-speed", "item-scroll-fire", "item-scroll-ice", "item-scroll-bolt"];
        },

        setup: function($bubbleContainer, canvas, background, foreground, input) {
            this.setBubbleManager(new BubbleManager($bubbleContainer));
            this.setRenderer(new Renderer(this, canvas as HTMLCanvasElement, background as HTMLCanvasElement, foreground as HTMLCanvasElement));
            this.setChatInput(input);
        },

        setStorage: function(storage) {
            this.storage = storage;
        },

        setRenderer: function(renderer) {
            this.renderer = renderer;
        },

        setUpdater: function(updater) {
            this.updater = updater;
        },

        setPathfinder: function(pathfinder) {
            this.pathfinder = pathfinder;
        },

        setChatInput: function(element) {
            this.chatinput = element;
        },

        setBubbleManager: function(bubbleManager) {
            this.bubbleManager = bubbleManager;
        },

        loadMap: function() {
            var self = this;

            this.map = new Map(this);

            this.map.ready(function() {
                self.renderer.setTileset(self.map.tileset!);
            });
        },

        initPlayer: function() {
            if(this.map && this.map.voyage) { this.storage.enterWorld(this.map.voyage); }
            const hero = this.storage.hero(this.username);
            if(hero) {
                this.player.setSpriteName(hero.armor);
                this.player.setWeaponName(hero.weapon || null);
            } else if(this.map && this.map.voyage > 1) {
                // nach einer Weltfahrt beginnt man ohne Waffe
                this.player.setWeaponName(null);
            }

            this.player.setSprite(this.sprites[this.player.getSpriteName()]!);
            this.player.idle();
        },

        // Bild und Ausruestung des Helden fuer den Startbildschirm merken.
        savePicture: function() {
            // Waffe blinkt gerade: ihr eigenes Ende speichert gleich beides.
            if((this.player as GamePlayer).weaponSwitching) { return; }
            this.storage.savePlayer(this.renderer.getPlayerImage(),
                                    this.player.getArmorName(),
                                    this.player.getWeaponName() || '');
        },

        initShadows: function() {
            this.shadows = {};
            this.shadows["small"] = this.sprites["shadow16"];
        },

        initCursors: function() {
            this.cursors["hand"] = this.sprites["hand"];
            this.cursors["sword"] = this.sprites["sword"];
            this.cursors["loot"] = this.sprites["loot"];
            this.cursors["target"] = this.sprites["target"];
            this.cursors["talk"] = this.sprites["talk"];
        },

        initAnimations: function() {
            this.targetAnimation = new Animation("idle_down", 4, 0, 16, 16);
            this.targetAnimation.setSpeed(50);

            this.sparksAnimation = new Animation("idle_down", 6, 0, 16, 16);
            this.sparksAnimation.setSpeed(120);
        },

        initHurtSprites: function() {
            var self = this;

            Types.forEachArmorKind(function(kind, kindName) {
                self.sprites[kindName]!.createHurtSprite();
            });
        },

        initSilhouettes: function() {
            var self = this;

            Types.forEachMobOrNpcKind(function(kind, kindName) {
                self.sprites[kindName]!.createSilhouette();
            });
            self.sprites["chest"]!.createSilhouette();
            self.sprites["item-cake"]!.createSilhouette();
        },

        initAchievements: function() {
            var self = this;

            this.achievements = {
                A_TRUE_WARRIOR: {
                    id: 1,
                    name: "Echter Krieger",
                    desc: "Finde eine neue Waffe"
                },
                INTO_THE_WILD: {
                    id: 2,
                    name: "In die Wildnis",
                    desc: "Verlasse das Dorf"
                },
                ANGRY_RATS: {
                    id: 3,
                    name: "Rattenplage",
                    desc: "Besiege 10 Ratten"
                },
                SMALL_TALK: {
                    id: 4,
                    name: "Plauderei",
                    desc: "Sprich mit einer Figur"
                },
                FAT_LOOT: {
                    id: 5,
                    name: "Fette Beute",
                    desc: "Finde eine neue Rüstung"
                },
                UNDERGROUND: {
                    id: 6,
                    name: "Unter Tage",
                    desc: "Erkunde eine Höhle"
                },
                AT_WORLDS_END: {
                    id: 7,
                    name: "Am Ende der Welt",
                    desc: "Erreiche die Südküste"
                },
                COWARD: {
                    id: 8,
                    name: "Hasenfuß",
                    desc: "Entkomme einem Gegner"
                },
                TOMB_RAIDER: {
                    id: 9,
                    name: "Grabräuber",
                    desc: "Finde den Friedhof"
                },
                SKULL_COLLECTOR: {
                    id: 10,
                    name: "Schädelsammler",
                    desc: "Besiege 10 Skelette"
                },
                NINJA_LOOT: {
                    id: 11,
                    name: "Beutedieb",
                    desc: "Schnapp dir fremde Beute"
                },
                NO_MANS_LAND: {
                    id: 12,
                    name: "Niemandsland",
                    desc: "Durchquere die Wüste"
                },
                HUNTER: {
                    id: 13,
                    name: "Jäger",
                    desc: "Besiege 50 Gegner"
                },
                STILL_ALIVE: {
                    id: 14,
                    name: "Unverwüstlich",
                    desc: "Kehre fünfmal zurück"
                },
                MEATSHIELD: {
                    id: 15,
                    name: "Prellbock",
                    desc: "Stecke 5000 Schaden ein"
                },
                HOT_SPOT: {
                    id: 16,
                    name: "Heißes Pflaster",
                    desc: "Betritt die Vulkanberge"
                },
                HERO: {
                    id: 17,
                    name: "Held",
                    desc: "Besiege den Endboss"
                },
                FOXY: {
                    id: 18,
                    name: "Fuchsig",
                    desc: "Finde das Fuchskostüm",
                    hidden: true
                },
                FOR_SCIENCE: {
                    id: 19,
                    name: "Für die Wissenschaft",
                    desc: "Finde den Kuchen",
                    hidden: true
                },
                RICKROLLD: {
                    id: 20,
                    name: "Gesangsstunde",
                    desc: "Nimm Gesangsunterricht",
                    hidden: true
                },
                RAT_KING: {id: 21, name: "Rattenkönig", desc: "Besiege 50 Ratten"},
                BONE_BREAKER: {id: 22, name: "Knochenbrecher", desc: "Besiege 50 Skelette"},
                LEGEND: {id: 23, name: "Legende", desc: "Besiege 200 Gegner"},
                PHOENIX: {id: 24, name: "Phönix", desc: "Kehre 15-mal zurück"},
                DAVID: {id: 25, name: "David gegen Goliath", desc: "Besiege deinen ersten Boss"},
                NEW_WORLD: {id: 26, name: "Neue Welt entdeckt!", desc: "Segle als König zur nächsten Insel"},
                QUAK: {id: 27, name: "Quaaak", desc: "Werde zur Kröte"},
                WORLD_TRAVELLER: {id: 28, name: "Weltenbummler", desc: "Sieh drei verschiedene Welten"},
                SHEPHERD: {id: 29, name: "Schäfer", desc: "Bring die Schafe des Schafhirten heim"},
                CHESS_FIRST: {id: 30, name: "Erste Schachpartie", desc: "Spiele eine Partie Schach"},
                CHESS_MASTER: {id: 31, name: "Schachgroßmeister", desc: "Gewinne dreimal im Schach"},
                MASTERMIND: {id: 32, name: "Mastermind", desc: "Finde im Memory 10 Paare in einer Partie und gewinne"},
                BLACKJACK_CHAMPION: {id: 33, name: "BlackJack Champion", desc: "Gewinne 1000 Gold beim Black Jack"}
            };

            for(const key in this.achievements) {
                const obj = this.achievements[key]!;
                if(!obj.hidden) {
                    obj.hidden = false;
                }
            }

            this.app.initAchievementList(this.achievements);
        },

        getAchievementById: function(id) {
            var found = null;
            for(const key in this.achievements) {
                const achievement = this.achievements[key]!;
                if(achievement.id === parseInt(id as string)) {
                    found = achievement;
                }
            }
            return found;
        },

        loadSprite: function(name) {
            this.sprites[name] = new Sprite(name, 1);
        },

        loadSprites: function() {
            this.sprites = {};
            var custom=window.MobstaclePublishedSprites || {};
            this.spriteNames.concat(Object.keys(custom).filter(function(k){return /^custom_[a-f0-9]{32}$/.test(k);})).forEach(this.loadSprite,this);
        },

        spritesLoaded: function() {
            if(Object.values(this.sprites || {}).some(function(sprite) { return !sprite!.isLoaded; })) {
                return false;
            }
            return true;
        },

        setCursor: function(name, orientation) {
            if(name in this.cursors) {
                this.currentCursor = this.cursors[name]!;
                this.currentCursorOrientation = orientation;
            } else {
                console.error("Unknown cursor name :"+name);
            }
        },

        updateCursorLogic: function() {
            if(this.hoveringCollidingTile && this.started) {
                this.targetColor = "rgba(255, 50, 50, 0.5)";
            }
            else {
                this.targetColor = "rgba(255, 255, 255, 0.5)";
            }

            if(this.hoveringMob && this.started) {
                this.setCursor("sword");
                this.hoveringTarget = false;
                this.targetCellVisible = false;
            }
            else if((this.hoveringNpc || this.hoveringCauldron) && this.started) {
                this.setCursor("talk");
                this.hoveringTarget = false;
                this.targetCellVisible = false;
            }
            else if((this.hoveringItem || this.hoveringChest) && this.started) {
                this.setCursor("loot");
                this.hoveringTarget = false;
                this.targetCellVisible = true;
            }
            else {
                this.setCursor("hand");
                this.hoveringTarget = false;
                this.targetCellVisible = true;
            }
        },

        focusPlayer: function() {
            this.renderer.camera.focusEntity(this.player);
        },

        addEntity: function(entity) {
            var self = this;

            if(this.entities[entity.id] === undefined) {
                this.entities[entity.id] = entity;
                this.registerEntityPosition(entity);

                if(!(entity instanceof Item && entity.wasDropped)
                && !(this.renderer.mobile || this.renderer.tablet)) {
                    entity.fadeIn(this.currentTime);
                }
            }
            else {
                console.error("This entity already exists : " + entity.id + " ("+entity.kind+")");
            }
        },

        removeEntity: function(entity) {
            if(this.entities[entity.id] !== entity) {
                return;
            }
            if(entity instanceof Character) {
                entity.forEachAttacker(function(attacker) {
                    attacker.disengage();
                });
                if(entity !== this.player) {
                    entity.removeTarget();
                }
            }
            if(this.player && this.player.target === entity) {
                this.player.disengage();
            }
            this.unregisterEntityPosition(entity);
            delete this.entities[entity.id];
        },

        discardEntity: function(entity) {
            if(entity instanceof Item) {
                this.removeItem(entity);
            } else {
                this.removeEntity(entity);
            }
        },

        settleEntity: function(entity) {
            var position = entity.serverPosition;

            if(position && (entity.gridX !== position.x || entity.gridY !== position.y)) {
                entity.path = null;
                entity.newDestination = null;
                entity.movement.stop();
                this.makeCharacterTeleportTo(entity, position.x, position.y);
                entity.nextGridX = -1;
                entity.nextGridY = -1;
                entity.idle();
            }
        },

        refreshKnownEntity: function(entity, x, y) {
            if(entity instanceof Character && !entity.isMoving()) {
                entity.serverPosition = {x: x, y: y};
                this.settleEntity(entity);
            }
        },

        syncPlayerPosition: function(x, y) {
            var player = this.player,
                distance;

            if(!player || player.isDead) { return; }
            distance = Math.max(Math.abs(player.gridX - x), Math.abs(player.gridY - y));
            player.path = null;
            player.newDestination = null;
            player.interrupted = false;
            if(player.movement) { player.movement.inProgress = false; }
            this.makeCharacterTeleportTo(player, x, y);
            player.nextGridX = x;
            player.nextGridY = y;
            player.idle();
            this.selectedCellVisible = false;
            this.updatePlateauMode();
            if(distance > 4) {
                this.camera.focusEntity(player);
                this.resetZone();
                if(this.renderer.mobile || this.renderer.tablet) {
                    this.renderer.clearScreen(this.renderer.context);
                }
            }
            this.client.sendZone();
        },

        addItem: function(item, x, y) {
            item.setSprite(this.sprites[item.getSpriteName()]!);
            item.setGridPosition(x, y);
            item.setAnimation("idle", 150);
            this.addEntity(item);
        },

        removeItem: function(item) {
            if(item) {
                if(item.blinking) { item.stopBlinking(); }
                this.removeFromItemGrid(item, item.gridX, item.gridY);
                this.removeFromRenderingGrid(item, item.gridX, item.gridY);
                if(this.entities[item.id] === item) {
                    delete this.entities[item.id];
                }
            }
        },

        initPathingGrid: function() {
            this.pathingGrid = [];
            for(var i=0; i < this.map.height; i += 1) {
                this.pathingGrid[i] = [];
                for(var j=0; j < this.map.width; j += 1) {
                    this.pathingGrid[i]![j] = this.map.grid![i]![j]!;
                }
            }
        },

        initEntityGrid: function() {
            this.entityGrid = [];
            for(var i=0; i < this.map.height; i += 1) {
                this.entityGrid[i] = [];
                for(var j=0; j < this.map.width; j += 1) {
                    this.entityGrid[i]![j] = {};
                }
            }
        },

        initRenderingGrid: function() {
            this.renderingGrid = [];
            for(var i=0; i < this.map.height; i += 1) {
                this.renderingGrid[i] = [];
                for(var j=0; j < this.map.width; j += 1) {
                    this.renderingGrid[i]![j] = {};
                }
            }
        },

        initItemGrid: function() {
            this.itemGrid = [];
            for(var i=0; i < this.map.height; i += 1) {
                this.itemGrid[i] = [];
                for(var j=0; j < this.map.width; j += 1) {
                    this.itemGrid[i]![j] = {};
                }
            }
        },

        initAnimatedTiles: function() {
            var self = this,
                m = this.map,
                previous = Object.create(null);

            if(this.animatedTilesMap === m && this.animatedTilesData === m.data) {
                (this.animatedTiles || []).forEach(function(tile: Tile) {
                    var key = tile.index + ':' + tile.startId;
                    if(!previous[key]) { previous[key] = []; }
                    previous[key]!.push(tile);
                });
            }
            this.animatedTilesMap = m;
            this.animatedTilesData = m.data;
            this.animatedTiles = [];
            this.forEachVisibleTile(function(id, index) {
                if(!m.isAnimatedTile(id)) { return; }
                var key = index + ':' + id,
                    pool = previous[key],
                    tile = pool && pool.length ? pool.shift() :
                        new AnimatedTile(id, m.getTileAnimationLength(id),
                            m.getTileAnimationDelay(id), index) as Tile,
                    pos = m.tileIndexToGridPosition(tile.index);

                tile.x = pos.x;
                tile.y = pos.y;
                self.animatedTiles!.push(tile);
            }, 1);
        },

        addToRenderingGrid: function(entity, x, y) {
            if(!this.map.isOutOfBounds(x, y)) {
                this.renderingGrid[y]![x]![entity.id] = entity;
            }
        },

        removeFromRenderingGrid: function(entity, x, y) {
            if(entity && this.renderingGrid[y]![x]![entity.id] === entity) {
                delete this.renderingGrid[y]![x]![entity.id];
            }
        },

        removeFromEntityGrid: function(entity, x, y) {
            if(this.entityGrid[y]![x]![entity.id] === entity) {
                delete this.entityGrid[y]![x]![entity.id];
            }
        },

        removeFromItemGrid: function(item, x, y) {
            if(item && this.itemGrid[y]![x]![item.id] === item) {
                delete this.itemGrid[y]![x]![item.id];
            }
        },

        removeFromPathingGrid: function(x, y) {
            this.pathingGrid[y]![x] = this.map.grid![y]![x]!;
        },

        registerEntityDualPosition: function(entity) {
            if(entity) {
                this.entityGrid[entity.gridY]![entity.gridX]![entity.id] = entity;

                this.addToRenderingGrid(entity, entity.gridX, entity.gridY);

                if(entity.nextGridX >= 0 && entity.nextGridY >= 0) {
                    this.entityGrid[entity.nextGridY]![entity.nextGridX]![entity.id] = entity;
                    if(!(entity instanceof Player || entity.passable)) {
                        this.pathingGrid[entity.nextGridY]![entity.nextGridX] = 1;
                    }
                }
            }
        },

        unregisterEntityPosition: function(entity) {
            if(entity) {
                var blocksPath = !(entity instanceof Player || entity.passable);

                this.removeFromEntityGrid(entity, entity.gridX, entity.gridY);
                this.removeFromRenderingGrid(entity, entity.gridX, entity.gridY);
                if(blocksPath) {
                    this.removeFromPathingGrid(entity.gridX, entity.gridY);
                }

                if(entity.nextGridX >= 0 && entity.nextGridY >= 0) {
                    this.removeFromEntityGrid(entity, entity.nextGridX, entity.nextGridY);
                    if(blocksPath) {
                        this.removeFromPathingGrid(entity.nextGridX, entity.nextGridY);
                    }
                }
            }
        },

        registerEntityPosition: function(entity) {
            var x = entity.gridX,
                y = entity.gridY;

            if(entity) {
                if(entity instanceof Character || (entity as Entity) instanceof Chest) {
                    this.entityGrid[y]![x]![entity.id] = entity;
                    if(!(entity instanceof Player || entity.passable)) {
                        this.pathingGrid[y]![x] = 1;
                    }
                }
                if(entity instanceof Item) {
                    this.itemGrid[y]![x]![entity.id] = entity as ItemType & Thing;
                }

                this.addToRenderingGrid(entity, x, y);
            }
        },

        setServerOptions: function(host, port, username) {
            this.host = host;
            this.port = port;
            this.username = username;
        },

        loadAudio: function() {
            this.audioManager = new AudioManager(this);
        },

        initMusicAreas: function() {
            var self = this;
            this.map.musicAreas?.forEach(function(area) {
                self.audioManager.addArea(area.x, area.y, area.w, area.h, area.id);
            });
        },

        run: function(started_callback) {
            var self = this;

            this.loadSprites();
            this.setUpdater(new Updater(this));
            this.camera = this.renderer.camera;


            var wait = setInterval(function() {
                if(self.map.isLoaded && self.spritesLoaded()) {
                    self.ready = true;

                    self.loadAudio();

                    self.initMusicAreas();
                    self.initAchievements();
                    self.initCursors();
                    self.initAnimations();
                    self.initShadows();
                    self.initHurtSprites();

                    if(!self.renderer.mobile
                    && !self.renderer.tablet) {
                        self.initSilhouettes();
                    }

                    self.initEntityGrid();
                    self.initItemGrid();
                    self.initPathingGrid();
                    self.initRenderingGrid();

                    self.setPathfinder(new Pathfinder(self.map.width, self.map.height));

                    self.initPlayer();
                    self.setCursor("hand");

                    self.connect(started_callback);

                    clearInterval(wait);
                }
            }, 100);
        },

        tick: function() {
            this.currentTime = new Date().getTime();

            if(this.started) {
                // Jeder Schritt einzeln: ein Fehler darf die Schleife nie anhalten.
                this.guard(() => this.updateCursorLogic());
                this.guard(() => this.updater.update());
                this.guard(() => { if(this.controls) { this.controls.update(); } });
                this.guard(() => this.updateFireballs());
                this.guard(() => this.updateSpins());
                this.guard(() => this.updateMarks());
                this.guard(() => {
                    try { this.renderer.renderFrame(); }
                    catch(error) { this.renderer.recoverContexts(); throw error; }
                });
            }

            if(!this.isStopped) {
                nextFrame(this.tick.bind(this));
            }
        },

        guard: function(step) {
            try { step(); }
            catch(error) { this.reportError(error); }
        },

        // Jede Meldung nur einmal; der verzoegerte Wurf erreicht error-report.js.
        reportError: function(error) {
            var seen = this.reportedErrors || (this.reportedErrors = {}), text = String(error);
            if(seen[text]) { return; }
            seen[text] = true;
            setTimeout(function() { throw error; }, 0);
        },

        start: function() {
            this.tick();
            this.hasNeverStarted = false;
        },

        stop: function() {
            this.isStopped = true;
        },

        entityIdExists: function(id) {
            return id in this.entities;
        },

        getEntityById: function(id) {
            if(id in this.entities) {
                return this.entities[id];
            }
            else {
                console.error("Unknown entity id : " + id, new Error().stack);
            }
        },

        connect: function(started_callback) {
            var self = this,
                connecting = false;

            this.client = new GameClient(this.host, this.port);

            //>>excludeStart("prodHost", pragmas.prodHost);
            var config = this.app.config.local || this.app.config.dev;
            if(config) {
                this.client.connect(config.dispatcher);
                connecting = true;
            }
            //>>excludeEnd("prodHost");

            //>>includeStart("prodHost", pragmas.prodHost);
            if(!connecting) {
                this.client.connect(true);
            }
            //>>includeEnd("prodHost");

            this.client.onDispatched(function(host, port) {
                self.client.host = host;
                self.client.port = port;
                self.client.connect();
            });

            this.client.onConnected(function() {
                self.player.name = self.username;
                self.started = true;

                self.sendHello(self.player);
            });

            this.client.onEntityList(function(list) {
                var entities = Object.values(self.entities || {}),
                    entityIds = [...new Set(entities.map(function(entity) { return entity.id; }))],
                    knownIds = entityIds.filter(function(id) { return !!list && list.indexOf(id) >= 0; }),
                    newIds = (list || []).filter(function(id) { return !knownIds.includes(id); });

                self.obsoleteEntities = entities.filter(function(entity) {
                    return !(entity.isDying || knownIds.includes(entity.id) || entity === self.player);
                });

                self.removeObsoleteEntities();

                if(newIds.length > 0) {
                    self.client.sendWho(newIds);
                }
            });

            this.client.onWelcome(function(id, name, x, y, hp) {
                self.player.id = id;
                self.playerId = id;
                self.player.name = name;
                self.player.setGridPosition(x, y);
                self.player.setMaxHitPoints(hp);

                self.updateBars();
                self.resetCamera();
                self.updatePlateauMode();
                self.audioManager.updateMusic();

                self.addEntity(self.player);

                if(!self.storage.hasAlreadyPlayed()) {
                    self.storage.initPlayer(self.player.name);
                    self.showNotification("Willkommen bei Mobstacle!");
                } else {
                    self.showNotification(self.storage.hero(name) ? "Willkommen zurück!" : "Willkommen bei Mobstacle!");
                    self.storage.switchHero(name);
                }
                // Bei jedem Beitritt: eine neue Welt hat das gemerkte Bild geleert.
                self.savePicture();

                self.player.onStartPathing(function(path) {
                    var i = path.length - 1,
                        x =  path[i]![0],
                        y =  path[i]![1];

                    if(self.player.isMovingToLoot()) {
                        self.player.isLootMoving = false;
                    }

                    self.selectedX = x;
                    self.selectedY = y;
                    self.selectedCellVisible = true;
                });

                self.player.onCheckAggro(function() {
                    // wer unsichtbar ist, weckt kein Monster
                    if(self.player.unseenUntil! > self.currentTime) { return; }
                    self.forEachMob(function(mob) {
                        var range = self.nightDark! > 0.6 ? Math.max(1, mob.aggroRange - 2) : mob.aggroRange;
                        if(self.fogNow) { range = window.BQDayCycle.sight(range, Date.now(), undefined, self.fogNow, self.nightDark || 0); }
                        if(mob.isAggressive && !mob.isAttacking() && self.player.isNear(mob, range)) {
                            self.player.aggro(mob);
                        }
                    });
                });

                self.player.onAggro(function(mob) {
                    if(!mob.isWaitingToAttack(self.player) && !self.player.isAttackedBy(mob)) {
                        self.client.sendAggro(mob);
                        mob.waitToAttack(self.player);
                    }
                });

                self.player.onBeforeStep(function() {
                    var next = self.player.path![self.player.step + 1];
                    if(next && self.isReservedByServer(next[0], next[1])) {
                        self.player.interrupted = true;
                    }
                    self.unregisterEntityPosition(self.player);
                });

                self.player.onStep(function() {
                    self.client.sendMove(self.player.gridX, self.player.gridY);
                    if(self.player.hasNextStep()) {
                        self.registerEntityDualPosition(self.player);
                    }

                    self.player.forEachAttacker(function(attacker) {
                        attacker.faceTarget();
                    });

                    self.updatePlayerCheckpoint();

                    if(!self.player.isDead) {
                        self.audioManager.updateMusic();
                    }
                });

                self.player.onStopPathing(function(x, y) {
                    self.client.sendMove(x, y);
                    if(self.player.hasTarget()) {
                        self.player.lookAtTarget();
                    }

                    self.selectedCellVisible = false;

                    var item = self.isItemAt(x, y) ? self.getItemAt(x, y)! : null;
                    if(item && item.kind === Types.Entities.GOLD) {
                        // Gold zaehlt nur der Server (beim Schritt oder hier); er entfernt die Muenze.
                        self.client.sendLoot(item);
                    } else if(item) {
                        try {
                            self.player.loot(item);
                            self.client.sendLoot(item);
                            self.removeItem(item);
                            self.showNotification(item.getLootMessage());

                            if(item.kind === Types.Entities.FIREPOTION) {
                                self.audioManager.playSound("firefox");
                            }

                            if(Types.isHealingItem(item.kind)) {
                                self.audioManager.playSound("heal");
                            } else {
                                self.audioManager.playSound("loot");
                            }
                        } catch(e) {
                            if(e instanceof Exceptions.LootException) {
                                self.showNotification(e.message);
                                self.audioManager.playSound("noloot");
                            } else {
                                self.reportError(e);    // Schritt zu Ende fuehren statt abbrechen
                            }
                        }
                    }

                    if(!self.player.hasTarget() && self.map.isDoor(x, y)) {
                        var dest = self.map.getDoorDestination(x, y)!;

                        self.player.setGridPosition(dest.x, dest.y);
                        self.player.nextGridX = dest.x;
                        self.player.nextGridY = dest.y;
                        self.player.turnTo(dest.orientation);
                        self.client.sendTeleport(dest.x, dest.y);

                        if(dest.portal) {
                            self.assignBubbleTo(self.player);
                        }
                        self.camera.focusEntity(self.player);
                        self.resetZone();

                        self.player.forEachAttacker(function(attacker) {
                            attacker.disengage();
                            if(!attacker.isMoving()) { attacker.idle(); }
                        });

                        self.updatePlateauMode();

                        if(self.renderer.mobile || self.renderer.tablet) {
                            self.renderer.clearScreen(self.renderer.context);
                        }

                        if(dest.portal) {
                            self.audioManager.playSound("teleport");
                        }

                        if(!self.player.isDead) {
                            self.audioManager.updateMusic();
                        }
                    }

                    if(self.player.target instanceof Npc) {
                        self.makeNpcTalk(self.player.target);
                    } else if(self.player.target instanceof Chest) {
                        self.client.sendOpen(self.player.target);
                        self.audioManager.playSound("chest");
                    }


                    self.unregisterEntityPosition(self.player);
                    self.registerEntityPosition(self.player);
                });

                self.player.onRequestPath(function(x, y) {
                    var ignored: Entity[] = [self.player];

                    if(self.player.hasTarget()) {
                        ignored.push(self.player.target!);
                    }
                    return self.findPath(self.player, x, y, ignored);
                });

                self.player.onDeath(function() {
                    self.player.stopBlinking();
                    // sonst wirkt das Ende der Unverwundbarkeit spaeter auf die neue Figur
                    clearTimeout(self.player.invincibleTimeout);
                    self.player.setSprite(self.sprites["death"]!);
                    self.player.animate("death", 120, 1, function() {
                        self.removeEntity(self.player);

                        self.player = null!;
                        self.client.disable();

                        setTimeout(function() {
                            self.playerdeath_callback();
                        }, 1000);
                    });

                    self.player.forEachAttacker(function(attacker) {
                        attacker.disengage();
                        if(!attacker.isMoving()) { attacker.idle(); }
                    });

                    self.audioManager.fadeOutCurrentMusic();
                    self.audioManager.playSound("death");
                });

                self.player.onHasMoved(function(player) {
                    self.assignBubbleTo(player);
                });

                self.player.onArmorLoot(function(armorName) {
                    self.player.switchArmor(self.sprites[armorName]!);
                });

                self.player.onSwitchItem(function() {
                    // Waffe blinkt gerade: ihr eigenes Ende speichert gleich beides.
                    if(self.player.weaponSwitching) { return; }
                    self.savePicture();
                    if(self.equipment_callback) {
                        self.equipment_callback();
                    }
                });

                self.player.onInvincible(function() {
                    self.invincible_callback();
                    self.player.switchArmor(self.sprites["firefox"]!);
                });

                self.client.onSpawnItem(function(item: ItemType & Thing, x: number, y: number) {
                    if(self.entityIdExists(item.id)) { return; }
                    self.addItem(item, x, y);
                } as GameClientType['spawn_item_callback']);

                self.client.onSpawnChest(function(chest: ChestType & Thing, x: number, y: number) {
                    var known = self.entities[chest.id];
                    if(known && !known.isDying) { return; }
                    if(known) { self.discardEntity(known); }
                    chest.setSprite(self.sprites[chest.getSpriteName()]!);
                    chest.setGridPosition(x, y);
                    chest.setAnimation("idle_down", 150);
                    self.addEntity(chest, x, y);

                    chest.onOpen(function() {
                        chest.isDying = true;
                        chest.stopBlinking();
                        chest.setSprite(self.sprites["death"]!);
                        chest.setAnimation("death", 120, 1, function() {
                            self.removeEntity(chest);
                            self.previousClickPosition = {};
                        });
                    });
                } as GameClientType['spawn_chest_callback']);

                self.client.onSpawnCharacter(function(entity: Thing, x: number, y: number, orientation?: number, targetId?: number) {
                    var known = self.entities[entity.id];
                    if(known && known !== self.player && (known.isDying || known.isDead || known.kind !== entity.kind)) {
                        self.discardEntity(known);
                    }
                    if(!self.entityIdExists(entity.id)) {
                        try {
                            if(entity.id !== self.playerId) {
                                var preferred = self.sprites[entity.getSpriteName()],
                                    nativeSprite = self.sprites[Types.getKindAsString(entity.kind)],
                                    fallback = self.sprites[entity instanceof Mob ? 'rat' :
                                        entity instanceof Player ? 'clotharmor' : 'villager'],
                                    sprite = preferred && !preferred.loadFailed ? preferred :
                                        nativeSprite && !nativeSprite.loadFailed ? nativeSprite : fallback;
                                if(!sprite || sprite.loadFailed) {
                                    console.error('No visible sprite available for entity ' + entity.id);
                                    return;
                                }
                                entity.setSprite(sprite);
                                entity.setGridPosition(x, y);
                                entity.serverPosition = {x: x, y: y};
                                entity.setOrientation(orientation);
                                entity.idle();

                                self.addEntity(entity);

                                if(entity instanceof Character) {
                                    self.faceChessBoard(entity, x, y);

                                    entity.onBeforeStep(function() {
                                        self.unregisterEntityPosition(entity);
                                    });

                                    entity.onStep(function() {
                                        if(!entity.isDying) {
                                            self.registerEntityDualPosition(entity);

                                            entity.forEachAttacker(function(attacker) {
                                                attacker.faceTarget();
                                            });
                                        }
                                    });

                                    entity.onStopPathing(function(x, y) {
                                        if(!entity.isDying) {
                                            if(entity.hasTarget() && entity.isAdjacent(entity.target)) {
                                                entity.lookAtTarget();
                                            }

                                            if(entity instanceof Player) {
                                                var gridX = entity.destination!.gridX,
                                                    gridY = entity.destination!.gridY;

                                                if(self.map.isDoor(gridX, gridY)) {
                                                    var dest = self.map.getDoorDestination(gridX, gridY)!;
                                                    self.unregisterEntityPosition(entity);
                                                    entity.setGridPosition(dest.x, dest.y);
                                                    entity.nextGridX = -1;
                                                    entity.nextGridY = -1;
                                                    self.registerEntityPosition(entity);
                                                    return;
                                                }
                                            }


                                            self.unregisterEntityPosition(entity);
                                            self.registerEntityPosition(entity);
                                            self.settleEntity(entity);
                                        }
                                    });

                                    entity.onRequestPath(function(x, y) {
                                        var ignored = [entity],
                                            ignoreTarget = function(target: Thing) {
                                                ignored.push(target);

                                                target.forEachAttacker(function(attacker: CharacterType) {
                                                    ignored.push(attacker);
                                                });
                                            };

                                        if(entity.hasTarget()) {
                                            ignoreTarget(entity.target as Thing);
                                        }

                                        return self.findPath(entity, x, y, ignored);
                                    });

                                    entity.onDeath(function() {
                                        if(entity instanceof Mob) {
                                            self.deathpositions[entity.id] = {x: entity.gridX, y: entity.gridY};
                                        }

                                        entity.isDying = true;
                                        entity.setSprite(self.sprites[entity instanceof Mobs.Rat ? "rat" : "death"]!);
                                        // Mit Grafik-Effekten zerfaellt ein Boss langsamer (BOSS_DISSOLVE_MS in gfx/scene.ts).
                                        var slow = (entity as Thing).boss || entity.kind === Types.Entities.BOSS, layer = self.renderer.gfx;
                                        entity.animate("death", slow && layer && layer.holdsDying ? 280 : 120, 1, function() {
                                            self.removeEntity(entity);
                                        });

                                        entity.forEachAttacker(function(attacker) {
                                            attacker.disengage();
                                        });

                                        if(self.player.target && self.player.target.id === entity.id) {
                                            self.player.disengage();
                                        }

                                        self.removeFromEntityGrid(entity, entity.gridX, entity.gridY);
                                        self.removeFromPathingGrid(entity.gridX, entity.gridY);

                                        if(self.camera.isVisible(entity)) {
                                            self.audioManager.playSound("kill"+Math.floor(Math.random()*2+1));
                                        }

                                        self.updateCursor();
                                    });

                                    entity.onHasMoved(function(entity) {
                                        self.assignBubbleTo(entity);
                                    });

                                    if(entity instanceof Mob) {
                                        if(targetId) {
                                            var player = self.entities[targetId];
                                            if(player) {
                                                self.createAttackLink(entity, player);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        catch(e) {
                            console.error(e);
                        }
                    } else if(entity.id !== self.playerId) {
                        // Die eigene Figur kommt nur als Antwort auf die Verbindungsprobe zurueck.
                        self.refreshKnownEntity(self.entities[entity.id]!, x, y);
                    }
                } as GameClientType['spawn_character_callback']);

                self.client.onDespawnEntity(function(entityId) {
                    var entity = self.entities[entityId];

                    if(entity && !entity.isDying) {
                        if(entity.gridX === self.previousClickPosition.x
                        && entity.gridY === self.previousClickPosition.y) {
                            self.previousClickPosition = {};
                        }

                        if(entity instanceof Item) {
                            self.removeItem(entity);
                        } else if(entity instanceof Character) {
                            entity.forEachAttacker(function(attacker) {
                                if(attacker.canReachTarget()) {
                                    attacker.hit();
                                }
                            });
                            entity.die();
                        } else if((entity as Entity) instanceof Chest) {
                            (entity as Entity as ChestType).open();
                        }

                        entity.clean();
                    }
                });

                self.client.onItemBlink(function(id) {
                    var item = self.entities[id];

                    if(item) {
                        item.blink(150);
                    }
                });

                self.client.onEntityMove(function(id, x, y) {
                    var entity = null;

                    if(id === self.playerId) {
                        self.syncPlayerPosition(x, y);
                    } else {
                        entity = self.entities[id];

                        if(entity && entity.flung) {
                            // weggeschleudert: nicht hinlaufen, der Flug zeichnet den Weg
                            entity.serverPosition = {x: x, y: y};
                            self.settleEntity(entity);
                        } else if(entity) {
                            self.moveRemoteCharacter(entity, x, y);
                        }
                    }
                });

                self.client.onEntityDestroy(function(id) {
                    var entity = self.entities[id];
                    if(entity && entity !== self.player && !entity.isDying) {
                        self.discardEntity(entity);
                    }
                });

                self.client.onPlayerMoveToItem(function(playerId, itemId) {
                    var player, item;

                    if(playerId !== self.playerId) {
                        player = self.entities[playerId];
                        item = self.entities[itemId];

                        if(player && item) {
                            self.makeCharacterGoTo(player, item.gridX, item.gridY);
                        }
                    }
                });

                self.client.onEntityAttack(function(attackerId, targetId) {
                    var attacker = self.entities[attackerId],
                        target = self.entities[targetId];

                    if(attacker && target && attacker.id !== self.playerId) {
                        self.createAttackLink(attacker, target);
                    }
                });

                self.client.onEntityDisengage(function(id) {
                    var entity = self.entities[id];

                    if(entity instanceof Mob && !entity.isDead) {
                        entity.disengage();
                    }
                });

                self.client.onFeat(function() { self.audioManager.playSound("quest"); });

                self.client.onProgress(function(counters, unlocked, fresh, importOpen) {
                    // zuerst den alten Browser-Stand anbieten, der Server nimmt ihn nur einmal
                    if(importOpen) { self.client.sendProgressImport(self.storage.getLegacyProgress()); }
                    self.showProgress(counters, unlocked, fresh);
                });

                self.client.onJewels(function(rings, amulet, stepMs) {
                    var worn = (rings || []).length + (amulet ? 1 : 0);
                    if(self.jewelCount !== undefined && worn > self.jewelCount) { self.audioManager.playSound("jewel"); }
                    self.jewelCount = worn;
                    var labels = {health: 'Heilung', mana: 'Magie', knockback: 'Rückstoß', speed: 'Tempo'},
                        box = document.getElementById('bq-jewels');
                    self.player.moveSpeed = stepMs;
                    self.jewels = {rings: rings || [], amulet: amulet || null};
                    if(!box) { return; }
                    box.textContent = '';
                    (amulet ? [['amulet', amulet]] : []).concat((rings || []).map(function(effect) { return ['ring', effect]; })).forEach(function(jewel) {
                        var icon = document.createElement('i');
                        icon.style.backgroundImage = "url('img/2/item-" + jewel[0] + '-' + jewel[1] + ".png')";
                        icon.title = (jewel[0] === 'amulet' ? 'Amulett: ' : 'Ring: ') + (labels as Record<string, string>)[jewel[1]!];
                        box!.appendChild(icon);
                    });
                });

                self.client.onHexBall(function(x, y, tx, ty, charge, flight, level) {
                    var launch = self.currentTime + charge;
                    self.hexes.push({x: x, y: y, tx: tx, ty: ty, from: self.currentTime, launch: launch, impact: launch + flight, level: level});
                    setTimeout(function() { self.audioManager.playSound("fireball"); }, charge);
                    setTimeout(function() { self.audioManager.playSound("boom"); }, charge + flight);
                });

                self.client.onMark(function(x, y, delay, fire) {
                    self.audioManager.playSound("comet");
                    setTimeout(function() { self.audioManager.playSound("boom"); }, delay);
                    var mark: Mark = {x: x, y: y, from: self.currentTime, impact: self.currentTime + delay, until: self.currentTime + delay + fire, flames: []};
                    for(var dy = -1; dy <= 1; dy += 1) {
                        for(var dx = -1; dx <= 1; dx += 1) {
                            mark.flames.push({x: (x + dx) * 16, y: (y + dy) * 16, flame: new Flame(mark.impact, fire)});
                        }
                    }
                    self.marks.push(mark);
                });

                self.client.onPlayerPotions(function(count) {
                    if(count !== self.potionCount && self.potionCount !== undefined) { self.audioManager.playSound("potion"); }
                    self.potionCount = count;
                    var slots = document.querySelectorAll('#bq-potions i');
                    for(var i = 0; i < slots.length; i += 1) { slots[i]!.className = i < count ? 'full' : ''; }
                    var box = document.getElementById('bq-potions');
                    if(box) { box.title = 'Heiltränke: ' + count + '/' + Types.Potions.MAX; }
                });

                self.client.onPlayerGold(function(total, gained) {
                    var amount = document.getElementById('bq-gold-amount');
                    if(amount) { amount.textContent = String(total); }
                    if(gained > 0) { self.audioManager.playSound("loot"); }
                });

                self.client.onPlayerMana(function(points) {
                    self.setMana(points);
                });

                self.client.onBlast(function(x, y, spell, ms) {
                    (self.blasts = self.blasts || []).push({x: x, y: y, ice: spell === 'ice', at: Date.now(), ms: ms});
                    if(self.audioManager) { self.audioManager.playSound(spell === 'ice' ? 'ice' : 'boom'); }
                });

                self.client.onCrown(function(id, newWorld, lost) {
                    var own = self.player && self.player.id === id, entity = own ? self.player : self.entities && self.entities[id];
                    if(!entity) { return; }
                    entity.crown = !lost;
                });

                self.client.onFeast(function(ms) {
                    if(self.audioManager) { self.audioManager.feast(ms); }
                });

                self.client.onQuestSpots(function(spots) {
                    self.questSpots = spots;
                });

                self.client.onSail(function(state) {
                    var button = document.getElementById('bq-sail') as HTMLButtonElement, armed = false;
                    if(!button) { return; }
                    if(state === 2) {
                        button.style.display = 'block';
                        button.disabled = true;
                        // Countdown, dann neu laden, sobald der Server wieder antwortet
                        var left = 15;
                        if(self.reloadTimer) { return; }
                        var reload = function() {
                            fetch('/health', {cache: 'no-store'}).then(function(response) {
                                if(!response.ok) { throw new Error('down'); }
                                // mit Namen neu laden, sonst landet man auf dem Startbildschirm
                                Reconnect.reload(self.username);
                            }).catch(function() { setTimeout(reload, 2000); });
                        };
                        var count = function() {
                            button.textContent = left > 0 ? 'Neue Welt! Neu laden in ' + left + ' s …' : 'Neue Welt wird erkundet …';
                            if(left > 0) { left -= 1; return; }
                            clearInterval(self.reloadTimer);
                            reload();
                        };
                        count();
                        self.reloadTimer = setInterval(count, 1000);
                        return;
                    }
                    if(!state) {
                        button.style.display = 'none';
                        return;
                    }
                    if(button.style.display === 'block') { return; }
                    button.textContent = 'Zur nächsten Insel aufbrechen';
                    button.disabled = false;
                    button.style.display = 'block';
                    // zweiter Klick bestaetigt, weil alle Werte zurueckgesetzt werden
                    button.onclick = function(event) {
                        event.stopPropagation();
                        if(!armed) {
                            armed = true;
                            button.textContent = 'Wirklich? Alle Werte ALLER Spieler werden zurückgesetzt – nochmal tippen';
                            setTimeout(function() { armed = false; button.textContent = 'Zur nächsten Insel aufbrechen'; }, 6000);
                            return;
                        }
                        self.client.sendSail();
                    };
                });

                self.client.onFrog(function(id, frog, stepMs) {
                    var entity = self.player && self.player.id === id ? self.player : self.entities && self.entities[id];
                    if(!entity || Boolean(entity.frog) === frog) { return; }
                    entity.frog = frog;
                    entity.moveSpeed = stepMs;
                    if(frog && entity === self.player) {
                        self.player.disengage && self.player.disengage();
                        self.player.removeTarget();
                    }
                    if(self.audioManager) { self.audioManager.playSound(frog ? 'icecast' : 'jewel'); }
                });

                self.client.onCauldron(function() {
                    if(self.audioManager) { self.audioManager.playSound('drink'); }
                });

                self.client.onWitchPotion(function(data) {
                    (self.witchPotions = self.witchPotions || []).push({x: data[0], y: data[1], tx: data[2], ty: data[3], ms: data[4], at: Date.now()});
                });

                self.client.onSpell(function(code) {
                    var icon = document.getElementById('bq-spell'), spell = Types.SPELLS[code - 1],
                        names = {fire: 'Feuerball', ice: 'Eiskugel', bolt: 'Blitz'};
                    if(!icon) { return; }
                    icon.style.backgroundImage = spell ? "url('img/2/item-scroll-" + spell + ".png')" : 'none';
                    icon.title = spell ? 'Zauber: ' + (names as Record<string, string>)[spell] : 'Noch keine Spruchrolle';
                    if(spell && self.spellName !== undefined && self.spellName !== spell && self.audioManager) { self.audioManager.playSound('jewel'); }
                    self.spellName = spell || null;
                });

                self.client.onFireball(function(x, y, dirX, dirY, length, spell) {
                    self.addFireball(x, y, dirX, dirY, length, spell);
                });

                self.client.onEntityEffect(function(id, effect, duration) {
                    var entity = self.entities[id];

                    var sounds: Record<number, string> = {1: 'burn', 3: 'spin', 4: 'swing', 7: 'ice', 8: 'roar', 18: 'roar', 20: 'boom', 22: 'roar', 23: 'boom', 26: 'swing', 27: 'swing'};
                    if(entity && duration && sounds[effect] && self.audioManager) { self.audioManager.playSound(sounds[effect]); }
                    if(entity && effect >= Types.Effects.GRAB && effect <= Types.Effects.FLAT || entity && effect >= Types.Effects.FLUNG && effect <= Types.Effects.DEFLECT) {
                        KingFx.effect(self, entity, effect, duration);
                    } else if(entity && effect === Types.Effects.SUMMON) {
                        entity.hologram = true;
                        entity.isFading = false;
                        entity.rise = duration > 1 ? {from: self.currentTime, until: self.currentTime + duration} : null;
                    } else if(entity && effect === Types.Effects.FIRE) {
                        self.burnEntity(entity, duration);
                    } else if(entity && effect === Types.Effects.GIANT) {
                        entity.sizeFactor = duration || 2;
                    } else if(entity && effect === Types.Effects.SPIN) {
                        entity.spin = {from: self.currentTime, until: self.currentTime + duration};
                    } else if(entity && effect === Types.Effects.CHAMPION) {
                        entity.healthShare = duration / 100;
                        if(entity.kind === Types.Entities.CHAMPION) { entity.sizeFactor = 1.25; }
                    } else if(entity && (effect >= Types.Effects.SPIKES && effect <= Types.Effects.DRAIN || effect === Types.Effects.ZAP)) {
                        entity.proc = {kind: effect, from: self.currentTime, until: self.currentTime + duration};
                    } else if(entity && effect === Types.Effects.SIGN) {
                        entity.sign = duration;
                        // Aufgabenfiguren antworten ueber den Server, auch ohne Ausrufezeichen.
                        entity.voiced = true;
                    } else if(entity && effect === Types.Effects.INVISIBLE) {
                        // Restzeit in ms, 0 = wieder sichtbar
                        entity.unseenUntil = duration ? self.currentTime + duration : 0;
                    } else if(entity && effect === Types.Effects.DANCE) {
                        entity.dance = {until: self.currentTime + duration};
                    } else if(entity && effect === Types.Effects.ENCHANT) {
                        var colors = [null, '#2f8fff', '#ff3a1e'];
                        entity.weaponTint = colors[duration % 3];
                        entity.armorTint = colors[Math.floor(duration / 3)];
                    } else if(entity && effect === Types.Effects.HEALTH) {
                        entity.boss = true;
                        if(entity.healthShare! > duration / 100) { entity.hitAt = self.currentTime; }
                        entity.healthShare = duration / 100;
                    } else if(entity && effect === Types.Effects.RAISE) {
                        entity.fist = {from: self.currentTime, until: self.currentTime + duration};
                    } else if(entity && effect === Types.Effects.ICE) {
                        entity.ice = {from: self.currentTime, until: self.currentTime + duration};
                        entity.flame = null;
                    } else if(entity && effect === Types.Effects.STRIKE) {
                        entity.hit(duration);
                    } else if(entity && effect === Types.Effects.SLASH) {
                        entity.slash = {from: self.currentTime, until: self.currentTime + duration};
                    }
                });

                self.client.onPlayerDamageMob(function(mobId, points) {
                    var mob = self.entities[mobId];
                    if(mob && points) {
                        mob.hitAt = self.currentTime;
                        self.infoManager.addDamageInfo(points, mob.x, mob.y - 15, "inflicted");
                    }
                });

                self.client.onPlayerKillMob(function(kind) {
                    var mobName = Types.getKindAsString(kind);

                    if(mobName === 'skeleton2') {
                        mobName = 'greater skeleton';
                    }

                    if(mobName === 'eye') {
                        mobName = 'evil eye';
                    }

                    if(mobName === 'deathknight') {
                        mobName = 'death knight';
                    }

                    if(mobName === 'boss') {
                        self.showNotification("Du hast den Skelettkönig besiegt");
                    } else {
                        self.showNotification("Besiegt: " + mobName);
                    }

                });

                self.client.onPlayerChangeHealth(function(points, isRegen) {
                    var player = self.player,
                        diff,
                        isHurt;

                    if(Number.isFinite(points) && points >= 0 && player && !player.isDead && !player.invincible) {
                        isHurt = points < player.hitPoints;
                        diff = points - player.hitPoints;
                        player.hitPoints = points;

                        if(player.hitPoints <= 0) {
                            player.die();
                        }
                        if(isHurt) {
                            player.hurt();
                            (player as Thing).hitAt = self.currentTime;
                            self.infoManager.addDamageInfo(diff, player.x, player.y - 15, "received");
                            self.audioManager.playSound("hurt");
                            if(self.playerhurt_callback) {
                                self.playerhurt_callback();
                            }
                        } else if(!isRegen && diff > 0) {
                            (player as Thing).healAt = self.currentTime;
                            self.infoManager.addDamageInfo("+"+diff, player.x, player.y - 15, "healed");
                        }
                        self.updateBars();
                    }
                });

                self.client.onPlayerChangeMaxHitPoints(function(hp) {
                    if(!Number.isFinite(hp) || hp <= 0) { return; }
                    self.player.maxHitPoints = hp;
                    self.player.hitPoints = hp;
                    self.updateBars();
                });

                self.client.onPlayerEquipItem(function(playerId, itemKind) {
                    var player = self.entities[playerId],
                        itemName = Types.getKindAsString(itemKind);

                    if(player) {
                        if(Types.isArmor(itemKind)) {
                            player.setSprite(self.sprites[itemName]!);
                        } else if(Types.isWeapon(itemKind) || itemKind === 0) {
                            // 0 = keine Waffe
                            const wielder = player as unknown as GamePlayer;
                            wielder.setWeaponName(itemKind ? itemName : null);
                        }
                        // Die eigene Ausruestung nennt der Server nach WELCOME: sie gilt auch fuers Bild.
                        if(playerId === self.playerId) {
                            if(Types.isArmor(itemKind)) { self.player.setSpriteName(itemName!); }
                            self.savePicture();
                            if(itemKind === 0 && self.equipment_callback) { self.equipment_callback(); }
                        }
                    }
                });

                self.client.onPlayerTeleport(function(id, x, y) {
                    var entity = null,
                        currentOrientation;

                    if(id === self.playerId) {
                        self.syncPlayerPosition(x, y);
                        self.faceChessBoard(self.player, x, y);
                    } else {
                        entity = self.entities[id];

                        if(entity) {
                            currentOrientation = entity.orientation;
                            entity.serverPosition = {x: x, y: y};
                            self.settleEntity(entity);
                            entity.setOrientation(currentOrientation);
                            self.faceChessBoard(entity, x, y);

                            entity.forEachAttacker(function(attacker) {
                                attacker.disengage();
                                if(!attacker.isMoving()) { attacker.idle(); }
                            });
                        }
                    }
                });

                self.client.onDropItem(function(item: ItemType & Thing, mobId: number) {
                    var pos = self.getDeadMobPosition(mobId);

                    if(isInt(item.dropX!) && isInt(item.dropY!)) {
                        pos = {x: item.dropX!, y: item.dropY!};
                    }

                    if(pos && !self.entityIdExists(item.id)) {
                        self.addItem(item, pos.x, pos.y);
                        self.updateCursor();
                    }
                } as GameClientType['drop_callback']);

                self.client.onChatMessage(function(entityId, message, typed) {
                    var entity = self.entities[entityId];
                    if(!entity) { return; }
                    self.createBubble(entityId, message, typed);
                    self.assignBubbleTo(entity);
                    self.audioManager.playSound("chat");
                });

                self.client.onAnnouncement(function(message) {
                    if(self.app && self.app.showAnnouncement) {
                        self.app.showAnnouncement(message);
                    }
                });

                self.client.onPopulationChange(function(worldPlayers, totalPlayers) {
                    if(self.nbplayers_callback) {
                        self.nbplayers_callback(worldPlayers, totalPlayers);
                    }
                });

                self.client.onDisconnected(function(message, canResume) {
                    if(self.player && typeof self.player.stop === 'function') {
                        self.player.stop();
                    }
                    if(self.disconnect_callback) {
                        self.disconnect_callback(message, canResume);
                    }
                });

                self.gamestart_callback();

                if(self.hasNeverStarted) {
                    self.start();
                    started_callback();
                }
            });
        },

        moveRemoteCharacter: function(entity, x, y) {
            if(!entity || entity.isDead || this.map.isOutOfBounds(x, y)) { return; }
            entity.serverPosition = {x: x, y: y};
            if(!(entity instanceof Mob) && entity.isAttacking()) {
                entity.disengage();
            }
            if(entity instanceof Npc) { entity.paceStep(this.currentTime); }
            if((entity as {leaps?: boolean}).leaps && Math.max(Math.abs(entity.gridY - y), Math.abs(entity.gridX - x)) > 1) {
                var fromX = entity.x, fromY = entity.y;
                this.settleEntity(entity);
                var toX = entity.x, toY = entity.y;
                entity.movement.start(this.currentTime, function(t: number) {
                    entity.x = fromX + (toX - fromX) * t / 100;
                    entity.y = fromY + (toY - fromY) * t / 100 - Math.sin(t / 100 * Math.PI) * 12;
                }, function() { entity.x = toX; entity.y = toY; }, 0, 100, 260);
                return;
            }
            if(!entity.followStep(x, y)) {
                this.settleEntity(entity);
            }
        },

        isReservedByServer: function(x, y) {
            var id, entity, position;

            for(id in this.entities) {
                entity = this.entities[id]!;
                position = entity.serverPosition;
                if(position && position.x === x && position.y === y && !entity.isDead &&
                   !entity.isDying && !(entity instanceof Player) && !entity.passable) {
                    return true;
                }
            }
            return false;
        },

        setMana: function(points) {
            this.mana = points;
            var fill = document.getElementById('bq-manapoints'),
                bar = document.getElementById('bq-manabar');
            if(!fill || !bar) { return; }
            fill.style.width = Math.round(180 * Math.max(0, Math.min(1, points / Types.Magic.MAX))) + 'px';
            bar.title = 'Magie: ' + points + '/' + Types.Magic.MAX;
            bar.setAttribute('data-mana', points as unknown as string);
        },

        // Richtung als Pixelversatz; ohne Angabe in Blickrichtung.
        castFireball: function(dx, dy) {
            if(!this.started || !this.player || this.player.isDead) { return false; }
            if(this.mana < Types.Magic.COST[this.spellName || 'fire']!) {
                this.showNotification('Nicht genug Magie. Sammle blaue Tränke!');
                return false;
            }
            if(dx === undefined) {
                var facing = ({1: [0, -16], 2: [0, 16], 3: [-16, 0], 4: [16, 0]} as Record<number, [number, number]>)[this.player.orientation] || [0, 16];
                dx = facing[0];
                dy = this.player.slant ? this.player.slant * 16 : facing[1];
            }
            this.client.sendCast(Math.round(dx), Math.round(dy!));
            return true;
        },

        // Rechtsklick: auf den Mauszeiger zielen.
        castFireballAtCursor: function() {
            if(!this.player) { return false; }
            var camera = this.renderer.camera, scale = this.renderer.scale;
            return this.castFireball(this.mouse.x / scale + camera.x - (this.player.x + 8),
                                     this.mouse.y / scale + camera.y - (this.player.y + 6));
        },

        addFireball: function(x, y, dirX, dirY, length, spell) {
            var known = this.fireballs.find(function(ball: Ball) {
                return ball.matches(x, y, dirX, dirY) && length < ball.length;
            });
            if(known) {
                known.setLength(length);
            } else {
                if(this.audioManager) { this.audioManager.playSound(({ice: "icecast", bolt: "bolt"} as Record<string, string>)[spell!] || "fireball"); }
                this.fireballs.push(new Fireball(x, y, dirX, dirY, length, this.currentTime, Types.Magic.MS_PER_TILE));
            }
            // Zauberart an der neuesten Kugel merken.
            this.fireballs.forEach(function(ball) {
                if(!ball.spell) { ball.spell = spell || 'fire'; }
            });
        },

        updateSpins: function() {
            var self = this;
            this.forEachEntity(function(mob) {
                KingFx.update(mob, self.currentTime);
                if(!mob.spin && !mob.slash && !mob.ice && !mob.fist && !mob.proc) { return; }
                if(mob.proc && self.currentTime >= mob.proc.until) { mob.proc = null; }
                if(mob.fist && self.currentTime >= mob.fist.until) { mob.fist = null; }
                if(mob.ice && self.currentTime >= mob.ice.until) { mob.ice = null; }
                if(mob.spin && self.currentTime >= mob.spin.until) { mob.spin = null; }
                if(mob.slash && self.currentTime >= mob.slash.until) { mob.slash = null; }
            });
        },

        updateMarks: function() {
            var now = this.currentTime;
            if(!this.marks.length) { return; }
            this.marks = this.marks.filter(function(mark: Mark) { return !(now >= mark.until); });
        },

        updateFireballs: function() {
            var now = this.currentTime;
            if(this.hexes.length) {
                this.hexes = this.hexes.filter(function(hex: HexFx.Hex) { return now < hex.impact + HexFx.BURST_MS; });
            }
            // Hologramme flimmern und bauen sich auf: immer neu zeichnen.
            this.forEachEntity((entity: Thing) => {
                if(!entity.hologram) { return; }
                if(entity.rise && now >= entity.rise.until) { entity.rise = null; }
            });
            if(!this.fireballs.length) { return; }
            this.fireballs = this.fireballs.filter(function(ball: Ball) { return !ball.isOver(now); });
        },

        burnEntity: function(entity, duration) {
            if(entity.flame) {
                entity.flame.extend(this.currentTime, duration);
            } else {
                entity.flame = new Flame(this.currentTime, duration);
            }
        },

        createAttackLink: function(attacker, target) {
            if(attacker.hasTarget()) {
                attacker.removeTarget();
            }
            attacker.engage(target);

            if(attacker.id !== this.playerId) {
                target.addAttacker(attacker);
            }
        },

        sendHello: function() {
            this.client.sendHello(this.player);
        },

        getMouseGridPosition: function() {
            var mx = this.mouse.x,
                my = this.mouse.y,
                c = this.renderer.camera,
                s = this.renderer.scale,
                ts = this.renderer.tilesize,
                x = Math.floor((mx / s + c.x) / ts),
                y = Math.floor((my / s + c.y) / ts);

                return { x: x, y: y };
        },

        // Gegen eine Figur gelaufen: der Server laesst Begleiter ausweichen.
        bumpInto: function(x, y) {
            var self = this as unknown as {bumpedAt?: number};
            if(!this.isNpcAt(x, y) || this.currentTime - (self.bumpedAt || 0) < 700) { return; }
            self.bumpedAt = this.currentTime;
            this.client.sendNpcInteract(this.getEntityAt(x, y) as Parameters<typeof this.client.sendNpcInteract>[0], 1);
        },

        makeCharacterGoTo: function(character, x, y) {
            if(!this.map.isOutOfBounds(x, y)) {
                character.go(x, y);
            }
        },

        // Wer auf einem Stuhl direkt neben einem Schachbrett oder Memorytisch landet, schaut zum Brett (und zum Gegner).
        faceChessBoard: function(character, x, y) {
            for(const home of this.map?.homes || []) {
                const chair = home.items.some(item => item[0].startsWith('chair_') && item[1] === x && item[2] === y);
                const board = chair && home.items.find(item => (item[0] === 'chessboard' || item[0] === 'memoryboard') && item[2] === y && Math.abs(item[1] - x) === 1);
                if(board) { character.turnTo(board[1] > x ? Types.Orientations.RIGHT : Types.Orientations.LEFT); }
                // Am Black-Jack-Tisch: die Aeusseren schauen zur Mitte, die Vorderen zur Bank hinauf.
                const table = home.items.find(item => item[0] === 'bjtable');
                if(table && home.items.some(item => item[0] === 'bj_seat' && item[1] === x && item[2] === y)) {
                    character.turnTo(y > table[2] ? Types.Orientations.UP : x < table[1] ? Types.Orientations.RIGHT : Types.Orientations.LEFT);
                }
            }
        },

        makeCharacterTeleportTo: function(character, x, y) {
            if(!this.map.isOutOfBounds(x, y)) {
                this.unregisterEntityPosition(character);

                character.setGridPosition(x, y);

                this.registerEntityPosition(character);
                this.assignBubbleTo(character);
            }
        },

        makePlayerGoTo: function(x, y) {
            this.makeCharacterGoTo(this.player, x, y);
        },

        makePlayerGoToItem: function(item) {
            if(this.player && this.player.frog) { return; } // Frosch: nur huepfen
            if(item) {
                this.player.isLootMoving = true;
                this.makePlayerGoTo(item.gridX, item.gridY);
                this.client.sendLootMove(item, item.gridX, item.gridY);
            }
        },

        makePlayerTalkTo: function(npc) {
            if(this.player && this.player.frog) { return; } // Frosch: nur huepfen
            if(npc) {
                this.player.setTarget(npc);
                this.player.follow(npc);
            }
        },

        makePlayerOpenChest: function(chest) {
            if(this.player && this.player.frog) { return; } // Frosch: nur huepfen
            if(chest) {
                this.player.setTarget(chest);
                this.player.follow(chest);
            }
        },

        makePlayerAttack: function(mob) {
            if(this.player && this.player.frog) { return; } // Frosch: nur huepfen
            this.createAttackLink(this.player, mob);
            this.client.sendAttack(mob);
        },

        attackMobInRange: function(mob) {
            if(this.player && this.player.frog) { return false; } // Frosch: nur huepfen
            var player = this.player;
            if(!this.started || !player || player.isDead ||
               !mob || !(mob instanceof Mob) || mob.isDead || (mob as Thing).isDying ||
               !this.client || player.isMoving() ||
               Math.abs(player.gridX - mob.gridX) +
               Math.abs(player.gridY - mob.gridY) !== 1) {
                return false;
            }
            if(player.target === mob && player.isAttacking()) {
                return true;
            }
            if(player.hasTarget && player.hasTarget()) {
                player.disengage();
            }
            player.attackingMode = true;
            player.followingMode = false;
            player.setTarget(mob);
            player.lookAtTarget();
            this.client.sendAttack(mob);
            return true;
        },

        // Handy: ein kurzer Tipp zaubert, auf den Gegner in der Naehe des Fingers, sonst in Tipprichtung.
        // Nachbarfelder, Dorfbewohner, Truhen und Beute werden wie bisher angeklickt.
        castAtTap: function() {
            if(!this.started || !this.player || this.player.isDead || this.player.frog || !this.spellName ||
               (this.controls && !this.controls.canMove())) { return false; }
            var pos = this.getMouseGridPosition(), player = this.player, target = null as Thing | null, best = 3,
                entity = this.getEntityAt(pos.x, pos.y);
            if(entity && entity !== player && !this.getMobAt(pos.x, pos.y)) { return false; }
            // Ein Tipp auf den Kessel daneben ist Trinken, kein Zauber.
            if(!entity && this.isCauldronAt(pos.x, pos.y) && Math.max(Math.abs(pos.x - player.gridX), Math.abs(pos.y - player.gridY)) <= 2) { return false; }
            this.forEachMob(function(mob) {
                if(!mob || mob.isDead || mob.isDying) { return; }
                // Figuren ragen nach oben: ein Tipp knapp darueber zaehlt auch.
                var near = Math.max(Math.abs(mob.gridX - pos.x), Math.abs(mob.gridY - pos.y - 0.5));
                if(near < best) { best = near; target = mob; }
            });
            if(target && Math.abs(target.gridX - player.gridX) + Math.abs(target.gridY - player.gridY) <= 1) { return false; }
            if(target) { return this.castFireball(target.x - player.x, target.y - player.y); }
            if(Math.abs(pos.x - player.gridX) <= 1 && Math.abs(pos.y - player.gridY) <= 1) { return false; }
            return this.castFireballAtCursor();
        },

        attackAtCursor: function() {
            if(!this.started || !this.player || this.player.isDead ||
               (this.controls && !this.controls.canMove())) { return false; }
            var pos = this.getMouseGridPosition();
            return this.attackMobInRange(this.getMobAt(pos.x, pos.y));
        },

        attackNearestAdjacentMob: function() {
            if(!this.started || !this.player || this.player.isDead) { return false; }
            var player = this.player,
                closest = null,
                bestPriority = -1;
            this.forEachMob(function(mob) {
                if(!mob || mob.isDead || mob.isDying ||
                   Math.abs(mob.gridX - player.gridX) +
                   Math.abs(mob.gridY - player.gridY) !== 1) { return; }
                var orientation = player.getOrientationTo(mob),
                    facing = orientation === player.orientation ? 1 : 0;
                if(facing > bestPriority) {
                    closest = mob;
                    bestPriority = facing;
                }
            });
            return this.attackMobInRange(closest);
        },

        // Schlag ohne Gegner, im selben Takt wie im Kampf (attackCooldown, wie am PC).
        swingSword: function() {
            var player = this.player;
            if(!this.started || !player || player.isDead || player.frog ||
               !player.attackCooldown.isOver(this.currentTime) || !player.swing()) { return false; }
            this.audioManager.playSound("hit"+Math.floor(Math.random()*2+1));
            const x = player.gridX, y = player.gridY;
            const log = this.getEntityAt && ([[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const)
                .map(d => this.getEntityAt(x + d[0], y + d[1])).find(e => e && (e as {itemKind?: string}).itemKind === 'log');
            if(log) { this.client.sendNpcInteract(log as Parameters<typeof this.client.sendNpcInteract>[0]); }
            return true;
        },

        makeNpcTalk: function(npc) {
            var msg;

            if(npc && npc.kind === Types.Entities.LOG) {
                this.player.turnTo(this.player.getOrientationTo(npc));
                this.swingSword();
                this.client.sendNpcInteract(npc);
                this.previousClickPosition = {};
                return;
            }

            // Wer im Bett liegt, schlaeft: keine Antwort, kein Ton, kein Umdrehen.
            if(npc && !(this.map && this.map.homes && this.map.homes.some(function(home) {
                return home.beds.some(function(bed) { return bed.x === npc.gridX && bed.y === npc.gridY; });
            }))) {
                msg = npc.voiced ? null : npc.talk();
                // Der Server haelt die Figur so lange an, wie die Blase steht.
                this.client.sendNpcInteract(npc, npc.voiced ? undefined : msg ? bubbleTime(msg) : 0);
                if(npc.face) { npc.face(this.player); }
                this.previousClickPosition = {};
                if(msg) {
                    this.createBubble(npc.id, msg);
                    this.assignBubbleTo(npc);
                    this.audioManager.playSound("npc");
                } else if(npc.voiced) {
                    this.audioManager.playSound(npc.sign === 2 ? "giggle" : "npc");
                } else {
                    this.destroyBubble(npc.id);
                    this.audioManager.playSound("npc-end");
                }
            }
        },

        forEachEntity: function(callback) {
            // for-in: der Aufrufer darf dabei Objekte entfernen
            for(const id in this.entities) {
                callback(this.entities[id]!);
            }
        },

        forEachMob: function(callback) {
            for(const id in this.entities) {
                const entity = this.entities[id]!;
                if(entity instanceof Mob) {
                    callback(entity);
                }
            }
        },

        forEachVisibleEntityByDepth: function(callback) {
            var self = this,
                m = this.map;

            this.camera.forEachVisiblePosition(function(x, y) {
                if(!m.isOutOfBounds(x, y)) {
                    const cell = self.renderingGrid[y]![x];
                    for(const id in cell) {
                        callback(cell[id]!);
                    }
                }
            }, this.renderer.mobile ? 0 : 2);
        },

        forEachVisibleTileIndex: function(callback, extra) {
            var m = this.map;

            this.camera.forEachVisiblePosition(function(x, y) {
                if(!m.isOutOfBounds(x, y)) {
                    callback(m.GridPositionToTileIndex(x, y) - 1);
                }
            }, extra);
        },

        forEachVisibleTile: function(callback, extra) {
            var self = this,
                m = this.map;

            if(m.isLoaded) {
                this.forEachVisibleTileIndex(function(tileIndex) {
                    const data = m.data[tileIndex];
                    if(Array.isArray(data)) {
                        data.forEach(function(id) {
                            callback(id-1, tileIndex);
                        });
                    }
                    else {
                        if(Number.isNaN((data as number)-1)) {
                        } else {
                            callback((m.data[tileIndex] as number)-1, tileIndex);
                        }
                    }
                }, extra);
            }
        },

        forEachAnimatedTile: function(callback) {
            if(this.animatedTiles) {
                this.animatedTiles.forEach(function(tile) {
                    callback(tile);
                });
            }
        },

        getEntityAt: function(x, y) {
            if(this.map.isOutOfBounds(x, y) || !this.entityGrid) {
                return null;
            }

            var entities = this.entityGrid[y]![x]!,
                entity: Thing | null = null;
            const ids = Object.keys(entities || {});
            if(ids.length > 0) {
                entity = entities![ids[0]!]!;
            } else {
                entity = this.getItemAt(x, y);
            }
            return entity;
        },

        getMobAt: function(x, y) {
            if(!this.map || this.map.isOutOfBounds(x, y) ||
               !this.entityGrid || !this.entityGrid[y] ||
               !this.entityGrid[y][x]) { return null; }
            var cells = this.entityGrid[y][x];
            for(var id in cells) {
                if(Object.prototype.hasOwnProperty.call(cells, id)) {
                    var mob = cells[id];
                    if(mob instanceof Mob && !mob.isDead && !(mob as Thing).isDying) {
                        return mob;
                    }
                }
            }
            return null;
        },

        getNpcAt: function(x, y) {
            var entity = this.getEntityAt(x, y);
            if(entity && (entity instanceof Npc)) {
                return entity;
            }
            return null;
        },

        getChestAt: function(x, y) {
            var entity = this.getEntityAt(x, y);
            if(entity && (entity instanceof Chest)) {
                return entity;
            }
            return null;
        },

        getItemAt: function(x, y) {
            if(this.map.isOutOfBounds(x, y) || !this.itemGrid) {
                return null;
            }
            var items = this.itemGrid[y]![x]!,
                item = null as (ItemType & Thing) | null;

            const keys = Object.keys(items || {});
            if(keys.length > 0) {
                keys.forEach(function(k) {
                    const i = items![k]!;
                    if(Types.isExpendableItem(i.kind)) {
                        item = i;
                    };
                });

                if(!item) {
                    // eine Muenze darunter verdeckt keine andere Beute
                    item = items![keys.filter(function(k) { return items![k]!.kind !== Types.Entities.GOLD; })[0] || keys[0]!]!;
                }
            }
            return item;
        },

        isEntityAt: function(x, y) {
            return this.getEntityAt(x, y) !== null;
        },

        isMobAt: function(x, y) {
            return this.getMobAt(x, y) !== null;
        },

        isItemAt: function(x, y) {
            return this.getItemAt(x, y) !== null;
        },

        // Der Hexenkessel samt seinem Dampf darueber.
        isCauldronAt: function(x, y) {
            var pot = this.map && this.map.witch && this.map.witch.cauldron;
            return Boolean(pot && x === pot.x && (y === pot.y || y === pot.y - 1));
        },

        // Trinken, wenn man direkt neben dem Kessel steht; der Server prueft noch einmal.
        drinkFromCauldron: function() {
            var pot = this.map && this.map.witch && this.map.witch.cauldron, player = this.player;
            if(!pot || !this.started || !player || player.isDead || player.frog ||
               Math.max(Math.abs(player.gridX - pot.x), Math.abs(player.gridY - pot.y)) > 1) { return false; }
            this.client.sendCauldron();
            return true;
        },

        isNpcAt: function(x, y) {
            return this.getNpcAt(x, y) !== null;
        },

        isChestAt: function(x, y) {
            return this.getChestAt(x, y) !== null;
        },

        findPath: function(character, x, y, ignoreList) {
            var self = this,
                grid = this.pathingGrid,
                path: PathStep[] = [];

            if(this.map.isColliding(x, y)) {
                return path;
            }

            if(this.pathfinder && character) {
                if(ignoreList) {
                    ignoreList.forEach(function(entity) {
                        self.pathfinder.ignoreEntity(entity as CharacterType);
                    });
                }

                path = this.pathfinder.findPath(grid, character, x, y, false);

                if(ignoreList) {
                    this.pathfinder.clearIgnoreList();
                }
            } else {
                console.error("Error while finding the path to "+x+", "+y+" for "+character.id);
            }
            return path;
        },

        togglePathingGrid: function() {
            if(this.debugPathing) {
                this.debugPathing = false;
            } else {
                this.debugPathing = true;
            }
        },

        toggleDebugInfo: function() {
            if(this.renderer && this.renderer.isDebugInfoVisible) {
                this.renderer.isDebugInfoVisible = false;
            } else {
                this.renderer.isDebugInfoVisible = true;
            }
        },

        movecursor: function() {
            var mouse = this.getMouseGridPosition(),
                x = mouse.x,
                y = mouse.y;

            if(this.player && !this.renderer.mobile && !this.renderer.tablet) {
                this.hoveringCollidingTile = this.map.isColliding(x, y);
                this.hoveringPlateauTile = this.player.isOnPlateau ? !this.map.isPlateau(x, y) : this.map.isPlateau(x, y);
                this.hoveringMob = this.isMobAt(x, y);
                this.hoveringItem = this.isItemAt(x, y);
                this.hoveringNpc = this.isNpcAt(x, y);
                this.hoveringChest = this.isChestAt(x, y);
                this.hoveringCauldron = this.isCauldronAt(x, y);

                if(this.hoveringMob || this.hoveringNpc || this.hoveringChest) {
                    var entity = this.getEntityAt(x, y)!;

                    if(!entity.isHighlighted) {
                        if(this.lastHovered) {
                            this.lastHovered.setHighlight(false);
                        }
                        this.lastHovered = entity;
                        entity.setHighlight(true);
                    }
                }
                else if(this.lastHovered) {
                    this.lastHovered.setHighlight(false);
                    this.lastHovered = null;
                }
            }
        },

        click: function() {
            if(!this.started || !this.player || this.player.isDead ||
               this.player.isMoving()) { return false; }
            var pos = this.getMouseGridPosition(),
                entity = this.getEntityAt(pos.x, pos.y),
                distance = Math.abs(this.player.gridX - pos.x) +
                           Math.abs(this.player.gridY - pos.y);
            // auch schraeg neben dem Kessel
            if(!entity && this.isCauldronAt(pos.x, pos.y)) { return this.drinkFromCauldron(); }
            if(distance > 1) { return false; }
            if(entity instanceof Npc) {
                this.makeNpcTalk(entity);
                return true;
            }
            if(entity instanceof Chest) {
                this.client.sendOpen(entity);
                this.audioManager.playSound("chest");
                return true;
            }
            return false;
        },

        onCharacterUpdate: function(character) {
            var target = character.target;

            if(!character.isAttacking() || character.isMoving() || !character.canAttack(this.currentTime)) {
                return;
            }
            if(character.slant || character.getOrientationTo(target!) !== character.orientation) {
                character.lookAtTarget();
            }
            character.hit();
            if(character.id === this.playerId) {
                this.client.sendHit(target!);
            }
            if(character instanceof Player && this.camera.isVisible(character)) {
                this.audioManager.playSound("hit"+Math.floor(Math.random()*2+1));
            }
        },

        isZoningTile: function(x, y) {
            var c = this.camera;

            x = x - c.gridX;
            y = y - c.gridY;

            if(x === 0 || y === 0 || x === c.gridW-1 || y === c.gridH-1) {
                return true;
            }
            return false;
        },

        getZoningOrientation: function(x, y) {
            var orientation = "" as unknown as number,
                c = this.camera;

            x = x - c.gridX;
            y = y - c.gridY;

            if(x === 0) {
                orientation = Types.Orientations.LEFT;
            }
            else if(y === 0) {
                orientation = Types.Orientations.UP;
            }
            else if(x === c.gridW-1) {
                orientation = Types.Orientations.RIGHT;
            }
            else if(y === c.gridH-1) {
                orientation = Types.Orientations.DOWN;
            }

            return orientation;
        },

        startZoningFrom: function(x, y) {
            this.zoningOrientation = this.getZoningOrientation(x, y);

            if(this.renderer.mobile || this.renderer.tablet) {
                var z = this.zoningOrientation,
                    c = this.camera,
                    ts = this.renderer.tilesize,
                    x = c.x,
                    y = c.y,
                    xoffset = (c.gridW - 2) * ts,
                    yoffset = (c.gridH - 2) * ts;

                if(z === Types.Orientations.LEFT || z === Types.Orientations.RIGHT) {
                    x = (z === Types.Orientations.LEFT) ? c.x - xoffset : c.x + xoffset;
                } else if(z === Types.Orientations.UP || z === Types.Orientations.DOWN) {
                    y = (z === Types.Orientations.UP) ? c.y - yoffset : c.y + yoffset;
                }
                c.setPosition(x, y);

                this.renderer.clearScreen(this.renderer.context);
                this.endZoning();

            }
            else {
                this.currentZoning = new Transition();
            }
            this.bubbleManager.clean();
            this.client.sendZone();
        },

        enqueueZoningFrom: function(x, y) {
            this.zoningQueue.push({x: x, y: y});

            if(this.zoningQueue.length === 1) {
                this.startZoningFrom(x, y);
            }
        },

        endZoning: function() {
            this.currentZoning = null;
            this.resetZone();
            this.zoningQueue.shift();

            if(this.zoningQueue.length > 0) {
                var pos = this.zoningQueue[0]!;
                this.startZoningFrom(pos.x, pos.y);
            }
        },

        isZoning: function() {
            return this.currentZoning !== null;
        },

        resetZone: function() {
            this.bubbleManager.clean();
            this.initAnimatedTiles();
            this.renderer.renderStaticCanvases();
        },

        resetCamera: function() {
            this.camera.focusEntity(this.player);
            this.resetZone();
        },

        say: function(message) {
            if(this.player && this.player.frog) { return; } // Frosch: nur huepfen
            this.client.sendChat(message);
        },

        createBubble: function(id, message, typed) {
            this.bubbleManager.create(id, message, this.currentTime);
            markBubble(this.bubbleManager.bubbles?.[id]?.element, typed);
        },

        destroyBubble: function(id) {
            this.bubbleManager.destroyBubble(id);
        },

        // Nach Kamerabewegungen: auch Blasen stehender Sprecher mitfuehren.
        assignBubbles: function() {
            var self = this;
            for(const id in this.bubbleManager && this.bubbleManager.bubbles) {
                const speaker = self.entities[id] || (self.player && self.player.id == (id as unknown as number) && self.player);
                if(speaker) { self.assignBubbleTo(speaker); }
            }
        },

        assignBubbleTo: function(character) {
            var bubble = this.bubbleManager.getBubbleById(character.id);

            if(bubble) {
                var s = this.renderer.scale,
                    t = 16 * s,
                    x = ((character.x - this.camera.x) * s),
                    w = parseInt(window.getComputedStyle(bubble.element).width, 10) + 24,
                    offset = (w / 2) - (t / 2),
                    offsetY,
                    y;

                if(character instanceof Npc) {
                    offsetY = 0;
                } else {
                    if(s === 2) {
                        if(this.renderer.mobile) {
                            offsetY = 0;
                        } else {
                            offsetY = 15;
                        }
                    } else {
                        offsetY = 12;
                    }
                }

                y = ((character.y - this.camera.y) * s) - (t * 2) - offsetY;

                bubble.element.style.left = x - offset + 'px';
                bubble.element.style.top = y + 'px';
            }
        },

        restart: function() {
            this.entities = {};
            this.deathpositions = {};
            this.initEntityGrid();
            this.initItemGrid();
            this.initPathingGrid();
            this.initRenderingGrid();

            this.player = new Warrior("player", this.username) as GamePlayer;
            this.initPlayer();

            this.started = true;
            this.client.enable();
            this.sendHello(this.player);

            if(this.renderer.mobile || this.renderer.tablet) {
                this.renderer.clearScreen(this.renderer.context);
            }
        },

        onGameStart: function(callback) {
            this.gamestart_callback = callback;
        },

        onDisconnect: function(callback) {
            this.disconnect_callback = callback;
        },

        onPlayerDeath: function(callback) {
            this.playerdeath_callback = callback;
        },

        onPlayerHealthChange: function(callback) {
            this.playerhp_callback = callback;
        },

        onPlayerHurt: function(callback) {
            this.playerhurt_callback = callback;
        },

        onPlayerEquipmentChange: function(callback) {
            this.equipment_callback = callback;
        },

        onNbPlayersChange: function(callback) {
            this.nbplayers_callback = callback;
        },

        onNotification: function(callback) {
            this.notification_callback = callback;
        },

        onPlayerInvincible: function(callback) {
            this.invincible_callback = callback
        },

        resize: function() {
            var x = this.camera.x,
                y = this.camera.y,
                currentScale = this.renderer.scale,
                newScale = this.renderer.getScaleFactor();

                this.renderer.rescale(newScale);
                this.camera = this.renderer.camera;
                if(this.started && this.player) {
                    this.camera.focusEntity(this.player);
                    this.currentZoning = null;
                    this.zoningQueue = [];
                    if(this.client) { this.client.sendZone(); }
                } else {
                    this.camera.setPosition(x, y);
                }

                // neu sichtbare Bereiche brauchen ihre animierten Kacheln (sonst Loecher im Wasser)
                if(this.started) {
                    this.initAnimatedTiles();
                    this.assignBubbles();
                }
                // Wechsel von schmal zu breit: Silhouetten fuer die Hervorhebung nachholen
                if(this.ready && !this.renderer.mobile && !this.renderer.tablet &&
                   !this.sprites["chest"]!.silhouetteSprite) {
                    this.initSilhouettes();
                }

                this.renderer.renderStaticCanvases();
        },

        updateBars: function() {
            if(this.player && this.playerhp_callback) {
                this.playerhp_callback(this.player.hitPoints, this.player.maxHitPoints);
            }
        },

        getDeadMobPosition: function(mobId) {
            var position;

            if(mobId in this.deathpositions) {
                position = this.deathpositions[mobId];
                delete this.deathpositions[mobId];
            }

            return position;
        },

        onAchievementUnlock: function(callback) {
            this.unlock_callback = callback;
        },

        // Der Server zaehlt und schaltet frei; hier wird nur angezeigt.
        showProgress: function(counters, unlocked, fresh) {
            var self = this;
            this.storage.setProgress(counters, unlocked);
            fresh.forEach(function(id) {
                var achievement = self.getAchievementById(id);
                if(achievement && self.unlock_callback) {
                    self.unlock_callback(achievement.id, achievement.name, achievement.desc);
                    self.audioManager.playSound("achievement");
                }
            });
            this.app.initUnlockedAchievements(this.storage.progress.unlocked);
        },

        showNotification: function(message) {
            if(this.notification_callback) {
                this.notification_callback(message);
            }
        },

        removeObsoleteEntities: function() {
            var nb = this.obsoleteEntities ? this.obsoleteEntities.length : 0,
                self = this;

            if(nb > 0) {
                this.obsoleteEntities!.forEach(function(entity: Thing) {
                    self.discardEntity(entity);
                });
                this.obsoleteEntities = null;
            }
        },

        updateCursor: function() {
            this.movecursor();
            this.updateCursorLogic();
        },

        updatePlateauMode: function() {
            if(this.map.isPlateau(this.player.gridX, this.player.gridY)) {
                this.player.isOnPlateau = true;
            } else {
                this.player.isOnPlateau = false;
            }
        },

        updatePlayerCheckpoint: function() {
            var checkpoint = this.map.getCurrentCheckpoint(this.player);

            if(checkpoint) {
                var lastCheckpoint = this.player.lastCheckpoint;
                if(!lastCheckpoint || (lastCheckpoint && lastCheckpoint.id !== checkpoint.id)) {
                    this.player.lastCheckpoint = checkpoint;
                    this.client.sendCheck(checkpoint.id);
                }
            }
        },

        forEachEntityAround: function(x, y, r, callback) {
            for(var i = x-r, max_i = x+r; i <= max_i; i += 1) {
                for(var j = y-r, max_j = y+r; j <= max_j; j += 1) {
                    if(!this.map.isOutOfBounds(i, j)) {
                        const cell = this.renderingGrid[j]![i]!;
                        for(const id in cell) {
                            callback(cell[id]!);
                        }
                    }
                }
            }
        },

    });

export default Game;
