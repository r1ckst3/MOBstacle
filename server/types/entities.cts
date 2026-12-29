// Die Klassen des Spielservers, so wie ihre Module sie mit `Class.extend` bauen. Nur Typen.
// Jede Methode des Objektliterals steht hier; der Compiler leitet daraus die Parametertypen ab.
import type {SpawnBase, SpawnEditorData, SpawnState} from '../../shared/js/protocol';
import type {MapDoor, ServerMapData} from '../../shared/js/mapdata';
import type {Entity, Character, Mob, Item, Npc, Message, Point, Dict, World, WorldMap} from './game.cts';

export type Super = {_super: (...args: any[]) => any};

export interface ClassOf<I> {
    // `new` ruft init auf: dieselben Argumente.
    new (...args: I extends {init(...args: infer A): void} ? A : []): I;
    prototype: I;
    extend<J>(prop: Partial<J> & ThisType<J & Super>): ClassOf<J>;
}

export type EditorData = (SpawnEditorData & {
    hitPoints?: number; armorLevel?: number; weaponLevel?: number;
    aggroDistance?: number; respawnMs?: number;
}) | null;

export interface EntityClass extends Entity {
    init(id: number | string, type: string, kind: number, x: number, y: number): void;
    destroy(): void;
    _getBaseState(): SpawnBase;
    spawn(): Message;
    getPositionNextTo(entity?: Point | null): Point | null;
    /** Gebiete, deren Spieler noch hoeren muessen, dass die Figur weg ist. */
    recentlyLeftGroups?: string[];
}

export interface CharacterClass extends EntityClass, Omit<Character, keyof Entity> {
    orientation: number;
    attack(): Message;
    regen(): Message;
    resetHitPoints(maxHitPoints: number): void;
    hasFullHealth(): boolean;
    setTarget(entity: {id: number}): void;
    addAttacker(entity?: Character | null): void;
    removeAttacker(entity?: {id: number} | null): void;
    forEachAttacker(callback: (attacker: Character) => void): void;
}

export interface ItemClass extends Omit<EntityClass, 'init'>, Omit<Item, keyof Entity> {
    init(id: number | string, kind: number, x: number, y: number): void;
    type: 'item';
    isFromChest: boolean;
    blinkTimeout?: NodeJS.Timeout;
    despawnTimeout?: NodeJS.Timeout;
    handleDespawn(params: {beforeBlinkDelay: number; blinkingDuration: number; blinkCallback: () => void; despawnCallback: () => void}): void;
    onRespawn(callback: () => void): void;
}

export interface ChestClass extends Omit<ItemClass, 'init'> {
    init(id: number | string, x: number, y: number): void;
    items: number[];
    setItems(items: number[]): void;
    getRandomItem(): number | null;
}

export interface NpcClass extends Omit<EntityClass, 'init'>, Omit<Npc, keyof Entity> {
    init(id: number | string, kind: number, x: number, y: number, editorData?: SpawnEditorData | null): void;
    type: 'npc';
    editorData: SpawnEditorData | null;
    /** Schafe: Spieler gehen hindurch. */
    passable?: boolean;
}

/** Was eine Figur innerhalb eines Gebiets braucht. */
export type AreaMember = Entity & {isDead?: boolean; area?: unknown};

export interface AreaClass {
    // Truhengebiete aus dem Welt-Editor haben keine Nummer.
    init(id: number | undefined, x: number, y: number, width: number, height: number, world: World): void;
    id: number | undefined;
    x: number;
    y: number;
    width: number;
    height: number;
    world: World;
    entities: AreaMember[];
    hasCompletelyRespawned: boolean;
    nbEntities?: number;
    empty_callback?: () => void;
    _getRandomPositionInsideArea(): Point | null;
    removeFromArea(entity: {id: number}): void;
    addToArea(entity: AreaMember): void;
    setNumberOfEntities(nb: number): void;
    isEmpty(): boolean;
    isFull(): boolean;
    onEmpty(callback: () => void): void;
}

export interface ChestAreaClass extends Omit<AreaClass, 'init'> {
    init(id: number | undefined, x: number, y: number, width: number, height: number, cx: number, cy: number, items: number[], world: World): void;
    items: number[];
    chestX: number;
    chestY: number;
    contains(entity?: Point | null): boolean;
}

export interface MobAreaClass extends Omit<AreaClass, 'init'> {
    init(id: number, nb: number, kind: string, x: number, y: number, width: number, height: number, world: World, editorData?: EditorData, period?: string): void;
    nb: number;
    kind: string;
    period: 'day' | 'night' | 'always';
    editorData: EditorData;
    respawns: unknown[];
    restUntil?: number;
    isActive(): boolean;
    syncPeriod(): void;
    spawnMobs(): void;
    _getSafeSpawnPosition(): Point | null;
    _createMobInsideArea(): MobClass | null;
    respawnMob(mob: MobClass, delay: number): void;
    scheduleRespawn(mob: MobClass, delay: number): void;
}

export interface MobClass extends Omit<CharacterClass, 'init'>, Omit<Mob, keyof Character | 'onMove'> {
    poultry?: 'chick' | 'hen' | 'rooster';
    init(id: number | string, kind: number, x: number, y: number, editorData?: EditorData): void;
    type: 'mob';
    editorData: EditorData;
    aggroDistance: number;
    returnTimeout: NodeJS.Timeout | null;
    area?: unknown;
    nextStepAt: number;
    lastStrikeAt: number;
    previousStep: {x: number; y: number; at: number} | null;
    blocked?: () => unknown;
    respawn_callback?: () => void;
    move_callback?: (mob: MobClass) => void;
    onMove(callback: (mob: MobClass) => void): void;
    resetMovement(): void;
    canStep(now: number): boolean;
    noteStep(fromX: number, fromY: number, now: number): void;
    justLeft(now: number): {x: number; y: number; at: number} | null;
    hates(playerId: number): boolean;
    increaseHateFor(playerId: number, points: number): void;
    getHatedPlayerId(hateRank?: number): number | undefined;
    forgetPlayer(playerId: number, duration?: number): void;
    forgetEveryone(): void;
    drop(item?: Item | null): Message | undefined;
    handleRespawn(wait?: number): void;
    resetPosition(): void;
    returnToSpawningPosition(waitDuration?: number): void;
    move(x: number, y: number): void;
    distanceToSpawningPoint(x: number, y: number): number;
}

export interface CheckpointClass {
    init(id: number, x: number, y: number, width: number, height: number): void;
    id: number;
    x: number;
    y: number;
    width: number;
    height: number;
    containsPosition(x: number, y: number): boolean;
    getVisitLocationId(): string;
    getRandomPosition(): Point;
}

/** Kartendatei (`world_server.json`). Wird nicht geprüft. */
export type MapFile = ServerMapData<NpcProfile, NonNullable<EditorData>>;
export type NpcProfile = SpawnEditorData & {storyId?: string; missionId?: string; completionMissionId?: string};

export interface MapClass extends WorldMap {
    init(filepath: string): void;
    isLoaded: boolean;
    grid: number[][];
    collisions: number[];
    blocking: number[];
    mobAreas: MapFile['roamingAreas'];
    spawnSafeRadius: number;
    maxNearbyMobs: number;
    chestAreas: MapFile['chestAreas'];
    staticChests: MapFile['staticChests'];
    staticEntities: MapFile['staticEntities'];
    editorMetadata: NonNullable<MapFile['editorMetadata']>;
    editorProfiles: NonNullable<MapFile['editorProfiles']>;
    editorRevision: number | null;
    zoneWidth: number;
    zoneHeight: number;
    groupWidth: number;
    groupHeight: number;
    doors: MapDoor[];
    ready_func?: () => void;
    adjacentGroups: Dict<Point[]>;
    connectedGroups: Dict<Point[]>;
    checkpoints: Dict<CheckpointClass>;
    checkpointList: CheckpointClass[];
    startingAreas: CheckpointClass[];
    startingCheckpointRects: {x: number; y: number; w: number; h: number; s: number}[];
    initMap(map: MapFile): void;
    ready(f: () => void): void;
    tileIndexToGridPosition(tileNum: number): Point;
    GridPositionToTileIndex(x: number, y: number): number;
    generateCollisionGrid(): void;
    isOutOfBounds(x: number, y: number): boolean;
    isColliding(x: number, y: number): boolean;
    GroupIdToGroupPosition(id: string): Point;
    forEachGroup(callback: (groupId: string) => void): void;
    getGroupIdFromPosition(x: number, y: number): string;
    getAdjacentGroupPositions(id: string): Point[];
    forEachAdjacentGroup(groupId: string | null | undefined, callback: (groupId: string) => void): void;
    initConnectedGroups(doors: MapDoor[]): void;
    initCheckpoints(cpList?: MapFile['checkpoints']): void;
    canTeleportFrom(x: number, y: number, targetX: number, targetY: number): boolean;
    isProtectedSpawnTile(x: number, y: number): boolean;
    getCheckpoint(id: number): CheckpointClass | undefined;
    getVisitLocationIdsAt(x: number, y: number): string[];
    getRandomStartingPosition(): Point;
}

/** Alles, was in der Welt steht; `type` unterscheidet. */
export type AnyEntity = import('./server.cts').PlayerClass & NotMob & NotItem & {passable?: undefined} | MobClass & NotItem & {passable?: undefined}
    | NpcClass & NotMob & NotItem | (ItemClass | ChestClass) & NotMob & {isDead?: undefined; passable?: undefined};
// Was es nur bei einer Sorte gibt, ist bei den anderen immer undefined; so reicht dem Compiler `if(entity.giant)`.
type NotMob = {giant?: undefined; burningUntil?: undefined; summoned?: undefined; previousStep?: undefined; returning?: undefined};
type NotItem = {isStatic?: undefined; isFromChest?: undefined};
