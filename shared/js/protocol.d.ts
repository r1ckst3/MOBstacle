// Das Netzwerkprotokoll: Nummern und Inhalt jeder Nachricht, gemeinsam fuer Client und Server. Nur Typen.
// Eine Nachricht ist ein Feld [Nummer, ...Inhalt]. Wer hier etwas aendert, bekommt vom Compiler alle Stellen
// auf beiden Seiten gezeigt. Zur Laufzeit prueft nur der Server, was ankommt (server/js/format.cts).

/** `Types.Messages` (gametypes.cts). */
export type MessageIds = {
    readonly HELLO: 0;
    readonly WELCOME: 1;
    readonly SPAWN: 2;
    readonly DESPAWN: 3;
    readonly MOVE: 4;
    readonly LOOTMOVE: 5;
    readonly AGGRO: 6;
    readonly ATTACK: 7;
    readonly HIT: 8;
    readonly HURT: 9;
    readonly HEALTH: 10;
    readonly CHAT: 11;
    readonly LOOT: 12;
    readonly EQUIP: 13;
    readonly DROP: 14;
    readonly TELEPORT: 15;
    readonly DAMAGE: 16;
    readonly POPULATION: 17;
    readonly KILL: 18;
    readonly LIST: 19;
    readonly WHO: 20;
    readonly ZONE: 21;
    readonly DESTROY: 22;
    readonly HP: 23;
    readonly BLINK: 24;
    readonly OPEN: 25;
    readonly CHECK: 26;
    readonly ANNOUNCEMENT: 27;
    readonly NPC_INTERACT: 28;
    readonly STORY_DIALOGUE: 29;
    readonly EFFECT: 40;
    readonly MANA: 41;
    readonly CAST: 42;
    readonly FIREBALL: 43;
    readonly HEXBALL: 58;
    readonly POTIONS: 44;
    readonly MARK: 45;
    readonly JEWELS: 46;
    readonly FEAT: 47;
    readonly SPELL: 48;
    readonly FROG: 49;
    readonly WITCHPOTION: 50;
    readonly CROWN: 51;
    readonly SAIL: 52;
    readonly BLAST: 53;
    readonly PROGRESS: 54;
    readonly FEAST: 55;
    readonly QUESTSPOTS: 56;
    readonly QUESTBOARD: 57;
    readonly GOLD: 59;
    readonly CHESS: 60;
    readonly CAULDRON: 61;
    readonly MEMORY: 69;
    readonly BLACKJACK: 70;
    readonly POKER: 71;
    readonly ARENA: 72;
    readonly BAR: 73;
    readonly PLAYERS: 74;
};

/** `StoryProtocol` (storyprotocol.cts). */
export type StoryMessageIds = {
    readonly STORY_STATE: 30;
    readonly STORY_CHOICE_SELECT: 31;
};

type Ids = MessageIds & StoryMessageIds;
type Id = number;
/** Wahrheitswert auf der Leitung. */
export type Flag = 0 | 1;

/** Angaben aus dem Welt-Editor oder dem Schaf-Modul, die mit einer Figur zum Client gehen. */
export interface SpawnEditorData {
    id?: string;
    name?: string;
    spriteId?: string;
    dialogue?: string[];
    // Schafquest: Namensschild immer zeigen; durch Schafe laeuft man hindurch.
    label?: number;
    passable?: number;
    // Rest des Profils: liest nur der Server.
    [key: string]: unknown;
}

export type SpawnBase = [id: Id, kind: number, x: number, y: number];
export type PlayerSpawn = [...SpawnBase, name: string, orientation: number, armor: number, weapon: number, target?: Id];
/** Ohne Ziel, aber mit Editordaten steht an der Stelle des Ziels `null`. */
export type MobSpawn = [...SpawnBase, orientation: number, target?: Id | null, editorData?: SpawnEditorData];
export type NpcSpawn = [...SpawnBase, editorData?: SpawnEditorData];
export type ItemSpawn = SpawnBase;
/** Welche Form gilt, sagt die Art (`Types.isPlayer(kind)` ...). */
export type SpawnState = PlayerSpawn | MobSpawn | NpcSpawn | ItemSpawn;
/** Was nach Kennung, Art und Ort folgt. */
export type SpawnRest<T extends SpawnState> = T extends [...SpawnBase, ...infer R] ? R : never;

export type JournalEntry = [title: string, text: string, progress: string, reward: string, from: string, ready: number];

export interface StoryMissionView {
    storyId: string;
    storyTitle: string;
    missionId: string;
    title: string;
    summary: string;
    objective: string;
    progress: number;
    amount: number;
}
export interface StoryChoiceView {
    storyId: string;
    storyTitle: string;
    missionId: string;
    missionTitle: string;
    choices: {index: number; text: string}[];
}
export interface StoryStateView {
    version: number;
    missions: StoryMissionView[];
    choices: StoryChoiceView[];
}

/** Schach am Tisch. Felder 0..63 (a1 = 0), Uhren [weiss, schwarz] in ms. */
export type ChessView =
    | {kind: 'table'; board: string; state: 'free' | 'waiting' | 'busy'; name: string}
    | {kind: 'wait'}
    | {kind: 'up'}
    | {kind: 'chat'; name: string; text: string}
    | {kind: 'game'; board: string; color: 'w' | 'b'; turn: 'w' | 'b'; opponent: string; moves: string[]; clock: [number, number]; last: number[]; check: number}
    | {kind: 'over'; result: 'win' | 'loss' | 'draw'; reason: string; board: string; color: 'w' | 'b'; clock: [number, number]; last: number[]; counted: Flag};

/** Memory am Tisch. 30 Karten: -1 verdeckt, 0..14 Motiv. owner je Karte: 0 niemand, 1 ich, 2 Gegner. */
export type MemoryView =
    | {kind: 'table'; board: string; state: 'free' | 'waiting' | 'busy'; name: string}
    | {kind: 'wait'}
    | {kind: 'up'}
    | {kind: 'chat'; name: string; text: string}
    | {kind: 'game'; cards: number[]; owner: number[]; open: number[]; mine: Flag; opponent: string; scores: [number, number]; ms: number; wait: Flag}
    | {kind: 'over'; result: 'win' | 'loss'; reason: string; cards: number[]; owner: number[]; scores: [number, number]};
/** Black Jack im Saloon. Karten 0..51 (Wert = Karte % 13, 0 = Ass; Farbe = Karte / 13), -1 = verdeckt. */
/** Kellerarena: 0 = Blau, 1 = Rot. */
export type ArenaSide = 0 | 1;
export type ArenaFighter = {sprite: string; name: string; hp: number; side: ArenaSide; weapon?: string; potion: boolean};
/** [wer, was, wen, dessen Leben danach] */
export type ArenaEvent = [from: number, kind: 'hit' | 'miss' | 'heal' | 'spikes' | 'poison' | 'fire' | 'ice' | 'bolt' | 'whirl', to: number, life: number];
/** Ein halbe Sekunde: Stellungen im Ring (Pixel) und was geschieht. */
export type ArenaFrame = {p: number[][]; e: ArenaEvent[]};
export type ArenaPairing = {id: number; team: ArenaFighter[]; odds: [number, number]; stakes: [number, number]; mine: {side: ArenaSide; stake: number} | null};
export type ArenaView =
    | {kind: 'state'; phase: 'idle' | 'bet' | 'fight' | 'result'; left: number; gold: number; open: ArenaPairing | null; running: ArenaPairing | null}
    | {kind: 'fight'; id: number; elapsed: number; frames: ArenaFrame[]}
    | {kind: 'result'; winner: ArenaSide | null; stake: number; back: number}
    | {kind: 'leave'};

export interface BlackjackSeat {
    name: string;
    /** null = (noch) kein Einsatz, 0 = Gratisrunde. */
    bet: number | null;
    cards: number[];
    total: number;
    status: 'wait' | 'ready' | 'play' | 'stand' | 'bust' | 'bj' | 'win' | 'push' | 'lose';
    /** Gewinn oder Verlust der Runde in Gold. */
    gain: number;
}
/** Theke der Taverne: Stand nach dem Oeffnen oder einem Kauf. */
export type BarView = {gold: number; price: number; result: 'open' | 'red' | 'healed' | 'blue' | 'poor' | 'fullred' | 'fullblue'};
export type BlackjackView =
    | {kind: 'table'; table: string; names: string[]; seats: number}
    | {kind: 'up'}
    | {kind: 'state'; table: string; phase: 'bet' | 'play' | 'result'; you: number; turn: number; left: number;
        dealer: number[]; dealerTotal: number; seats: (BlackjackSeat | null)[]; gold: number; canDouble: boolean};

/** Texas Hold'em in der Taverne. Karten wie beim Black Jack, -1 = verdeckt. */
export interface PokerSeat {
    name: string;
    chips: number;
    /** Einsatz in der laufenden Setzrunde. */
    bet: number;
    cards: number[];
    status: 'wait' | 'in' | 'fold' | 'allin';
    won: number;
    /** Blatt 0 (hoechste Karte) bis 9 (Royal Flush), null = nicht gezeigt. */
    rank: number | null;
    voted: boolean;
}
/** Warum ein Topf so ausging: hoehere Kombination, gleiche mit hoeherem Wert oder Kicker (Kartenwerte 2..14). */
export type PokerReason =
    | {type: 'higher'; name: string; rank: number}
    | {type: 'value' | 'kicker'; name: string; mine: number; theirs: number};
/** Ein Gewinn am Ende der Hand: alle anderen weg, Vergleich der Blaetter, geteilt oder Nebentopf ohne Gegner. */
export type PokerOutcome = {name: string; amount: number} & (
    | {kind: 'fold' | 'back'}
    | {kind: 'win' | 'split'; rank: number; cards: number[]; reason: PokerReason | null});
export type PokerView =
    | {kind: 'table'; table: string; reason: 'full' | 'gold' | 'busy'; names: string[]; buyin: number | null; gold: number}
    | {kind: 'up'; reason?: 'gold' | 'busted' | 'idle'}
    | {kind: 'chat'; name: string; text: string}
    | {kind: 'state'; table: string; phase: 'wait' | 'vote' | 'play' | 'result'; you: number; turn: number; button: number; left: number;
        buyin: number | null; blinds: [small: number, big: number] | null; raiseIn: number; board: number[]; pot: number;
        seats: (PokerSeat | null)[]; vote: number | null; votes: number[]; gold: number; toCall: number; canRaise: boolean; minRaise: number; maxRaise: number;
        /** eigene staerkste Kombination (0..9), solange man noch in der Hand ist */
        hand: number | null; outcome: PokerOutcome[]};

/** Ratten, Skelette, Siege, Schaden, Rueckkehr. */
export type ProgressCounters = [rats: number, skeletons: number, kills: number, damage: number, revives: number];

/** Inhalt der Nachrichten vom Server an den Client. */
/** Name, Staerke (Waffe + Ruestung), Krone, man selbst, Erfolge. */
export type PlayerListEntry = [name: string, strength: number, crown: Flag, self: Flag, achievements: number[]];

export interface ServerMessages {
    PLAYERS: [list: PlayerListEntry[]];
    WELCOME: [id: Id, name: string, x: number, y: number, hp: number];
    SPAWN: SpawnState;
    DESPAWN: [id: Id];
    MOVE: [id: Id, x: number, y: number];
    LOOTMOVE: [id: Id, item: Id];
    /** Ohne Ziel (0 oder null): der Angreifer laesst ab. */
    ATTACK: [attacker: Id, target: Id | null];
    HEALTH: [points: number, regen?: 1];
    CHAT: [id: Id, text: string, typed?: 1];
    EQUIP: [id: Id, kind: number];
    DROP: [mob: Id, item: Id, kind: number, involved: Id[], x: number, y: number];
    TELEPORT: [id: Id, x: number, y: number];
    DAMAGE: [id: Id, points: number];
    /** Beim Betreten der Welt fehlt die Gesamtzahl (auf der Leitung `null`). */
    POPULATION: [world: number, total: number | null | undefined];
    KILL: [kind: number];
    LIST: Id[];
    DESTROY: [id: Id];
    HP: [maxHitPoints: number];
    BLINK: [id: Id];
    ANNOUNCEMENT: [text: string, admin?: 1];
    /** Figur 0: Erzaehltext statt Sprechblase. */
    STORY_DIALOGUE: [npc: Id, lines: string[]];
    STORY_STATE: [state: StoryStateView];
    /** Bedeutung von `value` je Effekt (`Types.Effects`): Dauer in ms, Prozent, Groesse oder Richtung. */
    EFFECT: [id: Id, effect: number, value: number];
    MANA: [mana: number];
    /** Richtung in Tausendsteln; ohne Zauber ist es Feuer. */
    FIREBALL: [x: number, y: number, dirX: number, dirY: number, length: number, spell?: string];
    POTIONS: [count: number];
    MARK: [x: number, y: number, delayMs: number, fireMs: number];
    HEXBALL: [x: number, y: number, targetX: number, targetY: number, chargeMs: number, flightMs: number, level: number];
    JEWELS: [rings: string[], amulet: string | null, stepMs: number];
    FEAT: [];
    /** 0 = kein Zauber, sonst Stelle in `Types.SPELLS` + 1. */
    SPELL: [spell: number];
    FROG: [id: Id, frog: Flag, stepMs: number];
    WITCHPOTION: [x: number, y: number, targetX: number, targetY: number, flightMs: number];
    CROWN: [id: Id, newWorld: Flag, lost?: 1];
    /** 0 = Knopf weg, 1 = Knopf anbieten, 2 = Aufbruch. */
    SAIL: [state: 0 | 1 | 2];
    BLAST: [x: number, y: number, spell: string, ms: number];
    PROGRESS: [counters: ProgressCounters, unlocked: number[], fresh: number[], importOpen: Flag];
    /** Restzeit der Partymusik; 0 = vorbei */
    FEAST: [musicMs: number];
    /** Goldstand und gerade dazugekommener Betrag (0 beim Beitreten). */
    GOLD: [total: number, gained: number];
    CHESS: [view: ChessView];
    MEMORY: [view: MemoryView];
    BLACKJACK: [view: BlackjackView];
    POKER: [view: PokerView];
    ARENA: [view: ArenaView];
    BAR: [view: BarView];
    /** Trank aus dem Hexenkessel angenommen. */
    CAULDRON: [];
    /** Je Fundstelle drei Zahlen: x, y, Bild. */
    QUESTSPOTS: number[];
    QUESTBOARD: [entries: JournalEntry[]];
}

/** Inhalt der Nachrichten vom Client an den Server, so wie `format.cts` sie durchlaesst. */
export interface ClientMessages {
    PLAYERS: [];
    HELLO: [name: string, armor: number, weapon: number, pin?: string];
    MOVE: [x: number, y: number];
    LOOTMOVE: [x: number, y: number, item: Id];
    AGGRO: [mob: Id];
    ATTACK: [mob: Id];
    HIT: [mob: Id];
    HURT: [mob: Id];
    CHAT: [text: string];
    LOOT: [item: Id];
    TELEPORT: [x: number, y: number];
    WHO: Id[];
    ZONE: [];
    OPEN: [chest: Id];
    CHECK: [checkpoint: number];
    NPC_INTERACT: [npc: Id, bubbleMs?: number];
    CAST: [dirX: number, dirY: number];
    SAIL: [];
    /** look/sit (Feld "x,y"), stand, move ("e2e4"), resign, chat. */
    CHESS: [action: string, value: string];
    MEMORY: [action: string, value: string];
    BLACKJACK: [action: string, value: string];
    /** sit (Feld "x,y"), leave, vote, fold, check, call, raise (Gesamteinsatz), allin, chat. */
    POKER: [action: string, value: string];
    BAR: [action: string, value: string];
    /** bet ("id:seite:einsatz") oder look. */
    ARENA: [action: string, value: string];
    CAULDRON: [];
    /** Leer: laufende Aufgabe abbrechen. */
    /** Einmalige Uebernahme alter Erfolge: Zaehler, dann Erfolgsnummern. */
    PROGRESS: [...ProgressCounters, ...unlocked: number[]];
    STORY_CHOICE_SELECT: [storyId: string, missionId: string, choice: number];
}

/** Ganze Nachricht vom Server samt Nummer; ohne Namen: irgendeine. */
export type ServerMessage<N extends keyof ServerMessages = keyof ServerMessages> =
    {[K in N]: [action: Ids[K], ...ServerMessages[K]]}[N];
/** Ganze Nachricht vom Client samt Nummer; ohne Namen: irgendeine. */
export type ClientMessage<N extends keyof ClientMessages = keyof ClientMessages> =
    {[K in N]: [action: Ids[K], ...ClientMessages[K]]}[N];

/** Tabelle nach Nachrichtennummer: je Servernachricht eine Funktion, die genau diese Form bekommt. */
export type ServerHandlers = {[K in keyof ServerMessages as Ids[K]]?: (data: ServerMessage<K>) => void};
type Format<T extends unknown[]> = {[I in keyof T]: NonNullable<T[I]> extends number ? 'n' : 's'};
/** Pruefmuster je Clientnachricht: 'n' fuer Zahl, 's' fuer Text, in der Reihenfolge des Inhalts. */
export type ClientFormats = {[K in Exclude<keyof ClientMessages, 'WHO' | 'PROGRESS'> as Ids[K]]?: Format<ClientMessages[K]>};
