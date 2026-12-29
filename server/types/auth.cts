// Typen der Spieler-Anmeldung. Nur Typen, zur Laufzeit nie geladen.
import type {Pool, RedisSessions} from './db.cts';

export interface Redis extends RedisSessions {
    incr(key: string): Promise<number>;
    ttl(key: string): Promise<number>;
    del(key: string | string[]): Promise<number>;
    mGet(keys: string[]): Promise<(string | null)[]>;
}

export type Services = {postgres: Pool; redis: Redis};

export type AuthError = Error & {statusCode?: number; code?: string; constraint?: string};

export type AuthInput = {username?: unknown; characterName?: unknown; password?: unknown};

export type User = {id: number | string; username: string; display_name?: string; role?: string; status?: string};

export type Character = {id: number | string; user_id?: number | string; name: string; weapon_kind?: number; armor_kind?: number; image?: string | null};

export type Policy = {accessMode: string; registrationEnabled: boolean; accountsEnabled: boolean};

export type PublicSession = {
    token?: unknown;
    user: {id: number; username: string; displayName: string; role: string};
    character: {id: number; name: string; weaponKind: number; armorKind: number; image: string | null};
};
