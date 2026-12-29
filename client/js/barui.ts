// Theke der Taverne: Wirt antippen, rote oder blaue Traenke kaufen. Gold und Vorrat fuehrt der Server.
import GameClient from './gameclient.js';
import type {GameClient as Client} from './gameclient.js';
import type {Game} from './game.js';
import type {BarView} from '../../shared/js/protocol.js';

type Spot = {x: number; y: number};
type Bar = Spot & {home: {room: {x: number; y: number; w: number; h: number}}};

const ANSWERS: Record<BarView['result'], string> = {
    open: 'Was darf es sein?',
    red: 'Ein roter Trank für deinen Vorrat.',
    healed: 'Gleich getrunken: du fühlst dich besser.',
    blue: 'Ein blauer Trank: deine Magie füllt sich.',
    poor: 'Dafür reicht dein Gold nicht.',
    fullred: 'Mehr rote Tränke kannst du nicht tragen.',
    fullblue: 'Deine Magie ist schon voll.'
};

let client: Client | null = null, walking = 0;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
    const node = document.createElement(tag);
    if(className) { node.className = className; }
    if(text !== undefined) { node.textContent = text; }
    return node;
}

const send = (action: string, value = '') => { client?.sendMessage([Types.Messages.BAR, action, value]); };
const isOpen = () => Boolean(document.getElementById('bq-bar'));

function close() {
    document.getElementById('bq-bar')?.remove();
    window.removeEventListener('keydown', keys, true);
    window.removeEventListener('keypress', keys, true);
}

// Solange das Fenster offen ist, bekommt das Spiel keine Tasten.
function keys(event: KeyboardEvent) {
    event.stopPropagation();
    if(event.key === 'Escape' && event.type === 'keydown') { close(); }
}

function button(text: string, action: () => void, className = '') {
    const node = element('button', 'bq-bj-button ' + className, text);
    node.type = 'button';
    node.addEventListener('click', event => { event.stopPropagation(); action(); });
    return node;
}

function show(view: BarView) {
    let node = document.getElementById('bq-bar');
    if(!node) {
        node = element('div');
        node.id = 'bq-bar';
        node.setAttribute('role', 'dialog');
        node.setAttribute('aria-label', 'Taverne');
        // Eingaben auf dem Fenster duerfen das Spiel nicht steuern
        ['click', 'mousedown', 'pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(type => {
            node!.addEventListener(type, event => {
                event.stopPropagation();
                if(type === 'contextmenu') { event.preventDefault(); }
            });
        });
        window.addEventListener('keydown', keys, true);
        window.addEventListener('keypress', keys, true);
        document.body.appendChild(node);
    }
    const panel = element('div', 'bq-bj-panel'), head = element('div', 'bq-bj-head'), row = element('div', 'bq-bj-row');
    head.appendChild(element('span', 'bq-bj-title', 'Taverne'));
    head.appendChild(element('span', 'bq-bj-gold', 'Gold: ' + view.gold));
    panel.appendChild(head);
    panel.appendChild(element('div', 'bq-bj-status', ANSWERS[view.result]));
    for(const [kind, label] of [['red', 'Roter Trank · 10 Gold'], ['blue', 'Blauer Trank · 10 Gold']] as const) {
        const buy = button(label, () => {
            // bis zur Antwort nichts doppelt schicken
            row.querySelectorAll('button').forEach(other => { other.disabled = true; });
            send('buy', kind);
        }, 'bq-bar-' + kind);
        buy.disabled = view.gold < view.price;
        row.appendChild(buy);
    }
    panel.appendChild(row);
    panel.appendChild(button('Schließen', close, 'bq-bj-close'));
    node.replaceChildren(panel);
}

GameClient.prototype.receiveBar = function(this: Client, data) {
    client = this;
    show(data[1]);
};

// --- Wirt oder Theke antippen ---
function barAt(current: Game, pos: Spot): Bar | null {
    for(const home of current.map?.homes || []) {
        const keeper = home.items.find(item => item[0] === 'barkeeper');
        if(!keeper) { continue; }
        const [, x, y] = keeper;
        // Wirt (ragt nach oben in die Wand) und Theke
        const hit = ((pos.y === y || pos.y === y - 1) && (pos.x === x || pos.x === x + 1)) ||
            home.items.some(([name, i, j]) => name === 'counter' && i === pos.x && j === pos.y);
        if(hit) { return {x: x + 1, y: y + 1, home}; }
    }
    return null;
}

function near(current: Game, bar: Bar) {
    const player = current.player!, room = bar.home.room;
    return player.gridX >= room.x && player.gridX < room.x + room.w && player.gridY >= room.y && player.gridY < room.y + room.h &&
        Math.abs(player.gridX - bar.x) <= 2 && Math.abs(player.gridY - bar.y) <= 2;
}

// true: der Tipp galt der Theke
function tap(current: Game): boolean {
    window.clearInterval(walking);
    if(!current.started || !current.player || current.player.isDead || !current.client) { return false; }
    const bar = barAt(current, current.getMouseGridPosition());
    if(!bar) { return false; }
    client = current.client;
    if(near(current, bar)) { send('look'); return true; }
    current.makePlayerGoTo(bar.x, bar.y + 1);
    let tries = 0;
    walking = window.setInterval(() => {
        tries += 1;
        const player = current.player;
        if(player && !player.isMoving() && near(current, bar)) { window.clearInterval(walking); send('look'); }
        else if(tries > 40 || !player || player.isDead) { window.clearInterval(walking); }
    }, 200);
    return true;
}

export default {tap, close, isOpen};
