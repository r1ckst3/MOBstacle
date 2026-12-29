// Schach: Antippen des Bretts in der Stube, Platz nehmen und das grosse Spielbrett. Regeln und Uhren kommen vom Server.
import GameClient from './gameclient.js';
import {showRules, closeRules, infoRibbon} from './scroll.js';
import type {GameClient as Client} from './gameclient.js';
import type {Game} from './game.js';
import type {ChessView} from '../../shared/js/protocol.js';

type GameView = Extract<ChessView, {kind: 'game'}>;
type OverView = Extract<ChessView, {kind: 'over'}>;
type Spot = {x: number; y: number};
type Board = Spot & {home: {room: {x: number; y: number; w: number; h: number}}};

// Eigene Figuren als Pixelbilder ('#' = Figur, der Rand kommt beim Zeichnen dazu).
const ART: Record<string, string[]> = {
    P: ['', '', '', '.....##.....', '....####....', '....####....', '.....##.....', '....####....', '.....##.....', '....####....', '...######...', '..########..', '..########..'],
    R: ['', '', '.##..##..##.', '.##..##..##.', '.##########.', '..########..', '...######...', '...######...', '...######...', '...######...', '..########..', '.##########.', '.##########.'],
    N: ['', '....#.#.....', '....####....', '...######...', '..##.#####..', '.##########.', '.##########.', '.###..#####.', '.....#####..', '....#####...', '...######...', '..########..', '.##########.'],
    B: ['.....##.....', '.....##.....', '....####....', '...##.###...', '...#.####...', '...######...', '....####....', '.....##.....', '....####....', '.....##.....', '...######...', '.##########.', '.##########.'],
    Q: ['.....##.....', '.#...##...#.', '.##..##..##.', '.##.####.##.', '..#.####.#..', '..########..', '...######...', '....####....', '....####....', '...######...', '..########..', '.##########.', '.##########.'],
    K: ['.....##.....', '...######...', '.....##.....', '..##.##.##..', '.##########.', '.##########.', '..########..', '...######...', '....####....', '...######...', '..########..', '.##########.', '.##########.']
};
const REASONS: Record<string, string> = {
    mate: 'Schachmatt', stalemate: 'Patt', repetition: 'Dreimal dieselbe Stellung', fifty: '50-Züge-Regel',
    material: 'Zu wenig Material zum Mattsetzen', time: 'Die Zeit ist abgelaufen', resign: 'Aufgabe', gone: 'Der Gegner ist fort'
};

let client: Client | null = null, game: Game | null = null;
let mode: 'closed' | 'table' | 'wait' | 'game' | 'over' = 'closed';
let state: GameView | null = null, since = 0, selected = -1, timer = 0, walking = 0;
let chatLines: [string, string][] = [];

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
    const node = document.createElement(tag);
    if(className) { node.className = className; }
    if(text !== undefined) { node.textContent = text; }
    return node;
}

function button(text: string, action: () => void, className = '') {
    const node = element('button', 'bq-chess-button ' + className, text);
    node.type = 'button';
    node.addEventListener('click', event => { event.stopPropagation(); action(); });
    return node;
}

const send = (action: string, value = '') => { client?.sendMessage([Types.Messages.CHESS, action, value]); };

function root() {
    let node = document.getElementById('bq-chess');
    if(node) { return node; }
    node = element('div');
    node.id = 'bq-chess';
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-label', 'Schach');
    // Eingaben auf dem Schachfenster duerfen das Spiel nicht steuern; ein Tipp daneben hebt die Auswahl auf.
    ['click', 'mousedown', 'pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(type => {
        node!.addEventListener(type, event => {
            event.stopPropagation();
            if(type === 'contextmenu') { event.preventDefault(); }
            if(type === 'click' && selected >= 0) { selected = -1; paint(); }
        });
    });
    window.addEventListener('keydown', keys, true);
    window.addEventListener('keypress', keys, true);
    window.visualViewport?.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('scroll', fit);
    document.body.appendChild(node);
    return node;
}

// Die Handytastatur verkleinert nur den sichtbaren Ausschnitt: das Fenster folgt ihm, damit die Eingabe sichtbar bleibt.
function fit() {
    const node = document.getElementById('bq-chess'), view = window.visualViewport;
    if(!node || !view || mode === 'closed') { return; }
    node.style.top = view.offsetTop + 'px';
    node.style.bottom = 'auto';
    node.style.height = view.height + 'px';
    node.style.setProperty('--bq-vh', view.height + 'px');
    const log = node.querySelector('.bq-chess-chat');
    if(log) { log.scrollTop = log.scrollHeight; }
}

// Solange das Fenster offen ist, bekommt das Spiel keine Tasten (im Chatfeld wird normal getippt, Enter sendet).
function keys(event: KeyboardEvent) {
    if(mode === 'closed') { return; }
    event.stopPropagation();
    if(event.key === 'Escape' && event.type === 'keydown') {
        if(closeRules()) { return; }
        if(mode === 'wait') { send('stand'); }
        else if(mode === 'game') { selected = -1; paint(); }
        else { close(); }
    }
}

function open(next: typeof mode) {
    const node = root();
    mode = next;
    node.className = 'open bq-chess-' + next;
    node.textContent = '';
    game?.controls?.reset(true);
    fit();
    return node;
}

function close() {
    mode = 'closed';
    selected = -1;
    state = null;
    window.clearInterval(timer);
    const node = document.getElementById('bq-chess');
    if(node) { node.className = ''; node.textContent = ''; }
}

const RULES: [string, string][] = [
    ['Ziel', 'Den König des Gegners schachmatt setzen.'],
    ['Farben', 'Wer Weiß spielt, wird ausgelost. Weiß beginnt.'],
    ['Ziehen', 'Erst die Figur antippen, dann eines der grünen Felder.'],
    ['Zeit', '5 Minuten für die ganze Partie. Läuft deine Uhr ab, hast du verloren. Kann der Gegner nicht mehr mattsetzen, ist es unentschieden.'],
    ['Unentschieden', 'Patt, dreimal dieselbe Stellung, 50-Züge-Regel oder zu wenig Material.'],
    ['Aufgeben', 'Wer aufgibt oder fortgeht, verliert. Bevor beide zweimal gezogen haben, zählt das nicht.']
];

const ribbon = () => infoRibbon(() => showRules(root(), 'Schach – die Regeln', RULES));

function card(next: 'table' | 'wait', title: string, text: string, buttons: HTMLElement[]) {
    const box = element('div', 'bq-chess-card'), row = element('div', 'bq-chess-row');
    box.appendChild(element('div', 'bq-chess-title', title));
    box.appendChild(element('div', 'bq-chess-text', text));
    buttons.forEach(node => row.appendChild(node));
    box.appendChild(row);
    box.appendChild(ribbon());
    open(next).appendChild(box);
}

// --- Spielfenster ---
function piece(letter: string) {
    const canvas = element('canvas', 'bq-chess-piece'), art = ART[letter.toUpperCase()]!, white = letter === letter.toUpperCase();
    canvas.width = 16;
    canvas.height = 16;
    const context = canvas.getContext('2d');
    if(!context) { return canvas; }
    const set = (x: number, y: number) => art[y]?.[x] === '#';
    for(let y = -1; y <= art.length; y += 1) {
        for(let x = -1; x <= 12; x += 1) {
            if(set(x, y)) { context.fillStyle = white ? (x > 6 ? '#e3d6b4' : '#fffaf0') : (x > 6 ? '#17141c' : '#3b3547'); }
            else if(set(x - 1, y) || set(x + 1, y) || set(x, y - 1) || set(x, y + 1)) { context.fillStyle = white ? '#2b1d14' : '#f1e6c8'; }
            else { continue; }
            context.fillRect(x + 2, y + 2, 1, 1);
        }
    }
    return canvas;
}

function layout() {
    const node = open('game'), main = element('div', 'bq-chess-main'), side = element('div', 'bq-chess-side');
    const wrap = element('div', 'bq-chess-wrap'), board = element('div', 'bq-chess-board');
    wrap.appendChild(board);
    const clock = (who: string) => {
        const line = element('div', 'bq-chess-player bq-chess-' + who);
        line.appendChild(element('span', 'bq-chess-name'));
        line.appendChild(element('span', 'bq-chess-clock'));
        return line;
    };
    const form = element('form', 'bq-chess-form'), input = element('input', 'bq-chess-input');
    input.type = 'text';
    input.maxLength = 120;
    input.placeholder = 'Nachricht …';
    input.autocomplete = 'off';
    const submit = element('button', 'bq-chess-button', 'Senden');
    submit.type = 'submit';
    // Tipp auf "Senden" laesst die Tastatur offen, sonst verrutscht der Knopf unter dem Finger.
    submit.addEventListener('pointerdown', event => event.preventDefault());
    form.appendChild(input);
    form.appendChild(submit);
    form.addEventListener('submit', event => {
        event.preventDefault();
        const text = input.value.trim();
        if(text && mode === 'game') { send('chat', text); input.value = ''; }
    });
    let sure = 0;
    const resign = button('Aufgeben', () => {
        // zweimal tippen, damit niemand aus Versehen aufgibt
        if(Date.now() - sure < 3000) { send('resign'); return; }
        sure = Date.now();
        resign.textContent = 'Wirklich aufgeben?';
        window.setTimeout(() => { resign.textContent = 'Aufgeben'; }, 3000);
    }, 'bq-chess-resign');
    side.appendChild(clock('them'));
    side.appendChild(element('div', 'bq-chess-status'));
    side.appendChild(element('div', 'bq-chess-chat'));
    side.appendChild(form);
    side.appendChild(clock('me'));
    side.appendChild(resign);
    main.appendChild(wrap);
    main.appendChild(side);
    main.appendChild(ribbon());
    node.appendChild(main);
    chatLines.forEach(line => addLine(line[0], line[1]));
}

const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T & HTMLElement>('#bq-chess ' + selector);

function squareName(i: number) { return 'abcdefgh'[i % 8]! + (Math.floor(i / 8) + 1); }

function choose(i: number) {
    if(!state || mode !== 'game') { return; }
    const from = selected >= 0 ? squareName(selected) : '';
    const moves = from ? state.moves.filter(move => move.startsWith(from + squareName(i))) : [];
    if(moves.length > 1) { promote(moves); return; }
    if(moves.length === 1) {
        selected = -1;
        state = {...state, moves: []};
        send('move', moves[0]!);
    } else {
        const letter = state.board[i]!, mine = letter !== '.' && (letter === letter.toUpperCase()) === (state.color === 'w');
        selected = mine && selected !== i ? i : -1;
    }
    paint();
}

function promote(moves: string[]) {
    const picker = element('div', 'bq-chess-promotion');
    picker.appendChild(element('div', 'bq-chess-text', 'Umwandeln in'));
    for(const move of moves) {
        const letter = move[4]!, choice = button('', () => {
            picker.remove();
            selected = -1;
            if(state) { state = {...state, moves: []}; }
            send('move', move);
            paint();
        }, 'bq-chess-choice');
        choice.setAttribute('aria-label', ({q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer'} as Record<string, string>)[letter]!);
        choice.appendChild(piece(state!.color === 'w' ? letter.toUpperCase() : letter));
        picker.appendChild(choice);
    }
    picker.addEventListener('click', event => event.stopPropagation());
    find('.bq-chess-wrap')!.appendChild(picker);
}

function drawBoard(board: string, color: 'w' | 'b', last: number[], check: number) {
    const node = find('.bq-chess-board')!;
    const from = selected >= 0 ? squareName(selected) : '';
    const targets = new Set(from && state ? state.moves.filter(move => move.startsWith(from)).map(move => move.slice(2, 4)) : []);
    node.textContent = '';
    for(let n = 0; n < 64; n += 1) {
        // jeder spielt von unten nach oben
        const row = Math.floor(n / 8), column = n % 8, i = color === 'w' ? (7 - row) * 8 + column : row * 8 + 7 - column;
        const cell = element('button', 'bq-chess-square ' + ((i % 8 + Math.floor(i / 8)) % 2 ? 'light' : 'dark'));
        cell.type = 'button';
        cell.setAttribute('data-square', squareName(i));
        if(last.indexOf(i) >= 0) { cell.classList.add('last'); }
        if(i === check) { cell.classList.add('check'); }
        if(i === selected) { cell.classList.add('selected'); }
        if(targets.has(squareName(i))) { cell.classList.add('target'); }
        if(board[i] !== '.') { cell.appendChild(piece(board[i]!)); }
        cell.addEventListener('click', event => { event.stopPropagation(); find('.bq-chess-promotion')?.remove(); choose(i); });
        node.appendChild(cell);
    }
}

function paint() { if(state && mode === 'game') { drawBoard(state.board, state.color, state.last, state.check); } }

const format = (ms: number) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function setClock(who: string, ms: number, running: boolean) {
    const line = find('.bq-chess-' + who)!;
    line.querySelector('.bq-chess-clock')!.textContent = format(ms);
    line.classList.toggle('running', running);
    line.classList.toggle('low', ms < 20000);
}

function clocks() {
    if(!state || mode !== 'game') { return; }
    const view = state, passed = performance.now() - since;
    for(const color of ['w', 'b'] as const) {
        setClock(color === view.color ? 'me' : 'them', Math.max(0, view.clock[color === 'w' ? 0 : 1] - (view.turn === color ? passed : 0)), view.turn === color);
    }
}

const title = (color: 'w' | 'b') => color === 'w' ? 'Weiß' : 'Schwarz';

function showGame(view: GameView) {
    const fresh = mode !== 'game';
    if(fresh) {
        chatLines = [];
        layout();
        window.clearInterval(timer);
        timer = window.setInterval(clocks, 200);
    }
    state = view;
    since = performance.now();
    selected = -1;
    find('.bq-chess-promotion')?.remove();
    find('.bq-chess-them .bq-chess-name')!.textContent = view.opponent + ' (' + title(view.color === 'w' ? 'b' : 'w') + ')';
    find('.bq-chess-me .bq-chess-name')!.textContent = 'Du (' + title(view.color) + ')';
    find('.bq-chess-status')!.textContent = (view.turn === view.color ? 'Du bist am Zug' : view.opponent + ' ist am Zug') + (view.check >= 0 ? ' – Schach!' : '');
    paint();
    clocks();
}

function showOver(view: OverView) {
    if(mode !== 'game') { return; }
    window.clearInterval(timer);
    mode = 'over';
    state = null;
    selected = -1;
    root().className = 'open bq-chess-over';
    find('.bq-chess-promotion')?.remove();
    drawBoard(view.board, view.color, view.last, -1);
    setClock('me', view.clock[view.color === 'w' ? 0 : 1], false);
    setClock('them', view.clock[view.color === 'w' ? 1 : 0], false);
    const status = find('.bq-chess-status')!;
    status.textContent = (view.result === 'win' ? 'Gewonnen!' : view.result === 'loss' ? 'Verloren.' : 'Unentschieden.') +
        ' ' + (REASONS[view.reason] || '') + (view.counted ? '' : ' (zählt nicht: zu früh beendet)');
    status.classList.add('result');
    find('.bq-chess-form')!.remove();
    find('.bq-chess-resign')!.replaceWith(button('Schließen', close, 'bq-chess-close'));
}

function addLine(name: string, text: string) {
    const log = find('.bq-chess-chat');
    if(!log) { return; }
    const line = element('div');
    if(name) { line.setAttribute('data-notranslate', ''); line.appendChild(element('b', '', name + ': ')); }
    line.appendChild(document.createTextNode(text));
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
}

function receive(view: ChessView) {
    if(view.kind === 'table') {
        if(view.state === 'busy') {
            card('table', 'Schachbrett', 'Hier wird gerade gespielt.', [button('Schließen', close)]);
        } else {
            card('table', 'Schachbrett', view.state === 'waiting' ? view.name + ' wartet auf einen Gegner.' : 'Das Brett ist frei. Jeder hat 5 Minuten Bedenkzeit.',
                [button(view.state === 'waiting' ? 'Mitspielen' : 'Hinsetzen', () => send('sit', view.board)), button('Schließen', close)]);
        }
    } else if(view.kind === 'wait') {
        card('wait', 'Du sitzt am Brett', 'Warte, bis sich ein zweiter Spieler zu dir setzt …', [button('Aufstehen', () => send('stand'))]);
    } else if(view.kind === 'up') {
        close();
    } else if(view.kind === 'game') {
        showGame(view);
    } else if(view.kind === 'over') {
        showOver(view);
    } else if(view.kind === 'chat') {
        chatLines.push([view.name, view.text]);
        addLine(view.name, view.text);
    }
}

GameClient.prototype.receiveChess = function(this: Client, data) {
    client = this;
    receive(data[1]);
};

// --- Brett in der Stube antippen ---
function boardAt(current: Game, pos: Spot): Board | null {
    for(const home of current.map?.homes || []) {
        for(const [item, x, y] of home.items) {
            if(item !== 'chessboard') { continue; }
            const chair = home.items.some(other => other[0].startsWith('chair_') && other[1] === pos.x && other[2] === pos.y) && pos.y === y;
            if((pos.x === x && pos.y === y) || chair) { return {x, y, home}; }
        }
    }
    return null;
}

function near(current: Game, board: Board) {
    const player = current.player!, room = board.home.room;
    return player.gridX >= room.x && player.gridX < room.x + room.w && player.gridY >= room.y && player.gridY <= room.y + room.h &&
        Math.abs(player.gridX - board.x) <= 2 && Math.abs(player.gridY - board.y) <= 2;
}

// true: der Tipp galt einem Schachbrett
function tap(current: Game): boolean {
    window.clearInterval(walking);
    if(!current.started || !current.player || current.player.isDead || !current.client) { return false; }
    const board = boardAt(current, current.getMouseGridPosition());
    if(!board) { return false; }
    game = current;
    client = current.client;
    const look = () => send('look', board.x + ',' + board.y);
    if(near(current, board)) { look(); return true; }
    current.makePlayerGoTo(board.x, board.y + 1);
    let tries = 0;
    walking = window.setInterval(() => {
        tries += 1;
        const player = current.player;
        if(player && !player.isMoving() && near(current, board)) { window.clearInterval(walking); look(); }
        else if(tries > 60 || !player || player.isDead || (tries > 5 && !player.isMoving())) { window.clearInterval(walking); }
    }, 150);
    return true;
}

export default {tap, close};
