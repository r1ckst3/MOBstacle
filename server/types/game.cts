// Gemeinsame Typen des Spielservers. Nur Typen: zur Laufzeit wird diese Datei nie geladen
// (Import immer per `import type`). Sie beschreiben, was die TypeScript-Module benutzen; die
// JavaScript-Klassen (entity, player, worldserver, map) werden dagegen nicht geprüft.
import type {Brain} from '../js/brain.cts';
import type {Dock, MapDoor, MapHome, ServerCave, ServerWitch, SheepPen, ClientMapData} from '../../shared/js/mapdata';
import type {Stretch} from '../../shared/js/stretch.cts';
import type {ServerMessage, SpawnState, SpawnEditorData} from '../../shared/js/protocol';

export type Point = {x: number; y: number};
export type Dict<T> = {[key: string]: T};

/** Eine Server-Nachricht: `serialize()` liefert das Feld, das an den Client geht. */
export type Message = {serialize(): ServerMessage};

/** Was die Monsterlogik an einem gesehenen Gegenueber zusaetzlich liest. */
export type Living = {isDead?: boolean; spawnProtectedUntil?: number; invisibleUntil?: number; attackers?: Dict<unknown>};

export type Jewels = {rings: string[]; amulet: string | null};

export interface Entity {
    id: number;
    type: string;
    kind: number;
    x: number;
    y: number;
    group?: string | null;
    getState(): SpawnState;
    despawn(): Message;
    setPosition(x: number, y: number): void;
}

export type Hate = {id: number; hate: number};

export interface Character extends Entity {
    hitPoints: number;
    maxHitPoints: number;
    isDead: boolean;
    target: number | null;
    weaponLevel: number;
    /** Eigene Waffe, solange die Axt des Holzfaellers geliehen ist. */
    questWeapon?: number | null;
    keepWeapon(kind: number): void;
    armorLevel: number;
    attackers: Dict<Character>;
    lastDamagedAt?: number;
    lastRegenAt?: number;
    hasTarget(): boolean;
    clearTarget(): void;
    regenHealthBy(value: number): void;
    health(): Message;
}

export interface Item extends Entity {
    /** Fundort 0..4 (loot.cts): Staerke der Magie. */
    magicTier?: number;
    isStatic?: boolean;
    treasure?: boolean;
    involved?: number[];
    respawn_callback?: () => void;
    scheduleRespawn(delay?: number): void;
}

export interface Npc extends Entity {
    editorData?: SpawnEditorData | null;
    // talking.cts: je Spieler, bis wann seine Sprechblase steht.
    talks?: Record<string, number>;
    // Zustand, den Dorf-, Krieger-, Wächter- und Fest-Module an die Figur hängen.
    onDuty?: boolean;
    isDead?: boolean;
    village?: string;
    mark?: number;
    home?: Point;
    leader?: string | null;
    homeward?: {path: Point[]; at: number} | null;
    nextStepAt?: number;
    nextStrikeAt?: number;
}

export interface Champion extends Npc {
    isDead: boolean;
    home: Point;
    owner: number | null;
    ownerName?: string;
    worthy: Set<string>;
    seeking: Set<string>;
    hitPoints: number;
    maxHitPoints: number;
    fallenUntil?: number;
}

export type AttackName = 'comet' | 'spin' | 'trample';
export type KingAttack =
    | {name: 'comet'; at: number; spots: Point[]}
    | {name: 'block'; at: number; dir: [number, number]}
    | {name: 'spin'; at: number}
    | {name: 'grab'; at: number; target: number}
    | {name: 'eat'; at: number; target: number}
    | {name: 'trample'; at: number; steps: number; hit: Dict<boolean>; target: number; step: [number, number]};

export interface Mob extends Character {
    poultry?: 'chick' | 'hen' | 'rooster';   // Huehnerhof (poultry.cts)
    hatelist: Hate[];
    frozenUntil: number;
    panicUntil: number;
    icedUntil: number;
    burningUntil: number;
    burnUntil?: number;
    returning?: boolean;
    nextChampionHit?: number;
    respawnDelay: number;
    respawnTimeout?: NodeJS.Timeout | null;
    spawningX: number;
    spawningY: number;
    editorData?: unknown;
    area?: unknown;
    authoredKind?: string;
    fightStart?: number;
    burning?: boolean;
    poisoned?: boolean;
    // Riesen und Skelettkönig
    giant?: boolean;
    escort?: {tiles: Point[]; kinds: number[]; cap: number; guards: Mob[]; next: number};
    respawnAt?: number;
    blocked?: () => unknown;
    handleRespawn(wait?: number): void;
    size?: number;
    spinRadius?: number;
    nextSpinAt: number;
    spinAt: number;
    shownShare?: number;
    nextAttackAt?: number;
    lastAttack?: AttackName;
    pending?: KingAttack | null;
    nextGrabAt?: number;
    nextBlockAt?: number;
    // Zauberer und seine Beschworenen (sorcery.cts)
    nextCastAt?: number;
    nextSummonAt?: number;
    summoned?: {owner: number; target: number; risesAt: number; until: number; woken: boolean};
    // Hexe
    potion?: (Point & {at: number}) | null;
    nextThrowAt?: number;
    receiveDamage(points: number, playerId?: number): void;
    isFighting(now: number): boolean;
    hasFullHealth(): boolean;
    refreshStats(): void;
    forgetPlayer(playerId: number, duration?: number): void;
    resetHitPoints(maxHitPoints: number): void;
    updateHitPoints(): void;
    onMove(callback: (mob: Mob) => void): void;
    onRespawn(callback: () => void): void;
}

export type Connection = {
    playerAuthService?: {services?: {postgres?: import('./db.cts').Pool}} | null;
    _request?: {headers: {cookie?: string}};
};

export interface Player extends Character {
    name: string;
    weapon: number;
    armor: number;
    mana: number;
    potions?: number;
    spell?: string | null;
    jewels?: Jewels;
    stepMs?: number;
    frog?: boolean;
    // Schach: sitzt am Brett (chess.cts)
    chess?: boolean;
    chessAllowed?: (cost: number) => boolean;
    // Memory: sitzt am Kartentisch (memory.cts)
    memory?: boolean;
    memoryAllowed?: (cost: number) => boolean;
    // Black Jack: sitzt am Kartentisch (blackjack.cts)
    blackjack?: boolean;
    blackjackAllowed?: (cost: number) => boolean;
    // Poker: sitzt am Pokertisch (poker.cts)
    poker?: boolean;
    pokerAllowed?: (cost: number) => boolean;
    // Wetten in der Kellerarena (arena.cts)
    arenaAllowed?: (cost: number) => boolean;
    connectionClosed?: boolean;
    lastStepAt?: number;
    isMuted?(): boolean;
    frogShownAt?: number;
    drinkAt?: number;
    drinkBlockedUntil?: number;
    characterId?: number | null;
    connection?: Connection;
    server: World;
    nextCastAt?: number;
    nextHintAt?: number;
    nextPushAt?: number;
    spawnProtectedUntil?: number;
    invulnerableUntil?: number;
    invisibleUntil?: number;
    invisibleShownAt?: number;
    firepotionTimeout?: NodeJS.Timeout | null;
    bossSpot?: Point & {since: number; seen: number};
    heldUntil?: number;   // in der Faust des Koenigs oder platt getrampelt
    burnUntil?: number;
    burnNext: number;
    burnLevel: number;
    questSpotsShown?: string;
    sailOffered?: boolean;
    worldsShown?: number | null;
    send(data: ServerMessage): void;
    broadcast(message: Message): void;
    removeAttacker(mob: Mob): void;
    removeHater(mob: Mob): void;
    usePotion?(): boolean;
    hasSpikes?(): boolean;
    move_callback?: (x: number, y: number) => void;
}

export type Chest = Item;

export interface WorldMap {
    width: number;
    height: number;
    grid?: number[][];
    // Fehlt in der Kartendatei: null (homes: leer).
    cave?: ServerCave | null;
    dock?: Dock | null;
    witch?: ServerWitch | null;
    homes?: MapHome[];
    arena?: import('../../shared/js/mapdata').MapArena | null;
    sheepPen?: SheepPen | null;
    doors?: MapDoor[];
    // gestreckte Karte (shared/js/stretch.js)
    stretch?: Stretch | null;
    maxNearbyMobs?: number;
    dayNight?: unknown;
    isColliding(x: number, y: number): boolean;
    isProtectedSpawnTile?(x: number, y: number): boolean;
    getGroupIdFromPosition(x: number, y: number): string;
}

export type Fire = Point & {until: number; next: number; level: number};

export interface World {
    hexes?: {x: number; y: number; at: number; level: number; weapon: number}[];
    map: WorldMap;
    players: Dict<Player>;
    mobs: Dict<Mob>;
    npcs: Dict<Npc>;
    items: Dict<Item>;
    brains: Dict<Brain>;
    life?: unknown;
    groups?: Dict<unknown>;
    giants?: Mob[];
    fires: Fire[];
    healer?: Npc;
    champion?: Champion;
    village?: {npcs: Dict<Npc>; cowboy: Npc; lastJoke?: number; markedAt?: number} | null;
    feast?: import('../js/feast.cts').Feast | null;
    fallen?: Set<string>;
    frogs?: Set<string>;
    caveVisitors?: Dict<number>;
    // Zwischenspeicher der Aufgaben (daily/quests.cts) und der Tagesvariation.
    questReach?: Set<number>;
    questArt?: Pick<ClientMapData, 'width' | 'height' | 'high' | 'data'> | null;
    questHigh?: Set<number>;
    questCells?: Dict<[number, number][]>;
    questSpots?: Dict<[number, number][]>;
    questTickAt?: number;
    questMarkAt?: number;
    dailyApplied?: string;
    forEachMob(callback: (mob: Mob) => void): void;
    jewelTickAt?: number; jewelTicks?: number;
    voyageTickAt?: number;
    seenTickAt?: number;
    isValidPosition(x: number, y: number): boolean;
    isPositionOccupied(x: number, y: number, ignoreId?: number): boolean;
    hasPlayersNear(entity: {group?: string | null}): boolean;
    playerCount?: number;
    forEachEntity(callback: (entity: Entity & Living) => void): void;
    getEntityById(id: number | null | undefined): (Entity & Living) | undefined;
    releaseMob(mob: Entity): void;
    staticMobs?: Mob[];
    zoneExtras?: Mob[];
    zoneExtraCount?: number;
    despawn(entity: Entity): void;
    changeMobKind(mob: Mob, kind: number): void;
    registerStaticMob(mob: Mob): void;
    moveBrainEntity(entity: Entity, x: number, y: number): boolean;
    pushToPlayer(player: Player, message: Message): void;
    pushToAdjacentGroups(groupId: string | null | undefined, message: Message, ignoredPlayerId?: number): void;
    addNpc(kind: number, x: number, y: number): Npc;
    addMob(mob: Mob): void;
    removeEntity(entity: Entity): void;
    handleEntityGroupMembership(entity: Entity): void;
    handleMobHate(mobId: number, playerId: number, points: number): void;
    handleHurtEntity(entity: Character, attacker: Character | null, damage: number): void;
    handlePlayerVanish?(player: Player): void;
    disengageMob(mob: Entity): void;
    chooseMobTarget(mob: Mob): void;
    burnMob?(mob: Mob, duration: number): void;
    onMobMoveCallback(mob: import('./entities.cts').MobClass): void;
    createChest(x: number, y: number, items: number[]): Chest;
    createItem(kind: number, x: number, y: number): Item;
    addItem(item: Item): Item;
    addStaticItem(item: Item): void;
    addItemFromChest(kind: number, x: number, y: number): Item;
    handleItemDespawn(item: Item | null): void;
}
