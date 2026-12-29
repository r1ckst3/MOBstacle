// Pokertisch in der Taverne: Antippen setzt einen dazu; Fenster mit Tisch und Tischchat, Regeln auf der Rolle.
// Karten, Chips und Ausgang kommen vom Server.
import GameClient from './gameclient.js';
import {card} from './bjui.js';
import {showRules, closeRules, infoRibbon} from './scroll.js';
import type {GameClient as Client} from './gameclient.js';
import type {Game} from './game.js';
import type {PokerView, PokerSeat, PokerOutcome} from '../../shared/js/protocol.js';

type State = Extract<PokerView, {kind: 'state'}>;
type Spot = {x: number; y: number};
type Table = Spot & {home: {room: {x: number; y: number; w: number; h: number}}};

const BUYINS = [25, 50, 100, 250, 500, 1000];
const HANDS = ['Höchste Karte', 'Ein Paar', 'Zwei Paare', 'Drilling', 'Straße', 'Flush', 'Full House', 'Vierling', 'Straight Flush', 'Royal Flush'];
const RULES: [string, string][] = [
    ['Ziel', 'Mit zwei eigenen und fünf gemeinsamen Karten das beste Blatt aus fünf Karten bilden.'],
    ['Buy-in', 'Zu Beginn stimmt der Tisch ab. Die meisten Stimmen gewinnen, bei Gleichstand der kleinere Betrag. Wer ihn nicht hat, steht auf.'],
    ['Blinds', 'Links vom Geber werden zwei Pflichteinsätze gesetzt. Alle 5 Minuten steigen sie.'],
    ['Dazukommen', 'Jederzeit möglich. Bei der nächsten Hand zahlst du den Big Blind.'],
    ['Ablauf', 'Zwei verdeckte Karten, dann drei offene (Flop), eine (Turn) und noch eine (River). Nach jedem Schritt wird gesetzt.'],
    ['Züge', 'Passen, schieben, mitgehen, erhöhen oder All-in. Erhöht wird mindestens um die letzte Erhöhung.'],
    ['All-in', 'Wer alles setzt, gewinnt nur den Topf, an dem er beteiligt ist. Der Rest bildet Nebentöpfe.'],
    ['Blätter', 'Von oben: Royal Flush, Straight Flush, Vierling, Full House, Flush, Straße, Drilling, Zwei Paare, Ein Paar, Höchste Karte.'],
    ['Zeit', '30 Sekunden je Zug, sonst wird geschoben oder gepasst. Nach drei verschlafenen Zügen wird dein Platz frei.'],
    ['Gold', 'Beim Aufstehen bekommst du deine Chips als Gold zurück. Was schon im Topf liegt, bleibt dort.']
];
const GONE = {gold: 'Dein Gold reicht nicht für den Buy-in.', busted: 'Deine Chips sind aufgebraucht.', idle: 'Du hast dreimal nicht gezogen, dein Platz ist wieder frei.'};
const REFUSED = {full: 'Alle Plätze sind belegt.', gold: 'Dein Gold reicht nicht für den Buy-in.', busy: 'Du kannst dich gerade nicht setzen.'};

let client: Client | null = null, game: Game | null = null;
let mode: 'closed' | 'notice' | 'seat' = 'closed';
let state: State | null = null, since = 0, timer = 0, walking = 0, amount = '';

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

const send = (action: string, value = '') => { client?.sendMessage([Types.Messages.POKER, action, value]); };

function root() {
    let node = document.getElementById('bq-pk');
    if(node) { return node; }
    node = element('div');
    node.id = 'bq-pk';
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-label', 'Poker');
    // Eingaben auf dem Fenster duerfen das Spiel nicht steuern
    ['click', 'mousedown', 'pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(type => {
        node!.addEventListener(type, event => {
            event.stopPropagation();
            if(type === 'contextmenu') { event.preventDefault(); }
        });
    });
    window.addEventListener('keydown', keys, true);
    window.addEventListener('keypress', keys, true);
    node.appendChild(element('div', 'bq-pk-panel'));
    document.body.appendChild(node);
    return node;
}

// Solange das Fenster offen ist, bekommt das Spiel keine Tasten.
function keys(event: KeyboardEvent) {
    if(mode === 'closed') { return; }
    event.stopPropagation();
    if(event.key === 'Escape' && event.type === 'keydown') {
        if(document.querySelector('#bq-pk .bq-bj-rules')) { closeRules(); }
        else if(mode === 'notice') { close(); }
    }
}

function open(next: 'notice' | 'seat') {
    const node = root(), panel = node.querySelector<HTMLElement>('.bq-pk-panel')!;
    if(mode === 'closed') { game?.controls?.reset(true); }
    if(mode !== next) {
        closeRules();
        panel.textContent = '';
        panel.appendChild(element('div', 'bq-pk-main'));
        // der Chat bleibt stehen, waehrend der Tisch neu gezeichnet wird
        if(next === 'seat') { panel.appendChild(chatBox()); }
    }
    mode = next;
    // nicht 'bq-pk-seat': so heisst ein Sitzfeld, dessen Rahmen sonst um das ganze Fenster laege
    node.className = 'open bq-pk-' + (next === 'seat' ? 'seated' : next);
    const main = panel.querySelector<HTMLElement>('.bq-pk-main')!;
    main.textContent = '';
    return main;
}

function close() {
    mode = 'closed';
    state = null;
    amount = '';
    window.clearInterval(timer);
    closeRules();
    const node = document.getElementById('bq-pk');
    if(node) { node.className = ''; node.querySelector('.bq-pk-panel')!.textContent = ''; }
}

// --- Tischchat ---
function chatBox() {
    const box = element('div', 'bq-pk-chat'), log = element('div', 'bq-pk-log'), form = element('form', 'bq-pk-form');
    const input = element('input', 'bq-pk-input');
    input.type = 'text';
    input.maxLength = 120;
    input.placeholder = 'Nachricht …';
    input.setAttribute('aria-label', 'Nachricht …');
    input.autocomplete = 'off';
    const submit = element('button', 'bq-bj-button', 'Senden');
    submit.type = 'submit';
    form.appendChild(input);
    form.appendChild(submit);
    form.addEventListener('submit', event => {
        event.preventDefault();
        const text = input.value.trim();
        if(text) { send('chat', text); input.value = ''; }
    });
    box.appendChild(log);
    box.appendChild(form);
    return box;
}

function chatLine(name: string, text: string) {
    const log = document.querySelector('#bq-pk .bq-pk-log');
    if(!log) { return; }
    const line = element('div', '', name ? name + ': ' + text : text);
    // Spielerchat wird nicht uebersetzt
    if(name) { line.setAttribute('data-notranslate', ''); }
    log.appendChild(line);
    while(log.childElementCount > 50) { log.firstElementChild!.remove(); }
    log.scrollTop = log.scrollHeight;
}

// --- Tisch ---
function cards(values: number[], slots = 0) {
    const row = element('div', 'bq-bj-hand');
    values.forEach(value => row.appendChild(card(value)));
    for(let i = values.length; i < slots; i += 1) { row.appendChild(element('span', 'bq-pk-slot')); }
    return row;
}

const seconds = (left: number) => Math.max(0, Math.ceil((left - (performance.now() - since)) / 1000));

function statusText() {
    if(!state) { return ''; }
    const me = state.seats[state.you]!;
    if(state.phase === 'vote') { return 'Wie hoch ist der Buy-in? Stimmt ab! ' + seconds(state.left) + ' s'; }
    if(state.phase === 'wait') {
        return state.seats.filter(Boolean).length < 2 ? 'Warte auf einen Mitspieler …' : 'Die nächste Hand beginnt gleich.';
    }
    if(state.phase === 'result') {
        return 'Die nächste Hand beginnt gleich.';
    }
    if(me.status === 'wait') { return 'Du bist ab der nächsten Hand dabei.'; }
    if(state.turn === state.you) { return 'Du bist am Zug – ' + seconds(state.left) + ' s'; }
    return (state.seats[state.turn]?.name || '') + ' ist am Zug – ' + seconds(state.left) + ' s';
}

function tickStatus() {
    const line = document.querySelector('#bq-pk .bq-bj-status');
    if(line && mode === 'seat') { line.textContent = statusText(); }
}

function header(main: HTMLElement, view?: State) {
    const head = element('div', 'bq-pk-head');
    head.appendChild(element('span', 'bq-bj-title', 'Poker'));
    if(view?.buyin) { head.appendChild(element('span', 'bq-bj-gold', 'Buy-in ' + view.buyin)); }
    if(view?.blinds) { head.appendChild(element('span', 'bq-bj-gold', 'Blinds ' + view.blinds[0] + '/' + view.blinds[1])); }
    if(view) { head.appendChild(element('span', 'bq-bj-gold', 'Gold: ' + view.gold)); }
    head.appendChild(infoRibbon(() => showRules(root(), 'Texas Hold’em – die Regeln', RULES)));
    main.appendChild(head);
}

function seatBox(view: State, seat: PokerSeat | null, i: number) {
    const box = element('div', 'bq-pk-seat' + (seat ? '' : ' empty') + (i === view.you ? ' me' : '') + (i === view.turn ? ' turn' : '') +
        (seat?.status === 'fold' ? ' folded' : '') + (seat?.won ? ' won' : ''));
    if(!seat) { box.appendChild(element('div', 'bq-pk-name', 'frei')); return box; }
    const name = element('div', 'bq-pk-name', i === view.you ? 'Du' : seat.name);
    box.appendChild(name);
    const chips = element('div', 'bq-pk-chips', view.buyin ? seat.chips + ' Chips' : seat.voted ? 'hat gestimmt' : view.phase === 'vote' ? 'überlegt …' : '');
    if(i === view.button && view.phase !== 'vote') { box.appendChild(element('span', 'bq-pk-dealer', 'G')); }
    box.appendChild(chips);
    box.appendChild(cards(seat.cards));
    const note = seat.won ? '+' + seat.won : seat.status === 'fold' ? 'passt' : seat.status === 'allin' ? 'All-in' : seat.bet ? 'Einsatz ' + seat.bet : '';
    box.appendChild(element('div', 'bq-bj-bet', note));
    if(seat.rank !== null) { box.appendChild(element('div', 'bq-pk-rank', HANDS[seat.rank]!)); }
    return box;
}

// Kartenwert 2..14 so, wie er auf der Karte steht
const face = (value: number) => ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K', 'A'][value - 2]!;

function reasonText(result: PokerOutcome & {kind: 'win' | 'split'}) {
    const why = result.reason;
    if(!why) { return ''; }
    if(why.type === 'higher') { return HANDS[result.rank]! + ' schlägt ' + HANDS[why.rank]! + ' von ' + why.name; }
    const values = face(why.mine) + ' gegen ' + face(why.theirs) + ' von ' + why.name;
    return (why.type === 'value' ? 'Gleiche Kombination, höherer Wert: ' : 'Gleiche Kombination, Beikarte entscheidet: ') + values;
}

// Am Ende der Hand: wer was bekommt, womit und warum
function outcomeBox(view: State) {
    const box = element('div', 'bq-pk-outcome');
    const mine = view.seats[view.you]!.name;
    view.outcome.forEach(result => {
        const you = result.name === mine;
        const head = result.kind === 'back'
            ? 'Topf ohne Gegner: ' + result.name + ' bekommt ' + result.amount + ' Chips'
            : you ? 'Du gewinnst ' + result.amount + ' Chips' : result.name + ' gewinnt ' + result.amount + ' Chips';
        box.appendChild(element('div', 'bq-pk-winner', head));
        if(result.kind === 'fold') {
            box.appendChild(element('div', '', 'Alle anderen sind ausgestiegen, die Karten bleiben verdeckt.'));
        } else if(result.kind === 'win' || result.kind === 'split') {
            box.appendChild(element('div', 'bq-pk-rank', HANDS[result.rank]!));
            box.appendChild(cards(result.cards));
            if(result.kind === 'split') { box.appendChild(element('div', '', 'Gleich starke Blätter, der Topf wird geteilt.')); }
            const why = reasonText(result);
            if(why) { box.appendChild(element('div', '', why)); }
        }
    });
    return box;
}

function actionRow(view: State) {
    const actions = element('div', 'bq-bj-row');
    // nach einem Tipp bis zur Antwort nichts doppelt schicken
    const once = (action: string, value = '') => () => {
        actions.querySelectorAll('button').forEach(node => { node.disabled = true; });
        send(action, value);
    };
    if(view.phase === 'vote') {
        BUYINS.forEach((stake, i) => {
            const node = button(stake + ' Gold' + (view.votes[i] ? ' · ' + view.votes[i] : ''), () => send('vote', String(stake)),
                view.vote === stake ? 'chosen' : '');
            node.disabled = stake > view.gold;
            node.setAttribute('aria-pressed', String(view.vote === stake));
            actions.appendChild(node);
        });
    } else if(view.phase === 'play' && view.turn === view.you) {
        actions.appendChild(button('Passen', once('fold')));
        actions.appendChild(view.toCall ? button('Mitgehen ' + view.toCall, once('call')) : button('Schieben', once('check')));
        if(view.canRaise) {
            const input = element('input', 'bq-pk-amount');
            input.type = 'number';
            input.inputMode = 'numeric';
            input.min = String(view.minRaise);
            input.max = String(view.maxRaise);
            input.value = amount && Number(amount) >= view.minRaise && Number(amount) <= view.maxRaise ? amount : String(view.minRaise);
            input.setAttribute('aria-label', 'Erhöhen auf');
            input.addEventListener('input', () => { amount = input.value; });
            actions.appendChild(input);
            actions.appendChild(button('Erhöhen', () => once('raise', String(Math.floor(Number(input.value))))()));
            actions.appendChild(button('All-in', once('allin')));
        }
    }
    return actions;
}

function showState(view: State) {
    const fresh = mode !== 'seat';
    if(view.phase !== 'play' || view.turn !== view.you) { amount = ''; }
    state = view;
    since = performance.now();
    const main = open('seat');
    if(fresh) {
        window.clearInterval(timer);
        timer = window.setInterval(tickStatus, 250);
    }
    header(main, view);
    const seats = element('div', 'bq-pk-seats');
    view.seats.forEach((seat, i) => seats.appendChild(seatBox(view, seat, i)));
    main.appendChild(seats);
    const middle = element('div', 'bq-pk-board');
    middle.appendChild(cards(view.board, 5));
    middle.appendChild(element('div', 'bq-pk-pot', 'Topf: ' + view.pot));
    main.appendChild(middle);
    if(view.outcome.length) { main.appendChild(outcomeBox(view)); }
    else if(view.hand !== null) { main.appendChild(element('div', 'bq-pk-mine', 'Dein Blatt: ' + HANDS[view.hand]!)); }
    main.appendChild(element('div', 'bq-bj-status', statusText()));
    main.appendChild(actionRow(view));
    main.appendChild(button('Aufstehen', () => send('leave'), 'bq-bj-leave'));
}

function notice(text: string, names: string[] = []) {
    window.clearInterval(timer);
    const main = open('notice');
    header(main);
    if(names.length) { main.appendChild(element('div', 'bq-pk-names', 'Am Tisch: ' + names.join(', ') + '.')); }
    main.appendChild(element('div', 'bq-pk-text', text));
    main.appendChild(button('Schließen', close));
}

function receive(view: PokerView) {
    if(view.kind === 'state') { showState(view); }
    else if(view.kind === 'chat') { chatLine(view.name, view.text); }
    else if(view.kind === 'table') { notice(REFUSED[view.reason], view.names); }
    else if(view.reason) { notice(GONE[view.reason]); }
    else { close(); }
}

GameClient.prototype.receivePoker = function(this: Client, data) {
    client = this;
    receive(data[1]);
};

// --- Tisch in der Taverne antippen ---
function tableAt(current: Game, pos: Spot): Table | null {
    for(const home of current.map?.homes || []) {
        const table = home.items.find(item => item[0] === 'pk_table');
        if(!table) { continue; }
        const [, x, y] = table;
        // Tisch (drei Felder) und seine Stuehle
        const hit = (pos.y === y && pos.x >= x && pos.x <= x + 2) ||
            home.items.some(([name, i, j]) => (name === 'pk_seat' || name === 'pk_dealer') && i === pos.x && j === pos.y);
        if(hit) { return {x: x + 1, y, home}; }
    }
    return null;
}

function near(current: Game, table: Table) {
    const player = current.player!, room = table.home.room;
    return player.gridX >= room.x && player.gridX < room.x + room.w && player.gridY >= room.y && player.gridY <= room.y + room.h &&
        Math.abs(player.gridX - table.x) <= 3 && Math.abs(player.gridY - table.y) <= 3;
}

// true: der Tipp galt dem Pokertisch
function tap(current: Game): boolean {
    window.clearInterval(walking);
    if(!current.started || !current.player || current.player.isDead || !current.client) { return false; }
    const table = tableAt(current, current.getMouseGridPosition());
    if(!table) { return false; }
    game = current;
    client = current.client;
    const join = () => send('sit', (table.x - 1) + ',' + table.y);
    if(near(current, table)) { join(); return true; }
    current.makePlayerGoTo(table.x, table.y - 1);
    let tries = 0;
    walking = window.setInterval(() => {
        tries += 1;
        const player = current.player;
        if(player && !player.isMoving() && near(current, table)) { window.clearInterval(walking); join(); }
        else if(tries > 60 || !player || player.isDead || (tries > 5 && !player.isMoving())) { window.clearInterval(walking); }
    }, 150);
    return true;
}

export default {tap, close};
