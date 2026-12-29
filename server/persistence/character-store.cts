'use strict';
import type {Pool} from '../types/db.cts';
type Patch = {weaponKind?: number; armorKind?: number; checkpointId?: number | null};
type Options = {postgres?: Pool; debounceMs?: number; retryMs?: number};

class CharacterStore {
    postgres: Pool;
    debounceMs: number;
    retryMs: number;
    pending: Map<number, Patch>;
    inFlight: Map<number, Promise<boolean>>;
    timers: Map<number, NodeJS.Timeout>;

    constructor(options?: Options) {
        options = options || {};
        this.postgres = options.postgres!;
        this.debounceMs = Number(options.debounceMs || 300);
        this.retryMs = Number(options.retryMs || 1000);
        this.pending = new Map();
        this.inFlight = new Map();
        this.timers = new Map();
        if(!this.postgres) {
            throw new Error('CharacterStore requires the PostgreSQL pool.');
        }
    }

    async load(characterId: number | string) {
        var result = await this.postgres.query(
            'SELECT id, weapon_kind, armor_kind, checkpoint_id FROM characters WHERE id=$1 LIMIT 1',
            [Number(characterId)]
        );
        if(!result.rowCount) { return null; }
        return {
            id: Number(result.rows[0]!.id),
            weaponKind: result.rows[0]!.weapon_kind === null ? null : Number(result.rows[0]!.weapon_kind),
            armorKind: result.rows[0]!.armor_kind === null ? null : Number(result.rows[0]!.armor_kind),
            checkpointId: result.rows[0]!.checkpoint_id === null ? null : Number(result.rows[0]!.checkpoint_id)
        };
    }

    armFlush(id: number, delay: number) {
        var self = this;
        if(this.timers.has(id)) {
            clearTimeout(this.timers.get(id));
        }
        this.timers.set(id, setTimeout(function() {
            self.timers.delete(id);
            self.flush(id).catch(function(error: Error) {
                console.error('[Mobstacle] Could not save character ' + id + ':', error.message);
            });
        }, delay));
    }

    schedule(characterId: number | string, patch?: Patch | null) {
        var id = Number(characterId), current: Patch;
        if(!Number.isInteger(id) || id <= 0 || !patch) { return; }

        current = this.pending.get(id) || {};
        if(patch.weaponKind !== undefined) { current.weaponKind = Number(patch.weaponKind); }
        if(patch.armorKind !== undefined) { current.armorKind = Number(patch.armorKind); }
        if(patch.checkpointId !== undefined) {
            current.checkpointId = patch.checkpointId === null ? null : Number(patch.checkpointId);
        }
        this.pending.set(id, current);
        this.armFlush(id, this.debounceMs);
    }

    restorePending(id: number, patch: Patch) {
        var newer = this.pending.get(id) || {};
        if(newer.weaponKind === undefined && patch.weaponKind !== undefined) { newer.weaponKind = patch.weaponKind; }
        if(newer.armorKind === undefined && patch.armorKind !== undefined) { newer.armorKind = patch.armorKind; }
        if(newer.checkpointId === undefined && patch.checkpointId !== undefined) { newer.checkpointId = patch.checkpointId; }
        this.pending.set(id, newer);
        this.armFlush(id, this.retryMs);
    }

    async flushSnapshot(characterId: number | string): Promise<boolean> {
        var id = Number(characterId), patch = this.pending.get(id), columns: string[] = [], values: (number | null)[] = [], index = 1;
        if(!patch) { return false; }

        if(this.timers.has(id)) {
            clearTimeout(this.timers.get(id));
            this.timers.delete(id);
        }
        this.pending.delete(id);

        if(patch.weaponKind !== undefined && Number.isInteger(patch.weaponKind)) {
            columns.push('weapon_kind=$' + index++);
            values.push(patch.weaponKind);
        }
        if(patch.armorKind !== undefined && Number.isInteger(patch.armorKind)) {
            columns.push('armor_kind=$' + index++);
            values.push(patch.armorKind);
        }
        if(patch.checkpointId !== undefined && (patch.checkpointId === null || Number.isInteger(patch.checkpointId))) {
            columns.push('checkpoint_id=$' + index++);
            values.push(patch.checkpointId);
        }
        if(!columns.length) { return false; }

        values.push(id);
        try {
            await this.postgres.query(
                'UPDATE characters SET ' + columns.join(', ') + ', updated_at=NOW() WHERE id=$' + index,
                values
            );
            return true;
        } catch(error) {
            this.restorePending(id, patch);
            throw error;
        }
    }

    flush(characterId: number | string): Promise<boolean> {
        var id = Number(characterId), self = this,
            previous = this.inFlight.get(id) || Promise.resolve(),
            operation = previous.catch(function() {}).then(function() {
                return self.flushSnapshot(id);
            });
        this.inFlight.set(id, operation);
        return operation.finally(function() {
            if(self.inFlight.get(id) === operation) { self.inFlight.delete(id); }
        });
    }

    async flushAll() {
        var self = this,
            ids = Array.from(new Set([...this.pending.keys(), ...this.inFlight.keys()])),
            results = await Promise.allSettled(ids.map(function(id: number) { return self.flush(id); })),
            errors = results.filter(function(result) { return result.status === 'rejected'; });
        if(errors.length) {
            throw new AggregateError((errors).map(function(result) { return result.reason; }), 'Could not save characters.');
        }
        return results.map(function(result) { return (result as PromiseFulfilledResult<boolean>).value; });
    }

    async getProgress(characterId: number | string, namespace: string, key: string): Promise<unknown> {
        var result = await this.postgres.query(
            'SELECT value FROM character_progress WHERE character_id=$1 AND namespace=$2 AND key=$3 LIMIT 1',
            [Number(characterId), String(namespace), String(key)]
        );
        return result.rowCount ? result.rows[0]!.value : null;
    }

    async setProgress(characterId: number | string, namespace: string, key: string, value: unknown) {
        await this.postgres.query(
            'INSERT INTO character_progress(character_id, namespace, key, value) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(character_id, namespace, key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()',
            [Number(characterId), String(namespace), String(key), JSON.stringify(value)]
        );
    }
}

const api = {CharacterStore};
module.exports = api;
export type Api = typeof api;
