// Typen der Story-Module. Nur Typen, zur Laufzeit nie geladen (Import per `import type`).
// Die Geschichten kommen als JSON aus dem Admin-Editor und werden durch diese Typen nicht geprüft.
import type {Pool} from './db.cts';
import type {ServerMessage, ClientMessage} from '../../shared/js/protocol';

export type Flags = {[key: string]: boolean | number | string};
export type RawStoryState = {[key in keyof StoryState]?: unknown} | null | undefined;

export interface StoryState {
    version: number;
    storyId: string;
    activeMissionId: string;
    pendingChoiceMissionId: string;
    objectiveProgress: number;
    completedMissionIds: string[];
    flags: Flags;
    startedAt: string | null;
    updatedAt: string | null;
}

export type DialogueLine = {text?: string};
export type Objective = {type?: string; target?: string; locationId?: string; amount?: number | string; text?: string};
export type Reward = {type?: string; value?: string; amount?: number | string};
export type Choice = {text?: string; nextMissionId?: string; condition?: string};

export interface Mission {
    id: string;
    order?: number;
    title?: string;
    summary?: string;
    giverNpc?: string;
    nextMissionId?: string;
    choices?: Choice[];
    objective?: Objective;
    rewards?: Reward[];
    introDialogue?: DialogueLine[];
    completionDialogue?: DialogueLine[];
}

export interface Chapter {id: string; order?: number; title?: string; missions?: Mission[]}

export interface Story {
    id: string;
    status?: string;
    title?: string;
    description?: string;
    entryMissionId?: string;
    publishedAt?: string | null;
    chapters?: Chapter[];
}

export type MissionEntry = {storyId: string; chapterId: string; mission: Mission};

export type CustomHandler = (context: unknown) => unknown;

export interface Runtime {
    getMission(storyId: string, missionId: string): MissionEntry | null;
    getStory?(storyId: string): Story | null;
    resolveCustomHandler?(kind: string, id: string): CustomHandler | null;
}

export interface ProgressStore {
    postgres?: Pool;
    save(characterId: number, storyId: string, state: StoryState): Promise<StoryState>;
}

export type Update = {mission: MissionEntry; state: StoryState; objectiveAmount: number; objectiveComplete: boolean};
export type ProgressResult = {changed: boolean; updates: Update[]};

export type ObjectiveOptions = {
    runtime?: Runtime | null;
    progressStore?: ProgressStore | null;
    characterId?: number | string | null;
    states?: StoryState[];
    storyId?: string;
    missionId?: string;
    targetProfileId?: string;
    targetId?: string;
    targetKind?: string;
    locationId?: string;
    giverProfileId?: string;
    eventType?: string;
    eventData?: unknown;
    choiceIndex?: number | string;
    missionEntry?: MissionEntry;
    state?: StoryState;
    rewards?: Reward[];
    itemRewardStore?: ItemRewardStoreLike | null;
};

export type SaveResult = {state: StoryState; itemRewards: ItemResult[]; inventory: Inventory};
type SaveWithRewards = (characterId: number, storyId: string, missionId: string, state: StoryState, rewards: Reward[]) => Promise<SaveResult>;
export type ItemRewardStoreLike = {saveCompletionWithRewards?: SaveWithRewards; saveCompletionWithItemRewards?: SaveWithRewards};

export type ItemResult = {changed?: boolean; status?: string; category?: string; delivery?: string; slot?: string | null; itemKind?: number | null};

export type Inventory = {version: number; items: {[name: string]: number}; updatedAt: string | null};

/** Die Teile des Spielers, die die Story-Module benutzen und an ihn hängen. */
export interface StoryPlayer {
    id: number;
    type: string;
    name?: string;
    x: number;
    y: number;
    server?: {map?: unknown};
    characterId?: number | null;
    storyRuntime?: Runtime | null;
    storyProgress?: ProgressStore | null;
    storyState: StoryState[];
    armor?: number;
    weapon?: number;
    storyInventory?: Inventory;
    storyInventoryReady?: Promise<unknown>;
    storyInteractionNpcId?: number;
    hasEnteredGame?: boolean;
    queueStoryOperation<T>(operation: () => T | Promise<T>): Promise<T>;
    send(data: ServerMessage): void;
    broadcast?(message: unknown): void;
    equipItem?(item: {kind: number}): void;
    equip?(kind: number): {serialize(): ServerMessage};
    setPosition(x: number, y: number): void;
    onMove(callback: (x: number, y: number) => void): void;
    move_callback?: (x: number, y: number) => void;
    onNpcInteract(callback: (npc: StoryEntity) => void): void;
    npcinteract_callback?: (npc: StoryEntity) => void;
    onMessage(callback: (message: ClientMessage) => void): void;
    message_callback?: (message: ClientMessage) => void;
    __storyVisitMoveWrapped?: boolean;
    __storyVisitPositionWrapped?: boolean;
    __storyVisitPreviousLocationIds?: string[];
    __storySyncAttached?: boolean;
    __storyCompletionDialogueWrapped?: boolean;
    __storyInteractNpcWrapped?: boolean;
}

export interface StoryEntity {
    id?: number;
    type?: string;
    kind?: number;
    x?: number;
    y?: number;
    editorData?: {id?: string; storyId?: string; missionId?: string};
    storyInteractionId?: string;
    isStoryChest?: boolean;
}

/** `WorldServer.prototype`, so weit die Story-Module es umhüllen. */
export interface WorldPrototype {
    handleHurtEntity?(entity: StoryEntity & {hitPoints: number}, attacker: (StoryPlayer & StoryEntity) | null, damage: number): unknown;
    onPlayerEnter?(callback: (player: StoryPlayer) => void): unknown;
    createChest?(x: number, y: number, items: number[]): StoryEntity;
    handleOpenedChest?(chest: StoryEntity, player: StoryPlayer): unknown;
    __storyKillProgressAttached?: boolean;
    __storyVisitProgressAttached?: boolean;
    __storyInteractProgressAttached?: boolean;
    __storySyncAttached?: boolean;
    __storyCompletionDialogueAttached?: boolean;
}

export type WorldClass = {prototype?: WorldPrototype};

export type CodedError = Error & {code?: string; details?: unknown};
