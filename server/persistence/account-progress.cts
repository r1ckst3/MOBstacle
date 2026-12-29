'use strict';
import type {Pool} from '../types/db.cts';
type Counter = 'ratCount' | 'skeletonCount' | 'totalKills' | 'totalDmg' | 'totalRevives';
type Achievements = {[key in Counter]: number} & {unlocked: number[]};
type Raw = {[key in Counter | 'unlocked']?: unknown};

var ACHIEVEMENT_IDS = Object.freeze(Array.from({length: 33}, function(_, index) { return index + 1; }));

var DEFAULT_ACHIEVEMENTS = Object.freeze({
    unlocked: [],
    ratCount: 0,
    skeletonCount: 0,
    totalKills: 0,
    totalDmg: 0,
    totalRevives: 0
});

var LIMITS = Object.freeze({
    ratCount: 50,
    skeletonCount: 50,
    totalKills: 200,
    totalDmg: 5000,
    totalRevives: 15
});

function copyDefaults(): Achievements {
    return {
        unlocked: [],
        ratCount: 0,
        skeletonCount: 0,
        totalKills: 0,
        totalDmg: 0,
        totalRevives: 0
    };
}

function isValidAchievementId(value: unknown): value is number {
    return Number.isInteger(value) && ACHIEVEMENT_IDS.indexOf(value as number) >= 0;
}

function parseAchievementId(value: unknown): number | null {
    var text = String(value == null ? '' : value).trim(), id: number;
    if(!/^\d+$/.test(text)) { return null; }
    id = Number(text);
    return isValidAchievementId(id) ? id : null;
}

function clampInteger(value: unknown, maximum: number): number {
    var number = Number(value);
    if(!Number.isFinite(number)) { return 0; }
    number = Math.floor(number);
    if(number < 0) { return 0; }
    return Math.min(number, maximum);
}

function normalizeUnlocked(value: unknown): number[] {
    var seen: {[id: number]: boolean} = {};
    if(!Array.isArray(value)) { return []; }
    return value.map(function(id) { return Number(id); }).filter(function(id) {
        if(!isValidAchievementId(id) || seen[id]) { return false; }
        seen[id] = true;
        return true;
    }).sort(function(a, b) { return a - b; });
}

function normalizeAchievements(input?: unknown): Achievements {
    const value = (input || {}) as Raw;
    return {
        unlocked: normalizeUnlocked(value.unlocked),
        ratCount: clampInteger(value.ratCount, LIMITS.ratCount),
        skeletonCount: clampInteger(value.skeletonCount, LIMITS.skeletonCount),
        totalKills: clampInteger(value.totalKills, LIMITS.totalKills),
        totalDmg: clampInteger(value.totalDmg, LIMITS.totalDmg),
        totalRevives: clampInteger(value.totalRevives, LIMITS.totalRevives)
    };
}

function mergeAchievements(before: unknown, after: unknown): Achievements {
    const current = normalizeAchievements(before),
        incoming = normalizeAchievements(after);
    return {
        unlocked: normalizeUnlocked(current.unlocked.concat(incoming.unlocked)),
        ratCount: Math.max(current.ratCount, incoming.ratCount),
        skeletonCount: Math.max(current.skeletonCount, incoming.skeletonCount),
        totalKills: Math.max(current.totalKills, incoming.totalKills),
        totalDmg: Math.max(current.totalDmg, incoming.totalDmg),
        totalRevives: Math.max(current.totalRevives, incoming.totalRevives)
    };
}

class AccountProgress {
    postgres: Pool;

    constructor(options?: {postgres?: Pool}) {
        options = options || {};
        this.postgres = options.postgres!;
        if(!this.postgres) {
            throw new Error('AccountProgress requires PostgreSQL.');
        }
    }

    async getAchievements(characterId: number | string): Promise<Achievements | null> {
        var result = await this.postgres.query(
            "SELECT value FROM character_progress WHERE character_id=$1 AND namespace='legacy' AND key='achievements' LIMIT 1",
            [Number(characterId)]
        );
        if(!result.rowCount) { return null; }
        return normalizeAchievements(result.rows[0]!.value);
    }

    async ensureAchievements(characterId: number | string): Promise<Achievements> {
        var current = await this.getAchievements(characterId);
        if(current) { return current; }
        current = copyDefaults();
        await this.postgres.query(
            "INSERT INTO character_progress(character_id, namespace, key, value) VALUES($1,'legacy','achievements',$2::jsonb) ON CONFLICT(character_id, namespace, key) DO NOTHING",
            [Number(characterId), JSON.stringify(current)]
        );
        return current;
    }

    async mergeAchievements(characterId: number | string, incoming: unknown): Promise<Achievements> {
        var id = Number(characterId),
            client = await this.postgres.connect(),
            current,
            merged: Achievements;
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [id]);
            var result = await client.query(
                "SELECT value FROM character_progress WHERE character_id=$1 AND namespace='legacy' AND key='achievements' FOR UPDATE",
                [id]
            );
            current = result.rowCount ? result.rows[0]!.value : DEFAULT_ACHIEVEMENTS;
            merged = mergeAchievements(current, incoming);
            await client.query(
                "INSERT INTO character_progress(character_id, namespace, key, value) VALUES($1,'legacy','achievements',$2::jsonb) ON CONFLICT(character_id, namespace, key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()",
                [id, JSON.stringify(merged)]
            );
            await client.query('COMMIT');
            return merged;
        } catch(error) {
            try { await client.query('ROLLBACK'); } catch(ignore) {}
            throw error;
        } finally {
            client.release();
        }
    }
}

const api = {AccountProgress, ACHIEVEMENT_IDS, DEFAULT_ACHIEVEMENTS, isValidAchievementId, parseAchievementId, normalizeAchievements, mergeAchievements};
module.exports = api;
export type Api = typeof api;
