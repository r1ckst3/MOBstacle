'use strict';
// Herkunft, IP und Mengenbegrenzung fuer HTTP und WebSocket.
const net = require('node:net') as typeof import('node:net');

type Request = import('node:http').IncomingMessage;
type Bucket = (cost?: number, at?: number) => boolean;

const trustProxy = process.env.TRUST_PROXY === '1';
const allowedHosts = String(process.env.BQ_ALLOWED_HOSTS || '').toLowerCase().split(',').map(function(s) { return s.trim(); }).filter(Boolean);

// X-Forwarded-For nur hinter dem eigenen Proxy glauben, und dann den letzten (vom Proxy gesetzten) Eintrag.
function clientIp(request: Request): string {
    const forwarded = trustProxy && String(request.headers['x-forwarded-for'] || '').split(',').pop()!.trim();
    return forwarded || (request.socket && request.socket.remoteAddress) || 'unknown';
}

// Herkunft fuers Log: volle Adresse; hinter dem Proxy zusaetzlich die direkte Gegenstelle, weil ein
// direkt verbundener Client X-Forwarded-For selbst setzen kann.
function source(request?: Request): string {
    if(!request) { return 'unknown'; }
    const plain = (ip: string) => ip.replace(/^::ffff:/i, '').replace(/[^0-9a-f.:]/gi, '?').slice(0, 45);
    const ip = plain(clientIp(request)), peer = plain((request.socket && request.socket.remoteAddress) || 'unknown');
    return ip === peer ? ip : ip + ' via ' + peer;
}

// Schluessel fuer Grenzen je Anschluss: IPv6 zaehlt je /64 (so viel bekommt ein Haushalt), IPv4 einzeln.
function netKey(ip: unknown): string {
    const text = String(ip || 'unknown').split('%')[0]!.toLowerCase(), mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(text);
    if(mapped) { return mapped[1]!; }
    if(!net.isIPv6(text)) { return text; }
    const [head, tail] = text.split('::'), first = head ? head.split(':') : [], last = tail ? tail.split(':') : [],
        groups = tail === undefined ? first : first.concat(Array(Math.max(0, 8 - first.length - last.length)).fill('0'), last);
    return groups.slice(0, 4).map(function(g) { return parseInt(g, 16).toString(16); }).join(':') + '::/64';
}

// Eigene Namen: localhost, private Adressen oder ausdruecklich erlaubte (gegen DNS-Rebinding).
function ownHost(host?: string | null): boolean {
    const name = String(host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    if(allowedHosts.indexOf(name) >= 0 || name === 'localhost') { return true; }
    if(net.isIPv4(name)) { return /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(name); }
    return net.isIPv6(name) && /^(::1$|f[cd]|fe80)/.test(name);
}

// Die Seite, die verbindet, muss von diesem Server stammen.
function originAllowed(request: Request): boolean {
    const origin = request.headers.origin, host = request.headers.host;
    let parsed: URL;
    if(!origin || !host || !ownHost(host)) { return false; }
    try { parsed = new URL(origin); } catch(e) { return false; }
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host.toLowerCase() === host.toLowerCase();
}

// Eimer mit Nachfuellung: rate je Sekunde, hoechstens burst auf einmal.
function bucket(rate: number, burst: number, now?: number): Bucket {
    let tokens = burst, last = now || Date.now();
    return function(cost, at) {
        const time = at || Date.now();
        tokens = Math.min(burst, tokens + Math.max(0, time - last) * rate / 1000);
        last = time;
        if(tokens < (cost || 1)) { return false; }
        tokens -= cost || 1;
        return true;
    };
}

const keyed = new Map<string, Bucket>();
// Begrenzung je Schluessel (z.B. IP). Die Reihenfolge der Map ist die der letzten Nutzung:
// wird es zu voll, fallen nur die am laengsten ungenutzten weg.
function limit(name: string, id: string, rate: number, burst: number, now?: number): boolean {
    const key = name + '|' + netKey(id);
    let take = keyed.get(key);
    if(take) {
        keyed.delete(key);
    } else {
        if(keyed.size >= 5000) {
            let drop = 500;
            for(const old of keyed.keys()) { keyed.delete(old); if(--drop <= 0) { break; } }
        }
        take = bucket(rate, burst, now);
    }
    keyed.set(key, take);
    return take(1, now);
}

const api = {clientIp, source, netKey, ownHost, originAllowed, bucket, limit};
module.exports = api;
export type Api = typeof api;
