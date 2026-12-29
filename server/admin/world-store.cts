'use strict';

import type {CodedError, RefError} from '../types/admin.cts';
import type {Raw} from '../types/json.cts';
import type {ClientMapData, DayNight, EditorMetadata, MapDoor, RoamingArea, ServerMapData} from '../../shared/js/mapdata';
type Flags = {[id: string]: boolean};
type Point = {x: number; y: number};
type SpriteImports = import('./sprite-import-store.cts').Api['SpriteImportStore']['prototype'];
type Options = {baseMapPath: string; baseClientMapPath?: string; statePath: string; publishedMapPath: string; publishedClientJsonPath?: string; publishedClientJsPath?: string; versionsDir?: string; spriteImportStore?: SpriteImports | null; storiesPath?: string; tilesetPath?: string; tilesetUrl?: string};
type Entry = {dest: string; content: string};
// `Raw`: Eingaben aus dem Browser und gespeicherte Entwuerfe, noch ungeprueft. Nach `normalize` gelten die Typen hier.
type EditorNpc = ReturnType<typeof normalizeNpc>;
type EditorMob = ReturnType<typeof normalizeMob>;
type EditorEntity = {id: string; x: number; y: number; kind: string; profileType: string; profileId: string; source: string};
/** Kachel-IDs zaehlen ab 1 (0 = leere Ebene, -1 = leeres Feld); mehrere uebereinander als Liste von unten nach oben. */
type TileCell = number | number[];
type EditorMap = ReturnType<typeof buildEditableMap>;
/** Kartenpaar, auf dem ein Entwurf beruht. tools/map/apply.js baut die Karten bei jedem Start neu (auch andere Hoehe). */
type BaseWorld = {id: string; serverText: string; clientText: string | null; server: ServerMap; client: ClientMapData | null; map: EditorMap};
type Draft = {raw: Raw; world: BaseWorld; notice: string};
type EditorState = {schemaVersion: number; baseId: string; notice?: string; revision: number; status: string; updatedAt: string; publishedAt: string | null;
    map: EditorMap; npcs: EditorNpc[]; mobs: EditorMob[]; catalogs: object};
type ServerMap = ServerMapData<EditorNpc, EditorMob>;
type ById<T> = {[id: string]: T};

var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    crypto = require('crypto') as typeof import('crypto'),
    ReferenceValidator = require('./story-reference-validator.cts') as import('./story-reference-validator.cts').Api,
    WorldPublishTransaction = require('./world-publish-transaction.cts') as import('./world-publish-transaction.cts').Api,
    SpawnSafety = require('../js/spawn-safety.cts') as import('../js/spawn-safety.cts').Api,
    MobBudget = require('../js/mob-budget.cts') as import('../js/mob-budget.cts').Api,
    DayCycle = require('../../shared/js/daycycle') as typeof import('../../shared/js/daycycle'),
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

var NPC_KINDS = ['guard','king','octocat','villagegirl','villager','priest','scientist','agent','rick','nyan','sorcerer','beachnpc','forestnpc','desertnpc','lavanpc','coder'];
var MOB_KINDS = ['rat','skeleton','goblin','ogre','spectre','crab','bat','wizard','eye','snake','skeleton2','boss','deathknight','witch'];
var MAX_TILE_LAYERS = 12;

function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)); }
function readJson(filepath: string) { return JSON.parse(fs.readFileSync(filepath, 'utf8')); }

function atomicWriteText(filepath: string, content: string) {
    var dir = path.dirname(filepath),
        temp = filepath + '.tmp-' + process.pid + '-' + Date.now();
    fs.mkdirSync(dir, {recursive: true, mode: 0o700});
    fs.writeFileSync(temp, content, {mode: 0o600});
    fs.renameSync(temp, filepath);
    fs.chmodSync(filepath, 0o600);
}

function atomicWrite(filepath: string, value: unknown) {
    atomicWriteText(filepath, JSON.stringify(value, null, 2) + '\n');
}

function id(prefix: string) { return prefix + '_' + crypto.randomBytes(6).toString('hex'); }
function int(value: unknown, min: number, max: number, fallback: number) {
    var n = Number(value);
    if(!Number.isInteger(n)) { return fallback; }
    return Math.min(max, Math.max(min, n));
}
function text(value: unknown, max: number) { return String(value == null ? '' : value).trim().slice(0, max); }
function bool(value: unknown) { return value !== false; }

function readPngDimensions(filepath: string) {
    var buffer;
    try { buffer = fs.readFileSync(filepath); }
    catch(error) { return null; }
    if(buffer.length < 24 ||
        buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4e || buffer[3] !== 0x47 ||
        buffer[4] !== 0x0d || buffer[5] !== 0x0a || buffer[6] !== 0x1a || buffer[7] !== 0x0a ||
        buffer.toString('ascii', 12, 16) !== 'IHDR') { return null; }
    var width = buffer.readUInt32BE(16), height = buffer.readUInt32BE(20);
    if(!width || !height || width > 32768 || height > 32768) { return null; }
    return {width: width, height: height};
}

function maxBaseTileId(baseClient: Pick<ClientMapData, 'data'> | null) {
    var max = -1;
    if(!baseClient || !Array.isArray(baseClient.data)) { return max; }
    baseClient.data.forEach(function(cell) {
        (Array.isArray(cell) ? cell : [cell]).forEach(function(value) {
            if(Number.isInteger(value) && value > max) { max = value; }
        });
    });
    return max;
}

function buildTileCatalog(baseClient: Pick<ClientMapData, 'data' | 'tilesize'> | null, tilesetPath: string | null, tilesetUrl: string) {
    var tileSize = int(baseClient && baseClient.tilesize, 1, 512, 16),
        dimensions = tilesetPath ? readPngDimensions(tilesetPath) : null,
        columns = 0,
        rows = 0,
        count = 0,
        fallbackMax = maxBaseTileId(baseClient);
    if(dimensions && dimensions.width % tileSize === 0 && dimensions.height % tileSize === 0) {
        columns = dimensions.width / tileSize;
        rows = dimensions.height / tileSize;
        count = columns * rows;
    }
    if(count <= 0) { count = fallbackMax + 1; }
    return {
        url: text(tilesetUrl || '/img/1/tilesheet.png', 240),
        tileSize: tileSize,
        width: dimensions ? dimensions.width : 0,
        height: dimensions ? dimensions.height : 0,
        columns: columns,
        rows: rows,
        count: Math.max(0, count),
        maxTileId: count > 0 ? count : -1,
        measured: Boolean(dimensions && columns && rows)
    };
}

// Einheitliche Schreibweise eines Feldes, null = ungueltig. Leere Ebenen (0) bleiben zwischen anderen stehen,
// damit die uebrigen ihren Platz behalten.
function cleanCell(value: unknown, maxTileId: number): TileCell | null {
    if(!Array.isArray(value)) {
        return typeof value === 'number' && Number.isInteger(value) && value >= -1 && value <= maxTileId ? value : null;
    }
    if(value.length > MAX_TILE_LAYERS || !value.every(function(tile) {
        return Number.isInteger(tile) && tile >= 0 && tile <= maxTileId;
    })) { return null; }
    var layers: number[] = value.slice();
    while(layers.length && layers[layers.length - 1] === 0) { layers.pop(); }
    return layers.length > 1 ? layers : layers.length ? layers[0]! : -1;
}

function normalizeTileData(input: unknown, fallback: unknown, expectedLength: number, maxTileId: number): TileCell[] {
    var source = Array.isArray(input) ? input : [],
        base = Array.isArray(fallback) ? fallback : [],
        length = int(expectedLength, 0, 10000000, 0),
        max = Number.isInteger(maxTileId) && maxTileId >= -1 ? maxTileId : -1,
        data: TileCell[] = new Array(length),
        i;
    for(i = 0; i < length; i += 1) {
        data[i] = cleanCell(source[i], max) ?? cleanCell(base[i], max) ?? -1;
    }
    return data;
}

function sameCell(a: TileCell | undefined, b: TileCell | undefined) {
    if(!Array.isArray(a) || !Array.isArray(b)) { return a === b; }
    return a.length === b.length && a.every(function(tile, i) { return tile === b[i]; });
}

// Beim Bauen gilt: Was im Editor unveraendert blieb, kommt woertlich aus der Ausgangskarte.
function keepCells(original: unknown[], clean: TileCell[], next: TileCell[]) {
    // Der Originalkarte fehlen die letzten beiden Felder; der Editor fuellt sie als leer auf.
    var end = next.length;
    while(end > original.length && next[end - 1] === -1) { end -= 1; }
    return next.slice(0, end).map(function(cell, i) {
        return clone(i < original.length && sameCell(cell, clean[i]) ? original[i] as TileCell : cell);
    });
}
function keepIndices(original: number[] | undefined, next: number[]) {
    var list = original || [], known = new Set(list), wanted = new Set(next);
    return list.filter(function(value) { return wanted.has(value); })
        .concat(next.filter(function(value) { return !known.has(value); }));
}
/** `clean` liefert die Editor-Schreibweise; was der Editor nicht darstellen kann, bleibt an seiner Stelle erhalten. */
function keepList<T>(original: T[] | undefined, next: T[], clean: (item: T) => T | undefined): T[] {
    var known = new Map<string, T>(), hidden: {at: number; item: T}[] = [];
    (original || []).forEach(function(item, at) {
        var tidy = clean(item);
        if(tidy === undefined) { hidden.push({at: at, item: item}); }
        else if(!known.has(JSON.stringify(tidy))) { known.set(JSON.stringify(tidy), item); }
    });
    var out = next.map(function(item) { return clone(known.get(JSON.stringify(item)) ?? item); });
    hidden.forEach(function(entry) { out.splice(Math.min(entry.at, out.length), 0, clone(entry.item)); });
    return out;
}
// Der Browserkarte fehlt das Startfeld-Kennzeichen `s`.
function keepClientCheckpoints(original: ClientMapData['checkpoints'] | undefined, next: EditorMap['checkpoints']) {
    return next.map(function(cp) {
        var old = (original || []).find(function(item) { return item.id === cp.id; });
        return clone(old && old.x === cp.x && old.y === cp.y && old.w === cp.w && old.h === cp.h &&
            (old.s === undefined || old.s === cp.s) ? old : cp);
    });
}

function normalizeBrain(brain: Raw, fallbackPreset: string) {
    brain = brain || {};
    var presets = ['villager','merchant','guard','passive','aggressive','coward','territorial','companion'],
        modes = ['wander','patrol','follow'],
        preset = presets.indexOf(brain.preset) >= 0 ? brain.preset : fallbackPreset,
        mode = modes.indexOf(brain.mode) >= 0 ? brain.mode : (preset === 'guard' ? 'patrol' : (preset === 'companion' ? 'follow' : 'wander')),
        moveChance = Number(brain.moveChance),
        fleeBelowHp = Number(brain.fleeBelowHp),
        patrol = Array.isArray(brain.patrol) ? brain.patrol.slice(0,32).map(function(point: Raw) {
            return {x:int(point && point.x,1,1000,1),y:int(point && point.y,1,1000,1)};
        }) : [];
    if(!Number.isFinite(moveChance)) { moveChance = 0.6; }
    if(!Number.isFinite(fleeBelowHp)) { fleeBelowHp = preset === 'coward' ? 0.4 : 0; }
    return {
        enabled: brain.enabled !== false, preset:preset, mode:mode,
        thinkMs:int(brain.thinkMs,400,10000,1200), vision:int(brain.vision,1,50,7),
        wanderRadius:int(brain.wanderRadius,1,50,6), moveChance:Math.max(0,Math.min(1,moveChance)),
        fleeFromMobs:typeof brain.fleeFromMobs === 'boolean' ? brain.fleeFromMobs : ['villager','merchant','companion'].indexOf(preset) >= 0, fleeBelowHp:Math.max(0,Math.min(0.95,fleeBelowHp)),
        aggressive:typeof brain.aggressive === 'boolean' ? brain.aggressive : ['aggressive','coward','territorial'].indexOf(preset) >= 0, leash:int(brain.leash,2,100,10),
        followDistance:int(brain.followDistance,1,10,2), patrol:patrol
    };
}

function tileToPosition(tile: number | string, width: number) {
    var zero = Number(tile) - 1;
    return {x: (zero % width) + 1, y: Math.floor(zero / width)};
}
function positionToTile(x: number, y: number, width: number) { return (y * width) + x; }

// Figuren, die der Editor nicht darstellen kann, bleiben beim Veroeffentlichen unveraendert stehen.
function editableEntity(base: ServerMap, tile: string) {
    var pos = tileToPosition(tile, base.width), kind = String(base.staticEntities[tile]);
    return pos.x >= 1 && pos.y >= 1 && pos.x < base.width && pos.y < base.height &&
        (NPC_KINDS.includes(kind) || MOB_KINDS.includes(kind) || STATIC_ITEM_KINDS.has(kind));
}

function buildEditableMap(base: ServerMap, baseClient: ClientMapData | null, maxTileId: number) {
    var entities: EditorEntity[] = [], tileCount = base.width * base.height,
        baseTileData = baseClient && Array.isArray(baseClient.data) ? baseClient.data : [];
    Object.keys(base.staticEntities || {}).forEach(function(tile) {
        if(!editableEntity(base, tile)) { return; }
        var pos = tileToPosition(tile, base.width);
        entities.push({id:'base_' + tile,x:pos.x,y:pos.y,kind:String(base.staticEntities[tile]),profileType:'',profileId:'',source:'base'});
    });
    return {
        width: base.width,
        height: base.height,
        data: normalizeTileData(baseTileData, baseTileData, tileCount, maxTileId),
        collisions: Array.isArray(base.collisions) ? base.collisions.slice() : [],
        blocking: Array.isArray(baseClient && baseClient.blocking)?baseClient!.blocking!.slice():[],
        plateau: Array.isArray(baseClient && baseClient.plateau)?baseClient!.plateau!.slice():[],
        high: Array.isArray(baseClient && baseClient.high)?baseClient!.high.slice():[],
        doors: clone(base.doors || []),
        checkpoints: clone(base.checkpoints || []),
        chestAreas: clone(base.chestAreas || []),
        staticChests: clone(base.staticChests || []),
        roamingAreas: clone(base.roamingAreas || []),
        spawnSafeRadius: SpawnSafety.normalizeRadius(base.spawnSafeRadius),
        maxNearbyMobs: MobBudget.normalizeLimit(base.maxNearbyMobs),
        dayNight: DayCycle.normalize(base.dayNight),
        entities: entities
    };
}

function keepDayNight(target: {dayNight?: DayNight}, next: EditorMap['dayNight']) {
    if(target.dayNight === undefined ? JSON.stringify(next) !== JSON.stringify(DayCycle.normalize(undefined)) :
       JSON.stringify(next) !== JSON.stringify(DayCycle.normalize(target.dayNight))) { target.dayNight = next; }
}

function normalizeLayerIndices(list: unknown, base: unknown, limit: number, minimum: number): number[] {
    if(!Array.isArray(list)) { list=Array.isArray(base)?base:[]; }
    return Array.from(new Set<number>((list as number[]).filter(function(value) {
        return Number.isSafeInteger(value) && value >= minimum && value < limit;
    }))).sort(function(a,b){return a-b;});
}
function validLayerIndices(list: unknown, limit: number, minimum: number) {
    return list == null || Array.isArray(list) && list.every(function(value) {
        return Number.isSafeInteger(value) && value >= minimum && value < limit;
    });
}

function validateRawWorld(raw: Raw, width: number, height: number, maxTileId: number, migrateLegacy?: boolean) {
    var errors: {path: string; message: string}[] = [], map = raw && raw.map, total = width * height;
    function add(path: string, message: string) { errors.push({path:path,message:message}); }
    if(!map || typeof map !== 'object' || Array.isArray(map)) {
        add('map','Map missing or invalid.');
    } else {
        if(map.width != null && map.width !== width || map.height != null && map.height !== height) {
            add('map.width/height','Dimensions do not match the original map.');
        }
        if(map.spawnSafeRadius != null &&
            (!Number.isInteger(map.spawnSafeRadius) || map.spawnSafeRadius < 0 ||
             map.spawnSafeRadius > SpawnSafety.MAX_RADIUS)) {
            add('map.spawnSafeRadius', 'The safe distance must be between 0 and 20 tiles.');
        }
        if(map.maxNearbyMobs != null && (!Number.isInteger(map.maxNearbyMobs) ||
            map.maxNearbyMobs < 1 || map.maxNearbyMobs > MobBudget.MAX_NEARBY_MAX)) {
            add('map.maxNearbyMobs', 'The nearby mob limit must be between 1 and 24.');
        }
        if(map.dayNight != null && (!map.dayNight || typeof map.dayNight !== 'object' ||
            Array.isArray(map.dayNight) || typeof map.dayNight.enabled !== 'boolean' ||
            !Number.isInteger(map.dayNight.dayMinutes) || map.dayNight.dayMinutes < 5 ||
            map.dayNight.dayMinutes > 60 || !Number.isInteger(map.dayNight.nightMinutes) ||
            map.dayNight.nightMinutes < 5 || map.dayNight.nightMinutes > 30)) {
            add('map.dayNight', 'Invalid day/night cycle configuration.');
        }
        if(map.data != null) {
            if(!Array.isArray(map.data)) {
                add('map.data','Invalid tile grid.');
            } else if(map.data.length === total) {
                var i = map.data.findIndex(function(cell: unknown) { return cleanCell(cell, maxTileId) === null; });
                if(i !== -1) { add('map.data['+i+']','Tile outside the tileset catalogue.'); }
            }
        }
        if(!validLayerIndices(map.blocking,total,0)) { add('map.blocking','Blocking cell outside the map.'); }
        if(!validLayerIndices(map.plateau,total,0)) { add('map.plateau','Plateau cell outside the map.'); }
        if(!validLayerIndices(map.high,maxTileId+1,1)) { add('map.high','Foreground tile outside the tileset.'); }
        if(map.collisions != null && (!Array.isArray(map.collisions) ||
           map.collisions.some(function(v: number){return !Number.isSafeInteger(v)||v<0||v>=total;}))) {
            add('map.collisions','Collisions must be valid integer indices.');
        }
        if(!migrateLegacy && map.checkpoints != null && (!Array.isArray(map.checkpoints) ||
           normalizeCheckpointAreas(map.checkpoints,width,height).length !== map.checkpoints.length)) {
            add('map.checkpoints','Duplicate or out-of-bounds checkpoint.');
        }
        if(map.entities != null && (!Array.isArray(map.entities) ||
           map.entities.some(function(e: Raw) {
               return !e || !Number.isSafeInteger(e.x)||!Number.isSafeInteger(e.y)||
                 e.x < 1||e.y < 1||e.x >= width||e.y >= height;
           }))) { add('map.entities','Entity positioned outside the map.'); }
    }
    return {ok:errors.length === 0,errors:errors};
}
function requireRawWorld(raw: Raw,width: number,height: number,maxTileId: number,migrateLegacy?: boolean) {
    var report=validateRawWorld(raw,width,height,maxTileId,migrateLegacy);
    if(!report.ok) {
        var error: CodedError=new Error('World validation failed: '+report.errors.slice(0,5).map(function(e){return e.path+' — '+e.message;}).join(' | '));
        error.code='WORLD_MAP_VALIDATION';error.statusCode=422;error.details=report.errors;throw error;
    }
}

function chestItemCatalog() {
    var out: {id: number; name: string}[] = [];
    Types.forEachKind(function(kind: number, name: string) {
        if(Number.isSafeInteger(kind) && Types.isItem(kind)) { out.push({id:kind,name:name}); }
    });
    return out.sort(function(a,b){return a.id-b.id;});
}
var CHEST_ITEM_CATALOG = chestItemCatalog();
var CHEST_ITEM_IDS = new Set(CHEST_ITEM_CATALOG.map(function(entry){return entry.id;}));
function validChestItems(items: unknown) {
    return Array.isArray(items) && items.length >= 1 && items.length <= 20 &&
           items.every(function(v){return Number.isSafeInteger(v) && CHEST_ITEM_IDS.has(v);});
}
function normalizeStaticChests(list: Raw,width: number,height: number) {
    if(!Array.isArray(list)) { return []; }
    var used = new Set<string>(),out: {x: number; y: number; i: number[]}[] = [];
    list.slice(0,5000).forEach(function(chest) {
        if(!chest || typeof chest !== 'object' || Array.isArray(chest) ||
           !Number.isSafeInteger(chest.x) || !Number.isSafeInteger(chest.y) ||
           chest.x < 1 || chest.x >= width || chest.y < 1 || chest.y >= height ||
           !validChestItems(chest.i)) { return; }
        var key = chest.x + ':' + chest.y;
        if(used.has(key)) { return; }
        used.add(key); out.push({x:chest.x,y:chest.y,i:chest.i.slice()});
    });
    return out;
}
function normalizeChestAreas(list: Raw,width: number,height: number) {
    if(!Array.isArray(list)) { return []; }
    var used = new Set<string>(),out: {x: number; y: number; w: number; h: number; i: number[]; tx: number; ty: number}[] = [];
    list.slice(0,1000).forEach(function(area) {
        if(!area || typeof area !== 'object' || Array.isArray(area) ||
           ![area.x,area.y,area.w,area.h,area.tx,area.ty].every(Number.isSafeInteger) ||
           area.x < 1 || area.y < 1 || area.w < 1 || area.h < 1 ||
           area.x + area.w >= width || area.y + area.h >= height ||
           area.tx < 1 || area.tx >= width || area.ty < 1 || area.ty >= height ||
           !validChestItems(area.i)) { return; }
        var key = area.x + ':' + area.y + ':' + area.w + ':' + area.h;
        if(used.has(key)) { return; }
        used.add(key);out.push({x:area.x,y:area.y,w:area.w,h:area.h,i:area.i.slice(),tx:area.tx,ty:area.ty});
    });
    return out;
}
function requireValidChests(map: Raw,width: number,height: number) {
    if(!map) { return; }
    var stat=map.staticChests,areas=map.chestAreas;
    if(stat != null && (!Array.isArray(stat) || stat.length > 5000 ||
       normalizeStaticChests(stat,width,height).length !== stat.length) ||
       areas != null && (!Array.isArray(areas) || areas.length > 1000 ||
       normalizeChestAreas(areas,width,height).length !== areas.length)) {
        var error: CodedError = new Error('Invalid chests: check position, region, target and numeric item IDs.');
        error.code='WORLD_CHEST_VALIDATION';error.statusCode=422;throw error;
    }
}

function normalizeDoorLinks(list: Raw, width: number, height: number) {
    if(!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) { return []; }
    var used = new Set<string>(), result: MapDoor[] = [];
    if(!Array.isArray(list)) { return result; }
    list.slice(0, 1000).forEach(function(door) {
        if(!door || typeof door !== 'object' || Array.isArray(door)) { return; }
        if(![door.x, door.y, door.tx, door.ty, door.p].every(Number.isSafeInteger)) { return; }
        if(door.x < 0 || door.y < 0 || door.tx < 0 || door.ty < 0 ||
           door.x >= width || door.tx >= width || door.y >= height || door.ty >= height ||
           door.p !== 0 && door.p !== 1 || !['u','d','l','r'].includes(door.to) ||
           door.x === door.tx && door.y === door.ty) { return; }
        var key = door.x + ':' + door.y,
            hasCamera = Object.prototype.hasOwnProperty.call(door, 'tcx') ||
                        Object.prototype.hasOwnProperty.call(door, 'tcy');
        if(used.has(key)) { return; }
        if(hasCamera && (!Number.isSafeInteger(door.tcx) || !Number.isSafeInteger(door.tcy) ||
            door.tcx < 0 || door.tcy < 0 || door.tcx >= width || door.tcy >= height)) { return; }
        used.add(key);
        var clean: MapDoor = {x:door.x,y:door.y,p:door.p,to:door.to,tx:door.tx,ty:door.ty};
        if(hasCamera) { clean.tcx=door.tcx; clean.tcy=door.tcy; }
        result.push(clean);
    });
    return result;
}

function requireValidDoorLinks(list: Raw, width: number, height: number) {
    if(list == null) { return; }
    if(!Array.isArray(list) || list.length > 1000 ||
       normalizeDoorLinks(list, width, height).length !== list.length) {
        var error: CodedError = new Error('Invalid doors/teleports: check unique origin, target, orientation, portal and camera.');
        error.code = 'WORLD_DOOR_VALIDATION';
        error.statusCode = 422;
        throw error;
    }
}

function normalizeCheckpointAreas(list: Raw, width: number, height: number) {
    if(!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) { return []; }
    var seen = new Set<number>(), out: {id: number; x: number; y: number; w: number; h: number; s: number}[] = [];
    if(!Array.isArray(list)) { return out; }
    list.slice(0, 1000).forEach(function(cp) {
        if(!cp || typeof cp !== 'object' || Array.isArray(cp)) { return; }
        var values = [cp.id, cp.x, cp.y, cp.w, cp.h];
        if(!values.every(Number.isSafeInteger)) { return; }
        if(cp.id < 1 || seen.has(cp.id) || cp.x < 0 || cp.y < 0 ||
           cp.w < 1 || cp.h < 1 || cp.x + cp.w > width || cp.y + cp.h > height) { return; }
        if(cp.s != null && cp.s !== 0 && cp.s !== 1) { return; }
        seen.add(cp.id);
        out.push({id:cp.id, x:cp.x, y:cp.y, w:cp.w, h:cp.h, s:cp.s === 1 ? 1 : 0});
    });
    return out;
}

function requireStartingCheckpoint(state: EditorState, base: ServerMap) {
    if(Array.isArray(base.checkpoints) && base.checkpoints.some(function(cp){return cp && cp.s === 1;}) &&
       !state.map.checkpoints.some(function(cp){return cp.s === 1;})) {
        var error: CodedError = new Error('The world must keep at least one starting checkpoint.');
        error.code = 'WORLD_START_CHECKPOINT_REQUIRED';
        error.statusCode = 422;
        throw error;
    }
}

function normalizeDrops(list: Raw) {
    if(!Array.isArray(list)) { return []; }
    return list.slice(0, 20).map(function(drop) { return {kind:text(drop.kind,40),chance:int(drop.chance,0,100,0)}; })
        .filter(function(drop) { return drop.kind && drop.chance > 0; });
}
function normalizeSpriteId(value: unknown) {
    return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value) ? value : '';
}
function requirePublishedSpriteReferences(state: Pick<EditorState, 'npcs' | 'mobs'>, spriteImports: SpriteImports | null) {
    var profiles=(state.npcs as {id: string; spriteId: string}[]||[]).concat(state.mobs||[]);
    profiles.forEach(function(profile) {
        if(!profile.spriteId) { return; }
        if(!spriteImports) {
            var missing: CodedError=new Error('The sprite catalogue is not available for this publication.');
            missing.code='WORLD_SPRITE_IMPORT_UNAVAILABLE';missing.statusCode=422;throw missing;
        }
        try {
            var record=spriteImports.get(profile.spriteId);
            if(record.published!==true||!record.animations||!record.animations.idle_down)
                throw new Error('Sprite not published or without an idle animation.');
        }catch(e){
            var error: CodedError=new Error('The sprite of profile '+profile.id+' is missing or was not published.');
            error.code='WORLD_SPRITE_REFERENCE_INVALID';error.statusCode=422;throw error;
        }
    });
}
function normalizeNpc(profile: Raw) {
    profile = profile || {};
    return {
        id: text(profile.id,80) || id('npc'), name: text(profile.name,80) || 'New NPC',
        baseKind: NPC_KINDS.indexOf(profile.baseKind) >= 0 ? profile.baseKind : 'villager', spriteId: normalizeSpriteId(profile.spriteId), enabled: bool(profile.enabled),
        dialogue: Array.isArray(profile.dialogue) ? profile.dialogue.slice(0,50).map(function(line: Raw){return text(line,500);}).filter(Boolean) : [],
        storyId: text(profile.storyId,80), missionId: text(profile.missionId,80), completionMissionId: text(profile.completionMissionId,80),
        brain: normalizeBrain(profile.brain, (profile.baseKind === 'guard' || profile.baseKind === 'king') ? 'guard' : 'villager')
    };
}
function normalizeMob(profile: Raw) {
    profile = profile || {};
    return {
        id: text(profile.id,80) || id('mob'), name: text(profile.name,80) || 'New Mob',
        baseKind: MOB_KINDS.indexOf(profile.baseKind) >= 0 ? profile.baseKind : 'rat', spriteId: normalizeSpriteId(profile.spriteId), enabled: bool(profile.enabled),
        hitPoints: int(profile.hitPoints,1,1000000,50), armorLevel: int(profile.armorLevel,0,1000,1),
        weaponLevel: int(profile.weaponLevel,0,1000,1), respawnMs: int(profile.respawnMs,1000,3600000,30000),
        aggroDistance: int(profile.aggroDistance,1,200,50), drops: normalizeDrops(profile.drops), brain: normalizeBrain(profile.brain, 'aggressive')
    };
}
var STATIC_ITEM_KINDS = new Set(CHEST_ITEM_CATALOG.map(function(entry){return entry.name;}));
function requireValidStaticItems(map: Raw, width: number, height: number, original?: EditorEntity[]) {
    if(!map || map.entities == null) { return; }
    if(!Array.isArray(map.entities)) { throw staticItemError(); }
    var items: Raw[] = map.entities, locations = new Set<string>(), chestLocations = new Set<string>(),
        blocked = new Set(Array.isArray(map.collisions) ? map.collisions : []),
        itemIds = new Set(),
        untouched = new Set((original || []).map(function(e) { return e.id + ':' + e.kind + ':' + e.x + ':' + e.y; }));
    (Array.isArray(map.staticChests) ? map.staticChests : []).forEach(function(chest: Raw) {
        if(chest && Number.isSafeInteger(chest.x) && Number.isSafeInteger(chest.y)) {
            chestLocations.add(chest.x + ':' + chest.y);
        }
    });
    items.forEach(function(entity) {
        if(!entity || typeof entity !== 'object') { return; }
        if(Number.isSafeInteger(entity.x) && Number.isSafeInteger(entity.y)) {
            locations.add(entity.x + ':' + entity.y);
        }
    });
    items.forEach(function(entity) {
        if(!entity || typeof entity !== 'object' || Array.isArray(entity)) { return; }
        if(entity.profileType !== 'item' && !STATIC_ITEM_KINDS.has(entity.kind)) { return; }
        var key = entity.x + ':' + entity.y;
        // Bestand der Ausgangskarte darf auch auf gesperrten Feldern liegen; doppelt belegt werden darf er nicht.
        if(!STATIC_ITEM_KINDS.has(entity.kind) ||
           (entity.profileType !== '' && entity.profileType !== 'item' && entity.profileType != null) ||
           (entity.profileId != null && entity.profileId !== '') ||
           typeof entity.id !== 'string' || !entity.id || entity.id.length > 100 ||
           itemIds.has(entity.id) || !Number.isSafeInteger(entity.x) || !Number.isSafeInteger(entity.y) ||
           entity.x < 1 || entity.y < 1 || entity.x >= width || entity.y >= height ||
           chestLocations.has(key) ||
           blocked.has(entity.y * width + entity.x) && !untouched.has(entity.id + ':' + entity.kind + ':' + key) ||
           items.some(function(other) { return other !== entity && other &&
               other.x === entity.x && other.y === entity.y; })) {
            throw staticItemError();
        }
        itemIds.add(entity.id);
    });
}
function staticItemError() {
    var error: CodedError = new Error('Invalid static item: check type, position, collision and overlap.');
    error.code = 'WORLD_STATIC_ITEM_VALIDATION';
    error.statusCode = 422;
    return error;
}
function normalizeEntity(entity: Raw, map: {width: number; height: number}, npcIds: Flags, mobIds: Flags): EditorEntity {
    entity = entity || {};
    var profileType = entity.profileType === 'npc' || entity.profileType === 'mob' || entity.profileType === 'item' ? entity.profileType : '',
        profileId = text(entity.profileId,80), kind = text(entity.kind,40);
    if(profileType === 'npc' && !npcIds[profileId]) { profileType=''; profileId=''; }
    if(profileType === 'mob' && !mobIds[profileId]) { profileType=''; profileId=''; }
    if(profileType === 'item') { profileId=''; }
    if(profileType === '' && NPC_KINDS.indexOf(kind) < 0 && MOB_KINDS.indexOf(kind) < 0 && !STATIC_ITEM_KINDS.has(kind)) { kind='villager'; }
    return {id:text(entity.id,100)||id('entity'),x:int(entity.x,1,Math.max(1,map.width-1),1),y:int(entity.y,1,Math.max(1,map.height-1),1),kind:kind,profileType:profileType,profileId:profileId,source:entity.source === 'base' ? 'base' : 'editor'};
}
function normalizeMobAreas(list: Raw, width: number, height: number, mobProfiles: Raw) {
    if(!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 3 || height < 3) { return []; }
    var seen = new Set<number>(), result: RoamingArea[] = [], byId: {[id: string]: string} = Object.create(null);
    (Array.isArray(mobProfiles) ? mobProfiles : []).forEach(function(profile) {
        if(profile && typeof profile.id === 'string' && MOB_KINDS.includes(profile.baseKind)) {
            byId[profile.id] = profile.baseKind;
        }
    });
    if(!Array.isArray(list)) { return result; }
    list.slice(0, 2000).forEach(function(area) {
        if(!area || typeof area !== 'object' || Array.isArray(area)) { return; }
        var areaWidth = area.width === undefined ? area.w : area.width,
            areaHeight = area.height === undefined ? area.h : area.height,
            id = area.id, x = area.x, y = area.y, nb = area.nb,
            profileId = area.profileId == null ? '' : area.profileId,
            kind = area.type;
        if(area.period != null && !['always','day','night'].includes(area.period)) { return; }
        if(![id, x, y, areaWidth, areaHeight, nb].every(Number.isSafeInteger) ||
           id < 0 || id > 999999 || seen.has(id) || x < 1 || y < 1 ||
           areaWidth < 1 || areaHeight < 1 || x + areaWidth >= width ||
           y + areaHeight >= height || nb < 1 || nb > 500 ||
           typeof profileId !== 'string' || profileId.length > 80 ||
           (profileId && !Object.prototype.hasOwnProperty.call(byId, profileId)) ||
           !MOB_KINDS.includes(kind) || (profileId && byId[profileId] !== kind)) { return; }
        seen.add(id);
        result.push({id:id, x:x, y:y, width:areaWidth, height:areaHeight, nb:nb,
                     type:kind, profileId:profileId,
                     ...(area.period === 'night' || area.period === 'day' ? {period:area.period} : {})});
    });
    return result;
}

function requireValidMobAreas(list: Raw, width: number, height: number, profiles: Raw) {
    if(list == null) { return; }
    if(!Array.isArray(list) || list.length > 2000 ||
       normalizeMobAreas(list, width, height, profiles).length !== list.length) {
        var error: CodedError = new Error('Invalid mob areas: check IDs, bounds, count, type and mob profile.');
        error.code = 'WORLD_MOB_AREA_VALIDATION';
        error.statusCode = 422;
        throw error;
    }
}

class WorldStore {
    declare baseMapPath: string;
    declare baseClientMapPath: string | undefined;
    declare statePath: string;
    declare publishedMapPath: string;
    declare publishedClientJsonPath: string | undefined;
    declare publishedClientJsPath: string | undefined;
    declare versionsDir: string;
    declare spriteImports: SpriteImports | null;
    declare storiesPath: string;
    declare tilesetPath: string | null;
    declare tilesetUrl: string;
    declare basesDir: string;
    /** Karten dieses Starts. */
    declare current: BaseWorld;
    /** Zuletzt gelesene aeltere Ausgangskarte. */
    declare older: BaseWorld | null;
    declare tileCatalog: ReturnType<typeof buildTileCatalog>;

    constructor(options: Options) {
        options = options || {};
        this.baseMapPath = options.baseMapPath;
        this.baseClientMapPath = options.baseClientMapPath;
        this.statePath = options.statePath;
        this.publishedMapPath = options.publishedMapPath;
        this.publishedClientJsonPath = options.publishedClientJsonPath;
        this.publishedClientJsPath = options.publishedClientJsPath;
        this.versionsDir = options.versionsDir!;
        this.spriteImports = options.spriteImportStore || null;
        WorldPublishTransaction.recover(this.versionsDir);
        this.storiesPath = options.storiesPath || path.join(path.dirname(this.statePath), 'stories.json');
        this.tilesetPath = options.tilesetPath || (this.baseClientMapPath ? path.join(path.dirname(this.baseClientMapPath), '..', 'img', '1', 'tilesheet.png') : null);
        this.tilesetUrl = options.tilesetUrl || '/img/1/tilesheet.png';
        this.basesDir = path.join(path.dirname(this.statePath), 'world-editor-bases');
        this.older = null;
        var clientText = this.baseClientMapPath ? fs.readFileSync(this.baseClientMapPath, 'utf8') : null;
        this.tileCatalog = buildTileCatalog(clientText === null ? null : JSON.parse(clientText), this.tilesetPath, this.tilesetUrl);
        this.current = this._readWorld(fs.readFileSync(this.baseMapPath, 'utf8'), clientText);
    }

    _readWorld(serverText: string, clientText: string | null): BaseWorld {
        var server: ServerMap = JSON.parse(serverText), client: ClientMapData | null = clientText === null ? null : JSON.parse(clientText),
            world = {id: crypto.createHash('sha256').update(serverText + '\0' + (clientText || '')).digest('hex').slice(0, 32),
                serverText: serverText, clientText: clientText, server: server, client: client,
                map: buildEditableMap(server, client, this.tileCatalog.maxTileId)};
        world.map = this._normalizeMap(clone(world.map), world, [], {}, {});
        return world;
    }

    _baseFile(id: string, part: string) { return path.join(this.basesDir, id + '.' + part + '.json'); }

    /** Ausgangskarte sichern: beim naechsten Start gibt es sie sonst nicht mehr. */
    _remember(world: BaseWorld) {
        if(!fs.existsSync(this._baseFile(world.id, 'server'))) { atomicWriteText(this._baseFile(world.id, 'server'), world.serverText); }
        if(world.clientText !== null && !fs.existsSync(this._baseFile(world.id, 'client'))) {
            atomicWriteText(this._baseFile(world.id, 'client'), world.clientText);
        }
    }

    _world(id: unknown): BaseWorld {
        if(id === this.current.id) { return this.current; }
        if(this.older && this.older.id === id) { return this.older; }
        var world: BaseWorld | null = null;
        if(typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)) {
            try {
                world = this._readWorld(fs.readFileSync(this._baseFile(id, 'server'), 'utf8'),
                    fs.existsSync(this._baseFile(id, 'client')) ? fs.readFileSync(this._baseFile(id, 'client'), 'utf8') : null);
            } catch(ignore) {}
        }
        if(!world || world.id !== id) {
            var error: CodedError = new Error('The source map of this draft was not found or is damaged. Nothing was changed. ' +
                'Use "Restore original map" to start from the current map.');
            error.code='WORLD_BASE_MISSING';error.statusCode=409;throw error;
        }
        this.older = world;
        return world;
    }

    /** Entwuerfe ohne `baseId` stammen vom alten Editor, der jedes gestapelte Feld als -1 speicherte. */
    _legacyFits(map: Raw) {
        var world = this.current, single = 0, same = 0;
        if(map.width != null && map.width !== world.map.width || map.height != null && map.height !== world.map.height) { return false; }
        if(!Array.isArray(map.data)) { return true; }
        world.map.data.forEach(function(cell, i) {
            if(Array.isArray(cell)) { return; }
            single += 1;
            if(sameCell(cell, map.data[i])) { same += 1; }
        });
        // kleine Testkarten duerfen stark bearbeitet sein; bei echten Karten heisst weniger: anderer Kartenbau
        return single < 1000 || same >= single * 0.9;
    }

    _repairLegacy(raw: Raw): Draft {
        var world = this.current, repaired = 0, map = raw.map;
        if(map && Array.isArray(map.data)) {
            map.data = map.data.map(function(cell: unknown, i: number) {
                var base = world.map.data[i];
                if(cell !== -1 || !Array.isArray(base)) { return cell; }
                repaired += 1;
                return base.slice();
            });
        }
        raw.baseId = world.id;
        return {raw: raw, world: world, notice: repaired ? 'Draft of the old editor: ' + repaired +
            ' cells with several layers had been erased and were recovered from the original map. Check the map before publishing.' : ''};
    }

    _adoptLegacy(raw: Raw): Draft {
        var fresh: Raw = this.createInitialState(), map = raw.map || {}, backup = this.statePath + '.editor-antigo';
        if(!fs.existsSync(backup)) { fs.copyFileSync(this.statePath, backup); }
        fresh.npcs = raw.npcs; fresh.mobs = raw.mobs;
        fresh.revision = raw.revision; fresh.publishedAt = raw.publishedAt; fresh.updatedAt = raw.updatedAt;
        ['spawnSafeRadius', 'maxNearbyMobs', 'dayNight'].forEach(function(key) { if(map[key] != null) { fresh.map[key] = map[key]; } });
        return {raw: fresh, world: this.current, notice: 'The draft of the old editor belongs to another map and cannot be applied to the current one. ' +
            'NPC/mob profiles and settings were kept; terrain and positions come from the current map. The old file was saved as ' + path.basename(backup) + '.'};
    }

    /** Gespeicherter Entwurf samt der Karte, auf der er beruht. */
    _draft(): Draft {
        var raw: Raw = null;
        try { raw = readJson(this.statePath); } catch(ignore) {}
        // Ohne eigene Aenderungen folgt der Entwurf der heutigen Karte.
        if(!raw || typeof raw !== 'object' ||
           raw.baseId !== this.current.id && raw.revision === 1 && raw.status !== 'published' && !raw.publishedAt) {
            raw = this.createInitialState();
            this._remember(this.current);
            atomicWrite(this.statePath, raw);
        }
        if(raw.baseId === undefined) { return this._legacyFits(raw.map || {}) ? this._repairLegacy(raw) : this._adoptLegacy(raw); }
        var world = this._world(raw.baseId);
        return {raw: raw, world: world, notice: world === this.current ? '' :
            'This draft uses a map generated at an earlier server start and is still complete. Publishing it replaces the current map. ' +
            'To start from the current map, use "Restore original map".'};
    }

    createInitialState() {
        return {schemaVersion:2,baseId:this.current.id,revision:1,status:'draft',updatedAt:new Date().toISOString(),publishedAt:null,map:clone(this.current.map),npcs:[],mobs:[]};
    }

    load(): EditorState {
        var draft=this._draft(),state=this.normalize(draft.raw);
        if(draft.notice) { state.notice=draft.notice; }
        return state;
    }

    _publishedStories() {
        try {
            var data=readJson(this.storiesPath);
            return Array.isArray(data.stories) ? data.stories.filter(function(story: {status?: string} | null){return story&&story.status==='published';}) : [];
        } catch(error) { return []; }
    }

    normalize(state: Raw): EditorState {
        state=state||{};
        var world=state.baseId===undefined?this.current:this._world(state.baseId),
            npcs: EditorNpc[]=Array.isArray(state.npcs)?state.npcs.slice(0,500).map(normalizeNpc):[],
            mobs: EditorMob[]=Array.isArray(state.mobs)?state.mobs.slice(0,500).map(normalizeMob):[], npcIds: Flags={},mobIds: Flags={},
            tiles={url:this.tileCatalog.url,tileSize:this.tileCatalog.tileSize,width:this.tileCatalog.width,height:this.tileCatalog.height,columns:this.tileCatalog.columns,rows:this.tileCatalog.rows,count:this.tileCatalog.count,measured:this.tileCatalog.measured};
        npcs.forEach(function(p){npcIds[p.id]=true;}); mobs.forEach(function(p){mobIds[p.id]=true;});
        var map=this._normalizeMap(state.map||{},world,mobs,npcIds,mobIds);
        return {schemaVersion:2,baseId:world.id,revision:int(state.revision,1,Number.MAX_SAFE_INTEGER,1),status:state.status==='published'?'published':'draft',updatedAt:state.updatedAt||new Date().toISOString(),publishedAt:state.publishedAt||null,map:map,npcs:npcs,mobs:mobs,catalogs:{npcKinds:NPC_KINDS.slice(),mobKinds:MOB_KINDS.slice(),chestItems:CHEST_ITEM_CATALOG.map(function(e){return {id:e.id,name:e.name};}),tiles:tiles,
            animatedTiles:Object.keys(world.client&&world.client.animated||{}).map(Number)}};
    }

    _normalizeMap(map: Raw, world: BaseWorld, mobs: EditorMob[], npcIds: Flags, mobIds: Flags): EditorMap {
        var baseWidth=world.map.width,baseHeight=world.map.height,base=world.map,maxTileId=this.tileCatalog.maxTileId;
        map.width=baseWidth; map.height=baseHeight;
        map.spawnSafeRadius=SpawnSafety.normalizeRadius(map.spawnSafeRadius);
        map.maxNearbyMobs=MobBudget.normalizeLimit(map.maxNearbyMobs);
        map.dayNight=DayCycle.normalize(map.dayNight);
        map.data=normalizeTileData(map.data,base.data,baseWidth*baseHeight,maxTileId);
        map.collisions=Array.isArray(map.collisions)?Array.from(new Set<number>(map.collisions.map(Number).filter(function(v: number){return Number.isInteger(v)&&v>=0&&v<baseWidth*baseHeight;}))).sort(function(a,b){return a-b;}):[];
        map.blocking=normalizeLayerIndices(map.blocking,base.blocking,baseWidth*baseHeight,0);
        map.plateau=normalizeLayerIndices(map.plateau,base.plateau,baseWidth*baseHeight,0);
        map.high=normalizeLayerIndices(map.high,base.high,maxTileId+1,1);
        map.doors=normalizeDoorLinks(map.doors,baseWidth,baseHeight);
        map.checkpoints=normalizeCheckpointAreas(map.checkpoints,baseWidth,baseHeight);
        map.chestAreas=normalizeChestAreas(map.chestAreas,baseWidth,baseHeight);
        map.staticChests=normalizeStaticChests(map.staticChests,baseWidth,baseHeight);
        map.entities=Array.isArray(map.entities)?map.entities.slice(0,10000).map(function(e: Raw){return normalizeEntity(e,map,npcIds,mobIds);}):[];
        map.roamingAreas=normalizeMobAreas(map.roamingAreas,baseWidth,baseHeight,mobs);
        return map;
    }

    save(input: Raw) {
        var previous=this._draft().raw,state,world;
        input=input||{};
        if(input.baseId===undefined && input.map) {
            if(!this._legacyFits(input.map)) {
                var stale: CodedError=new Error('Dimensions or terrain do not match the current map. Reload the editor before saving.');
                stale.code='WORLD_BASE_MISMATCH';stale.statusCode=409;throw stale;
            }
            input=this._repairLegacy(input).raw;
        }
        world=input.baseId===undefined?this.current:this._world(input.baseId);
        this._check(input,world,true);
        state=this.normalize(input);
        requireStartingCheckpoint(state,world.server);
        state.revision=int(previous.revision,1,Number.MAX_SAFE_INTEGER,1)+1; state.status='draft'; state.updatedAt=new Date().toISOString(); state.publishedAt=previous.publishedAt||null;
        this._remember(world);
        atomicWrite(this.statePath,state); return state;
    }

    _checks(raw: Raw, world: BaseWorld, migrate: boolean) {
        var map=raw.map,width=world.map.width,height=world.map.height,maxTileId=this.tileCatalog.maxTileId;
        return [
            function(){requireValidStaticItems(map,width,height,world.map.entities);},
            function(){requireRawWorld(raw,width,height,maxTileId,migrate);},
            function(){requireValidChests(map,width,height);},
            function(){requireValidMobAreas(map&&map.roamingAreas,width,height,raw.mobs);},
            function(){requireValidDoorLinks(map&&map.doors,width,height);}
        ];
    }
    _check(raw: Raw, world: BaseWorld, migrate: boolean) { this._checks(raw,world,migrate).forEach(function(check){check();}); }

    buildServerMap(state?: EditorState) {
        state=this.normalize(state||this.load());
        var map=state.map,base=this._world(state.baseId).server,mobs=state.mobs,width=map.width,height=map.height,
            published=clone(base),staticEntities: ById<string>={},editorMetadata: ById<EditorMetadata>={},npcById: ById<EditorNpc>={},mobById: ById<EditorMob>={};
        Object.keys(base.staticEntities||{}).forEach(function(tile){ if(!editableEntity(base,tile)) { staticEntities[tile]=base.staticEntities[tile]!; } });
        state.npcs.forEach(function(p){npcById[p.id]=p;}); state.mobs.forEach(function(p){mobById[p.id]=p;});
        map.entities.forEach(function(entity){
            var tile=positionToTile(entity.x,entity.y,map.width),kind=entity.kind,metadata: EditorMetadata | undefined;
            if(entity.profileType==='npc'&&npcById[entity.profileId]){kind=npcById[entity.profileId]!.baseKind;metadata={type:'npc',profileId:entity.profileId};}
            else if(entity.profileType==='mob'&&mobById[entity.profileId]){kind=mobById[entity.profileId]!.baseKind;metadata={type:'mob',profileId:entity.profileId};}
            staticEntities[String(tile)]=kind; if(metadata){editorMetadata[String(tile)]=metadata;}
        });
        published.width=width; published.height=height;
        // Vorgaben nur eintragen, wenn sie schon dastanden oder geaendert wurden.
        if(base.spawnSafeRadius!==undefined||map.spawnSafeRadius!==SpawnSafety.normalizeRadius(undefined)) { published.spawnSafeRadius=map.spawnSafeRadius; }
        if(base.maxNearbyMobs!==undefined||map.maxNearbyMobs!==MobBudget.normalizeLimit(undefined)) { published.maxNearbyMobs=map.maxNearbyMobs; }
        keepDayNight(published,map.dayNight);
        published.collisions=keepIndices(base.collisions,map.collisions); published.blocking=keepIndices(base.blocking,map.blocking);
        published.doors=keepList(base.doors,map.doors,function(door){return normalizeDoorLinks([door],width,height)[0];});
        published.checkpoints=keepList(base.checkpoints,map.checkpoints,function(cp){return normalizeCheckpointAreas([cp],width,height)[0];});
        published.chestAreas=keepList(base.chestAreas,map.chestAreas,function(area){return normalizeChestAreas([area],width,height)[0];});
        published.staticChests=keepList(base.staticChests,map.staticChests,function(chest){return normalizeStaticChests([chest],width,height)[0];});
        published.staticEntities=staticEntities;
        published.roamingAreas=keepList(base.roamingAreas,map.roamingAreas,function(area){return normalizeMobAreas([area],width,height,mobs)[0];})
            .map(function(area){if(area.profileId&&mobById[area.profileId]){area.type=mobById[area.profileId]!.baseKind;}return area;});
        published.editorMetadata=editorMetadata; published.editorProfiles={npcs:npcById,mobs:mobById}; published.editorRevision=state.revision;
        return published;
    }

    buildClientMap(state?: EditorState) {
        state=this.normalize(state||this.load());
        var world=this._world(state.baseId),base=world.client,map=state.map;
        if(!base) { return null; }
        var client=clone(base);
        client.width=map.width; client.height=map.height;
        client.data=keepCells(base.data||[],world.map.data,map.data); client.collisions=keepIndices(base.collisions,map.collisions);
        client.doors=keepList(base.doors,map.doors,function(door){return normalizeDoorLinks([door],map.width,map.height)[0];});
        client.checkpoints=keepClientCheckpoints(base.checkpoints,map.checkpoints);
        keepDayNight(client,map.dayNight);
        client.blocking=keepIndices(base.blocking,map.blocking); client.plateau=keepIndices(base.plateau,map.plateau);
        client.high=keepIndices(base.high,map.high); client.editorRevision=state.revision;
        return client;
    }

    validateDraft() {
        var draft=this._draft(),raw=draft.raw,world=draft.world,state=this.normalize(clone(raw)),
            result=validateRawWorld(raw,world.map.width,world.map.height,this.tileCatalog.maxTileId),
            refs=ReferenceValidator.validateWorldStoryReferences(state,this._publishedStories()),spriteImports=this.spriteImports;
        this._checks(raw,world,false).filter(function(check,i){return i!==1;}).concat([
            function(){requireStartingCheckpoint(state,world.server);},
            function(){requirePublishedSpriteReferences(state,spriteImports);}
        ]).forEach(function(check) {
            try { check(); }
            catch(caught) { var error=caught as CodedError; result.errors.push({path:error.code||'map',message:error.message}); }
        });
        if(!refs.ok) {
            refs.errors.forEach(function(e){result.errors.push({path:e.path,message:e.message});});
        }
        result.ok=result.errors.length===0;
        return result;
    }

    preview() {
        var report=this.validateDraft(),state=this.load();
        return {ok:report.ok,errors:report.errors,revision:state.revision,
            map:{width:state.map.width,height:state.map.height,tiles:state.map.data.length,
                 doors:state.map.doors.length,checkpoints:state.map.checkpoints.length,
                 roamingAreas:state.map.roamingAreas.length,staticChests:state.map.staticChests.length,
                 chestAreas:state.map.chestAreas.length,staticItems:state.map.entities.filter(function(e){return e.profileType==='item';}).length},
            liveUnchanged:true,gameplaySimulation:false};
    }

    publish() {
        var draft=this._draft(),rawDraft=draft.raw,world=draft.world,
            state=this.normalize(clone(rawDraft)),
            validation=ReferenceValidator.validateWorldStoryReferences(state,this._publishedStories()),
            error: CodedError,publishedMap,publishedClient,entries: Entry[],stamp,result;
        this._check(rawDraft,world,false);
        requireStartingCheckpoint(state,world.server);
        requirePublishedSpriteReferences(state,this.spriteImports);
        if(!validation.ok) {
            error=new Error('Invalid story references in the world: '+validation.errors.slice(0,6).map(function(item){return item.path+' — '+item.message;}).join(' | '));
            error.code='WORLD_STORY_REFERENCE_VALIDATION';error.details=validation.errors;error.statusCode=422;throw error;
        }
        this._remember(world);
        publishedMap=this.buildServerMap(state);
        publishedClient=this.buildClientMap(state);
        stamp=new Date().toISOString();
        state.status='published';state.publishedAt=stamp;state.updatedAt=stamp;
        entries=[{dest:this.publishedMapPath,content:JSON.stringify(publishedMap,null,2)+'\n'}];
        if(publishedClient && this.publishedClientJsonPath && this.publishedClientJsPath) {
            entries.push({dest:this.publishedClientJsonPath,content:JSON.stringify(publishedClient,null,2)+'\n'});
            entries.push({dest:this.publishedClientJsPath,content:'var mapData = '+JSON.stringify(publishedClient)+';\n'});
        }
        entries.push({dest:this.statePath,content:JSON.stringify(state,null,2)+'\n'});
        result=WorldPublishTransaction.publish(entries,this.versionsDir,{revision:state.revision});
        return {ok:true,revision:state.revision,publishedAt:stamp,versionId:result.id,
            restartRequired:true,publishedMapPath:this.publishedMapPath,clientMapSynchronized:!!publishedClient};
    }

    restoreVersion(versionId: string) {
        var self=this,files=[this.publishedMapPath],
            expectedRevision: unknown=null;
        if(this.current.client && this.publishedClientJsonPath && this.publishedClientJsPath) {
            files.push(this.publishedClientJsonPath,this.publishedClientJsPath);
        }
        files.push(this.statePath);
        var result=WorldPublishTransaction.restore(versionId,this.versionsDir,files,{
            validate:function(entries: {content: string | Buffer}[]) {
                var draft=JSON.parse(entries[entries.length-1]!.content.toString()),
                    server=JSON.parse(entries[0]!.content.toString()),
                    client=entries.length>2 ? JSON.parse(entries[1]!.content.toString()) : null;
                expectedRevision=draft.revision;
                if(draft.baseId===undefined) {
                    var old: CodedError=new Error('This version was published by the old editor, which erased cells with several layers. ' +
                        'It cannot be restored; the current world was not changed.');
                    old.code='WORLD_VERSION_DAMAGED';old.statusCode=422;throw old;
                }
                // Karte von damals: die heutige kann anders hoch sein.
                var world=self._world(draft.baseId),state=self.normalize(clone(draft));
                self._check(draft,world,false);
                requireStartingCheckpoint(state,world.server);
                requirePublishedSpriteReferences(state,self.spriteImports);
                if(server.editorRevision!==draft.revision || client && client.editorRevision!==draft.revision) {
                    throw new Error('Diverging revisions in the world snapshot.');
                }
            }
        });
        return {ok:true,restoredFrom:versionId,newVersionId:result.id,revision:expectedRevision,restartRequired:true};
    }

    reset() { var state=this.createInitialState(); this._remember(this.current); atomicWrite(this.statePath,state); return this.normalize(state); }

    listVersions() { return WorldPublishTransaction.list(this.versionsDir); }

    getPublishedPath(){return fs.existsSync(this.publishedMapPath)?this.publishedMapPath:null;}
}

exports.WorldStore=WorldStore;
exports.NPC_KINDS=NPC_KINDS;
exports.MOB_KINDS=MOB_KINDS;
exports.normalizeTileData=normalizeTileData;
exports.buildTileCatalog=buildTileCatalog;
exports.readPngDimensions=readPngDimensions;
exports.normalizeCheckpointAreas=normalizeCheckpointAreas;
exports.normalizeDoorLinks=normalizeDoorLinks;
exports.normalizeMobAreas=normalizeMobAreas;
exports.requireValidMobAreas=requireValidMobAreas;
exports.chestItemCatalog=chestItemCatalog;
exports.normalizeStaticChests=normalizeStaticChests;
exports.normalizeChestAreas=normalizeChestAreas;
exports.requireValidChests=requireValidChests;
exports.requireValidStaticItems=requireValidStaticItems;
exports.requireValidDoorLinks=requireValidDoorLinks;
exports.validateRawWorld=validateRawWorld;

export type Api = {
    WorldStore: typeof WorldStore;
    NPC_KINDS: typeof NPC_KINDS;
    MOB_KINDS: typeof MOB_KINDS;
    normalizeTileData: typeof normalizeTileData;
    buildTileCatalog: typeof buildTileCatalog;
    readPngDimensions: typeof readPngDimensions;
    normalizeCheckpointAreas: typeof normalizeCheckpointAreas;
    normalizeDoorLinks: typeof normalizeDoorLinks;
    normalizeMobAreas: typeof normalizeMobAreas;
    requireValidMobAreas: typeof requireValidMobAreas;
    chestItemCatalog: typeof chestItemCatalog;
    normalizeStaticChests: typeof normalizeStaticChests;
    normalizeChestAreas: typeof normalizeChestAreas;
    requireValidChests: typeof requireValidChests;
    requireValidStaticItems: typeof requireValidStaticItems;
    requireValidDoorLinks: typeof requireValidDoorLinks;
    validateRawWorld: typeof validateRawWorld;
};
