'use strict';
import type {Pool} from '../types/db.cts';

// pg bringt keine Typen mit; redis schon.
type PoolOptions = {
    host: string; port: number; database: string; user: string; password: string; max: number;
    connectionTimeoutMillis: number; idleTimeoutMillis: number; ssl?: {rejectUnauthorized: boolean};
};
type PostgresConfig = Omit<PoolOptions, 'ssl'> & {ssl: boolean};
type RedisConfig = {host: string; port: number; username: string; password: string; database: number; tls: boolean};
type RedisOptions = {
    socket: {host: string; port: number; connectTimeout: number; reconnectStrategy(retries: number): number; tls?: true; servername?: string};
    database: number; username?: string; password?: string;
};
/** Unbereinigte Werte aus Konfiguration oder Setup-Formular. */
type Input<T> = {[key in keyof T]?: unknown};
var pg = require('pg') as {Pool: new (options: PoolOptions) => Pool},
    redis = require('redis') as typeof import('redis');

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

function normalizeRedis(input?: Input<RedisConfig> | null): RedisConfig {
    input = input || {};
    var database = Number(input.database || 0), config: RedisConfig = {
        host: String(input.host || '127.0.0.1').trim(),
        port: asPort(input.port, 6379),
        username: String(input.username || '').trim(),
        password: String(input.password || ''),
        database: database,
        tls: Boolean(input.tls)
    };
    if(!config.host || config.host.length > 255) { throw new Error('Invalid Redis host.'); }
    if(config.username.length > 128) { throw new Error('Redis username too long.'); }
    if(config.password.length > 512) { throw new Error('Redis password too long.'); }
    if(!Number.isInteger(database) || database < 0 || database > 15) { throw new Error('The Redis database must be between 0 and 15.'); }
    return config;
}

function redisClientOptions(input?: Input<RedisConfig> | null): RedisOptions {
    var config = normalizeRedis(input), options: RedisOptions = {
        socket: {
            host: config.host,
            port: config.port,
            connectTimeout: 5000,
            reconnectStrategy: function(retries: number) {
                return Math.min(250 + (retries * 250), 5000);
            }
        },
        database: config.database
    };
    if(config.tls) {
        options.socket.tls = true;
        options.socket.servername = config.host;
    }
    if(config.username) { options.username = config.username; }
    if(config.password) { options.password = config.password; }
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

async function testRedis(input?: Input<RedisConfig> | null) {
    var client = redis.createClient(redisClientOptions(input)), version: string | null = null;
    client.on('error', function() {});
    try {
        await client.connect();
        await client.ping();
        try {
            var info = await client.info('server'), match = String(info).match(/redis_version:([^\r\n]+)/);
            if(match) { version = match[1]!.trim(); }
        } catch(ignore) {}
        return {ok: true, version: version};
    } finally {
        if(client.isOpen) {
            await client.quit();
        }
    }
}

function createServices(config?: {postgres?: Input<PostgresConfig>; redis?: Input<RedisConfig>}) {
    config = config || {};
    var pool = new pg.Pool(postgresPoolOptions(config.postgres)),
        // ein in der Umgebung gesetztes Passwort gilt auch fuer schon installierte Server
        redisClient = redis.createClient(redisClientOptions(process.env.REDIS_PASSWORD ?
            Object.assign({}, config.redis, {password: process.env.REDIS_PASSWORD}) : config.redis)),
        redisConnected = false;

    redisClient.on('error', function(error: Error) {
        console.error('[Mobstacle] Redis:', error.message);
    });
    pool.on('error', function(error: Error) {
        console.error('[Mobstacle] PostgreSQL:', error.message);
    });

    return {
        postgres: pool,
        redis: redisClient,
        connect: async function() {
            await pool.query('SELECT 1');
            if(!redisClient.isOpen) {
                await redisClient.connect();
            }
            await redisClient.ping();
            redisConnected = true;
            return this;
        },
        health: async function() {
            var result = {postgres: false, redis: false};
            try { await pool.query('SELECT 1'); result.postgres = true; } catch(ignorePg) {}
            try { if(redisClient.isOpen) { await redisClient.ping(); result.redis = true; } } catch(ignoreRedis) {}
            return result;
        },
        close: async function() {
            if(redisClient.isOpen) {
                try { await redisClient.quit(); } catch(ignoreQuit) { redisClient.destroy(); }
            }
            redisConnected = false;
            await pool.end();
        },
        isRedisConnected: function() { return redisConnected && redisClient.isOpen; }
    };
}

const api = {normalizePostgres, normalizeRedis, postgresPoolOptions, redisClientOptions, testPostgres, testRedis, createServices};
module.exports = api;
export type Api = typeof api;
