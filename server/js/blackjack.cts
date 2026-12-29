'use strict';
// Black Jack im Saloon, bis zu vier Spieler gegen die Bank. Der Server mischt, gibt, rechnet und bucht das Gold
// (nur das gesammelte Spielgold); der Browser zeigt an. Die verdeckte Karte der Bank verlaesst den Server nicht.
import type {World, Player, Point} from '../types/game.cts';
import type {BlackjackView, BlackjackSeat} from '../../shared/js/protocol';

var crypto = require('crypto') as typeof import('crypto'),
    fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Progress = require('./progress.cts') as import('./progress.cts').Api,
    Messages = require('./message.cts') as import('./message.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    Gold = require('./gold.cts') as import('./gold.cts').Api,
    netGuard = require('./net-guard.cts') as import('./net-guard.cts').Api,
    Seated = require('./seated.cts') as import('./seated.cts').Api;

// Erfolg: so viel Gold unterm Strich am Tisch gewonnen (Verluste zaehlen mit)
const CHAMPION = 33, CHAMPION_GOLD = 1000;
const SEATS = 4, DECKS = 2, STAKES = [10, 25, 50], FREE_BELOW = 10;
const TURN_MS = 20000, BET_MS = 20000, RESULT_MS = 7000;
// So viele Runden in Folge ohne Einsatz: der Platz wird wieder frei.
const IDLE_ROUNDS = 3;

// Karte 0..51: Wert = Karte % 13 (0 = Ass, 10 = Bube, 11 = Dame, 12 = Koenig), Farbe = Karte / 13
type Status = BlackjackSeat['status'];
type Seat = {player: Player; chair: Point; from: Point; bet: number | null; cards: number[]; status: Status; gain: number; idle: number};
type Table = {key: string; spot: Point; chairs: Point[]; room: {x: number; y: number; w: number; h: number}; seats: (Seat | null)[];
    phase: 'bet' | 'play' | 'result'; deck: number[]; dealer: number[]; turn: number; deadline: number};

const worlds = new WeakMap<World, Table[]>();

// Der Tisch steht als Moebel 'bjtable' in der Bar; die Hocker 'bj_seat' sind die Plaetze.
function tables(world: World): Table[] {
    let list = worlds.get(world);
    if(list) { return list; }
    // Karte noch nicht geladen: nichts merken
    if(!world.map || !world.map.homes) { return []; }
    list = [];
    for(const home of world.map.homes) {
        for(const [item, x, y] of home.items) {
            if(item !== 'bjtable') { continue; }
            const chairs = home.items.filter(other => other[0] === 'bj_seat').sort((a, b) => a[1] - b[1]).map(chair => ({x: chair[1], y: chair[2]}));
            if(chairs.length >= SEATS) {
                list.push({key: x + ',' + y, spot: {x: x + 1, y}, chairs: chairs.slice(0, SEATS), room: home.room,
                    seats: chairs.slice(0, SEATS).map(() => null), phase: 'bet', deck: [], dealer: [], turn: -1, deadline: 0});
            }
        }
    }
    worlds.set(world, list);
    return list;
}

// --- Karten ---
function handValue(cards: number[]) {
    let total = 0, aces = 0;
    for(const card of cards) {
        const rank = card % 13;
        total += rank === 0 ? 1 : Math.min(10, rank + 1);
        if(rank === 0) { aces += 1; }
    }
    // ein Ass zaehlt 11, solange es passt
    const soft = aces > 0 && total + 10 <= 21;
    return {total: soft ? total + 10 : total, soft};
}
const isBlackjack = (cards: number[]) => cards.length === 2 && handValue(cards).total === 21;

// Was zurueckkommt (Einsatz inbegriffen): Black Jack 3:2 (aufgerundet), Sieg 1:1, gleich: Einsatz, sonst nichts.
function settle(bet: number, cards: number[], dealer: number[]): {status: 'bj' | 'win' | 'push' | 'lose'; back: number} {
    const mine = handValue(cards).total, bank = handValue(dealer).total, natural = isBlackjack(cards), bankNatural = isBlackjack(dealer);
    if(natural && !bankNatural) { return {status: 'bj', back: bet + Math.ceil(bet * 3 / 2)}; }
    if(mine > 21 || (bankNatural && !natural)) { return {status: 'lose', back: 0}; }
    if(bank > 21 || mine > bank) { return {status: 'win', back: bet * 2}; }
    return mine === bank ? {status: 'push', back: bet} : {status: 'lose', back: 0};
}

// Fisher-Yates mit kryptografischem Zufall
function shuffle(): number[] {
    const deck = Array.from({length: 52 * DECKS}, (_, i) => i % 52);
    for(let i = deck.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(i + 1);
        [deck[i], deck[j]] = [deck[j]!, deck[i]!];
    }
    return deck;
}
// gezogen wird von hinten; die Tests legen den Stapel hier fest
const draw = (table: Table) => table.deck.pop()!;

// --- Gewinn je Name (Gewinne minus Verluste) ---
const netFile = () => path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'blackjack.json');
function book(world: World, player: Player, gain: number) {
    if(!gain) { return; }
    let net: Map<string, number>;
    try { net = new Map(Object.entries(JSON.parse(fs.readFileSync(netFile(), 'utf8')) as {[name: string]: number})); } catch(e) { net = new Map(); }
    const key = String(player.name).toLowerCase(), total = (Number(net.get(key)) || 0) + gain;
    net.set(key, total);
    try {
        fs.writeFileSync(netFile() + '.tmp', JSON.stringify(Object.fromEntries(net)), {mode: 0o600});
        fs.renameSync(netFile() + '.tmp', netFile());
    } catch(e) { console.error('blackjack save', (e as Error).message); }
    if(total >= CHAMPION_GOLD) {
        Progress.unlock(present(world, player) ? player : {name: player.name, characterId: player.characterId, connection: player.connection}, CHAMPION);
    }
}

// --- Plaetze ---
const tableOf = (world: World, player: Player) => tables(world).find(table => table.seats.some(seat => seat?.player === player));
const present = (world: World, player: Player) => world.players[player.id] === player && !player.connectionClosed;
const view = (player: Player, data: BlackjackView) => player.send([Types.Messages.BLACKJACK, data]);
const taken = (table: Table) => table.seats.filter((seat): seat is Seat => seat !== null);

function move(world: World, player: Player, spot: Point) {
    player.clearTarget();
    player.setPosition(spot.x, spot.y);
    // auch der Spieler selbst bekommt die neue Stelle
    world.pushToAdjacentGroups(player.group, new Messages.Teleport(player));
    if(world.handleEntityGroupMembership) { world.handleEntityGroupMembership(player); }
}

function stateView(table: Table, you: number, now: number): BlackjackView {
    const hidden = table.phase === 'play';
    const gold = Gold.balance(table.seats[you]!.player.name);
    const seat = table.seats[you]!;
    return {
        kind: 'state', table: table.key, phase: table.phase, you, turn: table.turn,
        left: table.deadline ? Math.max(0, table.deadline - now) : 0,
        // verdeckte Karte der Bank: -1
        dealer: table.dealer.map((card, i) => hidden && i === 1 ? -1 : card),
        dealerTotal: table.dealer.length ? handValue(hidden ? table.dealer.slice(0, 1) : table.dealer).total : 0,
        seats: table.seats.map(other => other && {name: other.player.name, bet: other.bet, cards: other.cards.slice(),
            total: handValue(other.cards).total, status: other.status, gain: other.gain}),
        gold,
        canDouble: table.phase === 'play' && table.turn === you && seat.cards.length === 2 && (!seat.bet || gold >= seat.bet)
    };
}

const update = (table: Table, now: number) => table.seats.forEach((seat, i) => { if(seat) { view(seat.player, stateView(table, i, now)); } });

// --- Runde ---
function idle(table: Table) {
    table.phase = 'bet';
    table.dealer = [];
    table.deck = [];
    table.turn = -1;
    table.deadline = 0;
    for(const seat of taken(table)) { seat.bet = null; seat.cards = []; seat.status = 'wait'; seat.gain = 0; }
}

// Naechster, der noch ziehen darf; sonst ist die Bank dran.
function advance(world: World, table: Table, now: number) {
    for(let i = table.turn + 1; i < SEATS; i += 1) {
        if(table.seats[i]?.status === 'play') {
            table.turn = i;
            table.deadline = now + TURN_MS;
            update(table, now);
            return;
        }
    }
    finish(world, table, now);
}

function finish(world: World, table: Table, now: number) {
    const inRound = taken(table).filter(seat => seat.cards.length);
    // Die Bank zieht bis 17 und bleibt bei jeder 17 stehen; sind alle ueberkauft, braucht sie keine Karte.
    if(inRound.some(seat => seat.status === 'stand')) {
        while(handValue(table.dealer).total < 17) { table.dealer.push(draw(table)); }
    }
    for(const seat of inRound) {
        const result = settle(seat.bet || 0, seat.cards, table.dealer);
        seat.status = seat.status === 'bust' ? 'bust' : result.status;
        const back = seat.status === 'bust' ? 0 : result.back;
        // ohne Einsatz (Gratisrunde) gibt es nichts
        seat.gain = seat.bet ? back - seat.bet : 0;
        if(back > 0 && present(world, seat.player)) { Gold.add(seat.player, back); }
        book(world, seat.player, seat.gain);
    }
    table.phase = 'result';
    table.turn = -1;
    table.deadline = now + RESULT_MS;
    update(table, now);
}

function deal(world: World, table: Table, now: number) {
    // Einsaetze erst jetzt abbuchen: wer vorher geht, hat nichts verloren
    const players: Seat[] = [];
    for(const seat of taken(table)) {
        if(seat.bet === null) { seat.idle += 1; continue; }
        if(seat.bet && !Gold.spend(seat.player, seat.bet)) { seat.bet = null; continue; }
        seat.idle = 0;
        players.push(seat);
    }
    for(const seat of taken(table)) { if(seat.idle >= IDLE_ROUNDS) { leave(world, table, seat, now, true); } }
    if(!players.length) {
        table.deadline = 0;
        update(table, now);
        return;
    }
    // ueber api, damit die Tests einen festen Stapel legen koennen
    table.deck = api.shuffle();
    table.phase = 'play';
    for(let n = 0; n < 2; n += 1) {
        for(const seat of players) { seat.cards.push(draw(table)); }
        table.dealer.push(draw(table));
    }
    for(const seat of players) { seat.status = isBlackjack(seat.cards) ? 'stand' : 'play'; }
    // Bank schaut bei Ass oder Zehnerkarte nach: hat sie Black Jack, ist die Runde sofort vorbei
    if(isBlackjack(table.dealer)) { finish(world, table, now); return; }
    table.turn = -1;
    advance(world, table, now);
}

const allBet = (table: Table) => taken(table).length > 0 && taken(table).every(seat => seat.bet !== null);

function bet(world: World, table: Table, seat: Seat, text: string, now: number) {
    if(table.phase !== 'bet' || seat.bet !== null) { return; }
    const amount = Number(text), gold = Gold.balance(seat.player.name);
    // feste Einsaetze; gratis (0) nur fuer den, der sich nicht einmal den kleinsten leisten kann
    const allowed = text === '0' ? gold < FREE_BELOW : STAKES.some(stake => String(stake) === text) && gold >= amount;
    if(!allowed) { return; }
    seat.bet = amount;
    seat.status = 'ready';
    if(!table.deadline) { table.deadline = now + BET_MS; }
    if(allBet(table)) { deal(world, table, now); } else { update(table, now); }
}

function act(world: World, table: Table, index: number, action: string, now: number) {
    const seat = table.seats[index]!;
    if(table.phase !== 'play' || table.turn !== index || seat.status !== 'play') { return; }
    if(action === 'double') {
        if(seat.cards.length !== 2 || (seat.bet && !Gold.spend(seat.player, seat.bet))) { return; }
        seat.bet = (seat.bet || 0) * 2;
        seat.cards.push(draw(table));
        seat.status = handValue(seat.cards).total > 21 ? 'bust' : 'stand';
    } else if(action === 'hit') {
        seat.cards.push(draw(table));
        const total = handValue(seat.cards).total;
        if(total >= 21) { seat.status = total > 21 ? 'bust' : 'stand'; }
    } else {
        seat.status = 'stand';
    }
    if(seat.status === 'play') {
        table.deadline = now + TURN_MS;
        update(table, now);
    } else {
        advance(world, table, now);
    }
}

// Aufstehen, Verbindung weg, Tod oder Froschfluch. Sind die Karten gegeben, ist der Einsatz verloren.
function leave(world: World, table: Table, seat: Seat, now: number, silent?: boolean) {
    const index = table.seats.indexOf(seat);
    if(index < 0) { return; }
    table.seats[index] = null;
    seat.player.blackjack = false;
    if(table.phase === 'play' && seat.cards.length) { book(world, seat.player, -(seat.bet || 0)); }
    if(present(world, seat.player) && !seat.player.isDead) {
        seat.player.lastStepAt = Date.now();
        move(world, seat.player, seat.from);
    }
    if(present(world, seat.player)) { view(seat.player, {kind: 'up'}); }
    if(!taken(table).length) { idle(table); return; }
    if(silent) { return; }
    if(table.phase === 'play' && table.turn === index) { advance(world, table, now); }
    else if(table.phase === 'bet' && allBet(table)) { deal(world, table, now); }
    else { update(table, now); }
}

// --- Platz nehmen ---
function inReach(table: Table, player: Point) {
    const room = table.room;
    return player.x >= room.x && player.x < room.x + room.w && player.y >= room.y && player.y <= room.y + room.h &&
        Math.abs(player.x - table.spot.x) <= 3 && Math.abs(player.y - table.spot.y) <= 3;
}

function info(table: Table, player: Player) {
    view(player, {kind: 'table', table: table.key, names: taken(table).map(seat => seat.player.name), seats: SEATS});
}

function sit(world: World, table: Table, player: Player, now: number) {
    const index = table.seats.indexOf(null);
    if(index < 0 || player.frog || Seated.seated(player) ||
       taken(table).some(seat => String(seat.player.name).toLowerCase() === String(player.name).toLowerCase())) {
        info(table, player);
        return;
    }
    const chair = table.chairs[index]!;
    table.seats[index] = {player, chair, from: {x: player.x, y: player.y}, bet: null, cards: [], status: 'wait', gain: 0, idle: 0};
    player.blackjack = true;
    move(world, player, chair);
    update(table, now);
}

function handle(world: World, player: Player, action: string, value: string, now = Date.now()) {
    if(!player.blackjackAllowed) { player.blackjackAllowed = netGuard.bucket(6, 20); }
    if(!player.blackjackAllowed(1)) { return; }
    const table = tableOf(world, player);
    if(action === 'look' || action === 'sit') {
        const wanted = tables(world).find(other => other.key === value);
        if(table || !wanted || player.isDead || !inReach(wanted, player)) { return; }
        if(action === 'look') { info(wanted, player); } else { sit(world, wanted, player, now); }
        return;
    }
    if(!table) { return; }
    const index = table.seats.findIndex(seat => seat?.player === player), seat = table.seats[index]!;
    if(action === 'leave') { leave(world, table, seat, now); }
    else if(action === 'bet') { bet(world, table, seat, value, now); }
    else if(action === 'hit' || action === 'stand' || action === 'double') { act(world, table, index, action, now); }
}

function tick(world: World, now: number) {
    for(const table of tables(world)) {
        for(const seat of taken(table)) {
            if(!present(world, seat.player) || seat.player.isDead || seat.player.frog) { leave(world, table, seat, now); }
        }
        if(!table.deadline || now < table.deadline) { continue; }
        if(table.phase === 'bet') {
            deal(world, table, now);
        } else if(table.phase === 'play') {
            // Zeit um: stehen bleiben
            table.seats[table.turn]!.status = 'stand';
            advance(world, table, now);
        } else {
            idle(table);
            update(table, now);
        }
    }
}

(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    try {
        const all = JSON.parse(fs.readFileSync(netFile(), 'utf8')) as {[name: string]: number};
        for(const name of gone) { delete all[name]; }
        fs.writeFileSync(netFile() + '.tmp', JSON.stringify(all), {mode: 0o600});
        fs.renameSync(netFile() + '.tmp', netFile());
    } catch(e) {}
});

const api = {handle, tick, tables, handValue, isBlackjack, settle, shuffle, STAKES, TURN_MS, BET_MS, RESULT_MS, IDLE_ROUNDS};
module.exports = api;
export type Api = typeof api;
