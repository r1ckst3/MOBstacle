'use strict';
// Die Kaempfe in der Kellerarena: Kaempfer, Paarungen und der Ablauf. Die Figuren sind keine Spielobjekte:
// niemand kann sie angreifen, sie geben weder Beute noch Erfahrung. Der Server rechnet beim Gong den ganzen
// Kampf aus, der Browser spielt ihn ab. Die Staerke einer Paarung wird durch viele Probekaempfe geschaetzt.
import type {ArenaFighter, ArenaFrame, ArenaEvent, ArenaSide} from '../../shared/js/protocol';

type Rand = () => number;
type Kind = {sprite: string; name: string; hp: number; atk: number; magic?: boolean; whirl?: boolean;
    special?: 'spikes' | 'poison' | 'fire'; weapon?: string};

const KINDS: Kind[] = [
    {sprite: 'witch', name: 'Hexe', hp: 85, atk: 10, magic: true},
    {sprite: 'wizard', name: 'Zauberer', hp: 80, atk: 10, magic: true},
    {sprite: 'clotharmor', name: 'Raufbold', hp: 100, atk: 10, weapon: 'sword1', whirl: true},
    {sprite: 'leatherarmor', name: 'Söldnerin', hp: 115, atk: 11, weapon: 'axe', whirl: true},
    {sprite: 'platearmor', name: 'Ritter', hp: 145, atk: 12, weapon: 'sword2', whirl: true},
    {sprite: 'guard', name: 'Wächter', hp: 130, atk: 11},
    {sprite: 'rat', name: 'Ratte', hp: 70, atk: 8},
    {sprite: 'bat', name: 'Fledermaus', hp: 70, atk: 9},
    {sprite: 'crab', name: 'Krabbe', hp: 90, atk: 8, special: 'spikes'},
    {sprite: 'snake', name: 'Schlange', hp: 85, atk: 9, special: 'poison'},
    {sprite: 'goblin', name: 'Goblin', hp: 95, atk: 10},
    {sprite: 'skeleton', name: 'Skelett', hp: 105, atk: 10, special: 'spikes'},
    {sprite: 'spectre', name: 'Gespenst', hp: 105, atk: 12},
    {sprite: 'ogre', name: 'Oger', hp: 165, atk: 12},
    {sprite: 'eye', name: 'Glubschauge', hp: 90, atk: 11, special: 'fire'}
];

const TICK_MS = 500, MAX_TICKS = 160;
// Spielraum im Ring in Pixeln (linke obere Ecke einer Figur, der Ring ist 7 x 5 Felder innen)
const MAX_X = 96, MAX_Y = 64, REACH = 20, STEP = 13;
// Eine Paarung taugt, wenn die schwaechere Seite noch so oft gewinnt
const FAIR = 0.3, SAMPLES = 800;

type Unit = Kind & {side: ArenaSide; life: number; x: number; y: number; potion: boolean; wait: number; frozen: number};
export type Fight = {frames: ArenaFrame[]; winner: ArenaSide | null};

const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
const pick = <T,>(list: T[], rand: Rand) => list[Math.floor(rand() * list.length)]!;

function fighter(kind: Kind, side: ArenaSide, rand: Rand): ArenaFighter {
    return {sprite: kind.sprite, name: kind.name, hp: kind.hp, side, weapon: kind.weapon, potion: rand() < 0.25};
}

// Reihenfolge: zwei Blaue, dann zwei Rote
function roll(rand: Rand): ArenaFighter[] {
    return [0, 0, 1, 1].map(side => fighter(pick(KINDS, rand), side as ArenaSide, rand));
}

function simulate(team: ArenaFighter[], rand: Rand = Math.random): Fight {
    const units: Unit[] = team.map((f, i) => ({...KINDS.find(k => k.sprite === f.sprite)!, side: f.side, life: f.hp,
        x: f.side ? MAX_X - 8 : 8, y: i % 2 ? MAX_Y - 10 : 10, potion: f.potion, wait: i % 2, frozen: 0}));
    const frames: ArenaFrame[] = [{p: units.map(u => [u.x, u.y]), e: []}];
    const alive = (side: number) => units.some(u => u.side === side && u.life > 0);
    for(let tick = 1; tick <= MAX_TICKS && alive(0) && alive(1); tick += 1) {
        const events: ArenaEvent[] = [];
        // zufaellig, wer zuerst handelt: keine Seite hat einen Vorteil
        const order = [0, 1, 2, 3];
        for(let i = 3; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
        for(const n of order) {
            const me = units[n]!;
            if(me.life <= 0) { continue; }
            if(me.frozen > 0) { me.frozen -= 1; continue; }
            // nur Gegner: die eigene Farbe kann man nicht treffen
            const foes = units.filter(u => u.side !== me.side && u.life > 0);
            if(!foes.length) { break; }
            const far = (u: Unit) => Math.hypot(u.x - me.x, u.y - me.y);
            const foe = foes.reduce((a, b) => far(b) < far(a) ? b : a);
            const strike = (target: Unit, kind: ArenaEvent[1], damage: number) => {
                target.life = Math.max(0, target.life - Math.round(damage));
                events.push([n, kind, units.indexOf(target), target.life]);
            };
            if(me.potion && me.life < me.hp * 0.4 && rand() < 0.3) {
                me.potion = false;
                me.life = Math.min(me.hp, me.life + Math.round(me.hp * 0.3));
                events.push([n, 'heal', n, me.life]);
                continue;
            }
            if(me.wait > 0) { me.wait -= 1; }
            if(me.magic && me.wait === 0 && rand() < 0.14) {
                const spell = pick(['fire', 'ice', 'bolt'] as const, rand);
                me.wait = 3;
                if(spell === 'ice') { foe.frozen = 3; }
                strike(foe, spell, me.atk * (spell === 'ice' ? 1 : 1.7));
                continue;
            }
            if(far(foe) > REACH) {
                const d = far(foe);
                me.x = clamp(me.x + (foe.x - me.x) / d * STEP + (rand() - 0.5) * 10, MAX_X);
                me.y = clamp(me.y + (foe.y - me.y) / d * STEP + (rand() - 0.5) * 10, MAX_Y);
                continue;
            }
            if(me.wait > 0) {
                // zwischen zwei Schlaegen umtaenzeln
                me.x = clamp(me.x + (rand() - 0.5) * 16, MAX_X);
                me.y = clamp(me.y + (rand() - 0.5) * 16, MAX_Y);
                continue;
            }
            me.wait = 2;
            if(me.whirl && rand() < 0.02) {
                for(const target of foes.filter(u => far(u) <= REACH + 16)) { strike(target, 'whirl', me.atk * 1.6); }
                continue;
            }
            if(rand() < 0.18) {
                foe.x = clamp(foe.x + (foe.x >= me.x ? 14 : -14), MAX_X);
                foe.y = clamp(foe.y + (rand() < 0.5 ? 12 : -12), MAX_Y);
                events.push([n, 'miss', units.indexOf(foe), foe.life]);
                continue;
            }
            const special = me.special && rand() < 0.18 ? me.special : null;
            strike(foe, special || 'hit', me.atk * (0.7 + rand() * 0.6) * (special ? 1.5 : 1));
        }
        frames.push({p: units.map(u => [u.x, u.y]), e: events});
    }
    // Zeit um: unentschieden
    return {frames, winner: alive(0) === alive(1) ? null : alive(0) ? 0 : 1};
}

// Anteil der entschiedenen Probekaempfe, die Blau gewinnt
function strength(team: ArenaFighter[], samples = SAMPLES, rand: Rand = Math.random): number {
    let blue = 0, red = 0;
    for(let i = 0; i < samples; i += 1) {
        const {winner} = simulate(team, rand);
        if(winner === 0) { blue += 1; } else if(winner === 1) { red += 1; }
    }
    return blue + red ? blue / (blue + red) : 0.5;
}

// Zufaellige, nicht zu unfaire Paarung samt geschaetzter Siegchance von Blau
function pairing(rand: Rand = Math.random): {team: ArenaFighter[]; chance: number} {
    for(let i = 0; i < 40; i += 1) {
        const team = roll(rand);
        // erst grob pruefen, dann genau
        const rough = strength(team, 60, rand);
        if(rough < FAIR || rough > 1 - FAIR) { continue; }
        const chance = strength(team, SAMPLES, rand);
        if(chance >= FAIR && chance <= 1 - FAIR) { return {team, chance}; }
    }
    // Notfall: Spiegelpaarung
    const two = [pick(KINDS, rand), pick(KINDS, rand)];
    return {team: [0, 1].flatMap(side => two.map(kind => fighter(kind, side as ArenaSide, () => 1))), chance: 0.5};
}

const api = {KINDS, TICK_MS, MAX_TICKS, MAX_X, MAX_Y, FAIR, roll, simulate, strength, pairing};
module.exports = api;
export type Api = typeof api;
