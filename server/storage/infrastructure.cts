'use strict';
import type {Pool} from '../types/db.cts';

// pg bringt keine Typen mit.
type PoolOptions = {
    host: string; port: number; database: string; user: string; password: string; max: number;
    connectionTimeoutMillis: number; idleTimeoutMillis: number; ssl?: {rejectUnauthorized: boolean};
};
type PostgresConfig = Omit<PoolOptions, 'ssl'> & {ssl: boolean};
/** Unbereinigte Werte aus Konfiguration oder Setup-Formular. */
type Input<T> = {[key in keyof T]?: unknown};
var pg = require('pg') as {Pool: new (options: PoolOptions) => Pool},
    ExpiringStore = require('./expiring-store.cts') as import('./expiring-store.cts').Api;

// Abgelaufene Eintraege werden beim Lesen ignoriert und hin und wieder geloescht.
const PURGE_MS = 10 * 60 * 1000;

function asPort(value: unknown, fallback: number): number {
    var port = Number(value || fallback);
    if(!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('Invalid port.');
    }
    return port;
}

function normalizePostgres(input?: Input<PostgresConfig> | null): PostgresConfig {
    input = input || {};
    var config: PostgresConfig = {
        host: String(input.host || '127.0.0.1').trim(),
        port: asPort(input.port, 5432),
        database: String(input.database || '').trim(),
        user: String(input.user || '').trim(),
        password: String(input.password || ''),
        ssl: Boolean(input.ssl),
        max: Number.isInteger(Number(input.max)) ? Number(input.max) : 10,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 30000
    };

    if(!config.host || config.host.length > 255) { throw new Error('Invalid PostgreSQL host.'); }
    if(!/^[A-Za-z0-9_.-]{1,63}$/.test(config.database)) { throw new Error('Invalid PostgreSQL database name.'); }
    if(!/^[A-Za-z0-9_.-]{1,63}$/.test(config.user)) { throw new Error('Invalid PostgreSQL username.'); }
    if(config.password.length > 512) { throw new Error('PostgreSQL password too long.'); }
    if(config.max < 1 || config.max > 100) { throw new Error('Invalid PostgreSQL pool.'); }
    return config;
}

function postgresPoolOptions(input?: Input<PostgresConfig> | null): PoolOptions {
    var config = normalizePostgres(input), options: PoolOptions = {
        host: config.host,
        port: config.port,
        database: config.database,
        user: config.user,
        password: config.password,
        max: config.max,
        connectionTimeoutMillis: config.connectionTimeoutMillis,
        idleTimeoutMillis: config.idleTimeoutMillis
    };
    if(config.ssl) {
        options.ssl = {rejectUnauthorized: false};
    }
    return options;
}

async function testPostgres(input?: Input<PostgresConfig> | null) {
    var pool = new pg.Pool(postgresPoolOptions(input));
    try {
        var result = await pool.query('SELECT current_setting(\'server_version\') AS version, current_database() AS database');
        return {ok: true, version: result.rows[0]!.version, database: result.rows[0]!.database};
    } finally {
        await pool.end();
    }
}

// Aeltere Installationen haben noch weitere Schluessel unter `infrastructure`; sie werden ueberlesen.
function createServices(config?: {postgres?: Input<PostgresConfig>}) {
    config = config || {};
    var pool = new pg.Pool(postgresPoolOptions(config.postgres)),
        store = ExpiringStore.createExpiringStore(pool),
        purgeTimer: ReturnType<typeof setInterval> | undefined;

    pool.on('error', function(error: Error) {
        console.error('[Mobstacle] PostgreSQL:', error.message);
    });

    function purge() {
        return store.purge().catch(function(error: Error) {
            console.error('[Mobstacle] PostgreSQL purge:', error.message);
        });
    }

    return {
        postgres: pool,
        store: store,
        connect: async function() {
            await pool.query('SELECT 1');
            await purge();
            if(!purgeTimer) {
                purgeTimer = setInterval(purge, PURGE_MS);
                purgeTimer.unref();
            }
            return this;
        },
        health: async function() {
            var result = {postgres: false};
            try { await pool.query('SELECT 1'); result.postgres = true; } catch(ignorePg) {}
            return result;
        },
        close: async function() {
            clearInterval(purgeTimer);
            await pool.end();
        }
    };
}

const api = {normalizePostgres, postgresPoolOptions, testPostgres, createServices};
module.exports = api;
export type Api = typeof api;
