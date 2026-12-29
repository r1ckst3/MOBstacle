// Formen des Welt-Editors: Entwurf von /admin/api/world (behauptet, nicht geprueft) und die reinen Werkzeuge.

/** Eingabefeld: der Browser wandelt zugewiesene Zahlen selbst in Text. */
interface Field extends HTMLInputElement {
    get value(): string;
    set value(value: string | number);
    selectedIndex: number; // die Felder sind teils <select>
}

type Cell = number | number[];
type Layer = number | 'all' | 'top';
// Fehlschlaege geben teils den unveraenderten Stand mit.
type Maybe<T> = ({ok: true} & T) | ({ok: false; reason: string} & Partial<T>);

interface Point {x: number; y: number}
interface Bounds {x: number; y: number; x2: number; y2: number; width: number; height: number}
interface Checkpoint {id: number; x: number; y: number; w: number; h: number; s: number}
interface Door {x: number; y: number; p: number; to: string; tx: number; ty: number; tcx?: number; tcy?: number}
interface MobArea {id: number; x: number; y: number; width: number; height: number; nb: number; type: string; profileId: string; period?: string; w?: number; h?: number}
interface Chest {x: number; y: number; i: number[]}
interface ChestArea {x: number; y: number; w: number; h: number; i: number[]; tx: number; ty: number}
interface CatalogItem {id: number; name: string}
interface EditorEntity {id: string; x: number; y: number; kind: string; profileType: string; profileId: string; source: string}

interface Brain {
    enabled?: boolean; preset?: string; mode?: string; vision?: number; wanderRadius?: number; thinkMs?: number;
    fleeFromMobs?: boolean; patrol?: Point[]; leash?: number; fleeBelowHp?: number; aggressive?: boolean;
}
interface Npc {
    id: string; name: string; baseKind: string; spriteId?: string; dialogue: string[]; storyId?: string; missionId?: string;
    completionMissionId?: string; brain?: Brain; enabled?: boolean;
}
interface Mob {
    id: string; name: string; baseKind: string; spriteId?: string; hitPoints: number; respawnMs: number; armorLevel: number;
    weaponLevel: number; aggroDistance: number; drops?: {kind: string; chance: number}[]; brain?: Brain; enabled?: boolean;
}
interface TileCatalog {url: string; tileSize: number; columns: number; rows: number; count: number; measured?: boolean}
interface WorldMap {
    width: number; height: number; data: Cell[]; collisions: number[]; blocking: number[]; plateau: number[]; high: number[];
    checkpoints: Checkpoint[]; doors: Door[]; roamingAreas: MobArea[]; staticChests: Chest[]; chestAreas: ChestArea[];
    entities: EditorEntity[]; spawnSafeRadius?: number; maxNearbyMobs?: number;
    dayNight?: {enabled?: boolean; dayMinutes?: number; nightMinutes?: number};
}
interface WorldState {
    revision: number; status?: string; notice?: string; map: WorldMap; npcs: Npc[]; mobs: Mob[];
    catalogs: {npcKinds: string[]; mobKinds: string[]; chestItems?: CatalogItem[]; tiles?: TileCatalog; animatedTiles?: number[]};
}

interface TerrainTools {
    layersOf(cell: Cell): number[];
    sameCell(a: Cell, b: Cell): boolean;
    setLayer(cell: Cell, layer: Layer, tile: number): Cell;
    validGrid(data: Cell[], width: number, height: number): boolean;
    rectangleBounds(start: Point, end: Point, width: number, height: number): Bounds | null;
    paintRectangle(data: Cell[], width: number, height: number, start: Point, end: Point, replacement: number, layer?: Layer): Maybe<{changed: number; bounds: Bounds}>;
    floodFill(data: Cell[], width: number, height: number, start: Point, replacement: number, layer?: Layer): Maybe<{changed: number; target: Cell; replacement: number}>;
    normalizeCollisions(collisions: number[], width: number, height: number): number[];
    rectangleIndices(bounds: Omit<Bounds, 'width' | 'height'> | null, width: number, height: number): number[];
    collisionSelection(collisions: number[], width: number, height: number, bounds: Omit<Bounds, 'width' | 'height'>): {collisions: number[]; total: number; blocked: number; open: number};
    applyCollisionRectangle(collisions: number[], width: number, height: number, bounds: Omit<Bounds, 'width' | 'height'>, blocked: boolean):
        {ok: boolean; changed: number; reason?: string; collisions: number[]};
    normalizeCheckpoints(list: Checkpoint[], width: number, height: number): Checkpoint[];
    checkpointAt(list: Checkpoint[], width: number, height: number, point: Point): Checkpoint | null;
    createCheckpoint(list: Checkpoint[], width: number, height: number, point: Point): Maybe<{changed: number; checkpoint: Checkpoint; checkpoints: Checkpoint[]}>;
    editCheckpoint(list: Checkpoint[], width: number, height: number, id: number, changes: Omit<Checkpoint, 'id'>): Maybe<{changed: number; checkpoint: Checkpoint; checkpoints: Checkpoint[]}>;
    removeCheckpoint(list: Checkpoint[], width: number, height: number, id: number): Maybe<{changed: number; checkpoints: Checkpoint[]}>;
    normalizeDoors(list: Door[], width: number, height: number): Door[];
    doorAt(list: Door[], width: number, height: number, point: Point): Door | null;
    applyDoor(list: Door[], width: number, height: number, oldPosition: Point | null, next: Door): Maybe<{changed: number; door: Door; doors: Door[]}>;
    createDoor(list: Door[], width: number, height: number, point: Point): Maybe<{changed: number; door: Door; doors: Door[]}>;
    removeDoor(list: Door[], width: number, height: number, position: Point): Maybe<{changed: number; doors: Door[]}>;
    normalizeMobAreas(list: MobArea[], width: number, height: number, profiles: Mob[], kinds: string[]): MobArea[];
    mobAreaAt(list: MobArea[], point: Point): MobArea | null;
    applyMobArea(list: MobArea[], width: number, height: number, profiles: Mob[], kinds: string[], id: number | null, next: MobArea): Maybe<{changed: number; area: MobArea; areas: MobArea[]}>;
    createMobArea(list: MobArea[], width: number, height: number, profiles: Mob[], kinds: string[], bounds: {x: number; y: number; width: number; height: number}, kind?: string): Maybe<{changed: number; area: MobArea; areas: MobArea[]}>;
    removeMobArea(list: MobArea[], width: number, height: number, profiles: Mob[], kinds: string[], id: number): Maybe<{changed: number; areas: MobArea[]}>;
    validLoot(items: number[], catalog: CatalogItem[]): boolean;
    normalizeStaticChests(list: Chest[], width: number, height: number, catalog: CatalogItem[]): Chest[];
    normalizeChestAreas(list: ChestArea[], width: number, height: number, catalog: CatalogItem[]): ChestArea[];
    staticChestAt(list: Chest[], point: Point): number;
    chestAreaAt(list: ChestArea[], point: Point): number;
    applyStaticChest(list: Chest[], width: number, height: number, catalog: CatalogItem[], index: number, next: Chest): Maybe<{changed: number; chest: Chest; index: number; chests: Chest[]}>;
    applyChestArea(list: ChestArea[], width: number, height: number, catalog: CatalogItem[], index: number, next: ChestArea): Maybe<{changed: number; area: ChestArea; index: number; areas: ChestArea[]}>;
    parseLoot(text: string, catalog: CatalogItem[]): number[] | null;
    isStaticItem(entity: EditorEntity, catalog: CatalogItem[]): boolean;
    staticItemAt(entities: EditorEntity[], point: Point, catalog: CatalogItem[]): EditorEntity | null;
    applyStaticItem(entities: EditorEntity[], width: number, height: number, catalog: CatalogItem[], chests: Chest[], collisions: number[], id: string | null, next: EditorEntity): Maybe<{changed: number; item: EditorEntity; entities: EditorEntity[]}>;
    createStaticItem(entities: EditorEntity[], width: number, height: number, catalog: CatalogItem[], chests: Chest[], collisions: number[], point: Point, kind: string): Maybe<{changed: number; item: EditorEntity; entities: EditorEntity[]}>;
    normalizeNativeLayer(list: number[], limit: number, minimum: number): number[];
    toggleNativeLayer(list: number[], value: number, limit: number, minimum: number): Maybe<{changed: number; enabled: boolean; values: number[]}>;
}

interface Window {
    WorldTerrainTools: TerrainTools;
}
