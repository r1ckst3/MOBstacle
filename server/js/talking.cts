'use strict';

// Wer angesprochen wird, bleibt stehen, solange seine Sprechblase beim Spieler zu sehen ist.
const Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

type Speaker = {kind: number; talks?: Record<string, number>};

const MAX_MS = 30000;

// Wie die Anzeigedauer in client/js/bubble.ts.
const bubbleTime = (text: string) => Math.max(5000, text.length * 70);

// ms: Dauer der Blase, die der Browser selbst zeigt (0: Gespraech beendet). Ohne Angabe kommt der Text vom Server.
function start(npc: Speaker, playerId: number | string, ms: number | undefined, now = Date.now()) {
    // Schafe muessen sich beim Fuettern weiter treiben lassen.
    if(npc.kind === Types.Entities.SHEEP) { return; }
    (npc.talks || (npc.talks = {}))[playerId] = now + Math.max(0, Math.min(MAX_MS, ms === undefined ? 5000 : ms));
}

// Der Server ersetzt die Blase durch seinen eigenen Text: dessen Dauer gilt.
function said(npc: Speaker | undefined, playerId: number | string, text: string, now = Date.now()) {
    if(npc?.talks && npc.talks[playerId]! > now) { npc.talks[playerId] = now + Math.min(MAX_MS, bubbleTime(text)); }
}

function held(npc: {talks?: Record<string, number>}, now = Date.now()) {
    for(const id in npc.talks) {
        if(npc.talks[id]! > now) { return true; }
        delete npc.talks[id];
    }
    return false;
}

const api = {start: start, said: said, held: held, bubbleTime: bubbleTime};
module.exports = api;
export type Api = typeof api;
