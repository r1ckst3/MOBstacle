// Minimale Typen für den PostgreSQL-Pool (`pg` bringt keine eigenen mit). Nur Typen.
export type Row = {[column: string]: any};
/** Was die Admin-Sitzungen vom Redis-Client brauchen. */
export interface RedisSessions {
    set(key: string, value: string, options: {EX: number}): Promise<unknown>;
    get(key: string): Promise<string | null>;
    del(key: string | string[]): Promise<unknown>;
    expire(key: string, seconds: number): Promise<unknown>;
    scan(cursor: string, options: {MATCH: string; COUNT: number}): Promise<{cursor: string | number; keys?: string[]}>;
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
