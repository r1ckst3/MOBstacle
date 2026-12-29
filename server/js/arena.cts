'use strict';
// Wetten in der Kellerarena. Der Server entscheidet alles: eine Wette je Spieler und Kampf, das Gold wird beim
// Wetten abgebucht und in arena.json gemerkt; nach einem Neustart oder Absturz gibt es offene Einsaetze zurueck.
// Gekaempft wird nur, solange jemand zusieht oder Einsaetze offen sind.
import type {World, Player} from '../types/game.cts';
import type {ArenaView, ArenaPairing, ArenaSide, ArenaFighter} from '../../shared/js/protocol';
import type {Fight} from './arena-fight.cts';

const fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    Gold = require('./gold.cts') as import('./gold.cts').Api,
    netGuard = require('./net-guard.cts') as import('./net-guard.cts').Api,
    Fights = require('./arena-fight.cts') as import('./arena-fight.cts').Api;

const MIN_STAKE = 10, MAX_STAKE = 100, BET_MS = 30000, RESULT_MS = 8000;
// So weit vom Wettstand darf man noch wetten
const REACH = 3;

type Bet = {name: string; side: ArenaSide; stake: number};
type Match = {id: number; team: ArenaFighter[]; chance: number; bets: Bet[]};
type State = {phase: 'idle' | 'bet' | 'fight' | 'result'; deadline: number; open: Match | null; running: Match | null;
    fight: Fight | null; started: number; seen: Set<number | string>; next: number};

const worlds = new WeakMap<World, State>();
const file = () => path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'arena.json');

function save(state: State | null) {
    const bets = state ? [state.open, state.running].flatMap(match => match ? match.bets : []) : [];
    try {
        fs.writeFileSync(file() + '.tmp', JSON.stringify(bets), {mode: 0o600});
        fs.renameSync(file() + '.tmp', file());
    } catch(e) { console.error('arena save', (e as Error).message); }
}

// Einsaetze eines frueheren Laufs zurueckgeben. Erst leeren, dann gutschreiben: nie zweimal.
function refund() {
    let bets: Bet[] = [];
    try { bets = JSON.parse(fs.readFileSync(file(), 'utf8')) as Bet[]; } catch(e) { return 0; }
    if(!Array.isArray(bets) || !bets.length) { return 0; }
    save(null);
    for(const bet of bets) { Gold.add({name: bet.name}, bet.stake); }
    return bets.length;
}

function stateOf(world: World): State {
    let state = worlds.get(world);
    if(!state) {
        refund();
        state = {phase: 'idle', deadline: 0, open: null, running: null, fight: null, started: 0, seen: new Set(), next: 1};
        worlds.set(world, state);
    }
    return state;
}

// Gewinn samt Einsatz je Gold. chance: Siegchance der gewetteten Seite; share: Anteil aller Einsaetze auf ihr.
// Erwartungswert chance + (1 - chance) * k <= 1: keine Goldquelle, egal wie gewettet wird.
function multiplier(chance: number, share: number) {
    const k = 0.85 - 0.3 * share;
    return 1 + (1 / chance - 1) * k;
}

function quote(match: Match, side: ArenaSide, extra = 0) {
    const sum = (list: Bet[]) => list.reduce((total, bet) => total + bet.stake, 0);
    const all = sum(match.bets) + extra, own = sum(match.bets.filter(bet => bet.side === side)) + extra;
    return multiplier(side ? 1 - match.chance : match.chance, all ? own / all : 1);
}

const inRoom = (world: World, player: Player) => {
    const room = world.map && world.map.arena && world.map.arena.room;
    return !!room && player.x >= room.x && player.x < room.x + room.w && player.y >= room.y && player.y < room.y + room.h;
};
const present = (world: World) => Object.values(world.players).filter((p): p is Player => !!p && !p.connectionClosed && inRoom(world, p));
const key = (name: string) => String(name).toLowerCase();
const send = (player: Player, data: ArenaView) => player.send([Types.Messages.ARENA, data]);

function pairingView(match: Match, name: string): ArenaPairing {
    const mine = match.bets.find(bet => key(bet.name) === key(name));
    return {id: match.id, team: match.team, odds: [quote(match, 0, mine ? 0 : MIN_STAKE), quote(match, 1, mine ? 0 : MIN_STAKE)],
        stakes: [0, 1].map(side => match.bets.filter(bet => bet.side === side).reduce((t, bet) => t + bet.stake, 0)) as [number, number],
        mine: mine ? {side: mine.side, stake: mine.stake} : null};
}

function view(state: State, player: Player, now: number): ArenaView {
    return {kind: 'state', phase: state.phase, left: state.deadline ? Math.max(0, state.deadline - now) : 0, gold: Gold.balance(player.name),
        open: state.open && pairingView(state.open, player.name), running: state.running && pairingView(state.running, player.name)};
}

function show(world: World, state: State, player: Player, now: number) {
    send(player, view(state, player, now));
}
function showAll(world: World, state: State, now: number) {
    for(const player of present(world)) { show(world, state, player, now); }
}
function play(state: State, player: Player, now: number) {
    if(state.fight && state.running) { send(player, {kind: 'fight', id: state.running.id, elapsed: now - state.started, frames: state.fight.frames}); }
}

function match(state: State): Match {
    const {team, chance} = Fights.pairing();
    state.next += 1;
    return {id: state.next, team, chance, bets: []};
}

function start(world: World, state: State, now: number) {
    state.running = state.open!;
    state.open = match(state);
    state.fight = Fights.simulate(state.running.team);
    state.started = now;
    state.phase = 'fight';
    state.deadline = now + state.fight.frames.length * Fights.TICK_MS;
    for(const player of present(world)) { show(world, state, player, now); play(state, player, now); }
}

function finish(world: World, state: State, now: number) {
    const done = state.running!, winner = state.fight!.winner, shares = [0, 1].map(side => quote(done, side as ArenaSide));
    const bets = done.bets;
    done.bets = [];
    save(state);
    const online = Object.values(world.players).filter((p): p is Player => !!p && !p.connectionClosed);
    for(const bet of bets) {
        // unentschieden: Einsatz zurueck
        const back = winner === null ? bet.stake : bet.side === winner ? Math.floor(bet.stake * shares[bet.side]!) : 0;
        const player = online.find(p => key(p.name) === key(bet.name));
        if(back) { Gold.add(player || {name: bet.name}, back); }
        if(player) { send(player, {kind: 'result', winner, stake: bet.stake, back}); }
    }
    for(const player of present(world)) {
        if(!bets.some(bet => key(bet.name) === key(player.name))) { send(player, {kind: 'result', winner, stake: 0, back: 0}); }
    }
    state.phase = 'result';
    state.deadline = now + RESULT_MS;
}

function tick(world: World, now: number) {
    if(!world.map || !world.map.arena) { return; }
    const state = stateOf(world), here = present(world);
    if(here.length && !state.open) { state.open = match(state); }
    if(state.phase === 'idle' && here.length) {
        state.phase = 'bet';
        state.deadline = now + BET_MS;
    }
    if(state.phase !== 'idle' && now >= state.deadline) {
        if(state.phase === 'fight') {
            finish(world, state, now);
            showAll(world, state, now);
        } else {
            if(state.phase === 'result') {
                state.running = null;
                state.fight = null;
            }
            if(!here.length && !(state.open && state.open.bets.length)) {
                state.phase = 'idle';
                state.deadline = 0;
            } else if(state.phase === 'result') {
                state.phase = 'bet';
                state.deadline = now + BET_MS;
                showAll(world, state, now);
            } else {
                start(world, state, now);
            }
        }
    }
    // Wer dazukommt, sieht den Stand; wer geht, verliert die Anzeige
    const ids = new Set<number | string>(here.map(p => p.id));
    for(const player of here) {
        if(!state.seen.has(player.id)) { show(world, state, player, now); play(state, player, now); }
    }
    for(const id of state.seen) {
        const gone = !ids.has(id) && world.players[id as number];
        if(gone) { send(gone, {kind: 'leave'}); }
    }
    state.seen = ids;
}

function handle(world: World, player: Player, action: string, value: string, now = Date.now()) {
    if(!player.arenaAllowed) { player.arenaAllowed = netGuard.bucket(6, 20); }
    if(!player.arenaAllowed(1) || player.isDead || !inRoom(world, player)) { return; }
    const state = stateOf(world), spot = world.map.arena!.bookie;
    if(!state.open || Math.max(Math.abs(player.x - spot.x), Math.abs(player.y - spot.y)) > REACH) { return; }
    if(action === 'bet') {
        // "id:seite:einsatz", damit eine Wette nie auf der falschen Paarung landet
        const parts = /^(\d{1,9}):([01]):(\d{2,3})$/.exec(value);
        if(!parts || Number(parts[1]) !== state.open.id) { show(world, state, player, now); return; }
        const side = Number(parts[2]) as ArenaSide, stake = Number(parts[3]);
        if(stake < MIN_STAKE || stake > MAX_STAKE || state.open.bets.some(bet => key(bet.name) === key(player.name)) ||
           !Gold.spend(player, stake)) { show(world, state, player, now); return; }
        state.open.bets.push({name: player.name, side, stake});
        save(state);
        showAll(world, state, now);
    } else if(action === 'look') {
        show(world, state, player, now);
    }
}

const api = {handle, tick, stateOf, refund, multiplier, quote, MIN_STAKE, MAX_STAKE, BET_MS, RESULT_MS, file};
module.exports = api;
export type Api = typeof api;
