'use strict';
import type {World, Player, Mob, Npc, Entity, Point} from '../types/game.cts';
import type {JournalEntry, ServerMessage} from '../../shared/js/protocol';
// Aufgaben: die Kette (Hauptaufgabe) beim Zauberer, Nebenaufgaben aus pool.js bei den Dorfbewohnern (je Spieler eine pro
// Bewohner). Es laeuft immer nur eine Aufgabe zugleich; abgegeben wird dort, wo sie angenommen wurde.
const fs = require('fs') as typeof import('fs'), path = require('path') as typeof import('path'), crypto = require('crypto') as typeof import('crypto');
const Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');
const Messages = (require('../js/message.cts') as import('../js/message.cts').Api);
type Spot = [number, number];
const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
// Steg-Ende ohne Karte; sonst gilt map.dock (tools/map/dock.js).
const PIER: Spot = [53, 306];
// Feste Plaetze sind in Zeilen der Originalkarte angegeben.
const moved = (world: World, spot: Spot): Spot => [spot[0], Stretch.y(world.map && world.map.stretch, spot[0], spot[1])];
const pierSpot = (world: World): Spot => {
    const dock = world.map && world.map.dock;
    return dock ? [dock.x + 1, dock.y + 8] : moved(world, PIER);
};
/** Eine Aufgabe der Kette oder aus dem Vorrat. */
type Task = {
    title: string; type: 'kill' | 'visit' | 'deliver' | 'find' | 'gather'; need: number; ask: string; thanks: string;
    mob?: string; giant?: boolean; done?: string; potions?: number; reward?: ['w' | 'a', string]; scroll?: number;
    spots?: Spot[]; to?: string; place?: string; icon?: number; area?: string; id?: string; gold?: number;
};
/** Eine laufende Aufgabe: id aus dem Vorrat oder 'story'; giver: Bewohner (ohne: Zauberer). */
type Running = {id: string; giver?: string; n: number; found?: number[]; spots?: Spot[]};
/** Gespeicherter Stand eines Spielers; die uebrigen Schluessel sind die gewuerfelten Verzauberungen. */
export type Record_ = {
    v?: number; q?: number; tasks?: Running[]; last?: string; done?: number;
    // res: Aufgabe je Bewohner; rest: Pause bis (ms).
    res?: {[resident: string]: string}; rest?: {[resident: string]: number};
    // nur alte Spielstaende mit einer einzigen Aufgabe
    on?: boolean; cur?: string; giver?: string; n?: number; found?: number[]; spots?: Spot[];
    blessW?: string; blessA?: string; [enchantment: string]: unknown;
};
type State = {players: {[key: string]: Record_}};
const POOL = (require('./pool.cts') as import('./pool.cts').Api);
const BY_ID = new Map(POOL.map(q => [q.id, q]));
// Gebiete fuer Sammelstuecke: [x0, y0, x1, y1]; Steg und Gold kommen aus der Karte.
const AREAS: {[area: string]: [number, number, number, number]} = {forest: [6, 146, 82, 178], meadow: [8, 196, 80, 250], beach: [6, 268, 80, 298], desert: [8, 75, 80, 128], pier: [52, 301, 54, 307]};
// reward: [Waffe/Ruestung, Segen]; scroll: Spruchrolle; potions: Heiltraenke
const Q: Task[] = [
    {title: 'Die Saat retten', gold: 20, type: 'kill', mob: 'rat', need: 5, ask: 'Ratten haben unser Saatgut verschleppt. Hol 5 Säcke zurück!',
        thanks: 'Die Ernte ist gerettet! Deine Klinge brennt nun. Und hier: die Feuerball-Rolle.', reward: ['w', 'fire'], scroll: Types.Entities.SCROLL_FIRE},
    {title: 'Das Segelschiff', gold: 20, type: 'visit', spots: [PIER], need: 1, ask: 'Am Südstrand liegt ein Segelschiff. Geh ans Ende des Stegs und sieh es dir an.',
        done: 'Das Schiff ist seetüchtig. Berichte dem Zauberer!', thanks: 'Ein gutes Schiff. Eines Tages wird es dich forttragen.', potions: 2},
    {title: 'Das Amulett', gold: 30, type: 'kill', mob: 'crab', need: 4, ask: 'Krabben stahlen das Amulett der Heilerin. Such in 4 Nestern!',
        thanks: 'Das Amulett! Deine Rüstung trägt nun Stacheln.', reward: ['a', 'spikes']},
    {title: 'Ein Brief', gold: 30, type: 'deliver', to: 'BEACHNPC', need: 1, ask: 'Bring diesen Brief zu der Gestalt am Strand im Südosten.',
        done: 'Ein Brief für mich? Danke! Sag dem Zauberer, ich komme.', thanks: 'Du bist ein treuer Bote.', potions: 2},
    {title: 'Der Sonnenstein', gold: 40, type: 'kill', mob: 'goblin', need: 5, ask: 'Goblins raubten den Sonnenstein. Bring mir 5 Splitter!',
        thanks: 'Der Stein leuchtet wieder. Deine Klinge trinkt Leben.', reward: ['w', 'lifesteal']},
    {title: 'Der Schlangenboss', gold: 80, type: 'kill', mob: 'snake', giant: true, need: 1, ask: 'Eine riesige Schlange haust im Norden. Erlege den Schlangenboss!',
        thanks: 'Ihr Gift schadet niemandem mehr. Nimm diese Tränke.', potions: 5},
    {title: 'Sternenkräuter', gold: 50, type: 'find', spots: [[15, 232], [66, 224], [20, 170]], need: 3, ask: 'Drei Sternenkräuter sind im Land versteckt. Such die Stellen, die funkeln!',
        done: 'Alle Kräuter beisammen! Zurück zum Zauberer.', thanks: 'Daraus braue ich Starkes. Hier sind deine Tränke.', potions: 4},
    {title: 'Die Karte nach Norden', gold: 60, type: 'kill', mob: 'skeleton', need: 6, ask: 'Die Toten hüten die Karte nach Norden. Hol 6 Fetzen!',
        thanks: 'Die Karte ist ganz. Frost schützt dich nun.', reward: ['a', 'frost']},
    {title: 'Der Riesenoger', gold: 100, type: 'kill', mob: 'ogre', giant: true, need: 1, ask: 'Ein Riesenoger versperrt den Weg nach Norden. Bezwinge ihn!',
        thanks: 'Der Weg ist frei. Stärke dich für das, was kommt.', potions: 5},
    {title: 'Der Schattenkönig', gold: 200, type: 'kill', mob: 'boss', need: 1, ask: 'Der Schattenkönig erwacht im Norden. Besiege ihn!',
        thanks: 'Du hast uns alle gerettet, Held! Nimm die Eisklinge.', reward: ['w', 'ice']}
];
// Alte Spielstaende zaehlten nur die fuenf Jagden.
const OLD = [0, 2, 4, 7, 9, Q.length];
const START = {x: 38, y: 210};
// Nach einer erledigten Aufgabe hat der Bewohner erst spaeter wieder eine.
const REST_MS = 10 * 60000;
// Namen und Begruessung je Bewohner; der Schluessel ist die Figurenart, bei Doppelten durchgezaehlt.
const PEOPLE: {[key: string]: [name: string, hello: string]} = {
    villager: ['Bruno', 'Ach, gut dass du kommst!'], villagegirl: ['Lina', 'Hallo! Hast du kurz Zeit?'],
    agent: ['Viktor', 'Psst, ich hätte da einen Auftrag.'], priest: ['Pater Anselm', 'Gott zum Gruß, mein Kind.'],
    villager2: ['Hannes', 'Na, du kommst wie gerufen!'], villagegirl2: ['Mira', 'Schön, dich zu sehen!'],
    scientist: ['Professor Theo', 'Ah, ein kluger Kopf! Hilfst du mir?'], coder: ['Pepe', 'Hi! Ich komme hier gerade nicht weg.']
};
type Resident = {key: string; name: string; hello: string; npc: Npc};

// Die Bewohner ohne festen Posten (life.cts), auch wenn sie gerade im Haus sind.
function residents(world: World): Resident[] {
    const life = world.life as {members: {npc: Npc; post: unknown}[]} | undefined, count: {[kind: string]: number} = {};
    return (life ? life.members : []).filter(m => !m.post).map(m => {
        const kind = Types.getKindAsString(m.npc.kind), n = count[kind] = (count[kind] || 0) + 1, key = n > 1 ? kind + n : kind;
        const who = PEOPLE[key] || ['Nachbar', 'Hallo!'];
        return {key, name: who[0], hello: who[1], npc: m.npc};
    });
}

// Alle Felder, die man vom Dorf aus zu Fuss erreicht, auch durch Tore.
function reachSet(world: World): Set<number> | null {
    const map = world.map;
    if(!map || !map.grid) { return null; }
    if(world.questReach) { return world.questReach; }
    const width = map.width, doors = new Map((map.doors || []).map(d => [d.y * width + d.x, d.ty * width + d.tx]));
    const flood = (x0: number, y0: number) => {
        const first = y0 * width + x0, seen = new Set([first]), queue = [first];
        for(let n = 0; n < queue.length; n += 1) {
            const i = queue[n]!, x = i % width, y = Math.floor(i / width);
            const next = ([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as Spot[])
                .filter(([a, b]) => world.isValidPosition(a, b)).map(([a, b]) => b * width + a);
            if(doors.has(i)) { next.push(doors.get(i)!); }
            for(const j of next) { if(!seen.has(j)) { seen.add(j); queue.push(j); } }
        }
        return seen;
    };
    // Je nach Tageskarte steht auf dem Startfeld ein Haus: dann vom naechsten freien Feld aus.
    let best = new Set<number>();
    const [startX, startY] = moved(world, [START.x, START.y]);
    for(let radius = 0; radius <= 8 && best.size < 1000; radius += 1) {
        for(let dy = -radius; dy <= radius && best.size < 1000; dy += 1) {
            for(let dx = -radius; dx <= radius && best.size < 1000; dx += 1) {
                const x = startX + dx, y = startY + dy;
                if(Math.max(Math.abs(dx), Math.abs(dy)) !== radius || !world.isValidPosition(x, y) || best.has(y * width + x)) { continue; }
                const seen = flood(x, y);
                if(seen.size > best.size) { best = seen; }
            }
        }
    }
    return (world.questReach = best);
}

// Naechstes erreichbares Feld am Ziel.
function reachable(world: World, x: number, y: number): Spot {
    const seen = reachSet(world);
    if(!seen) { return [x, y]; }
    let best: Spot = moved(world, [START.x, START.y]), gap = Infinity;
    for(const i of seen) {
        const cx = i % world.map.width, cy = Math.floor(i / world.map.width), d = Math.abs(cx - x) + Math.abs(cy - y);
        if(d < gap) { gap = d; best = [cx, cy]; }
    }
    return best;
}

// Felder unter Baumkronen und Daechern: dort saehe man das Sammelstueck nicht.
function hidden(world: World, i: number): boolean {
    if(world.questArt === undefined) {
        try { world.questArt = JSON.parse(fs.readFileSync((require('../js/client-map.cts') as import('../js/client-map.cts').Api).file(), 'utf8')); } catch(e) { world.questArt = null; }
    }
    const art = world.questArt;
    if(!art || art.width !== world.map.width || art.height !== world.map.height) { return false; }
    const high = world.questHigh || (world.questHigh = new Set(art.high || []));
    return ([] as number[]).concat(art.data[i]!).some(id => high.has(id));
}

// Alle brauchbaren Felder eines Gebiets.
function cells(world: World, area: string): Spot[] {
    const cache = world.questCells || (world.questCells = {});
    if(cache[area]) { return cache[area]; }
    const map = world.map, seen = reachSet(world);
    let list: Spot[] = [];
    if(area === 'gold') {
        list = (map && map.cave && map.cave.gold && map.cave.gold.spots || []).slice();
    } else {
        let box = AREAS[area]!;
        if(area === 'pier' && map && map.dock) { box = [map.dock.x, map.dock.y + 4, map.dock.x + 2, map.dock.y + map.dock.length - 1]; }
        else { box = [box[0], moved(world, [box[0], box[1]])[1], box[2], moved(world, [box[2], box[3]])[1]]; }
        for(let y = box[1]; y <= box[3]; y += 1) { for(let x = box[0]; x <= box[2]; x += 1) { list.push([x, y]); } }
    }
    if(seen) {
        const doors = new Set((map.doors || []).map(d => d.y * map.width + d.x));
        list = list.filter(([x, y]) => { const i = y * map.width + x; return seen.has(i) && !doors.has(i) && (area === 'gold' || !hidden(world, i)); });
    }
    return (cache[area] = list);
}

// Zufaellige Felder mit Abstand zueinander; keep bleibt erhalten.
function scatter(world: World, area: string, count: number, keep: Spot[]): Spot[] {
    const list = cells(world, area), chosen = keep.slice();
    for(let gap = 7; chosen.length < count && gap >= 0; gap -= 1) {
        for(let tries = 0; chosen.length < count && tries < 60 && list.length; tries += 1) {
            const spot = list[crypto.randomInt(list.length)]!;
            if(chosen.every(o => Math.max(Math.abs(o[0] - spot[0]), Math.abs(o[1] - spot[1])) > gap || (!gap && o.join() !== spot.join()))) { chosen.push(spot); }
        }
    }
    return chosen;
}

function visitSpots(world: World, place: string | undefined): Spot[] {
    const map = world.map || ({} as Partial<World['map']>);
    const want: Spot[] = place === 'pier' ? [pierSpot(world)] : place === 'woods' ? [moved(world, [20, 160]), moved(world, [55, 170])] :
        place === 'cave' ? (map.cave ? [[map.cave.entrance.x, map.cave.entrance.y + 2]] : []) :
        map.witch ? [[map.witch.door.x, map.witch.door.y + 1]] : [];
    return want.map(s => reachable(world, s[0], s[1]));
}

// Was diese Karte hergibt.
function available(world: World | null | undefined, q: Task): boolean {
    if(!world) { return true; }
    if(q.type === 'gather') { return cells(world, q.area!).length >= q.need; }
    if(q.place === 'witch' || q.place === 'cave') { return visitSpots(world, q.place).length > 0; }
    return true;
}

// Fundstellen der laufenden Aufgabe; nach einem Kartenwechsel werden unerreichbare neu verteilt.
function spotsOf(world: World, p: Running, q: Task): Spot[] {
    if(Array.isArray(q.spots)) {
        const cache = world.questSpots || (world.questSpots = {});
        return cache[q.title] || (cache[q.title] = q.spots.map(s => s === PIER ? pierSpot(world) : moved(world, s)).map(s => reachable(world, s[0], s[1])));
    }
    if(q.type === 'visit') { return visitSpots(world, q.place); }
    if(q.type !== 'gather') { return []; }
    const found = p.found || (p.found = []), valid = new Set(cells(world, q.area!).map(String));
    let spots = Array.isArray(p.spots) ? p.spots : [];
    const kept = spots.filter((s, i) => found.indexOf(i) >= 0 || valid.has(String(s)));
    if(kept.length !== spots.length || spots.length < q.need) {
        const done = spots.filter((s, i) => found.indexOf(i) >= 0);
        spots = scatter(world, q.area!, q.need, done.concat(kept.filter(s => done.indexOf(s) < 0)));
        p.spots = spots;
        p.found = done.map((s, i) => i);
    }
    return spots;
}

const createQuests = function(state: State, save: () => void, keyOf: (player: Player) => string) {
    const migrate = (p: Record_) => {
        if(p.v !== 2) {
            if(p.q) { p.q = OLD[p.q] === undefined ? Q.length : OLD[p.q]; }
            p.v = 2;
        }
        if(p.on) { p.tasks = [{id: p.cur || 'story', giver: p.giver, n: p.n || 0, found: p.found, spots: p.spots}]; }
        delete p.on; delete p.cur; delete p.giver; delete p.n; delete p.found; delete p.spots;
        return p;
    };
    const record = (p: Player) => migrate(state.players[keyOf(p)] || (state.players[keyOf(p)] = {}));
    // Nur lesen: der gespeicherte Stand bleibt unveraendert.
    const peek = (player: Player) => migrate(Object.assign({}, state.players[keyOf(player)]));
    const tell = (p: Player, from: Entity, text: string) => p.server.pushToPlayer(p, new Messages.Chat(from, text));
    const taskOf = (p: Record_, t: Running): Task | undefined => t.id === 'story' ? Q[p.q || 0] : BY_ID.get(t.id);
    const running = (p: Record_) => (p.tasks || []).filter(t => taskOf(p, t));
    const ready = (p: Record_, t: Running) => t.n >= taskOf(p, t)!.need;
    // Auftrag auf einen Boss, der gerade erlegt ist: er kommt bald wieder.
    const recall = (player: Player, q: Task) => {
        if(q.type !== 'kill' || !(q.giant || q.mob === 'boss')) { return ''; }
        const back = (require('../js/escort.cts') as import('../js/escort.cts').Api)
            .recall(player.server, Types.Entities[q.mob!.toUpperCase() as 'BOSS']);
        return back === 'bald' ? 'Er wurde gerade erst vertrieben. In etwa einer Minute ist er wieder da!' :
            back === 'spaeter' ? 'Er ist gerade verschwunden, aber er kehrt zurück.' : '';
    };
    // Der Bewohner, bei dem eine Aufgabe abzugeben ist; fehlt er auf dieser Karte, gilt der Zauberer.
    const giverOf = (t: Running, world: World) => t.giver ? residents(world).find(r => r.key === t.giver) : undefined;
    const mine = (p: Record_, world: World, r?: Resident) => running(p).filter(t => {
        const giver = giverOf(t, world);
        return r ? Boolean(giver) && giver!.key === r.key : !giver;
    });
    const back = (t: Running, world: World) => { const r = giverOf(t, world); return 'Zurück ' + (r ? 'zu ' + r.name : 'zum Zauberer') + '.'; };
    const doneText = (player: Player, t: Running, q: Task) => t.id === 'story' ? q.done || 'Geschafft! ' + back(t, player.server) :
        (q.done || 'Geschafft!') + ' ' + back(t, player.server);
    const resting = (p: Record_, key: string) => ((p.rest || {})[key] || 0) > Date.now();
    // Die Aufgabe eines Bewohners steht fest, bis sie erledigt ist; keine zwei haben dieselbe.
    const offer = (p: Record_, world: World, r: Resident): Task | undefined => {
        if(resting(p, r.key)) { return; }
        const res = p.res || (p.res = {});
        const active = running(p).map(t => t.id);
        const fits = (q: Task) => active.indexOf(q.id!) < 0 && available(world, q) &&
            !(q.type === 'deliver' && Types.Entities[q.to as keyof typeof Types.Entities] === r.npc.kind);
        const old = BY_ID.get(res[r.key]!);
        if(old && fits(old)) { return old; }
        const taken = Object.keys(res).map(k => res[k]);
        const rest = POOL.filter(q => taken.indexOf(q.id) < 0 && q.id !== p.last && fits(q));
        if(!rest.length) { return; }
        const next = rest[crypto.randomInt(rest.length)]!;
        res[r.key] = next.id;
        return next;
    };
    const goldFor = (q: Task) => q.gold || 10 * (q.potions || 1);
    const reward = (q: Task) => q.scroll ? 'Feuerball-Rolle und Segen' : q.reward ? 'Segen für ' + (q.reward[0] === 'w' ? 'die Waffe' : 'die Rüstung') :
        q.potions === 1 ? '1 Heiltrank' : q.potions + ' Heiltränke';
    // Etwas Neues oder etwas zum Abholen? Nur dann traegt die Figur fuer diesen Spieler ein Ausrufezeichen.
    const open = (player: Player, r?: Resident) => {
        const p = peek(player), own = mine(p, player.server, r);
        if(own.length) { return own.some(t => ready(p, t)); }
        // Limit erreicht: bis eine Aufgabe erledigt ist, bleibt jede neue verborgen.
        if((require('../js/quest-limit.cts') as import('../js/quest-limit.cts').Api).full(player.server, player)) { return false; }
        return r ? !resting(p, r.key) : Boolean(Q[p.q || 0]);
    };
    const sign = (player: Player, npc: Npc, r?: Resident) =>
        player.server.pushToPlayer(player, new Messages.Effect(npc, Types.Effects.SIGN,
            !(require('../js/life.cts') as import('../js/life.cts').Api).inBed(player.server as unknown as Parameters<import('../js/life.cts').Api['inBed']>[0], npc) && open(player, r) ? 1 : 0));
    // Fuer das Aufgabenjournal (server/js/journal.cts).
    const journal = (player: Player): JournalEntry[] => {
        const p = peek(player);
        return running(p).map((t): JournalEntry => {
            const q = taskOf(p, t)!, giver = giverOf(t, player.server);
            return [q.title, q.ask, 'Fortschritt: ' + Math.min(t.n, q.need) + '/' + q.need,
                'Belohnung: ' + reward(q) + ', ' + goldFor(q) + ' Gold', giver ? giver.name : 'Zauberer', ready(p, t) ? 1 : 0];
        });
    };
    // Botengang beim Empfaenger abliefern.
    const deliver = (player: Player, npc: Npc) => {
        if(!state.players[keyOf(player)]) { return false; }
        const p = record(player);
        const t = running(p).find(o => {
            const q = taskOf(p, o)!;
            return q.type === 'deliver' && o.n < q.need && npc.kind === Types.Entities[q.to as keyof typeof Types.Entities];
        });
        if(!t) { return false; }
        const q = taskOf(p, t)!;
        t.n = q.need; save();
        tell(player, npc, t.id === 'story' ? q.done! : q.done + ' ' + back(t, player.server));
        return true;
    };
    // Abgeben: Belohnung auszahlen, der Bewohner macht danach eine Pause.
    const complete = (player: Player, npc: Npc, p: Record_, t: Running) => {
        const q = taskOf(p, t)!;
        if(q.reward) { p[q.reward[0] === 'w' ? 'blessW' : 'blessA'] = q.reward[1]; }
        p.tasks = p.tasks!.filter(o => o !== t);
        if(t.id === 'story') {
            p.q = (p.q || 0) + 1;
        } else {
            p.last = t.id;
            if(t.giver) {
                (p.rest || (p.rest = {}))[t.giver] = Date.now() + REST_MS;
                if(p.res) { delete p.res[t.giver]; }
            }
        }
        p.done = (p.done || 0) + 1;
        player.hitPoints = player.maxHitPoints;
        player.server.pushToPlayer(player, player.health());
        const gold = goldFor(q);
        tell(player, npc, q.thanks + ' Du erhältst ' + gold + ' Gold.');
        (require('../js/gold.cts') as import('../js/gold.cts').Api).add(player, gold);
        if(q.scroll) { (require('../js/spells.cts') as import('../js/spells.cts').Api).pick(player, q.scroll); }
        if(q.potions) {
            player.potions = Math.min(Types.Potions.MAX, (player.potions || 0) + q.potions);
            player.send([Types.Messages.POTIONS, player.potions]);
        }
    };
    // Ansprechen genuegt: die Aufgabe steht in der Sprechblase und gleich im Journal.
    const accept = (player: Player, npc: Npc, p: Record_, id: string, q: Task, giver?: Resident) => {
        (p.tasks || (p.tasks = [])).push(giver ? {id, giver: giver.key, n: 0} : {id, n: 0});
        const extra = recall(player, q);
        tell(player, npc, (giver ? giver.hello + ' ' : '') + q.ask + (extra ? ' ' + extra : ''));
    };
    return {
        list: Q,
        pool: POOL,
        open,
        deliver,
        journal,
        kill(player: Player, mob: Mob) {
            const p = record(player), texts: string[] = [];
            running(p).forEach(t => {
                const q = taskOf(p, t)!;
                if(q.type !== 'kill' || mob.kind !== Types.Entities[q.mob!.toUpperCase() as keyof typeof Types.Entities] ||
                   (q.giant && !mob.giant) || t.n >= q.need) { return; }
                t.n += 1;
                texts.push(t.n < q.need ? 'Beute eingesammelt: ' + t.n + '/' + q.need : 'Geschafft! ' + back(t, player.server));
            });
            if(!texts.length) { return; }
            save();
            // eine Sprechblase: die fertige Aufgabe ist wichtiger als der Zwischenstand
            tell(player, player, texts.find(text => text.indexOf('Geschafft!') === 0) || texts[0]!);
        },
        talk(player: Player, npc: Npc) {
            if(deliver(player, npc)) { return; }
            const r = residents(player.server).find(o => o.npc.id === npc.id);
            if(!r && npc.kind !== Types.Entities.SORCERER) { return; }
            const p = record(player), own = mine(p, player.server, r), t = own.find(o => ready(p, o)) || own[0];
            if(t && ready(p, t)) {
                complete(player, npc, p, t);
            } else if(t) {
                const q = taskOf(p, t)!, extra = recall(player, q);
                tell(player, npc, (extra ? extra + ' ' : '') + q.ask + ' (' + t.n + '/' + q.need + ')');
            } else if(r) {
                if((require('../js/quest-limit.cts') as import('../js/quest-limit.cts').Api).full(player.server, player)) {
                    tell(player, npc, 'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!');
                } else {
                    const next = offer(p, player.server, r);
                    if(next) { accept(player, npc, p, next.id!, next, r); }
                    else { tell(player, npc, 'Danke nochmal! Komm später wieder.'); }
                }
            } else if(Q[p.q || 0]) {
                if((require('../js/quest-limit.cts') as import('../js/quest-limit.cts').Api).full(player.server, player)) {
                    tell(player, npc, 'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!');
                } else {
                    accept(player, npc, p, 'story', Q[p.q || 0]!);
                }
            } else {
                tell(player, npc, 'Meine große Aufgabe ist geschafft. Die Dorfbewohner brauchen noch Hilfe!');
            }
            save();
            sign(player, npc, r);
        },
        // Besuchen und Sammeln pruefen, Fundstellen und Ausrufezeichen je Spieler zeigen.
        tick(world: World, now: number) {
            if(now - (world.questTickAt || 0) < 500) { return; }
            world.questTickAt = now;
            const mark = now - (world.questMarkAt || 0) >= 1500;
            if(mark) { world.questMarkAt = now; }
            // Bewohner im Haus stehen nicht in world.npcs; sie melden sich wieder, sobald sie sichtbar sind.
            const givers: {npc: Npc; resident?: Resident}[] = !mark ? [] : [
                ...Object.values(world.npcs || {}).filter(n => n.kind === Types.Entities.SORCERER).map(npc => ({npc})),
                ...residents(world).filter(r => world.npcs[r.npc.id]).map(resident => ({npc: resident.npc, resident}))];
            Object.values(world.players || {}).forEach(player => {
                if(!player.name) { return; }
                const left: number[] = [];
                if(state.players[keyOf(player)]) {
                    const p = record(player);
                    running(p).forEach(t => {
                        const q = taskOf(p, t)!;
                        if(t.n >= q.need) { return; }
                        const before = t.spots, spots = spotsOf(world, t, q), found = t.found || (t.found = []);
                        if(before !== t.spots) { save(); }
                        spots.forEach((spot, i) => {
                            if(!player.isDead && t.n < q.need && found.indexOf(i) < 0 &&
                               Math.abs(player.x - spot[0]) <= 1 && Math.abs(player.y - spot[1]) <= 1) {
                                found.push(i);
                                t.n = found.length;
                                save();
                                tell(player, player, t.n < q.need ? 'Gefunden: ' + t.n + '/' + q.need : doneText(player, t, q));
                            }
                        });
                        if(t.n < q.need) {
                            spots.forEach((spot, i) => { if(found.indexOf(i) < 0) { left.push(spot[0], spot[1], q.icon || 0); } });
                        }
                    });
                }
                const shown = left.join();
                // auch einmal leer senden: nach neuem Verbinden darf nichts Altes funkeln
                if(shown !== player.questSpotsShown) {
                    player.questSpotsShown = shown;
                    player.send(([Types.Messages.QUESTSPOTS] as number[]).concat(left) as ServerMessage<'QUESTSPOTS'>);
                }
                givers.forEach(({npc, resident}: {npc: Npc; resident?: Resident}) => {
                    if(Math.abs(npc.x - player.x) < 60 && Math.abs(npc.y - player.y) < 40) { sign(player, npc, resident); }
                });
            });
        }
    };
};
module.exports = createQuests;
export type Api = typeof createQuests;
