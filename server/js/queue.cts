'use strict';
// Warteschlange vor dem Beitritt. Wer wartet, ist verbunden, bekommt "queue:Platz:Anzahl" und hat noch keinen
// Spieler; "go" folgt erst, wenn ein Platz frei ist.
import type {ConnectionClass} from '../types/net.cts';

export interface QueueWorld {playerCount: number}
interface Admitted<W> {connection: ConnectionClass; world: W; player: {hasEnteredGame: boolean}}

function create<W extends QueueWorld>(options: {
    capacity: number;
    worlds: () => W[];
    admit: (connection: ConnectionClass, world: W) => {hasEnteredGame: boolean};
}) {
    const waiting: {connection: ConnectionClass; told: string}[] = [];
    let admitted: Admitted<W>[] = [];

    // Wer "go" hat, aber noch nicht im Spiel ist, haelt seinen Platz schon belegt.
    function taken(world: W): number {
        return world.playerCount + admitted.filter(entry => entry.world === world).length;
    }

    function pump(): void {
        admitted = admitted.filter(entry => !entry.connection.closed && !entry.player.hasEnteredGame);
        for(let i = waiting.length - 1; i >= 0; i--) {
            if(waiting[i]!.connection.closed) { waiting.splice(i, 1); }
        }
        while(waiting.length) {
            // die leerste Welt mit freiem Platz
            const world = options.worlds().filter(one => taken(one) < options.capacity)
                .sort((a, b) => taken(a) - taken(b))[0];
            if(!world) { break; }
            const next = waiting.shift()!, connection = next.connection;
            if(next.told) {
                connection.helloTimer = setTimeout(() => connection.close('No handshake'), 15000);
            }
            admitted.push({connection, world, player: options.admit(connection, world)});
        }
        waiting.forEach((entry, index) => {
            const text = 'queue:' + (index + 1) + ':' + waiting.length;
            if(entry.told === text) { return; }
            // Die Anmeldefrist laeuft erst ab dem Beitritt.
            if(!entry.told) { clearTimeout(entry.connection.helloTimer); }
            entry.told = text;
            entry.connection.sendUTF8(text);
        });
    }

    return {
        join(connection: ConnectionClass): void {
            waiting.push({connection, told: ''});
            pump();
        },
        pump,
        status() {
            const worlds = options.worlds();
            return {
                players: worlds.reduce((sum, world) => sum + world.playerCount, 0),
                max: worlds.length * options.capacity,
                waiting: waiting.filter(entry => !entry.connection.closed).length
            };
        }
    };
}

const api = {create};
module.exports = api;
export type Api = typeof api;
