'use strict';
// Schach an den Tischen der Wohnhaeuser: Platz nehmen, Partie, Uhren, Chat, Erfolge.
// Der Server entscheidet ueber Zuege, Zeit und Ausgang; der Browser zeigt nur an.
import type {World, Player, Point} from '../types/game.cts';
import type {ChessView} from '../../shared/js/protocol';
import type {Color, Position, Move} from './chess-rules.cts';

var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    Progress = require('./progress.cts') as import('./progress.cts').Api,
    Rules = require('./chess-rules.cts') as import('./chess-rules.cts').Api,
    netGuard = require('./net-guard.cts') as import('./net-guard.cts').Api,
    Seated = require('./seated.cts') as import('./seated.cts').Api;

const CLOCK_MS = 5 * 60000, CHAT_LENGTH = 120;
const FIRST_GAME = 30, MASTER = 31, MASTER_WINS = 3;
// Erst wenn beide zweimal gezogen haben, zaehlt Aufgeben, Zeit oder Verbindungsabbruch.
const COUNTING_PLIES = 4;

type Seat = {player: Player; chair: Point; from: Point; color: Color; chat: (cost: number) => boolean};
type Game = {position: Position; seen: Map<string, number>; clock: {[color in Color]: number}; since: number; plies: number; last: number[]};
type Table = {key: string; board: Point; chairs: Point[]; room: {x: number; y: number; w: number; h: number}; seats: Seat[]; game: Game | null};

const worlds = new WeakMap<World, Table[]>();

// Die Bretter stehen als Moebel 'chessboard' in den Stuben; die Stuehle derselben Reihe sind die Plaetze.
function tables(world: World): Table[] {
    let list = worlds.get(world);
    if(list) { return list; }
    // Karte noch nicht geladen: nichts merken
    if(!world.map || !world.map.homes) { return []; }
    list = [];
    for(const home of world.map.homes) {
        for(const [item, x, y] of home.items) {
            if(item !== 'chessboard') { continue; }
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
const view = (player: Player, data: ChessView) => player.send([Types.Messages.CHESS, data]);

function move(world: World, player: Player, spot: Point) {
    player.clearTarget();
    player.setPosition(spot.x, spot.y);
    // auch der Spieler selbst bekommt die neue Stelle
    world.pushToAdjacentGroups(player.group, new Messages.Teleport(player));
    if(world.handleEntityGroupMembership) { world.handleEntityGroupMembership(player); }
}

// Platz frei machen; wer noch da und am Leben ist, steht wieder dort, wo er sich gesetzt hat.
function release(world: World, seat: Seat) {
    seat.player.chess = false;
    if(present(world, seat.player) && !seat.player.isDead) {
        seat.player.lastStepAt = Date.now();
        move(world, seat.player, seat.from);
    }
}

// --- Siege je Name ---
const winsFile = () => path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'chess.json');
function addWin(name: string): number {
    let wins: Map<string, number>;
    try { wins = new Map(Object.entries(JSON.parse(fs.readFileSync(winsFile(), 'utf8')) as {[name: string]: number})); } catch(e) { wins = new Map(); }
    const key = String(name).toLowerCase(), total = (Number(wins.get(key)) || 0) + 1;
    wins.set(key, total);
    try {
        fs.writeFileSync(winsFile() + '.tmp', JSON.stringify(Object.fromEntries(wins)), {mode: 0o600});
        fs.renameSync(winsFile() + '.tmp', winsFile());
    } catch(e) { console.error('chess save', (e as Error).message); }
    return total;
}

function achieve(world: World, player: Player, won: boolean) {
    const owner = present(world, player) ? player : {name: player.name, characterId: player.characterId, connection: player.connection};
    Progress.unlock(owner, FIRST_GAME);
    if(won && addWin(player.name) >= MASTER_WINS) { Progress.unlock(owner, MASTER); }
}

// --- Partie ---
const remaining = (game: Game, color: Color, now: number) => Math.max(0, game.clock[color] - (game.position.turn === color ? now - game.since : 0));

function gameView(table: Table, seat: Seat, now: number): ChessView {
    const game = table.game!, position = game.position;
    return {
        kind: 'game', board: position.board.join(''), color: seat.color, turn: position.turn,
        opponent: table.seats.find(other => other !== seat)!.player.name,
        moves: position.turn === seat.color ? Rules.legalMoves(position).map(Rules.notation) : [],
        clock: [remaining(game, 'w', now), remaining(game, 'b', now)],
        last: game.last, check: Rules.inCheck(position) ? position.board.indexOf(position.turn === 'w' ? 'K' : 'k') : -1
    };
}

const update = (table: Table, now: number) => table.seats.forEach(seat => view(seat.player, gameView(table, seat, now)));

function start(table: Table, now: number) {
    const white = Utils.random(2);
    table.seats.forEach((seat, i) => { seat.color = i === white ? 'w' : 'b'; });
    const position = Rules.fromFen(Rules.START);
    table.game = {position, seen: new Map([[Rules.key(position), 1]]), clock: {w: CLOCK_MS, b: CLOCK_MS}, since: now, plies: 0, last: []};
    update(table, now);
}

// `winner` null = Remis. `byBoard`: Ende nach den Brettregeln, zaehlt immer.
function finish(world: World, table: Table, winner: Color | null, reason: string, byBoard: boolean, now: number) {
    const game = table.game!, seats = table.seats;
    const counted = byBoard || game.plies >= COUNTING_PLIES;
    const clock: [number, number] = [remaining(game, 'w', now), remaining(game, 'b', now)];
    table.game = null;
    table.seats = [];
    for(const seat of seats) {
        release(world, seat);
        if(present(world, seat.player)) {
            view(seat.player, {kind: 'over', result: winner === null ? 'draw' : winner === seat.color ? 'win' : 'loss', reason,
                board: game.position.board.join(''), color: seat.color, clock, last: game.last, counted: counted ? 1 : 0});
        }
        if(counted) { achieve(world, seat.player, winner === seat.color); }
    }
}

// Verbindung weg, gestorben oder aufgegeben: wer geht, verliert; der Wartende steht einfach auf.
function leave(world: World, table: Table, seat: Seat, reason: string, now: number) {
    if(table.game) {
        finish(world, table, Rules.other(seat.color), reason, false, now);
    } else {
        table.seats = table.seats.filter(other => other !== seat);
        release(world, seat);
        if(present(world, seat.player)) { view(seat.player, {kind: 'up'}); }
    }
}

function flag(world: World, table: Table, now: number) {
    const game = table.game!, loser = game.position.turn, winner = Rules.other(loser);
    if(remaining(game, loser, now) > 0) { return false; }
    finish(world, table, Rules.canMate(game.position, winner) ? winner : null, 'time', false, now);
    return true;
}

function play(world: World, table: Table, seat: Seat, text: string, now: number) {
    const game = table.game!;
    if(game.position.turn !== seat.color || flag(world, table, now)) { return; }
    const chosen: Move | undefined = Rules.legalMoves(game.position).find(m => Rules.notation(m) === text);
    // nicht erlaubt: dem Spieler den wahren Stand zurueckgeben
    if(!chosen) { view(seat.player, gameView(table, seat, now)); return; }
    game.clock[seat.color] = remaining(game, seat.color, now);
    game.since = now;
    game.position = Rules.apply(game.position, chosen);
    game.plies += 1;
    game.last = [chosen.from, chosen.to];
    const key = Rules.key(game.position), seen = (game.seen.get(key) || 0) + 1;
    game.seen.set(key, seen);
    const end = Rules.outcome(game.position, seen);
    if(end) { finish(world, table, end.winner, end.reason, true, now); } else { update(table, now); }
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
    const seat: Seat = {player, chair, from: {x: player.x, y: player.y}, color: 'w', chat: netGuard.bucket(1, 5)};
    table.seats.push(seat);
    player.chess = true;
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
    if(!player.chessAllowed) { player.chessAllowed = netGuard.bucket(6, 20); }
    if(!player.chessAllowed(1)) { return; }
    const table = tableOf(world, player);
    if(action === 'look' || action === 'sit') {
        const wanted = tables(world).find(other => other.key === value);
        if(table || !wanted || !inReach(wanted, player)) { return; }
        if(action === 'look') { info(world, wanted, player); } else { sit(world, wanted, player, now); }
        return;
    }
    if(!table) { return; }
    const seat = table.seats.find(other => other.player === player)!;
    if(action === 'stand' && !table.game) { leave(world, table, seat, 'stand', now); }
    else if(action === 'resign' && table.game) { leave(world, table, seat, 'resign', now); }
    else if(action === 'move' && table.game) { play(world, table, seat, value, now); }
    else if(action === 'chat') { chat(table, seat, value); }
}

function tick(world: World, now: number) {
    for(const table of tables(world)) {
        const gone = table.seats.find(seat => !present(world, seat.player) || seat.player.isDead || seat.player.frog);
        if(gone) { leave(world, table, gone, 'gone', now); }
        else if(table.game) { flag(world, table, now); }
    }
}

// Am Tisch sitzend kann man nichts anderes tun.
const BLOCKED: unknown[] = ['MOVE', 'LOOTMOVE', 'AGGRO', 'ATTACK', 'HIT', 'CAST', 'LOOT', 'TELEPORT', 'OPEN', 'CHECK', 'NPC_INTERACT', 'SAIL']
    .map(name => Types.Messages[name as 'MOVE']);

(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    try {
        const all = JSON.parse(fs.readFileSync(winsFile(), 'utf8')) as {[name: string]: number};
        for(const name of gone) { delete all[name]; }
        fs.writeFileSync(winsFile() + '.tmp', JSON.stringify(all), {mode: 0o600});
        fs.renameSync(winsFile() + '.tmp', winsFile());
    } catch(e) {}
});

const api = {handle, tick, tables, BLOCKED, CLOCK_MS};
module.exports = api;
export type Api = typeof api;
