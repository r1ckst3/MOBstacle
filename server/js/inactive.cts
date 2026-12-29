'use strict';
import type {World} from '../types/game.cts';
import type {Pool} from '../types/db.cts';
// Wer 30 Tage nicht da war, wird geloescht: Gaeste (Dateien) und Spielerkonten (Datenbank).
// Zuletzt-gesehen je Name in seen.json. Wer noch keinen Eintrag hat, bekommt die volle Frist ab jetzt.
const fs = require('node:fs') as typeof import('node:fs'),
    path = require('node:path') as typeof import('node:path');

// Jeder Speicher mit Daten je Name meldet hier an, wie er sie vergisst.
type Forget = (names: Set<string>, devices: Set<string>) => void;

const DAY_MS = 24 * 60 * 60000,
    DAYS = process.env.BQ_INACTIVE_DAYS === undefined ? 30 : Number(process.env.BQ_INACTIVE_DAYS) || 0;
const file = () => path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('node:os') as typeof import('node:os')).tmpdir(), 'bq-state.json')), 'seen.json');

const stores: Forget[] = [], sources: (() => Iterable<string>)[] = [];
let seen: Map<string, number> | null = null, database: Pool | null = null,
    touchedAt = 0, purgeAt = 0, running = false;

function register(forget: Forget, names?: () => Iterable<string>): void {
    stores.push(forget);
    if(names) { sources.push(names); }
}

function all(): Map<string, number> {
    if(seen) { return seen; }
    try { seen = new Map(Object.entries(JSON.parse(fs.readFileSync(file(), 'utf8')) as {[name: string]: number})); } catch(e) { seen = new Map(); }
    return seen;
}
function save(): void {
    try {
        fs.writeFileSync(file() + '.tmp', JSON.stringify(Object.fromEntries(all())), {mode: 0o600});
        fs.renameSync(file() + '.tmp', file());
    } catch(e) { console.error('seen save', (e as Error).message); }
}

function touch(name: string, now = Date.now()): void { all().set(String(name).toLowerCase(), now); }

// Alte Spielerkonten loeschen (Held und Fortschritt haengen per CASCADE daran). Gesperrte bleiben,
// sonst waere die Sperre nach 30 Tagen weg. Liefert die geloeschten und die verbleibenden Heldennamen.
async function accounts(postgres: Pool, limit: number) {
    const rows = (await postgres.query(
        'SELECT u.id, u.role, u.status, COALESCE(u.last_login_at, u.created_at) AS active_at, c.name FROM users u LEFT JOIN characters c ON c.user_id=u.id'
    )).rows as {id: number; role: string; status: string; active_at: Date | string; name: string | null}[];
    const gone = new Set<string>(), kept = new Set<string>();
    for(const row of rows) {
        const name = row.name ? row.name.toLowerCase() : '';
        const last = Math.max(new Date(row.active_at).getTime(), all().get(name) || 0);
        if(row.role === 'player' && row.status === 'active' && last < limit) {
            await postgres.query("DELETE FROM users WHERE id=$1 AND role='player' AND status='active'", [row.id]);
            if(name) { gone.add(name); }
        } else if(name) { kept.add(name); }
    }
    return {gone, kept};
}

// Liefert die vergessenen Namen.
async function purge(now = Date.now()): Promise<string[]> {
    if(DAYS <= 0 || running) { return []; }
    running = true;
    try {
        const last = all(), limit = now - DAYS * DAY_MS;
        for(const names of sources) {
            for(const name of names()) { if(!last.has(name)) { last.set(name, now); } }
        }
        // Ohne Antwort der Datenbank wird nichts geloescht: sonst verloeren Konten ihr Gold.
        const account = database ? await accounts(database, limit) : {gone: new Set<string>(), kept: new Set<string>()};
        const gone = new Set(account.gone);
        for(const [name, at] of last) { if(at < limit && !account.kept.has(name)) { gone.add(name); } }
        if(gone.size) {
            const devices = (require('./identity.cts') as import('./identity.cts').Api).onlyDevicesOf(gone);
            for(const forget of stores) { forget(gone, devices); }
            for(const name of gone) { last.delete(name); }
            console.log('[Mobstacle] ' + gone.size + ' inaktive Spieler geloescht (' + account.gone.size + ' Konten).');
        }
        save();
        return Array.from(gone);
    } finally { running = false; }
}

// Vom Welttakt: Anwesende jede Minute vermerken, einmal am Tag aufraeumen (erstmals nach einer Minute).
function tick(world: World, now: number): void {
    if(now - (world.seenTickAt || 0) < 60000) { return; }
    world.seenTickAt = now;
    for(const player of Object.values(world.players)) { if(player.name) { touch(player.name, now); } }
    if(now - touchedAt >= 60000) { touchedAt = now; save(); }
    if(!purgeAt) { purgeAt = now + 60000; }
    if(now >= purgeAt) {
        purgeAt = now + DAY_MS;
        purge(now).catch(function(error: Error) { console.error('inactive purge', error.message); });
    }
}

const api = {register, touch, purge, tick, useDatabase: function(postgres: Pool | null) { database = postgres; }};
module.exports = api;
export type Api = typeof api;
