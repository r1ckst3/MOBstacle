'use strict';
// Memory am Tisch einer Wohnstube, zu zweit: 30 Karten (6 x 5), 15 Paare.
// Die Lage der Karten kennt nur der Server; der Browser erfaehrt nur, was aufgedeckt wird.
import type {World, Player, Point} from '../types/game.cts';
import type {MemoryView} from '../../shared/js/protocol';

var Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    netGuard = require('./net-guard.cts') as import('./net-guard.cts').Api,
    crypto = require('crypto') as typeof import('crypto'),
    Seated = require('./seated.cts') as import('./seated.cts').Api;

const PAIRS = 15, CARDS = PAIRS * 2, HIDDEN = -1;
const MASTERMIND = 32, MASTERMIND_PAIRS = 10;
const TURN_MS = 30000, SHOW_MS = 1200, CHAT_LENGTH = 120;
// So viele Zuege eines Spielers in Folge ohne eine einzige Karte: er ist nicht mehr da.
const IDLE_TURNS = 3;

type Seat = {player: Player; chair: Point; from: Point; score: number; idle: number; chat: (cost: number) => boolean};
// deck: Motiv 0..14 je Feld; owner: Sitz, der das Paar fand (HIDDEN = noch verdeckt); hideAt: 0 oder Zeit zum Zudecken
type Game = {deck: number[]; owner: number[]; open: number[]; turn: number; deadline: number; hideAt: number};
type Table = {key: string; board: Point; chairs: Point[]; room: {x: number; y: number; w: number; h: number}; seats: Seat[]; game: Game | null};

const worlds = new WeakMap<World, Table[]>();

// Der Tisch steht als Moebel 'memoryboard' in einer Stube; die Stuehle derselben Reihe sind die Plaetze.
function tables(world: World): Table[] {
    let list = worlds.get(world);
    if(list) { return list; }
    // Karte noch nicht geladen: nichts merken
    if(!world.map || !world.map.homes) { return []; }
    list = [];
    for(const home of world.map.homes) {
        for(const [item, x, y] of home.items) {
            if(item !== 'memoryboard') { continue; }
            const chairs = home.items.filter(other => other[0].startsWith('chair_') && other[2] === y)
                .sort((a, b) => a[1] - b[1]).map(chair => ({x: chair[1], y: chair[2]}));
            if(chairs.length >= 2) { list.push({key: x + ',' + y, board: {x, y}, chairs: chairs.slice(0, 2), room: home.room, seats: [], game: null}); }
        }
    }
    worlds.set(world, list);
    return list;
}

const tableOf = (world: World, player: Player) => tables(world).find(table => table.seats.some(seat => seat.player === player));
const present = (world: World, player: Player) => world.players[player.id] === player && !player.connectionClosed;
const view = (player: Player, data: MemoryView) => player.send([Types.Messages.MEMORY, data]);

function move(world: World, player: Player, spot: Point) {
    player.clearTarget();
    player.setPosition(spot.x, spot.y);
    // auch der Spieler selbst bekommt die neue Stelle
    world.pushToAdjacentGroups(player.group, new Messages.Teleport(player));
    if(world.handleEntityGroupMembership) { world.handleEntityGroupMembership(player); }
}

// Platz frei machen; wer noch da und am Leben ist, steht wieder dort, wo er sich gesetzt hat.
function release(world: World, seat: Seat) {
    seat.player.memory = false;
    if(present(world, seat.player) && !seat.player.isDead) {
        seat.player.lastStepAt = Date.now();
        move(world, seat.player, seat.from);
    }
}

// --- Partie ---
function shuffle(): number[] {
    const faces = Array.from({length: CARDS}, (_, i) => i >> 1);
    for(let i = faces.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(i + 1);
        [faces[i], faces[j]] = [faces[j]!, faces[i]!];
    }
    return faces;
}

// Was ein Spieler sehen darf: nur gefundene und gerade offene Karten.
const cards = (game: Game) => game.deck.map((face, i) => game.owner[i] !== HIDDEN || game.open.includes(i) ? face : HIDDEN);
// je Feld: 0 niemand, 1 eigenes Paar, 2 Paar des Gegners
const owners = (game: Game, me: number) => game.owner.map(owner => owner === HIDDEN ? 0 : owner === me ? 1 : 2);

function gameView(table: Table, seat: Seat, now: number): MemoryView {
    const game = table.game!, me = table.seats.indexOf(seat), other = table.seats[1 - me]!;
    return {
        kind: 'game', cards: cards(game), owner: owners(game, me), open: game.open.slice(), mine: game.turn === me ? 1 : 0,
        opponent: other.player.name, scores: [seat.score, other.score], ms: Math.max(0, game.deadline - now), wait: game.hideAt ? 1 : 0
    };
}

const update = (table: Table, now: number) => table.seats.forEach(seat => view(seat.player, gameView(table, seat, now)));

function start(table: Table, now: number) {
    const owner = Array.from({length: CARDS}, () => HIDDEN);
    table.seats.forEach(seat => { seat.score = 0; seat.idle = 0; });
    table.game = {deck: shuffle(), owner, open: [], turn: crypto.randomInt(2), deadline: now + TURN_MS, hideAt: 0};
    update(table, now);
}

// Bei 15 Paaren gibt es immer einen Sieger.
function finish(world: World, table: Table, winner: Seat, reason: string) {
    const game = table.game!, seats = table.seats, last = cards(game);
    table.game = null;
    table.seats = [];
    // Erfolg nur fuer einen klaren Sieg am zu Ende gespielten Tisch
    if(reason === 'pairs' && winner.score >= MASTERMIND_PAIRS) {
        (require('./progress.cts') as import('./progress.cts').Api).unlock(winner.player, MASTERMIND);
    }
    seats.forEach((seat, me) => {
        release(world, seat);
        if(present(world, seat.player)) {
            view(seat.player, {kind: 'over', result: winner === seat ? 'win' : 'loss', reason,
                cards: last, owner: owners(game, me), scores: [seat.score, seats[1 - me]!.score]});
        }
    });
}

// Verbindung weg, gestorben oder aufgegeben: wer geht, verliert; der Wartende steht einfach auf.
function leave(world: World, table: Table, seat: Seat, reason: string) {
    if(table.game) {
        finish(world, table, table.seats.find(other => other !== seat)!, reason);
    } else {
        table.seats = table.seats.filter(other => other !== seat);
        release(world, seat);
        if(present(world, seat.player)) { view(seat.player, {kind: 'up'}); }
    }
}

function pass(table: Table, now: number) {
    const game = table.game!;
    game.open = [];
    game.hideAt = 0;
    game.turn = 1 - game.turn;
    game.deadline = now + TURN_MS;
    update(table, now);
}

// Abgelaufenes erledigen: falsches Paar zudecken oder Bedenkzeit vorbei.
function clock(world: World, table: Table, now: number) {
    const game = table.game!;
    if(game.hideAt) {
        if(now >= game.hideAt) { pass(table, now); }
    } else if(now >= game.deadline) {
        const seat = table.seats[game.turn]!;
        seat.idle = game.open.length ? 0 : seat.idle + 1;
        if(seat.idle >= IDLE_TURNS) { leave(world, table, seat, 'idle'); } else { pass(table, now); }
    }
}

function flip(world: World, table: Table, seat: Seat, text: string, now: number) {
    clock(world, table, now);
    const game = table.game;
    if(!game || game.hideAt || table.seats[game.turn] !== seat || !/^([12]?[0-9])$/.test(text)) { return; }
    const i = Number(text);
    if(game.owner[i] !== HIDDEN || game.open.includes(i)) { return; }
    game.open.push(i);
    seat.idle = 0;
    if(game.open.length === 2) {
        const [a, b] = game.open as [number, number];
        if(game.deck[a] === game.deck[b]) {
            // Paar: ein Punkt, derselbe Spieler ist weiter dran
            game.owner[a] = game.owner[b] = game.turn;
            game.open = [];
            game.deadline = now + TURN_MS;
            seat.score += 1;
            if(table.seats[0]!.score + table.seats[1]!.score === PAIRS) {
                const [first, second] = table.seats as [Seat, Seat];
                finish(world, table, first.score > second.score ? first : second, 'pairs');
                return;
            }
        } else {
            game.hideAt = now + SHOW_MS;
        }
    }
    update(table, now);
}

// --- Platz nehmen ---
function inReach(table: Table, player: Point) {
    const room = table.room;
    return player.x >= room.x && player.x < room.x + room.w && player.y >= room.y && player.y <= room.y + room.h &&
        Math.abs(player.x - table.board.x) <= 2 && Math.abs(player.y - table.board.y) <= 2;
}

function info(world: World, table: Table, player: Player) {
    view(player, {kind: 'table', board: table.key, state: table.game ? 'busy' : table.seats.length ? 'waiting' : 'free',
        name: table.seats.length && !table.game ? table.seats[0]!.player.name : ''});
}

function sit(world: World, table: Table, player: Player, now: number) {
    if(table.game || table.seats.length >= 2 || player.frog || Seated.seated(player) ||
       table.seats.some(seat => String(seat.player.name).toLowerCase() === String(player.name).toLowerCase())) {
        info(world, table, player);
        return;
    }
    const chair = table.chairs.find(spot => !table.seats.some(seat => seat.chair === spot))!;
    const seat: Seat = {player, chair, from: {x: player.x, y: player.y}, score: 0, idle: 0, chat: netGuard.bucket(1, 5)};
    table.seats.push(seat);
    player.memory = true;
    move(world, player, chair);
    if(table.seats.length === 2) { start(table, now); } else { view(player, {kind: 'wait'}); }
}

function chat(table: Table, seat: Seat, text: string) {
    const player = seat.player, line = Utils.sanitize(text).trim().slice(0, CHAT_LENGTH);
    // Vertippte PIN-Befehle nie weiterreichen
    if(!line || /^\s*[\/\\]\s*pin/i.test(line) || !seat.chat(1)) { return; }
    if(player.isMuted?.()) { view(player, {kind: 'chat', name: '', text: 'Du bist stummgeschaltet.'}); return; }
    table.seats.forEach(other => view(other.player, {kind: 'chat', name: player.name, text: line}));
}

function handle(world: World, player: Player, action: string, value: string, now = Date.now()) {
    if(!player.memoryAllowed) { player.memoryAllowed = netGuard.bucket(6, 20); }
    if(!player.memoryAllowed(1)) { return; }
    const table = tableOf(world, player);
    if(action === 'look' || action === 'sit') {
        const wanted = tables(world).find(other => other.key === value);
        if(table || !wanted || !inReach(wanted, player)) { return; }
        if(action === 'look') { info(world, wanted, player); } else { sit(world, wanted, player, now); }
        return;
    }
    if(!table) { return; }
    const seat = table.seats.find(other => other.player === player)!;
    if(action === 'stand' && !table.game) { leave(world, table, seat, 'stand'); }
    else if(action === 'resign' && table.game) { leave(world, table, seat, 'resign'); }
    else if(action === 'flip' && table.game) { flip(world, table, seat, value, now); }
    else if(action === 'chat') { chat(table, seat, value); }
}

function tick(world: World, now: number) {
    for(const table of tables(world)) {
        const gone = table.seats.find(seat => !present(world, seat.player) || seat.player.isDead || seat.player.frog);
        if(gone) { leave(world, table, gone, 'gone'); }
        else if(table.game) { clock(world, table, now); }
    }
}

const api = {handle, tick, tables, TURN_MS, SHOW_MS, PAIRS, IDLE_TURNS};
module.exports = api;
export type Api = typeof api;
