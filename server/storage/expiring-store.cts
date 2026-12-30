'use strict';
// Kurzlebige Werte mit Ablaufzeit (Sitzungen, Anmeldegrenzen, Stummschaltungen) in PostgreSQL.
// Tabelle `expiring_values`, Migration 004. Abgelaufene Zeilen zaehlen nie; purge() raeumt sie weg.
import type {Client, ExpiringStore} from '../types/db.cts';

// Ein Befehl: neu anlegen, weiterzaehlen oder nach Ablauf von vorn beginnen. Das Fenster wird nicht verlaengert.
const HIT = 'INSERT INTO expiring_values AS v (key, value, expires_at) VALUES($1, \'1\', NOW() + make_interval(secs => $2)) ' +
    'ON CONFLICT(key) DO UPDATE SET ' +
    'value = CASE WHEN v.expires_at > NOW() THEN (v.value::bigint + 1)::text ELSE EXCLUDED.value END, ' +
    'expires_at = CASE WHEN v.expires_at > NOW() THEN v.expires_at ELSE EXCLUDED.expires_at END ' +
    'RETURNING value, CEIL(EXTRACT(EPOCH FROM expires_at - NOW())) AS ttl';

function createExpiringStore(postgres: Client): ExpiringStore {
    return {
        get: async function(key) {
            var row = (await postgres.query(
                'SELECT value, CEIL(EXTRACT(EPOCH FROM expires_at - NOW())) AS ttl FROM expiring_values WHERE key = $1 AND expires_at > NOW()',
                [key]
            )).rows[0];
            return row ? {value: String(row.value), ttl: Number(row.ttl)} : null;
        },
        set: async function(key, value, ttlSeconds) {
            await postgres.query(
                'INSERT INTO expiring_values(key, value, expires_at) VALUES($1, $2, NOW() + make_interval(secs => $3)) ' +
                'ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at',
                [key, value, ttlSeconds]
            );
        },
        touch: async function(key, ttlSeconds) {
            await postgres.query(
                'UPDATE expiring_values SET expires_at = NOW() + make_interval(secs => $2) WHERE key = $1 AND expires_at > NOW()',
                [key, ttlSeconds]
            );
        },
        del: async function(keys) {
            var result = await postgres.query('DELETE FROM expiring_values WHERE key = ANY($1::text[])', [([] as string[]).concat(keys)]);
            return result.rowCount || 0;
        },
        hit: async function(key, windowSeconds) {
            var row = (await postgres.query(HIT, [key, windowSeconds])).rows[0]!;
            return {count: Number(row.value), ttl: Number(row.ttl)};
        },
        entries: async function(prefix) {
            var result = await postgres.query('SELECT key, value FROM expiring_values WHERE starts_with(key, $1) AND expires_at > NOW()', [prefix]);
            return result.rows.map(function(row) { return {key: String(row.key), value: String(row.value)}; });
        },
        deletePrefix: async function(prefix) {
            await postgres.query('DELETE FROM expiring_values WHERE starts_with(key, $1)', [prefix]);
        },
        purge: async function() {
            return (await postgres.query('DELETE FROM expiring_values WHERE expires_at <= NOW()')).rowCount || 0;
        }
    };
}

const api = {createExpiringStore};
module.exports = api;
export type Api = typeof api;
