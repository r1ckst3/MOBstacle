'use strict';
// Texas Hold'em in der Taverne, bis zu fuenf Spieler. Der Server mischt, gibt, rechnet und bucht; verdeckte Karten
// gehen nur an ihren Besitzer. Chips am Tisch liegen als Pfand neben dem Gold in gold.json (Gold.stake) und kommen
// nach einem Neustart oder Absturz zurueck.
import type {World, Player, Point} from '../types/game.cts';
import type {PokerView, PokerOutcome, PokerReason} from '../../shared/js/protocol';

var crypto = require('crypto') as typeof import('crypto'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Gold = require('./gold.cts') as import('./gold.cts').Api,
    netGuard = require('./net-guard.cts') as import('./net-guard.cts').Api,
    Seated = require('./seated.cts') as import('./seated.cts').Api;

const SEATS = 5, CHAT_LENGTH = 120;
const BUYINS = [25, 50, 100, 250, 500, 1000];
// das Ergebnis bleibt lang genug stehen, um Grund und Karten zu lesen
const VOTE_MS = 20000, TURN_MS = 30000, RESULT_MS = 12000, PAUSE_MS = 3000;
// Alle fuenf Minuten steigen die Blinds; nach so vielen verschlafenen Zuegen in Folge wird der Platz frei.
const LEVEL_MS = 5 * 60000, LEVELS = [1, 2, 3, 4, 6, 8, 12, 16], IDLE_TURNS = 3;

type Seat = {player: Player; chair: Point; from: Point; chips: number; vote: number | null; owes: boolean;
    inHand: boolean; folded: boolean; allIn: boolean; acted: boolean; bet: number; total: number; cards: number[];
    won: number; rank: number | null; idle: number; chat: (cost: number) => boolean};
type Table = {key: string; spot: Point; chairs: Point[]; room: {x: number; y: number; w: number; h: number}; seats: (Seat | null)[];
    phase: 'wait' | 'vote' | 'play' | 'result'; buyin: number | null; hands: number; since: number; button: number; bb: number;
    deck: number[]; board: number[]; turn: number; currentBet: number; minRaise: number; deadline: number;
    // wer mitten in der Hand gegangen ist: sein Einsatz bleibt im Topf
    dead: {name: string; total: number}[]; outcome: PokerOutcome[]};

// Pfand aus der Zeit vor einem Neustart oder Absturz: zurueck in den Beutel (einmal je Prozess).
Gold.refund();

const worlds = new WeakMap<World, Table[]>();

function tables(world: World): Table[] {
    let list = worlds.get(world);
    if(list) { return list; }
    if(!world.map || !world.map.homes) { return []; }
    list = [];
    for(const home of world.map.homes) {
        for(const [item, x, y] of home.items) {
            if(item !== 'pk_table') { continue; }
            const chairs = home.items.filter(other => other[0] === 'pk_seat').map(chair => ({x: chair[1], y: chair[2]}));
            if(chairs.length >= SEATS) {
                list.push({key: x + ',' + y, spot: {x: x + 1, y}, chairs: chairs.slice(0, SEATS), room: home.room,
                    seats: chairs.slice(0, SEATS).map(() => null), phase: 'wait', buyin: null, hands: 0, since: 0, button: -1, bb: 0,
                    deck: [], board: [], turn: -1, currentBet: 0, minRaise: 0, deadline: 0, dead: [], outcome: []});
            }
        }
    }
    worlds.set(world, list);
    return list;
}

// --- Blaetter ---
// Karte 0..51: Wert = Karte % 13 (0 = Ass, 10 = Bube, 11 = Dame, 12 = Koenig), Farbe = Karte / 13
const high = (card: number) => card % 13 === 0 ? 14 : card % 13 + 1;
// hoechste Karte einer Strasse aus absteigenden, verschiedenen Werten (0 = keine); das Ass zaehlt auch als 1
function straight(ranks: number[]) {
    const all = ranks[0] === 14 ? ranks.concat(1) : ranks;
    for(let i = 0; i + 4 < all.length; i += 1) { if(all[i]! - all[i + 4]! === 4) { return all[i]!; } }
    return 0;
}
const score = (category: number, ranks: number[]) => [0, 1, 2, 3, 4].reduce((sum, i) => sum * 15 + (ranks[i] || 0), category);
const category = (value: number) => Math.floor(value / 15 ** 5);

// Wert des besten Fuenferblatts aus 5 bis 7 Karten; groesser ist besser.
// 0 hoechste Karte, 1 Paar, 2 zwei Paare, 3 Drilling, 4 Strasse, 5 Flush, 6 Full House, 7 Vierling, 8 Straight Flush, 9 Royal Flush
function evaluate(cards: number[]): number {
    const desc = (a: number, b: number) => b - a;
    let flush: number[] | null = null;
    for(let suit = 0; suit < 4; suit += 1) {
        const own = cards.filter(card => Math.floor(card / 13) === suit);
        if(own.length >= 5) { flush = own.map(high).sort(desc); }
    }
    if(flush) {
        const top = straight(flush);
        if(top) { return score(top === 14 ? 9 : 8, [top]); }
    }
    const count = new Map<number, number>();
    for(const card of cards) { count.set(high(card), (count.get(high(card)) || 0) + 1); }
    // nach Anzahl, dann nach Wert
    const groups = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0]), ranks = [...count.keys()].sort(desc);
    const [first, second] = [groups[0]!, groups[1]];
    const rest = (...used: number[]) => ranks.filter(rank => !used.includes(rank));
    if(first[1] === 4) { return score(7, [first[0], rest(first[0])[0]!]); }
    if(first[1] === 3 && second && second[1] >= 2) { return score(6, [first[0], second[0]]); }
    if(flush) { return score(5, flush); }
    const top = straight(ranks);
    if(top) { return score(4, [top]); }
    if(first[1] === 3) { return score(3, [first[0], ...rest(first[0]).slice(0, 2)]); }
    if(first[1] === 2 && second && second[1] === 2) { return score(2, [first[0], second[0], rest(first[0], second[0])[0]!]); }
    if(first[1] === 2) { return score(1, [first[0], ...rest(first[0]).slice(0, 3)]); }
    return score(0, ranks);
}

// Die fuenf Karten, die den Wert ausmachen: erst Vierling/Drilling/Paare, dann absteigend; bei 5-4-3-2-A das Ass zuletzt.
function bestCards(cards: number[]): number[] {
    const value = evaluate(cards);
    let best = cards;
    // bei mehr als fuenf Karten einzeln weglassen, was den Wert nicht aendert
    for(let i = 0; best.length > 5; i += 1) {
        const fewer = best.filter((_, k) => k !== i);
        if(evaluate(fewer) === value) { best = fewer; i = -1; }
    }
    const wheel = [4, 8].includes(category(value)) && Math.floor(value / 15 ** 4) % 15 === 5;
    const rank = (card: number) => wheel && high(card) === 14 ? 1 : high(card);
    const count = (card: number) => best.filter(other => high(other) === high(card)).length;
    return best.slice().sort((a, b) => count(b) - count(a) || rank(b) - rank(a));
}

// Warum schlaegt das Blatt mit dem Wert mine das mit dem Wert theirs?
function reason(mine: number, theirs: number, name: string): PokerReason {
    if(category(mine) !== category(theirs)) { return {type: 'higher', name, rank: category(theirs)}; }
    const digit = (value: number, i: number) => Math.floor(value / 15 ** (4 - i)) % 15;
    let i = 0;
    while(i < 4 && digit(mine, i) === digit(theirs, i)) { i += 1; }
    // so viele Werte gehoeren zur Kombination selbst, der Rest sind Beikarten
    const main = category(mine) === 2 || category(mine) === 6 ? 2 : 1;
    return {type: i < main ? 'value' : 'kicker', name, mine: digit(mine, i), theirs: digit(theirs, i)};
}

// Haupt- und Nebentoepfe. total: Einsatz in dieser Hand; score null: ausgestiegen. Restchips bekommen die ersten
// Gewinner in der uebergebenen Reihenfolge (ab links vom Geber). pots sammelt je Topf Gewinner und Bewerber.
function payouts(entries: {total: number; score: number | null}[], pots: {amount: number; winners: number[]; eligible: number[]}[] = []): number[] {
    const won = entries.map(() => 0);
    const levels = [...new Set(entries.filter(e => e.score !== null).map(e => e.total))].sort((a, b) => a - b);
    let previous = 0;
    levels.forEach((level, n) => {
        // was Ausgestiegene darueber hinaus gesetzt haben, faellt in den letzten Topf
        const cap = n === levels.length - 1 ? Infinity : level;
        const pot = entries.reduce((sum, e) => sum + Math.max(0, Math.min(e.total, cap) - previous), 0);
        const eligible = entries.map((e, i) => ({e, i})).filter(({e}) => e.score !== null && e.total >= level);
        const best = Math.max(...eligible.map(({e}) => e.score!));
        const winners = eligible.filter(({e}) => e.score === best);
        winners.forEach(({i}, k) => { won[i]! += Math.floor(pot / winners.length) + (k < pot % winners.length ? 1 : 0); });
        pots.push({amount: pot, winners: winners.map(({i}) => i), eligible: eligible.map(({i}) => i)});
        previous = level;
    });
    return won;
}

// Gewinne fuer die Anzeige: Toepfe mit denselben Gewinnern werden zusammengezaehlt.
function outcomes(players: Seat[], values: (number | null)[], pots: {amount: number; winners: number[]; eligible: number[]}[],
    board: number[], contested: boolean): PokerOutcome[] {
    const list = new Map<string, PokerOutcome>();
    for(const pot of pots) {
        pot.winners.forEach((i, k) => {
            const seat = players[i]!, name = seat.player.name;
            const amount = Math.floor(pot.amount / pot.winners.length) + (k < pot.amount % pot.winners.length ? 1 : 0);
            const kind = !contested ? 'fold' : pot.eligible.length === 1 ? 'back' : pot.winners.length > 1 ? 'split' : 'win';
            const key = kind + ' ' + i, known = list.get(key);
            if(known) { known.amount += amount; return; }
            if(kind === 'fold' || kind === 'back') { list.set(key, {kind, name, amount}); return; }
            // der staerkste Unterlegene in diesem Topf
            const beaten = pot.eligible.filter(j => !pot.winners.includes(j)).sort((a, b) => values[b]! - values[a]!)[0];
            list.set(key, {kind, name, amount, rank: category(values[i]!), cards: bestCards(seat.cards.concat(board)),
                reason: beaten === undefined ? null : reason(values[i]!, values[beaten]!, players[beaten]!.player.name)});
        });
    }
    // Vergleiche zuerst, ungedeckte Reste danach
    return [...list.values()].sort((a, b) => Number(a.kind === 'back') - Number(b.kind === 'back'));
}

function shuffle(): number[] {
    const deck = Array.from({length: 52}, (_, i) => i);
    for(let i = deck.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(i + 1);
        [deck[i], deck[j]] = [deck[j]!, deck[i]!];
    }
    return deck;
}

function blinds(buyin: number, level: number): [number, number] {
    const big = Math.max(2, 2 * Math.round(buyin / 50)) * LEVELS[Math.min(level, LEVELS.length - 1)]!;
    return [big / 2, big];
}
const levelAt = (table: Table, now: number) => table.since ? Math.min(LEVELS.length - 1, Math.floor((now - table.since) / LEVEL_MS)) : 0;

// Die meisten Stimmen gewinnen, bei Gleichstand der kleinere Buy-in; ohne Stimme der kleinste.
function winner(votes: (number | null)[]): number {
    let best = BUYINS[0]!, most = 0;
    for(const amount of BUYINS) {
        const n = votes.filter(vote => vote === amount).length;
        if(n > most) { best = amount; most = n; }
    }
    return best;
}

// --- Plaetze ---
const present = (world: World, player: Player) => world.players[player.id] === player && !player.connectionClosed;
const view = (player: Player, data: PokerView) => player.send([Types.Messages.POKER, data]);
const taken = (table: Table) => table.seats.filter((seat): seat is Seat => seat !== null);
const live = (table: Table) => taken(table).filter(seat => seat.inHand && !seat.folded);
const able = (table: Table) => live(table).filter(seat => !seat.allIn);
const lower = (player: Player) => String(player.name).toLowerCase();
// belegte Plaetze im Uhrzeigersinn nach index
const after = (table: Table, index: number) => Array.from({length: SEATS}, (_, i) => table.seats[(index + 1 + i + SEATS) % SEATS])
    .filter((seat): seat is Seat => Boolean(seat));
const canRaise = (table: Table, seat: Seat) => !seat.acted && seat.chips + seat.bet > table.currentBet && able(table).some(other => other !== seat);

function move(world: World, player: Player, spot: Point) {
    player.clearTarget();
    player.setPosition(spot.x, spot.y);
    world.pushToAdjacentGroups(player.group, new Messages.Teleport(player));
    if(world.handleEntityGroupMembership) { world.handleEntityGroupMembership(player); }
}

function stateView(table: Table, you: number, now: number): PokerView {
    const me = table.seats[you]!, turn = table.phase === 'play' && table.turn === you;
    const level = levelAt(table, now);
    // Aufgedeckt wird nur beim Vergleich der Blaetter
    const showdown = table.phase === 'result' && live(table).length > 1;
    return {
        kind: 'state', table: table.key, phase: table.phase, you, turn: table.turn, button: table.button,
        left: table.deadline ? Math.max(0, table.deadline - now) : 0,
        buyin: table.buyin, blinds: table.buyin ? blinds(table.buyin, level) : null,
        raiseIn: table.since && level < LEVELS.length - 1 ? table.since + (level + 1) * LEVEL_MS - now : 0,
        board: table.board.slice(),
        pot: taken(table).reduce((sum, s) => sum + s.total, 0) + table.dead.reduce((sum, d) => sum + d.total, 0),
        seats: table.seats.map((seat, i) => seat && {
            name: seat.player.name, chips: seat.chips, bet: seat.bet,
            cards: !seat.inHand ? [] : i === you || (showdown && !seat.folded) ? seat.cards.slice() : seat.folded ? [] : [-1, -1],
            status: !seat.inHand ? 'wait' : seat.folded ? 'fold' : seat.allIn ? 'allin' : 'in',
            won: seat.won, rank: showdown ? seat.rank : null, voted: seat.vote !== null}),
        hand: me.inHand && !me.folded && me.cards.length ? category(evaluate(me.cards.concat(table.board))) : null,
        outcome: table.phase === 'result' ? table.outcome : [],
        vote: me.vote, votes: BUYINS.map(amount => taken(table).filter(seat => seat.vote === amount).length),
        gold: Gold.balance(me.player.name),
        toCall: turn ? Math.min(me.chips, table.currentBet - me.bet) : 0,
        canRaise: turn && canRaise(table, me),
        minRaise: turn ? Math.min(me.bet + me.chips, table.currentBet + table.minRaise) : 0,
        maxRaise: turn ? me.bet + me.chips : 0
    };
}

const update = (table: Table, now: number) => table.seats.forEach((seat, i) => { if(seat) { view(seat.player, stateView(table, i, now)); } });

// --- Ablauf ---
function clearHand(table: Table) {
    table.board = [];
    table.deck = [];
    table.dead = [];
    table.outcome = [];
    table.turn = -1;
    table.currentBet = 0;
    for(const seat of taken(table)) {
        Object.assign(seat, {inHand: false, folded: false, allIn: false, acted: false, bet: 0, total: 0, cards: [], won: 0, rank: null});
    }
}

function reset(table: Table) {
    clearHand(table);
    Object.assign(table, {phase: 'wait', buyin: null, hands: 0, since: 0, button: -1, bb: 0, deadline: 0});
}

// Zwischen zwei Haenden: Abstimmung oder naechste Hand ansetzen.
function idle(table: Table, now: number) {
    if(!taken(table).length) { reset(table); return; }
    const enough = taken(table).length >= 2;
    if(table.phase === 'play' || table.phase === 'result') { return; }
    if(table.buyin === null) {
        if(!enough) { table.phase = 'wait'; table.deadline = 0; for(const seat of taken(table)) { seat.vote = null; } }
        else if(table.phase !== 'vote') { table.phase = 'vote'; table.deadline = now + VOTE_MS; }
    } else if(!enough) {
        table.deadline = 0;
    } else if(!table.deadline) {
        table.deadline = now + PAUSE_MS;
    }
}

function decide(world: World, table: Table, now: number) {
    table.buyin = winner(taken(table).map(seat => seat.vote));
    table.phase = 'wait';
    table.deadline = 0;
    for(const seat of taken(table)) {
        if(Gold.stake(seat.player, table.buyin)) { seat.chips = table.buyin; }
        else { drop(world, table, seat, 'gold'); }
    }
    idle(table, now);
    update(table, now);
}

function put(seat: Seat, amount: number) {
    const paid = Math.min(seat.chips, amount);
    seat.chips -= paid;
    seat.bet += paid;
    seat.total += paid;
    if(!seat.chips) { seat.allIn = true; }
}

function startHand(world: World, table: Table, now: number) {
    clearHand(table);
    const players = taken(table).filter(seat => seat.chips > 0);
    if(players.length < 2 || !table.buyin) { table.phase = 'wait'; table.deadline = 0; update(table, now); return; }
    if(!table.since) { table.since = now; }
    table.hands += 1;
    table.phase = 'play';
    for(const seat of players) { seat.inHand = true; }
    const order = (from: number) => after(table, from).filter(seat => seat.inHand);
    const dealer = order(table.button)[0]!;
    table.button = table.seats.indexOf(dealer);
    const [small, big] = blinds(table.buyin, levelAt(table, now));
    table.bb = big;
    const left = order(table.button);
    // zu zweit zahlt der Geber den kleinen Blind
    const smallSeat = players.length === 2 ? dealer : left[0]!, bigSeat = players.length === 2 ? left[0]! : left[1]!;
    // Neue zahlen beim Einstieg den grossen Blind, egal wo sie sitzen
    for(const seat of players) { if(seat.owes || seat === bigSeat) { put(seat, big); } else if(seat === smallSeat) { put(seat, small); } seat.owes = false; }
    table.currentBet = big;
    table.minRaise = big;
    table.deck = api.shuffle();
    for(let n = 0; n < 2; n += 1) { for(const seat of left) { seat.cards.push(table.deck.pop()!); } }
    proceed(world, table, table.seats.indexOf(bigSeat), now);
}

// Naechster am Zug nach Platz from; ist niemand mehr gefragt, kommt die naechste Strasse.
function proceed(world: World, table: Table, from: number, now: number) {
    if(live(table).length <= 1) { showdown(world, table, now); return; }
    const free = able(table);
    const needs = free.length === 1 && free[0]!.bet >= table.currentBet ? [] : free.filter(seat => !seat.acted || seat.bet < table.currentBet);
    const next = after(table, from).find(seat => needs.includes(seat));
    if(next) {
        const index = table.seats.indexOf(next);
        if(index !== table.turn) { table.turn = index; table.deadline = now + TURN_MS; }
        update(table, now);
        return;
    }
    if(table.board.length === 5) { showdown(world, table, now); return; }
    for(const seat of taken(table)) { seat.bet = 0; seat.acted = false; }
    table.currentBet = 0;
    table.minRaise = table.bb;
    table.turn = -1;
    for(let n = table.board.length ? 1 : 3; n > 0; n -= 1) { table.board.push(table.deck.pop()!); }
    proceed(world, table, table.button, now);
}

function showdown(world: World, table: Table, now: number) {
    const contested = live(table).length > 1;
    if(contested) { while(table.board.length < 5) { table.board.push(table.deck.pop()!); } }
    const players = after(table, table.button).filter(seat => seat.inHand);
    const values = players.map(seat => seat.folded ? null : contested ? evaluate(seat.cards.concat(table.board)) : 0);
    const entries: {total: number; score: number | null}[] = players.map((seat, i) => ({total: seat.total, score: values[i] ?? null}));
    const pots: Parameters<typeof payouts>[1] = [];
    const won = payouts(entries.concat(table.dead.map(d => ({total: d.total, score: null}))), pots);
    table.outcome = outcomes(players, values, pots!, table.board, contested);
    // Umbuchen in einem Zug: Gewinn minus Einsatz je Name
    const changes: [string, number][] = table.dead.map(d => [d.name, -d.total]);
    players.forEach((seat, i) => {
        seat.won = won[i]!;
        seat.chips += won[i]!;
        seat.rank = contested && !seat.folded ? category(values[i]!) : null;
        changes.push([seat.player.name, won[i]! - seat.total]);
        seat.total = 0;
        seat.bet = 0;
    });
    Gold.shift(changes);
    table.dead = [];
    table.phase = 'result';
    table.turn = -1;
    table.deadline = now + RESULT_MS;
    update(table, now);
}

function act(world: World, table: Table, seat: Seat, action: string, value: string, now: number) {
    const index = table.seats.indexOf(seat);
    if(table.phase !== 'play' || table.turn !== index) { return; }
    const toCall = table.currentBet - seat.bet, all = seat.bet + seat.chips;
    if(action === 'allin' && all <= table.currentBet) { action = 'call'; }
    if(action === 'fold') {
        seat.folded = true;
    } else if(action === 'check') {
        if(toCall > 0) { return; }
    } else if(action === 'call') {
        if(toCall <= 0) { return; }
        put(seat, toCall);
    } else {
        // raise: value ist der neue Gesamteinsatz dieser Runde
        if(action === 'raise' && !/^[1-9]\d{0,8}$/.test(value)) { return; }
        const to = action === 'allin' ? all : Number(value), step = to - table.currentBet;
        if(!canRaise(table, seat) || step <= 0 || to > all || (step < table.minRaise && to !== all)) { return; }
        put(seat, to - seat.bet);
        // nur eine volle Erhoehung eroeffnet die Runde neu
        if(step >= table.minRaise) {
            table.minRaise = step;
            for(const other of able(table)) { other.acted = false; }
        }
        table.currentBet = to;
    }
    seat.acted = true;
    seat.idle = 0;
    table.turn = -1;
    proceed(world, table, index, now);
}

// Platz raeumen und Chips auszahlen. Mitten in der Hand bleibt der Einsatz im Topf.
function drop(world: World, table: Table, seat: Seat, reason?: 'gold' | 'busted' | 'idle') {
    table.seats[table.seats.indexOf(seat)] = null;
    seat.player.poker = false;
    if(table.phase === 'play' && seat.total) { table.dead.push({name: seat.player.name, total: seat.total}); }
    const here = present(world, seat.player);
    if(seat.chips > 0) { Gold.cashOut(here ? seat.player : {name: seat.player.name}, seat.chips); }
    seat.chips = 0;
    if(here && !seat.player.isDead) {
        seat.player.lastStepAt = Date.now();
        move(world, seat.player, seat.from);
    }
    if(here) { view(seat.player, reason ? {kind: 'up', reason} : {kind: 'up'}); }
}

function leave(world: World, table: Table, seat: Seat, now: number, reason?: 'idle') {
    const index = table.seats.indexOf(seat);
    if(index < 0) { return; }
    const turn = table.turn;
    drop(world, table, seat, reason);
    if(table.phase === 'play') {
        if(turn === index) { table.turn = -1; }
        proceed(world, table, turn === index ? index : turn - 1, now);
        if(!taken(table).length) { reset(table); }
        return;
    }
    idle(table, now);
    if(table.phase === 'vote' && taken(table).every(other => other.vote !== null)) { decide(world, table, now); return; }
    update(table, now);
}

function inReach(table: Table, player: Point) {
    const room = table.room;
    return player.x >= room.x && player.x < room.x + room.w && player.y >= room.y && player.y <= room.y + room.h &&
        Math.abs(player.x - table.spot.x) <= 3 && Math.abs(player.y - table.spot.y) <= 3;
}

function sit(world: World, table: Table, player: Player, now: number) {
    const index = table.seats.indexOf(null);
    const refuse = (reason: 'full' | 'gold' | 'busy') => view(player, {kind: 'table', table: table.key, reason,
        names: taken(table).map(seat => seat.player.name), buyin: table.buyin, gold: Gold.balance(player.name)});
    if(player.frog || Seated.seated(player) || taken(table).some(seat => lower(seat.player) === lower(player))) { refuse('busy'); return; }
    if(index < 0) { refuse('full'); return; }
    // wer sich nicht einmal den kleinsten Buy-in leisten kann, setzt sich gar nicht erst
    if(Gold.balance(player.name) < (table.buyin || BUYINS[0]!) || (table.buyin && !Gold.stake(player, table.buyin))) { refuse('gold'); return; }
    const chair = table.chairs[index]!;
    table.seats[index] = {player, chair, from: {x: player.x, y: player.y}, chips: table.buyin || 0, vote: null, owes: table.hands > 0,
        inHand: false, folded: false, allIn: false, acted: false, bet: 0, total: 0, cards: [], won: 0, rank: null, idle: 0,
        chat: netGuard.bucket(1, 5)};
    player.poker = true;
    move(world, player, chair);
    idle(table, now);
    update(table, now);
}

function chat(table: Table, seat: Seat, text: string) {
    const player = seat.player, line = Utils.sanitize(text).trim().slice(0, CHAT_LENGTH);
    if(!line || /^\s*[\/\\]\s*pin/i.test(line) || !seat.chat(1)) { return; }
    if(player.isMuted?.()) { view(player, {kind: 'chat', name: '', text: 'Du bist stummgeschaltet.'}); return; }
    taken(table).forEach(other => view(other.player, {kind: 'chat', name: player.name, text: line}));
}

function handle(world: World, player: Player, action: string, value: string, now = Date.now()) {
    if(!player.pokerAllowed) { player.pokerAllowed = netGuard.bucket(6, 20); }
    if(!player.pokerAllowed(1)) { return; }
    const table = tables(world).find(other => other.seats.some(seat => seat?.player === player));
    if(action === 'sit') {
        const wanted = tables(world).find(other => other.key === value);
        if(!table && wanted && !player.isDead && inReach(wanted, player)) { sit(world, wanted, player, now); }
        return;
    }
    if(!table) { return; }
    const seat = table.seats.find(other => other?.player === player)!;
    if(action === 'leave') { leave(world, table, seat, now); }
    else if(action === 'chat') { chat(table, seat, value); }
    else if(action === 'vote') {
        // nur fuer das stimmen, was man selbst bezahlen kann
        if(table.phase !== 'vote' || !BUYINS.some(amount => String(amount) === value) || Number(value) > Gold.balance(player.name)) { return; }
        seat.vote = Number(value);
        if(taken(table).every(other => other.vote !== null)) { decide(world, table, now); } else { update(table, now); }
    }
    else if(['fold', 'check', 'call', 'raise', 'allin'].includes(action)) { act(world, table, seat, action, value, now); }
}

function tick(world: World, now: number) {
    for(const table of tables(world)) {
        for(const seat of taken(table)) {
            if(!present(world, seat.player) || seat.player.isDead || seat.player.frog) { leave(world, table, seat, now); }
        }
        if(!table.deadline || now < table.deadline) { continue; }
        if(table.phase === 'vote') {
            decide(world, table, now);
        } else if(table.phase === 'wait') {
            startHand(world, table, now);
        } else if(table.phase === 'result') {
            for(const seat of taken(table)) { if(!seat.chips) { drop(world, table, seat, 'busted'); } }
            table.phase = 'wait';
            if(taken(table).length >= 2) { startHand(world, table, now); continue; }
            clearHand(table);
            table.deadline = 0;
            idle(table, now);
            update(table, now);
        } else {
            // Zeit um: schieben, wenn es nichts kostet, sonst passen
            const seat = table.seats[table.turn]!, missed = seat.idle + 1;
            act(world, table, seat, seat.bet < table.currentBet ? 'fold' : 'check', '', now);
            seat.idle = missed;
            if(missed >= IDLE_TURNS) { leave(world, table, seat, now, 'idle'); }
        }
    }
}

const api = {handle, tick, tables, evaluate, bestCards, reason, category, payouts, winner, blinds, shuffle, BUYINS, SEATS, VOTE_MS, TURN_MS, RESULT_MS, PAUSE_MS, LEVEL_MS, IDLE_TURNS};
module.exports = api;
export type Api = typeof api;
