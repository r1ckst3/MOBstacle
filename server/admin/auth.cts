'use strict';
import type {RedisSessions} from '../types/db.cts';
type Session = {username: string; role: string; userId: number | string | null; expiresAt: number; createdAt: number; credential: string};
// Absolute Obergrenze einer Adminsitzung, auch wenn sie staendig benutzt wird.
const MAX_AGE_SECONDS = 12 * 60 * 60;

var crypto = require('crypto') as typeof import('crypto'),
    Passwords = require('../js/password-hash.cts') as import('../js/password-hash.cts').Api;

function hashPassword(password: unknown) {
    return Passwords.hashSync(String(password), 64);
}

function verifyPassword(password: unknown, stored: unknown) {
    return Passwords.verifySync(String(password), stored);
}

// Fuer Anmeldungen im laufenden Spiel: scrypt rechnet im Threadpool, die Spielschleife laeuft weiter.
function hashPasswordAsync(password: unknown) {
    return Passwords.hash(String(password), 64);
}

// Ohne gespeicherten Hash wird trotzdem gerechnet: unbekannte Benutzer antworten nicht schneller.
var DUMMY = 'scrypt$32768$8$3$' + '00'.repeat(16) + '$' + '00'.repeat(64);
async function verifyPasswordAsync(password: unknown, stored?: unknown) {
    var ok = await Passwords.verify(String(password), stored || DUMMY);
    return ok && Boolean(stored);
}

// Nach erfolgreicher Anmeldung: schwachen Hash ersetzen, aber nur, wenn er noch unveraendert ist.
// Gibt den neuen Hash zurueck, sonst null. Ein Fehler hier darf niemanden aussperren.
async function upgradePassword(postgres: {query(sql: string, params: unknown[]): Promise<{rowCount: number | null}>},
    userId: unknown, password: unknown, stored: unknown) {
    if(!Passwords.needsRehash(stored)) { return null; }
    try {
        var next = await hashPasswordAsync(password),
            result = await postgres.query('UPDATE users SET password_hash=$1, updated_at=NOW() WHERE id=$2 AND password_hash=$3', [next, userId, stored]);
        return result.rowCount ? next : null;
    } catch(error) {
        console.error('[Mobstacle] Password rehash:', (error as Error).message);
        return null;
    }
}

function tokenHash(token: unknown) {
    return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function createSessionManager(options?: {ttl?: number; maxAge?: number}) {
    options = options || {};

    var sessions = new Map<string, Session>(),
        ttl = options.ttl || (8 * 60 * 60 * 1000),
        maxAge = options.maxAge || MAX_AGE_SECONDS * 1000;

    function cleanup() {
        var now = Date.now();
        sessions.forEach(function(session, token) {
            if(session.expiresAt <= now) {
                sessions.delete(token);
            }
        });
    }

    return {
        storage: 'memory',
        create: async function(username: string, role?: string, userId?: number | string | null, passwordHash?: string) {
            var token = crypto.randomBytes(32).toString('hex');
            cleanup();
            sessions.set(token, {
                username: username,
                role: role || 'owner',
                userId: userId || null,
                expiresAt: Date.now() + Math.min(ttl, maxAge),
                createdAt: Date.now(),
                credential: tokenHash(passwordHash)
            });
            return token;
        },

        get: async function(token: unknown) {
            var session: Session | undefined;
            cleanup();
            session = sessions.get(String(token || ''));
            if(!session) {
                return null;
            }
            session.expiresAt = Math.min(Date.now() + ttl, session.createdAt + maxAge);
            return session;
        },

        destroy: async function(token: unknown) {
            sessions.delete(String(token || ''));
        },

        destroyAll: async function() {
            sessions.clear();
        }
    };
}

function createRedisSessionManager(redisClient: RedisSessions, options?: {ttlSeconds?: number; maxAgeSeconds?: number; prefix?: string}) {
    options = options || {};
    var ttlSeconds = Number(options.ttlSeconds || 8 * 60 * 60),
        maxAgeSeconds = Number(options.maxAgeSeconds || MAX_AGE_SECONDS),
        prefix = String(options.prefix || 'bq:admin:session:');

    if(!redisClient) {
        throw new Error('Redis client is required for admin sessions.');
    }

    return {
        storage: 'redis',
        create: async function(username: string, role?: string, userId?: number | string | null, passwordHash?: string) {
            var token = crypto.randomBytes(32).toString('hex'),
                key = prefix + tokenHash(token),
                value = JSON.stringify({
                    username: String(username || ''),
                    role: role || 'owner',
                    userId: userId || null,
                    createdAt: Date.now(),
                    credential: tokenHash(passwordHash)
                });
            await redisClient.set(key, value, {EX: Math.min(ttlSeconds, maxAgeSeconds)});
            return token;
        },

        get: async function(token: unknown) {
            var clean = String(token || ''), key: string, raw: string | null, value: Omit<Session, 'expiresAt'>;
            if(!/^[a-f0-9]{64}$/i.test(clean)) { return null; }
            key = prefix + tokenHash(clean);
            raw = await redisClient.get(key);
            if(!raw) { return null; }
            try { value = JSON.parse(raw); }
            catch(error) { await redisClient.del(key); return null; }
            var left = Math.ceil((Number(value.createdAt) + maxAgeSeconds * 1000 - Date.now()) / 1000);
            if(!(left > 0)) { await redisClient.del(key); return null; }
            await redisClient.expire(key, Math.min(ttlSeconds, left));
            return value;
        },

        destroy: async function(token: unknown) {
            var clean = String(token || '');
            if(!clean) { return; }
            await redisClient.del(prefix + tokenHash(clean));
        },

        destroyAll: async function() {
            var cursor = '0', keys;
            do {
                var result: {cursor: string | number; keys?: string[]} = await redisClient.scan(cursor, {MATCH: prefix + '*', COUNT: 100});
                cursor = String(result.cursor);
                keys = result.keys || [];
                if(keys.length) { await redisClient.del(keys); }
            } while(cursor !== '0');
        }
    };
}

const api = {hashPassword, verifyPassword, hashPasswordAsync, verifyPasswordAsync, upgradePassword, createSessionManager, createRedisSessionManager, tokenHash};
module.exports = api;
export type Api = typeof api;
