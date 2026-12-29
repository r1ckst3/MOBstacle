// Memory: Antippen des Tisches in der Stube, Platz nehmen und die 30 Karten. Nur der Server kennt ihre Lage.
// Aufbau und Aussehen wie beim Schach (chessui.ts, css/chess.css).
import GameClient from './gameclient.js';
import {showRules, closeRules, infoRibbon} from './scroll.js';
import type {GameClient as Client} from './gameclient.js';
import type {Game} from './game.js';
import type {MemoryView} from '../../shared/js/protocol.js';

type GameView = Extract<MemoryView, {kind: 'game'}>;
type OverView = Extract<MemoryView, {kind: 'over'}>;
type Spot = {x: number; y: number};
type Board = Spot & {home: {room: {x: number; y: number; w: number; h: number}}};

// Die 15 Motive: Bild aus img/1, Groesse eines Einzelbilds und Zeile der Ansicht von vorn.
const FACES: [name: string, file: string, width: number, height: number, row: number][] = [
    ['König', 'king', 32, 32, 0], ['Hexe', 'witch', 32, 32, 8], ['Dorfmädchen', 'villagegirl', 24, 24, 0],
    ['Skelett', 'skeleton', 48, 48, 8], ['Oger', 'ogre', 48, 48, 8], ['Krabbe', 'crab', 32, 32, 9],
    ['Fledermaus', 'bat', 32, 48, 8], ['Auge', 'eye', 40, 48, 8], ['Ratte', 'rat', 48, 48, 9], ['Schaf', 'sheep', 24, 24, 0],
    ['Heiltrank', 'item-flask', 16, 16, 0], ['Kuchen', 'item-cake', 24, 24, 0], ['Axt', 'item-axe', 16, 16, 0],
    ['Truhe', 'chest', 16, 16, 0], ['Goldmünze', 'item-gold', 16, 16, 0]
];
const REASONS: Record<string, string> = {
    pairs: 'Alle Paare sind gefunden.', resign: 'Aufgabe.', gone: 'Der Gegner ist fort.', idle: 'Dreimal kam kein Zug.'
};

let client: Client | null = null, game: Game | null = null;
let mode: 'closed' | 'table' | 'wait' | 'game' | 'over' = 'closed';
let state: GameView | null = null, since = 0, timer = 0, walking = 0;
let chatLines: [string, string][] = [];
const images = new Map<string, HTMLImageElement>();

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

const send = (action: string, value = '') => { client?.sendMessage([Types.Messages.MEMORY, action, value]); };

function root() {
    let node = document.getElementById('bq-memory');
    if(node) { return node; }
    node = element('div');
    node.id = 'bq-memory';
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-label', 'Memory');
    // Eingaben auf dem Fenster duerfen das Spiel nicht steuern.
    ['click', 'mousedown', 'pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(type => {
        node!.addEventListener(type, event => {
            event.stopPropagation();
            if(type === 'contextmenu') { event.preventDefault(); }
        });
    });
    window.addEventListener('keydown', keys, true);
    window.addEventListener('keypress', keys, true);
    window.visualViewport?.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('scroll', fit);
    document.body.appendChild(node);
    return node;
}

// Die Handytastatur verkleinert nur den sichtbaren Ausschnitt: das Fenster folgt ihm.
function fit() {
    const node = document.getElementById('bq-memory'), view = window.visualViewport;
    if(!node || !view || mode === 'closed') { return; }
    node.style.top = view.offsetTop + 'px';
    node.style.bottom = 'auto';
    node.style.height = view.height + 'px';
    node.style.setProperty('--bq-vh', view.height + 'px');
    const log = node.querySelector('.bq-chess-chat');
    if(log) { log.scrollTop = log.scrollHeight; }
}

// Solange das Fenster offen ist, bekommt das Spiel keine Tasten.
function keys(event: KeyboardEvent) {
    if(mode === 'closed') { return; }
    event.stopPropagation();
    if(event.key === 'Escape' && event.type === 'keydown') {
        if(closeRules()) { return; }
        if(mode === 'wait') { send('stand'); }
        else if(mode !== 'game') { close(); }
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
    state = null;
    window.clearInterval(timer);
    const node = document.getElementById('bq-memory');
    if(node) { node.className = ''; node.textContent = ''; }
}

const RULES: [string, string][] = [
    ['Ziel', 'Mehr von den 15 Paaren finden als der Gegner.'],
    ['Zug', 'Zwei Karten aufdecken. Bei einem Paar bist du noch einmal dran, sonst werden sie wieder verdeckt.'],
    ['Zeit', '30 Sekunden je Zug, sonst ist der andere dran. Wer dreimal hintereinander keine Karte aufdeckt, verliert.'],
    ['Aufgeben', 'Wer aufgibt oder fortgeht, verliert.']
];

const ribbon = () => infoRibbon(() => showRules(root(), 'Memory – die Regeln', RULES));

function panel(next: 'table' | 'wait', title: string, text: string, buttons: HTMLElement[]) {
    const box = element('div', 'bq-chess-card'), row = element('div', 'bq-chess-row');
    box.appendChild(element('div', 'bq-chess-title', title));
    box.appendChild(element('div', 'bq-chess-text', text));
    buttons.forEach(node => row.appendChild(node));
    box.appendChild(row);
    box.appendChild(ribbon());
    open(next).appendChild(box);
}

// --- Karten ---
// Das Motiv auf den Rand der Figur beschnitten; vergroessert wird hart (image-rendering: pixelated).
function draw(canvas: HTMLCanvasElement, image: HTMLImageElement, width: number, height: number, row: number) {
    const frame = element('canvas');
    frame.width = width;
    frame.height = height;
    const source = frame.getContext('2d'), context = canvas.getContext('2d');
    if(!source || !context) { return; }
    source.drawImage(image, 0, row * height, width, height, 0, 0, width, height);
    const data = source.getImageData(0, 0, width, height).data;
    let left = width, top = height, right = -1, bottom = -1;
    for(let y = 0; y < height; y += 1) {
        for(let x = 0; x < width; x += 1) {
            // halb durchsichtige Schatten zaehlen nicht zum Rand
            if(data[(y * width + x) * 4 + 3]! < 200) { continue; }
            left = Math.min(left, x); right = Math.max(right, x);
            top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
    }
    if(right < 0) { return; }
    const w = right - left + 1, h = bottom - top + 1, side = Math.max(w, h) + 2;
    canvas.width = side;
    canvas.height = side;
    context.drawImage(frame, left, top, w, h, Math.floor((side - w) / 2), Math.floor((side - h) / 2), w, h);
}

function picture(face: number) {
    const [, file, width, height, row] = FACES[face]!, canvas = element('canvas', 'bq-memory-face');
    let image = images.get(file);
    if(!image) {
        image = new Image();
        image.src = 'img/1/' + file + '.png';
        images.set(file, image);
    }
    const paint = () => draw(canvas, image!, width, height, row);
    if(image.complete && image.width) { paint(); } else { image.addEventListener('load', paint, {once: true}); }
    return canvas;
}

function drawCards(cards: number[], owner: number[], fresh: number[]) {
    const nodes = document.querySelectorAll<HTMLButtonElement>('#bq-memory .bq-memory-card');
    nodes.forEach((node, i) => {
        const face = cards[i]!;
        if(node.getAttribute('data-face') !== String(face)) {
            node.setAttribute('data-face', String(face));
            node.textContent = '';
            if(face < 0) { node.appendChild(element('span', 'bq-memory-back', '?')); }
            else { node.appendChild(picture(face)); }
        }
        node.classList.toggle('shown', face >= 0);
        node.classList.toggle('open', fresh.indexOf(i) >= 0);
        node.classList.toggle('mine', owner[i] === 1);
        node.classList.toggle('theirs', owner[i] === 2);
        node.setAttribute('aria-label', 'Karte ' + (i + 1) + ': ' + (face < 0 ? 'verdeckt' : FACES[face]![0]) +
            (owner[i] === 1 ? ', dein Paar' : owner[i] === 2 ? ', Paar des Gegners' : ''));
    });
}

// --- Spielfenster ---
function layout() {
    const node = open('game'), main = element('div', 'bq-chess-main bq-memory-main'), side = element('div', 'bq-chess-side');
    const wrap = element('div', 'bq-chess-wrap'), board = element('div', 'bq-memory-board');
    for(let i = 0; i < 30; i += 1) {
        const card = element('button', 'bq-memory-card');
        card.type = 'button';
        card.addEventListener('click', event => {
            event.stopPropagation();
            if(mode === 'game' && state && state.mine && !state.wait && state.cards[i]! < 0) { send('flip', String(i)); }
        });
        board.appendChild(card);
    }
    wrap.appendChild(board);
    const player = (who: string) => {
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
    // Tipp auf "Senden" laesst die Tastatur offen.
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
    side.appendChild(player('them'));
    side.appendChild(element('div', 'bq-chess-status'));
    side.appendChild(element('div', 'bq-chess-chat'));
    side.appendChild(form);
    side.appendChild(player('me'));
    side.appendChild(resign);
    main.appendChild(wrap);
    main.appendChild(side);
    main.appendChild(ribbon());
    node.appendChild(main);
    chatLines.forEach(line => addLine(line[0], line[1]));
}

const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T & HTMLElement>('#bq-memory ' + selector);

function setPlayer(who: string, name: string, score: number, running: boolean) {
    const line = find('.bq-chess-' + who)!;
    line.querySelector('.bq-chess-name')!.textContent = name;
    line.querySelector('.bq-chess-clock')!.textContent = score + (score === 1 ? ' Paar' : ' Paare');
    line.classList.toggle('running', running);
}

// Restzeit des Zugs in der Statuszeile
function countdown() {
    if(!state || mode !== 'game') { return; }
    const seconds = Math.ceil(Math.max(0, state.ms - (performance.now() - since)) / 1000), status = find('.bq-chess-status')!;
    status.textContent = state.wait ? 'Kein Paar …' : (state.mine ? 'Du bist dran' : state.opponent + ' ist dran') + ' – ' + seconds + ' s';
}

function showGame(view: GameView) {
    if(mode !== 'game') {
        chatLines = [];
        layout();
        window.clearInterval(timer);
        timer = window.setInterval(countdown, 200);
    }
    state = view;
    since = performance.now();
    drawCards(view.cards, view.owner, view.open);
    find('.bq-memory-board')!.classList.toggle('mine', Boolean(view.mine) && !view.wait);
    setPlayer('them', view.opponent, view.scores[1], !view.mine);
    setPlayer('me', 'Du', view.scores[0], Boolean(view.mine));
    countdown();
}

function showOver(view: OverView) {
    if(mode !== 'game') { return; }
    window.clearInterval(timer);
    mode = 'over';
    state = null;
    root().className = 'open bq-chess-over';
    drawCards(view.cards, view.owner, []);
    find('.bq-memory-board')!.classList.remove('mine');
    setPlayer('me', 'Du', view.scores[0], false);
    const them = find('.bq-chess-them .bq-chess-name')!.textContent!;
    setPlayer('them', them, view.scores[1], false);
    const status = find('.bq-chess-status')!;
    status.textContent = (view.result === 'win' ? 'Gewonnen! ' : 'Verloren. ') + (REASONS[view.reason] || '') +
        ' Für eine Revanche setzt euch wieder an den Tisch.';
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

function receive(view: MemoryView) {
    if(view.kind === 'table') {
        if(view.state === 'busy') {
            panel('table', 'Memory', 'Hier wird gerade gespielt.', [button('Schließen', close)]);
        } else {
            panel('table', 'Memory', view.state === 'waiting' ? view.name + ' wartet auf einen Mitspieler.' :
                'Der Tisch ist frei. Zu zweit 15 Paare suchen, 30 Sekunden je Zug.',
                [button(view.state === 'waiting' ? 'Mitspielen' : 'Hinsetzen', () => send('sit', view.board)), button('Schließen', close)]);
        }
    } else if(view.kind === 'wait') {
        panel('wait', 'Du sitzt am Memorytisch', 'Warte, bis sich ein zweiter Spieler zu dir setzt …', [button('Aufstehen', () => send('stand'))]);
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

GameClient.prototype.receiveMemory = function(this: Client, data) {
    client = this;
    receive(data[1]);
};

// --- Tisch in der Stube antippen ---
function boardAt(current: Game, pos: Spot): Board | null {
    for(const home of current.map?.homes || []) {
        for(const [item, x, y] of home.items) {
            if(item !== 'memoryboard') { continue; }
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

// true: der Tipp galt dem Memorytisch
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
