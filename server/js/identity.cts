'use strict';
// Wer ist der Spieler? Signiertes Geraete-Cookie, und jeder Name gehoert dem ersten Geraet, das ihn nutzt.
const StateFile = require('./state-file.cts') as import('./state-file.cts').Api;
const fs = require('node:fs') as typeof import('node:fs'),
    path = require('node:path') as typeof import('node:path'),
    crypto = require('node:crypto') as typeof import('node:crypto'),
    os = require('node:os') as typeof import('node:os'),
    NetGuard = require('./net-guard.cts') as import('./net-guard.cts').Api,
    Passwords = require('./password-hash.cts') as import('./password-hash.cts').Api;

// Ausruestung eines Gastes, wie sie in gear.json steht.
type Gear = { armor?: number | null; weapon?: number | null };

const dir = path.dirname(process.env.BQ_DAILY_FILE || path.join(os.tmpdir(), 'bq-state.json'));
const file = function(name: string): string { return path.join(dir, name); };

// Der Inhalt der Dateien wird nicht geprueft; der Typ beschreibt, was dieses Modul selbst hineinschreibt.
function readJson<T>(name: string): T | null {
    return StateFile.load<T | null>(file(name), null);
}
function writeJson(name: string, value: unknown): void {
    StateFile.writeAtomic(file(name), JSON.stringify(value));
}

let secret: Buffer | undefined;
function key(): Buffer {
    if(secret) { return secret; }
    try { secret = fs.readFileSync(file('secret.key')); } catch(e) {}
    if(!secret || secret.length < 32) {
        if(fs.existsSync(file('secret.key'))) { StateFile.keepDefect(file('secret.key'), 'length'); }
        secret = crypto.randomBytes(32);
        StateFile.writeAtomic(file('secret.key'), secret);
    }
    return secret;
}
const mac = function(text: string): Buffer { return crypto.createHmac('sha256', key()).update(text).digest(); };
const same = function(a: Buffer, b: Buffer): boolean { return a.length === b.length && crypto.timingSafeEqual(a, b); };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sign = function(id: string): string { return id + '_' + mac('device:' + id).toString('hex').slice(0, 32); };

// Geraete-ID aus dem Cookie-Kopf, nur wenn die Signatur stimmt.
function deviceId(cookieHeader?: string | null): string | null {
    const match = /(?:^|;\s*)bqid=([\w-]{36,80})(?:;|$)/.exec(cookieHeader || ''), parts = match && match[1]!.split('_');
    if(!match || !parts || parts.length !== 2 || !ID.test(parts[0]!)) { return null; }
    return same(Buffer.from(sign(parts[0]!)), Buffer.from(match[1]!)) ? parts[0]! : null;
}

// Set-Cookie, falls noch kein gueltiges vorhanden ist. Alte unsignierte IDs behalten ihren Fortschritt.
function cookie(cookieHeader?: string | null, secure?: boolean): string | null {
    if(deviceId(cookieHeader)) { return null; }
    const old = /(?:^|;\s*)bqid=([0-9a-f-]{36})(?:;|$)/.exec(cookieHeader || ''),
        daily = old && readJson<{players?: object}>(path.basename(process.env.BQ_DAILY_FILE || 'bq-state.json')),
        id = old && ID.test(old[1]!) && daily && daily.players && Object.prototype.hasOwnProperty.call(daily.players, old[1]!) ? old[1]! : crypto.randomUUID();
    return 'bqid=' + sign(id) + '; Max-Age=34560000; Path=/; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : '');
}

const RESERVED = ['__proto__', 'prototype', 'constructor'];
// Namen: keine Steuer- und Sonderzeichen, hoechstens 15 Zeichen, nie ein Objekt-Schluesselwort.
function cleanName(raw: unknown): string {
    const name = String(raw).normalize('NFC').replace(/[^\p{L}\p{N} _.\-!]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 15),
        lower = name.toLowerCase();
    if(!name) { return 'Gast'; }
    return lower in Object.prototype || RESERVED.indexOf(lower) >= 0 ? ('x' + name).slice(0, 15) : name;
}

let names: Map<string, string[]> | null = null;
const owners = function() { return names || (names = new Map(Object.entries(readJson<Record<string, string[]>>('names.json') || {}))); };
const saveNames = function() { writeJson('names.json', Object.fromEntries(owners())); };

// PIN je Name, nur als gesalzener scrypt-Hash in pins.json (neben names.json, ueberlebt den Weltwechsel).
let pins: Map<string, string> | null = null;
const pinned = function() { return pins || (pins = new Map(Object.entries(readJson<Record<string, string>>('pins.json') || {}))); };

const validPin = function(pin: unknown): pin is string { return typeof pin === 'string' && /^[^\s\p{C}]{4,12}$/u.test(pin) && pin.length <= 12; };
const hasPin = function(name: string): boolean { return pinned().has(name.toLowerCase()); };

// PIN setzen oder aendern: nur ein Geraet, dem der Name schon gehoert.
async function setPin(name: string, id: string | null | undefined, pin: unknown): Promise<boolean> {
    const lower = name.toLowerCase();
    if(!id || !validPin(pin) || !(owners().get(lower) || []).includes(id)) { return false; }
    savePin(lower, await hashPin(pin));
    return true;
}
const hashPin = function(pin: string): Promise<string> { return Passwords.hash(pin.normalize('NFC'), 32); };
function savePin(lower: string, hash: string): void {
    pinned().set(lower, hash);
    writeJson('pins.json', Object.fromEntries(pinned()));
}

// Zaehler mit Ablaufzeit in limits.json, damit Sperren einen Neustart ueberstehen.
// PIN-Fehlversuche je Name und je Anschluss: nach fuenf ist 15 Minuten Pause, je Name hoechstens 20 am Tag.
// Neue Namen je Anschluss und Tag: grosszuegig, weil hinter Docker Desktop alle Geraete eine IP haben.
// Gebundene Geraete sind davon nie betroffen.
const TRIES = 5, LOCK_MS = 15 * 60000, DAY_TRIES = 20, DAY_MS = 24 * 60 * 60000,
    NEW_NAMES = Number(process.env.BQ_NEW_NAMES_PER_DAY) || 50;
type Counter = { count: number; until: number };
let limits: Map<string, Counter> | null = null;
const counters = function() { return limits || (limits = new Map(Object.entries(readJson<Record<string, Counter>>('limits.json') || {}))); };
const saveLimits = function() { writeJson('limits.json', Object.fromEntries(counters())); };
function counter(key: string, now: number, windowMs: number): Counter {
    const all = counters();
    let entry = all.get(key);
    if(!entry || entry.until <= now) {
        if(all.size >= 5000) {
            all.forEach(function(old, k) { if(old.until <= now) { all.delete(k); } });
            for(const k of all.keys()) { if(all.size < 4500) { break; } all.delete(k); }
        }
        entry = {count: 0, until: now + windowMs};
        all.delete(key);
        all.set(key, entry);
    }
    return entry;
}

function bind(lower: string, id: string): 'ok' {
    owners().set(lower, (owners().get(lower) || []).concat(id).slice(-8));
    saveNames();
    return 'ok';
}

type Claim = 'ok' | 'taken' | 'pin_required' | 'pin_wrong' | 'pin_locked' | 'pin_locked_day' | 'name_limit';

async function verify(lower: string, id: string, pin: string, ip: string, now: number): Promise<Claim> {
    const day = counter('day|' + lower, now, DAY_MS);
    if(day.count >= DAY_TRIES) { return 'pin_locked_day'; }
    const byName = counter('name|' + lower, now, LOCK_MS), byIp = counter('ip|' + ip, now, LOCK_MS);
    if(byName.count >= TRIES || byIp.count >= TRIES) { return 'pin_locked'; }
    // Vor dem Rechnen mitzaehlen, sonst kaemen gleichzeitige Versuche an der Sperre vorbei.
    for(const entry of [byName, byIp]) { entry.count++; entry.until = now + LOCK_MS; }
    day.count++;
    saveLimits();
    const stored = pinned().get(lower)!;
    if(!await Passwords.verify(pin.normalize('NFC'), stored)) { return 'pin_wrong'; }
    // alten Hash erneuern; ein Fehler dabei sperrt niemanden aus
    if(Passwords.needsRehash(stored)) {
        try {
            const next = await hashPin(pin);
            if(pinned().get(lower) === stored) { savePin(lower, next); }
        } catch(e) {}
    }
    counters().delete('name|' + lower);
    byIp.count--; // nur den eigenen Versuch zuruecknehmen, fruehere Fehlschlaege der IP bleiben
    day.count--;
    saveLimits();
    return owners().get(lower)!.includes(id) ? 'ok' : bind(lower, id);
}

// 'ok': dieses Geraet darf den Namen benutzen (und ist danach dafuer eingetragen).
// Ohne PIN-Pruefung kommt das Ergebnis sofort, sonst als Promise.
function claim(name: string, id: string | null | undefined, pin?: unknown, ip?: string, now?: number): Claim | Promise<Claim> {
    const lower = name.toLowerCase(), devices = owners().get(lower) || [];
    if(!id) { return 'taken'; }
    if(devices.includes(id)) { return 'ok'; }
    if(!devices.length) {
        const fresh = counter('new|' + NetGuard.netKey(ip), now || Date.now(), DAY_MS);
        if(fresh.count >= NEW_NAMES) { return 'name_limit'; }
        fresh.count++;
        saveLimits();
        return bind(lower, id);
    }
    if(!hasPin(lower)) { return 'taken'; }
    if(typeof pin !== 'string' || !pin) { return 'pin_required'; }
    if(!validPin(pin)) { return 'pin_wrong'; }
    return verify(lower, id, pin, NetGuard.netKey(ip), now || Date.now());
}

// Namen, die es vor dem Umbau schon gab: nur sie duerfen einmalig die Ausruestung aus dem Browser uebernehmen.
let legacy: Set<string> | null = null;
function isLegacy(lower: string): boolean {
    if(!legacy) {
        const known = new Set(readJson<string[]>('legacy-names.json') || []);
        legacy = known;
        ['jewels.json', 'spells.json', 'village.json'].forEach(function(name) {
            Object.keys(readJson<object>(name) || {}).forEach(function(n) { known.add(n); });
        });
        const voyage = readJson<{holder?: string}>('voyage.json');
        if(voyage && voyage.holder) { known.add(voyage.holder); }
        writeJson('legacy-names.json', Array.from(known));
    }
    return legacy.has(lower);
}

// Kontoregistrierung: den Namen eines Gastes (samt Fortschritt) darf nur dessen eigenes Geraet uebernehmen.
function isGuestName(name: string, id: string | null | undefined): boolean {
    const lower = cleanName(name).toLowerCase(), devices = owners().get(lower) || [];
    if(id && devices.includes(id)) { return false; }
    return devices.length > 0 || isLegacy(lower);
}

let gear: Map<string, Gear> | null = null;
const gears = function() { return gear || (gear = new Map(Object.entries(readJson<Record<string, Gear>>('gear.json') || {}))); };

// Ausruestung eines Gastes: was der Server gespeichert hat; der Browser wird nicht gefragt.
function loadGear(name: string, offered?: Gear | null): Gear {
    const lower = name.toLowerCase();
    if(gears().has(lower)) { return gears().get(lower)!; }
    const start: Gear = isLegacy(lower) && offered ? offered : {};
    if(start.armor || start.weapon) { saveGear(name, start); }
    return start;
}

function saveGear(name: unknown, change: Gear): void {
    const lower = String(name).toLowerCase();
    gears().set(lower, Object.assign({}, gears().get(lower), change));
    writeJson('gear.json', Object.fromEntries(gears()));
}

// Stummschaltung von Gaesten je Geraet und je Name in mutes.json. Steht nicht in der Fortschrittsliste
// von voyage, gilt also auch nach Neuladen, Neustart und Weltwechsel bis zum Ablauf.
type Mute = {until: number; reason: string};
let muted: Map<string, Mute> | null = null;
const mutes = function() { return muted || (muted = new Map(Object.entries(readJson<Record<string, Mute>>('mutes.json') || {}))); };
const muteKeys = function(name: string, id: string | null | undefined): string[] {
    return ['name:' + name.toLowerCase()].concat(id ? ['device:' + id] : []);
};

function setMute(name: string, id: string | null | undefined, until: number, reason: string): void {
    const now = Date.now();
    mutes().forEach(function(mute, key) { if(mute.until <= now) { mutes().delete(key); } });
    for(const key of muteKeys(name, id)) { mutes().set(key, {until: until, reason: reason}); }
    writeJson('mutes.json', Object.fromEntries(mutes()));
}

// Die laenger laufende der beiden Sperren, oder null.
function getMute(name: string, id: string | null | undefined): Mute | null {
    let found: Mute | null = null;
    for(const key of muteKeys(name, id)) {
        const mute = mutes().get(key);
        if(mute && mute.until > Date.now() && (!found || mute.until > found.until)) { found = mute; }
    }
    return found;
}

// Geraete, die nur an diesen Namen haengen.
function onlyDevicesOf(gone: Set<string>): Set<string> {
    const lost = new Set<string>(), kept = new Set<string>();
    owners().forEach(function(devices, name) { devices.forEach(function(id) { (gone.has(name) ? lost : kept).add(id); }); });
    kept.forEach(function(id) { lost.delete(id); });
    return lost;
}
(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    isLegacy('');
    for(const name of gone) { owners().delete(name); pinned().delete(name); gears().delete(name); legacy!.delete(name); }
    saveNames();
    writeJson('pins.json', Object.fromEntries(pinned()));
    writeJson('gear.json', Object.fromEntries(gears()));
    writeJson('legacy-names.json', Array.from(legacy!));
}, function() { isLegacy(''); return [...owners().keys(), ...gears().keys(), ...legacy!]; });

const api = {onlyDevicesOf, cookie, deviceId, cleanName, claim, isGuestName, validPin, hasPin, setPin, loadGear, saveGear, setMute, getMute};
module.exports = api;
export type Api = typeof api;
