// Verbindung, Webserver und Protokollausgabe (js/ws.cts, js/logger.cts). Nur Typen.
import type {IncomingMessage, ServerResponse, Server as HttpServer} from 'http';
import type {ServerMessage} from '../../shared/js/protocol';
import type {ClassOf} from './entities.cts';
import type {ProgressStore, Runtime, StoryState} from './story.cts';

export type Log = {debug(message: unknown): void; info(message: unknown): void; error(message: unknown): void};
declare global { var log: Log; }

/** Der benutzte Teil von `ws` (bringt keine eigenen Typen mit). */
export interface Socket {
    readonly readyState: number;
    readonly bufferedAmount: number;
    send(data: string | undefined): void;
    ping(): void;
    close(code: number, reason: string): void;
    terminate(): void;
    on(event: 'message', listener: (data: Buffer, isBinary: boolean) => void): unknown;
    on(event: 'close' | 'pong', listener: () => void): unknown;
    on(event: 'error', listener: (error: Error) => void): unknown;
}
export interface SocketServer {
    on(event: 'connection', listener: (socket: Socket, request: IncomingMessage) => void): unknown;
    on(event: 'error', listener: (error: Error) => void): unknown;
}
export type SocketModule = {
    OPEN: number;
    CONNECTING: number;
    WebSocketServer: new (options: {server: HttpServer; verifyClient(info: {req: IncomingMessage}): boolean;
        maxPayload: number; perMessageDeflate: boolean}) => SocketServer;
};

export type Handler = (request: IncomingMessage, response: ServerResponse) => unknown;
export type ServerOptions = {host?: string; serveClient?: boolean; httpHandler?: Handler | null};

export interface ServerClass {
    init(port: number, options?: ServerOptions): void;
    port: number;
    connection_callback?: (connection: ConnectionClass) => void;
    error_callback?: (error: Error) => void;
    status_callback?: () => string;
    population_callback?: () => string;
    _connections: {[id: string]: ConnectionClass};
    _counter: number;
    host: string;
    serveClient: boolean;
    httpHandler: Handler | null;
    _httpServer: HttpServer;
    _webSocketServer: SocketServer;
    _heartbeat: NodeJS.Timeout;
    adminRuntime?: AdminRuntime;
    onConnect(callback: (connection: ConnectionClass) => void): void;
    onError(callback: (error: Error) => void): void;
    broadcast(message: ServerMessage): void;
    forEachConnection(callback: (connection: ConnectionClass) => void): void;
    addConnection(connection: ConnectionClass): void;
    removeConnection(id: string): void;
    getConnection(id: string): ConnectionClass | undefined;
    _createId(): string;
    onRequestStatus(status_callback: () => string): void;
}

/** Wer sich verbindet: Ergebnis von `PlayerAuth.authorizeConnection`. */
export type AuthContext = {
    allowed?: boolean;
    type: string;
    accessMode?: string;
    reason?: string;
    code?: string;
    user?: {id: number; username: string};
    character?: {id: number; name: string; armorKind: number; weaponKind: number};
    mute?: {until: number; reason: string} | null;
};
export type PlayerAuthService = InstanceType<import('../auth/player-auth.cts').Api['PlayerAuth']>;
export type CharacterStore = InstanceType<import('../persistence/character-store.cts').Api['CharacterStore']>;
export type StoryProgress = ProgressStore & {list(characterId: number): Promise<StoryState[]>};

export interface ConnectionClass {
    init(id: string, connection: Socket, server: ServerClass, request?: IncomingMessage): void;
    _connection: Socket;
    _server: ServerClass;
    _request: IncomingMessage | undefined;
    id: string;
    closed: boolean;
    remoteAddress: string | undefined;
    close_callback?: () => void;
    listen_callback?: (message: unknown) => void;
    alive: boolean;
    ip: string;
    source: string;
    helloTimer: NodeJS.Timeout;
    // haengt main.cts vor dem Anlegen des Spielers an, `headers` bootstrap.cts
    headers?: IncomingMessage['headers'];
    authContext?: AuthContext;
    playerAuthService?: PlayerAuthService | null;
    characterPersistence?: CharacterStore | null;
    storyRuntime?: Runtime | null;
    storyProgress?: StoryProgress | null;
    onClose(callback: () => void): void;
    listen(callback: (message: unknown) => void): void;
    broadcast(message?: unknown): void;
    send(message?: ServerMessage | ServerMessage[]): void;
    sendUTF8(data?: string): void;
    close(reason?: string): void;
    checkAlive(): void;
}
export type Ws = {MultiVersionWebsocketServer: ClassOf<ServerClass>; WebSocketConnection: ClassOf<ConnectionClass>};

/** Ein Spieler, wie ihn die Verwaltung anzeigt. */
export type PlayerSummary = {
    id: string;
    name: string | null;
    type?: 'account' | 'guest';
    world: string;
    worldIndex?: number;
    userId: number | null;
    username: string | null;
    characterId: number | null;
    connected?: boolean;
    until?: number;
    durationSeconds?: number;
    persistent?: boolean;
};
/** Was main.cts der Verwaltung (admin/http.cts) anbietet. */
export type AdminRuntime = {
    startedAt?: number;
    getSnapshot?(): {onlinePlayers: number; worldCount: number; maxPlayersPerWorld: number | undefined;
        worlds: {id: string; index: number; players: number; capacity: number | undefined}[]; websocket: boolean};
    listPlayers?(): PlayerSummary[];
    broadcastAnnouncement?(message: string): number;
    mutePlayer?(playerId: string, durationSeconds: number, reason: string): Promise<PlayerSummary | null>;
    kickPlayer?(playerId: string, reason: string): Promise<PlayerSummary | null>;
    kickByUserId?(userId: number, reason: string): number;
};

/** Einstellungen des Spielservers: `config.json` plus das, was bootstrap.cts dazulegt. */
export type GameConfig = {
    port?: number | string;
    host?: string;
    debug_level?: string;
    nb_worlds: number;
    nb_players_per_world: number;
    map_filepath: string;
    world_editor_published?: boolean;
    serve_client?: boolean;
    access_mode?: string;
    http_handler?: Handler | null;
    player_authenticator?: ((connection: ConnectionClass) => AuthContext | Promise<AuthContext>) | null;
    player_auth_service?: PlayerAuthService | null;
    player_persistence?: CharacterStore | null;
    story_runtime?: Runtime | null;
    story_progress?: StoryProgress | null;
    manage_process_signals?: boolean;
};
