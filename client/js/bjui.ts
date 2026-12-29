// Black Jack im Saloon: Antippen des Tischs, das Spielfenster und die Regeln auf der Pergamentrolle.
// Karten, Einsaetze und Ausgang kommen vom Server.
import GameClient from './gameclient.js';
import {showRules, closeRules, infoRibbon} from './scroll.js';
import type {GameClient as Client} from './gameclient.js';
import type {Game} from './game.js';
import type {BlackjackView, BlackjackSeat} from '../../shared/js/protocol.js';

type State = Extract<BlackjackView, {kind: 'state'}>;
type Spot = {x: number; y: number};
type Table = Spot & {home: {room: {x: number; y: number; w: number; h: number}}};

const SUITS = [
    // Pik, Herz, Karo, Kreuz
    ['...#...', '..###..', '.#####.', '#######', '##.#.##', '...#...', '..###..'],
    ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
    ['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...'],
    ['..###..', '..###..', '##.#.##', '#######', '##.#.##', '...#...', '..###..']
];
const SUIT_NAMES = ['Pik', 'Herz', 'Karo', 'Kreuz'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K'];
const RULES: [string, string][] = [
    ['Ziel', 'Näher an 21 als die Bank, aber nicht darüber.'],
    ['Karten', '2 bis 10 zählen ihre Zahl, Bube, Dame, König zählen 10, das Ass 1 oder 11.'],
    ['Einsatz', '10, 25 oder 50 Gold aus deinem Spielgold. Mit weniger als 10 Gold spielst du gratis mit, ohne Gewinn.'],
    ['Geben', 'Jeder bekommt zwei Karten, die Bank eine offene und eine verdeckte.'],
    ['Karte', 'Noch eine Karte ziehen. Über 21 ist der Einsatz weg.'],
    ['Halten', 'Keine Karte mehr.'],
    ['Verdoppeln', 'Nur mit den ersten zwei Karten: Einsatz mal zwei, genau eine Karte.'],
    ['Bank', 'Zieht bis 16 und hält ab 17. Hat sie Black Jack, ist die Runde sofort vorbei.'],
    ['Gewinn', 'Sieg 1:1, Black Jack (Ass und 10er-Karte) 3:2, aufgerundet. Gleichstand: Einsatz zurück.'],
    ['Zeit', '20 Sekunden je Zug, sonst hältst du. Wer nach dem Geben aufsteht, verliert den Einsatz.']
];

let client: Client | null = null, game: Game | null = null;
let mode: 'closed' | 'table' | 'seat' = 'closed';
let state: State | null = null, since = 0, timer = 0, walking = 0, sure = 0;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
    const node = document.createElement(tag);
    if(className) { node.className = className; }
    if(text !== undefined) { node.textContent = text; }
    return node;
}

function button(text: string, action: () => void, className = '') {
    const node = element('button', 'bq-bj-button ' + className, text);
    node.type = 'button';
    node.addEventListener('click', event => { event.stopPropagation(); action(); });
    return node;
}

const send = (action: string, value = '') => { client?.sendMessage([Types.Messages.BLACKJACK, action, value]); };

function root() {
    let node = document.getElementById('bq-bj');
    if(node) { return node; }
    node = element('div');
    node.id = 'bq-bj';
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-label', 'Black Jack');
    // Eingaben auf dem Fenster duerfen das Spiel nicht steuern
    ['click', 'mousedown', 'pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(type => {
        node!.addEventListener(type, event => {
            event.stopPropagation();
            if(type === 'contextmenu') { event.preventDefault(); }
        });
    });
    window.addEventListener('keydown', keys, true);
    window.addEventListener('keypress', keys, true);
    node.appendChild(element('div', 'bq-bj-panel'));
    document.body.appendChild(node);
    return node;
}

// Solange das Fenster offen ist, bekommt das Spiel keine Tasten.
function keys(event: KeyboardEvent) {
    if(mode === 'closed') { return; }
    event.stopPropagation();
    if(event.key === 'Escape' && event.type === 'keydown') {
        if(document.querySelector('#bq-bj .bq-bj-rules')) { closeRules(); }
        else if(mode === 'table') { close(); }
    }
}

function open(next: 'table' | 'seat') {
    const node = root();
    if(mode === 'closed') { game?.controls?.reset(true); }
    mode = next;
    // nicht 'bq-bj-seat': so heisst ein Sitzfeld, dessen Rahmen sonst um das ganze Fenster laege
    node.className = 'open bq-bj-' + (next === 'seat' ? 'seated' : next);
    const panel = node.querySelector<HTMLElement>('.bq-bj-panel')!;
    panel.textContent = '';
    return panel;
}

function close() {
    mode = 'closed';
    state = null;
    window.clearInterval(timer);
    closeRules();
    const node = document.getElementById('bq-bj');
    if(node) { node.className = ''; node.querySelector('.bq-bj-panel')!.textContent = ''; }
}

// --- Karten ---
function suit(index: number) {
    const canvas = element('canvas', 'bq-bj-suit');
    canvas.width = 7;
    canvas.height = 7;
    const context = canvas.getContext('2d');
    if(context) {
        context.fillStyle = index === 1 || index === 2 ? '#b02a2a' : '#1d1a22';
        SUITS[index]!.forEach((line, y) => { [...line].forEach((dot, x) => { if(dot === '#') { context.fillRect(x, y, 1, 1); } }); });
    }
    return canvas;
}

export function card(value: number) {
    const node = element('span', 'bq-bj-card');
    if(value < 0) {
        node.classList.add('back');
        node.setAttribute('aria-label', 'verdeckte Karte');
        return node;
    }
    const rank = RANKS[value % 13]!, kind = Math.floor(value / 13);
    node.setAttribute('aria-label', SUIT_NAMES[kind] + ' ' + rank);
    node.appendChild(element('b', kind === 1 || kind === 2 ? 'red' : '', rank));
    node.appendChild(suit(kind));
    return node;
}

function hand(cards: number[]) {
    const row = element('div', 'bq-bj-hand');
    cards.forEach(value => row.appendChild(card(value)));
    return row;
}

// --- Fenster ---
function seatLine(seat: BlackjackSeat, phase: State['phase']) {
    const stake = seat.bet === null ? '' : seat.bet ? 'Einsatz ' + seat.bet : 'gratis';
    if(phase === 'bet') { return seat.bet === null ? 'überlegt …' : stake; }
    if(!seat.cards.length) { return 'wartet auf die nächste Runde'; }
    if(phase === 'play') { return (seat.status === 'bust' ? 'Überkauft · ' : seat.status === 'stand' ? 'hält · ' : '') + stake; }
    const word = {bj: 'Black Jack!', win: 'gewonnen', push: 'gleich', lose: 'verloren', bust: 'überkauft'}[seat.status as 'bj'] || '';
    return word + (seat.gain ? ' ' + (seat.gain > 0 ? '+' : '−') + Math.abs(seat.gain) : '');
}

function statusText() {
    if(!state) { return ''; }
    const left = Math.max(0, Math.ceil((state.left - (performance.now() - since)) / 1000)), mine = state.seats[state.you]!;
    if(state.phase === 'bet') {
        if(mine.bet !== null) { return 'Warte auf die anderen … ' + (state.left ? left + ' s' : ''); }
        return 'Mach deinen Einsatz!' + (state.left ? ' ' + left + ' s' : '');
    }
    if(state.phase === 'play') {
        if(state.turn === state.you) { return 'Du bist am Zug – ' + left + ' s'; }
        return (state.seats[state.turn]?.name || 'Die Bank') + ' ist am Zug – ' + left + ' s';
    }
    if(!mine.cards.length) { return 'Die nächste Runde beginnt gleich.'; }
    return ({bj: 'Black Jack! Du gewinnst.', win: 'Du gewinnst.', push: 'Gleichstand.', lose: 'Die Bank gewinnt.', bust: 'Über 21 – die Bank gewinnt.'} as Record<string, string>)[mine.status] || '';
}

function tickStatus() {
    const line = document.querySelector('#bq-bj .bq-bj-status');
    if(line && mode === 'seat') { line.textContent = statusText(); }
}

function header(panel: HTMLElement, gold?: number) {
    const head = element('div', 'bq-bj-head');
    head.appendChild(element('span', 'bq-bj-title', 'Black Jack'));
    if(gold !== undefined) { head.appendChild(element('span', 'bq-bj-gold', 'Gold: ' + gold)); }
    head.appendChild(infoRibbon(() => showRules(root(), 'Black Jack – die Regeln', RULES)));
    panel.appendChild(head);
}

function showTable(view: Extract<BlackjackView, {kind: 'table'}>) {
    const panel = open('table'), row = element('div', 'bq-bj-row'), full = view.names.length >= view.seats;
    header(panel);
    panel.appendChild(element('div', 'bq-bj-text', view.names.length ?
        'Am Tisch: ' + view.names.join(', ') + (full ? '. Alle Plätze sind belegt.' : '.') : 'Der Tisch ist frei. Einsatz: 10, 25 oder 50 Gold.'));
    if(!full) { row.appendChild(button('Hinsetzen', () => send('sit', view.table))); }
    row.appendChild(button('Schließen', close, 'bq-bj-close'));
    panel.appendChild(row);
}

function showState(view: State) {
    const fresh = mode !== 'seat';
    state = view;
    since = performance.now();
    const panel = open('seat');
    if(fresh) {
        sure = 0;
        window.clearInterval(timer);
        timer = window.setInterval(tickStatus, 250);
    }
    header(panel, view.gold);
    const bank = element('div', 'bq-bj-bank');
    bank.appendChild(element('div', 'bq-bj-name', 'Bank' + (view.dealer.length ? ' · ' + view.dealerTotal : '')));
    bank.appendChild(hand(view.dealer));
    panel.appendChild(bank);
    const seats = element('div', 'bq-bj-seats');
    view.seats.forEach((seat, i) => {
        const box = element('div', 'bq-bj-seat' + (seat ? '' : ' empty') + (i === view.you ? ' me' : '') + (i === view.turn ? ' turn' : ''));
        if(seat) {
            box.appendChild(element('div', 'bq-bj-name', (i === view.you ? 'Du' : seat.name) + (seat.cards.length ? ' · ' + seat.total : '')));
            box.appendChild(hand(seat.cards));
            box.appendChild(element('div', 'bq-bj-bet', seatLine(seat, view.phase)));
        } else {
            box.appendChild(element('div', 'bq-bj-name', 'frei'));
        }
        seats.appendChild(box);
    });
    panel.appendChild(seats);
    panel.appendChild(element('div', 'bq-bj-status', statusText()));

    const actions = element('div', 'bq-bj-row'), mine = view.seats[view.you]!;
    // nach einem Tipp bis zur Antwort nichts doppelt schicken
    const once = (action: string, value = '') => () => {
        actions.querySelectorAll('button').forEach(node => { node.disabled = true; });
        send(action, value);
    };
    if(view.phase === 'bet' && mine.bet === null) {
        if(view.gold < 10) {
            actions.appendChild(button('Gratis mitspielen', once('bet', '0')));
        } else {
            for(const stake of [10, 25, 50]) {
                const node = button(stake + ' Gold', once('bet', String(stake)));
                node.disabled = stake > view.gold;
                actions.appendChild(node);
            }
        }
    } else if(view.phase === 'play' && view.turn === view.you) {
        actions.appendChild(button('Karte', once('hit')));
        actions.appendChild(button('Halten', once('stand')));
        const double = button('Verdoppeln', once('double'));
        double.disabled = !view.canDouble;
        actions.appendChild(double);
    }
    panel.appendChild(actions);

    // Mitten in der Runde kostet Aufstehen den Einsatz: dann erst nachfragen.
    const atStake = view.phase === 'play' && mine.cards.length > 0 && Boolean(mine.bet);
    const leave = button(atStake && Date.now() - sure < 3000 ? 'Wirklich? Einsatz weg!' : 'Aufstehen', () => {
        const staked = state?.phase === 'play' && state.seats[state.you]!.cards.length > 0 && Boolean(state.seats[state.you]!.bet);
        if(!staked || Date.now() - sure < 3000) { send('leave'); return; }
        sure = Date.now();
        leave.textContent = 'Wirklich? Einsatz weg!';
        window.setTimeout(() => { leave.textContent = 'Aufstehen'; }, 3000);
    }, 'bq-bj-leave');
    panel.appendChild(leave);
}

function receive(view: BlackjackView) {
    if(view.kind === 'table') { showTable(view); }
    else if(view.kind === 'up') { close(); }
    else if(view.kind === 'state') { showState(view); }
}

GameClient.prototype.receiveBlackjack = function(this: Client, data) {
    client = this;
    receive(data[1]);
};

// --- Tisch in der Bar antippen ---
function tableAt(current: Game, pos: Spot): Table | null {
    for(const home of current.map?.homes || []) {
        const table = home.items.find(item => item[0] === 'bjtable');
        if(!table) { continue; }
        const [, x, y] = table;
        // Tisch (drei Felder), Geberin dahinter und die Hocker
        const hit = (pos.y === y && pos.x >= x && pos.x <= x + 2) ||
            home.items.some(([name, i, j]) => (name === 'bj_seat' || name === 'dealer') && i === pos.x && j === pos.y);
        if(hit) { return {x: x + 1, y, home}; }
    }
    return null;
}

function near(current: Game, table: Table) {
    const player = current.player!, room = table.home.room;
    return player.gridX >= room.x && player.gridX < room.x + room.w && player.gridY >= room.y && player.gridY <= room.y + room.h &&
        Math.abs(player.gridX - table.x) <= 3 && Math.abs(player.gridY - table.y) <= 3;
}

// true: der Tipp galt dem Kartentisch
function tap(current: Game): boolean {
    window.clearInterval(walking);
    if(!current.started || !current.player || current.player.isDead || !current.client) { return false; }
    const table = tableAt(current, current.getMouseGridPosition());
    if(!table) { return false; }
    game = current;
    client = current.client;
    const look = () => send('look', (table.x - 1) + ',' + table.y);
    if(near(current, table)) { look(); return true; }
    current.makePlayerGoTo(table.x, table.y + 1);
    let tries = 0;
    walking = window.setInterval(() => {
        tries += 1;
        const player = current.player;
        if(player && !player.isMoving() && near(current, table)) { window.clearInterval(walking); look(); }
        else if(tries > 60 || !player || player.isDead || (tries > 5 && !player.isMoving())) { window.clearInterval(walking); }
    }, 150);
    return true;
}

export default {tap, close};
