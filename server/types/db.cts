// Minimale Typen für den PostgreSQL-Pool (`pg` bringt keine eigenen mit). Nur Typen.
export type Row = {[column: string]: any};
/** Werte mit Ablaufzeit (server/storage/expiring-store.cts). `ttl` ist die Restzeit in Sekunden. */
export interface ExpiringStore {
    get(key: string): Promise<{value: string; ttl: number} | null>;
    set(key: string, value: string, ttlSeconds: number): Promise<void>;
    touch(key: string, ttlSeconds: number): Promise<void>;
    del(keys: string | string[]): Promise<number>;
    hit(key: string, windowSeconds: number): Promise<{count: number; ttl: number}>;
    entries(prefix: string): Promise<{key: string; value: string}[]>;
    deletePrefix(prefix: string): Promise<void>;
    purge(): Promise<number>;
}

export type QueryResult = {rows: Row[]; rowCount: number | null};
export interface Client {
    query(text: string, values?: unknown[]): Promise<QueryResult>;
}
export interface PoolClient extends Client {
    release(): void;
}
export interface Pool extends Client {
    on(event: 'error', listener: (error: Error) => void): unknown;
    connect(): Promise<PoolClient>;
    end(): Promise<void>;
}
