'use strict';
// Spielstaende als Dateien: immer ueber eine Zwischendatei ersetzen (0600), Fehler melden, und eine
// vorhandene, aber kaputte Datei als .defekt aufheben, bevor irgendetwas sie ueberschreibt.
const fs = require('node:fs') as typeof import('node:fs');

/** Ersetzt die Datei in einem Schritt. Wirft bei Fehlern. */
function writeAtomic(file: string, data: string | Buffer): void {
    const temporary = file + '.tmp';
    fs.writeFileSync(temporary, data, {mode: 0o600});
    fs.chmodSync(temporary, 0o600);
    fs.renameSync(temporary, file);
}

/** Wie writeAtomic mit JSON, meldet Fehler aber nur: das Spiel laeuft weiter. */
function save(file: string, value: unknown): boolean {
    try {
        writeAtomic(file, JSON.stringify(value));
        return true;
    } catch(error) {
        console.error('[Mobstacle] Could not save ' + file + ':', (error as Error).message);
        return false;
    }
}

/** Hebt eine unbrauchbare Datei neben dem Original auf. Frueher aufgehobene Staende bleiben erhalten. */
function keepDefect(file: string, reason: string): void {
    let target = file + '.defekt';
    try {
        if(fs.existsSync(target)) {
            if(fs.readFileSync(target).equals(fs.readFileSync(file))) { return; }
            target = file + '.' + Date.now() + '.defekt';
        }
    } catch(ignore) { target = file + '.' + Date.now() + '.defekt'; }
    try {
        try { fs.copyFileSync(file, target); }
        // nicht lesbar: dann wegschieben, sonst wuerde das naechste Speichern sie ersetzen
        catch(unreadable) { fs.renameSync(file, target); }
        console.error('[Mobstacle] Damaged file ' + file + ' (' + reason + '), kept as ' + target);
    } catch(error) {
        console.error('[Mobstacle] Damaged file ' + file + ' (' + reason + '), could not keep a copy:', (error as Error).message);
    }
}

/**
 * JSON lesen. Fehlt die Datei, gibt es still `fallback`. Ist sie unlesbar, kein JSON oder von anderer Art
 * als `fallback` (Liste/Objekt), wird sie aufgehoben und es gibt ebenfalls `fallback`.
 */
function load<T>(file: string, fallback: T): T {
    try {
        const value = JSON.parse(fs.readFileSync(file, 'utf8'));
        if(value === null || typeof value !== 'object' || (fallback !== null && Array.isArray(value) !== Array.isArray(fallback))) {
            throw new Error('unexpected content');
        }
        return value as T;
    } catch(error) {
        if((error as NodeJS.ErrnoException).code !== 'ENOENT') { keepDefect(file, (error as Error).message); }
        return fallback;
    }
}

const api = {writeAtomic, save, load, keepDefect};
module.exports = api;
export type Api = typeof api;
