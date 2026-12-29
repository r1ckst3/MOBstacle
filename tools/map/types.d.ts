// Formen, die nur der Kartengenerator braucht. Nur Typen (mit `import type` laden).
import type {ClientMapData, ServerMapData, Rect} from '../../shared/js/mapdata';

/** Eine Kachel oder mehrere uebereinander (ein Eintrag von `data`). */
export type Tile = number | number[];
/** Zufallsfunktion aus cave.random: ganze Zahl in [0, range). */
export type Rand = (range: number) => number;

export type ClientMap = ClientMapData;
export type ServerMap = ServerMapData & {plateau?: number[]};
export type GameMap = ClientMap | ServerMap;

/** `{left, right, top, bottom}` in Kacheln, Raender eingeschlossen. */
export type Bounds = {left: number; right: number; top: number; bottom: number};
/** Zusammenhaengende Felder samt umschliessendem Rechteck. */
export type Cluster = {cells: [number, number][]; box: Rect};

export type ZoneName = 'Lava' | 'Oedland' | 'Wald' | 'Dorf' | 'Strand';
/** Zone der Streckung: top/bottom sind Originalzeilen, from/to begrenzen die Schnittlinie. */
export type Zone = {name: ZoneName; top: number; bottom: number; from: number; to: number; fixed?: boolean};

/** Felder einer Karte mit allem, was ueber die Kachel hinaus gilt (stretch.reader). */
export type Reader = {
    w: number;
    shut: Set<number>; soft: Set<number>; high: Set<number>; plateau: Set<number>;
    stack(i: number): number[];
    solid(i: number): boolean;
    hard(i: number): boolean;
    empty(i: number): boolean;
    bare(i: number): boolean;
    liquid(i: number): boolean;
};
/** Zusammenhaengendes, das nicht nackter Boden ist; `wall`: gross (stretch.components). */
export type Component = {cells: number[]; left: number; top: number; width: number; height: number; wall: boolean};
export type Components = {of: (Component | undefined)[]; list: Component[]};

/** Feld eines Gebildes; `over` sind die Kacheln ueber dem Boden, bei `whole` die ganze Zelle. */
export type PieceCell = {dx: number; dy: number; over: number[]; shut: boolean;
    soft?: boolean; high?: boolean; whole?: boolean; inside?: boolean; ground?: number | null};
/** Gegenstand, Felsgebilde oder Einzelstueck, das in ein neues Stueck gesetzt werden kann. */
export type Piece = {
    name: string; w: number; h: number; cells: PieceCell[];
    id?: number; on?: number[] | null; also?: Partial<Record<ZoneName, number>>; most?: number;
    tree?: boolean; group?: boolean; never?: boolean; baked?: boolean; whole?: boolean;
    counts?: {[zone: string]: number}; weight?: number;
    form?: boolean; rock?: string; own?: boolean; hill?: number;
    pool?: boolean; meadow?: boolean; ground?: number | null;
};
export type Share = {land: number; rock: number; thing: number};
/** Was scenery.library aus der alten Karte lernt. */
export type Library = {things: Piece[]; forms: Piece[]; share: {[zone: string]: Share}};
/** Gesetztes Stueck im neuen Abschnitt. */
export type Placed = {name: string; id: number; x: number; y: number; w: number; h: number; cells: number; form: PieceCell[] | null};
