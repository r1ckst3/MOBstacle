'use strict';
// scrypt fuer Passwoerter und PINs. Die Parameter stehen in jedem Hash, alte Hashes ohne Angabe gelten weiter.
const crypto = require('node:crypto') as typeof import('node:crypto');

// OWASP-Stufe mit 32 MiB (gleichwertig zu N=2^17, p=1): der Spielserver hat nur 512 MB.
const CURRENT = {N: 32768, r: 8, p: 3};
// Node-Vorgaben, mit denen frueher ohne Angabe gespeichert wurde.
const LEGACY = {N: 16384, r: 8, p: 1};
const MAXMEM = 64 * 1024 * 1024;
// Hoechstens zwei Rechnungen gleichzeitig (64 MiB, und der Threadpool bleibt fuer Dateien frei).
const PARALLEL = 2, QUEUE = 64;

type Params = typeof CURRENT;
type Parsed = {params: Params; salt: Buffer; hash: Buffer};

// Neu: scrypt$N$r$p$salz$hash. Alt: scrypt$salz$hash (Passwoerter), salz:hash (PINs).
function parse(stored: unknown): Parsed | null {
    const text = String(stored || ''), parts = text.split('$');
    let params = LEGACY, salt: string | undefined, hash: string | undefined;
    if(parts.length === 6 && parts[0] === 'scrypt') {
        params = {N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3])};
        [salt, hash] = [parts[4], parts[5]];
    } else if(parts.length === 3 && parts[0] === 'scrypt') {
        [salt, hash] = [parts[1], parts[2]];
    } else {
        [salt, hash] = text.split(':');
    }
    const {N, r, p} = params;
    if(!(N >= 2 && N <= 131072 && (N & (N - 1)) === 0 && r >= 1 && r <= 8 && p >= 1 && p <= 16)) { return null; }
    const parsed = {params: params, salt: Buffer.from(salt || '', 'hex'), hash: Buffer.from(hash || '', 'hex')};
    return parsed.salt.length && parsed.hash.length ? parsed : null;
}

const format = function(salt: Buffer, hash: Buffer): string {
    return ['scrypt', CURRENT.N, CURRENT.r, CURRENT.p, salt.toString('hex'), hash.toString('hex')].join('$');
};
const options = function(params: Params) { return Object.assign({maxmem: MAXMEM}, params); };

let running = 0;
const waiting: (() => void)[] = [];
async function derive(secret: string, salt: Buffer, length: number, params: Params): Promise<Buffer> {
    if(running >= PARALLEL) {
        if(waiting.length >= QUEUE) {
            throw Object.assign(new Error('Zu viele Anmeldungen gleichzeitig. Bitte gleich noch einmal versuchen.'), {statusCode: 503, code: 'BUSY'});
        }
        await new Promise<void>(function(go) { waiting.push(go); });
    } else { running++; }
    try {
        return await new Promise<Buffer>(function(resolve, reject) {
            crypto.scrypt(secret, salt, length, options(params), function(error, hash) { if(error) { reject(error); } else { resolve(hash); } });
        });
    } finally {
        const next = waiting.shift();
        if(next) { next(); } else { running--; }
    }
}

async function hash(secret: string, length: number): Promise<string> {
    const salt = crypto.randomBytes(16);
    return format(salt, await derive(secret, salt, length, CURRENT));
}

// Nur fuer die Einrichtung, blockiert.
function hashSync(secret: string, length: number): string {
    const salt = crypto.randomBytes(16);
    return format(salt, crypto.scryptSync(secret, salt, length, options(CURRENT)));
}

async function verify(secret: string, stored: unknown): Promise<boolean> {
    const known = parse(stored);
    if(!known) { return false; }
    return crypto.timingSafeEqual(known.hash, await derive(secret, known.salt, known.hash.length, known.params));
}

function verifySync(secret: string, stored: unknown): boolean {
    const known = parse(stored);
    if(!known) { return false; }
    return crypto.timingSafeEqual(known.hash, crypto.scryptSync(secret, known.salt, known.hash.length, options(known.params)));
}

// Schwaecher als heute gespeichert: beim naechsten erfolgreichen Anmelden neu hashen.
function needsRehash(stored: unknown): boolean {
    const known = parse(stored);
    return Boolean(known && (known.params.N < CURRENT.N || known.params.r < CURRENT.r || known.params.p < CURRENT.p));
}

const api = {hash, hashSync, verify, verifySync, needsRehash};
module.exports = api;
export type Api = typeof api;
