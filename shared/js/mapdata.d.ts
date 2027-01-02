// Aufbau der Kartendateien client/maps/world_client.json und server/maps/world_server.json, gemeinsam fuer Client
// und Server. Nur Typen: gebaut werden die Dateien von tools/map (und dem Welt-Editor), beim Laden prueft sie niemand.
// Orte sind Felder (Kacheln); ein Kachelindex ist y * width + x.
import type {Stretch} from './stretch.cts';

export type Point = {x: number; y: number};
export type Rect = Point & {w: number; h: number};
export type Cell = [x: number, y: number];

/** Tor: wer auf x/y tritt, kommt bei tx/ty heraus und schaut nach `to`. p = 1: magisches Portal. */
export type MapDoor = Point & {tx: number; ty: number; to?: string; p?: number; tcx?: number; tcy?: number};
/** s = 1: hier erscheinen neue Spieler (nur Serverkarte). */
export type MapCheckpoint = Rect & {id: number; s?: number};
/** Musik- und Landschaftsgebiet. */
export type MapArea = Rect & {id: string};
export type DayNight = {enabled?: boolean; dayMinutes?: number; nightMinutes?: number};

/** Wohnstube (tools/map/homes.cts). `arch` und `items` sind fuer den Renderer, `front`, `beds` und `seat` fuer die Bewohner. */
export type MapHome = {
    house: Point;
    /** Mitte des Torbogens in Pixeln. */
    arch: Point;
    front: Point;
    exit: Point;
    room: Rect;
    items: [name: string, x: number, y: number][];
    beds: (Point & {cover: string})[];
    seat: Point;
    /** Der Saloon (tools/map/saloon.cts): keine Betten, niemand wohnt hier. */
    bar?: boolean;
};

/** Kellerarena unter der Taverne (tools/map/arena.cts). `top`: erste angehaengte Zeile; `ring`: Zaun samt Kampfflaeche. */
export type MapArena = {top: number; room: Rect; ring: Rect; stairs: Point; exit: Point; bookie: Point;
    seats: [x: number, y: number, who: string, facing: 'up' | 'down' | 'left' | 'right'][]};

/** Schafgehege (tools/map/pen.cts). */
export type SheepPen = Rect & {side: string; gate: Cell[]; farmer: Point; house: Point; grounds: MapArea[]};

/** Steg und Segelschiff (tools/map/dock.cts). */
export type Dock = Point & {length: number; deck: Rect};

/** Suedufer (tools/map/beach.cts): je Pixelspalte die Verschiebung. */
export type Coast = {row: number; left: number; right: number; off: number[]};

/** Ergebnis des Strandbaus (tools/map/beach.cts): Stegspalte, versetzte Felsen, gesetzte Palmen. */
export type Beach = {pier: number; moved: number; palms: number};

/** Ausschnitte im Moebelbild (tools/map/homes.cts). */
export type Furniture = {sheet: {w: number; h: number}; sprites: {[name: string]: [x: number, y: number, w: number, h: number]}};

export type CaveRoom = Rect & {boss?: boolean; cx: number; cy: number; depth: number; kind: string; links: number};
/** Zufallshoehle (tools/map/cave.cts), Serverteil. `top`: erste Zeile unter Tage. */
export type ServerCave = {
    rooms: CaveRoom[];
    top: number;
    boss: Point & {kind: string};
    chest: Point;
    entrance: Point;
    gold: Point & {spots: Cell[]};
    seed: number;
    theme: string;
    inside: Point;
    exit: Point;
    chests: StaticChest[];
    bridges: {x: number; from: number; to: number}[];
    waters: Point[];
    antechamber: Rect;
};
export type ClientCave = {entrance: Point};

/** Hexenhaus (tools/map/witch.cts). */
export type ServerWitch = {house: Point; door: Point; room: Rect; exit: Point; cauldron: Point};
export type ClientWitch = {house: Point; cauldron: Point};

/** Was in beiden Dateien steht. */
interface MapData {
    width: number;
    height: number;
    tilesize: number;
    collisions: number[];
    blocking?: number[];
    doors: MapDoor[];
    checkpoints: MapCheckpoint[];
    dayNight?: DayNight;
    editorRevision?: number;
    homes?: MapHome[];
    arena?: MapArena;
    /** Heilerstube (tools/map/clinic.cts): nur Moebel fuer den Renderer. */
    clinic?: Pick<MapHome, 'room' | 'items' | 'beds'>;
    sheepPen?: SheepPen;
    dock?: Dock;
    beach?: Beach;
    /** Nur bei gestreckter Karte (tools/map/stretch.cts). */
    stretch?: Stretch;
}

/** client/maps/world_client.json */
export interface ClientMapData extends MapData {
    /** Je Feld eine Kachel oder mehrere uebereinander. */
    data: (number | number[])[];
    high: number[];
    plateau?: number[];
    animated: {[tile: string]: {l: number; d?: number}};
    musicAreas?: MapArea[];
    cave?: ClientCave;
    /** Dunkle Hoehlen (tools/map/torches.cts). */
    dark?: Rect[];
    /** Boss-Saele: trotz `dark` gleichmaessig hell. */
    lit?: Rect[];
    witch?: ClientWitch;
    coast?: Coast;
    furniture?: Furniture;
    /** Ausschnitte im Saloonbild (tools/map/saloon.cts). */
    saloon?: Furniture;
    voyage?: number;
    /** Gestreckte Karte: Platz des Drachenschaedels und erste Zeile unter Tage. */
    dragon?: Point;
    outdoor?: number;
}

/** Monstergebiet; `profileId` und `period` kommen aus dem Welt-Editor. */
export type RoamingArea = Point & {id: number; width: number; height: number; type: string; nb: number;
    profileId?: string; period?: 'day' | 'night' | 'always'};
/** Truhe, die bei tx/ty erscheint, wenn das Gebiet leer gekaempft ist. */
export type ChestSpot = Rect & {id?: number; i: number[]; tx: number; ty: number};
export type StaticChest = Point & {i: number[]};
/** Zu welchem Editor-Profil eine feste Figur gehoert. */
export type EditorMetadata = {type: 'npc' | 'mob'; profileId: string};

/** server/maps/world_server.json; `Npc` und `Mob` sind die Editor-Profile. */
export interface ServerMapData<Npc = unknown, Mob = unknown> extends MapData {
    roamingAreas: RoamingArea[];
    chestAreas: ChestSpot[];
    staticChests: StaticChest[];
    /** Schluessel: Kachelindex + 1. */
    staticEntities: {[tile: string]: string};
    spawnSafeRadius?: number;
    maxNearbyMobs?: number;
    cave?: ServerCave;
    witch?: ServerWitch;
    editorMetadata?: {[tile: string]: EditorMetadata};
    editorProfiles?: {npcs: {[id: string]: Npc}; mobs: {[id: string]: Mob}};
}
