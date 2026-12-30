'use strict';
// Hoehlenspinnen: krabbeln an der Wand, springen bei Annaeherung herunter und greifen an.
var fs = require('fs') as typeof import('fs'),
    Types = require('../../shared/js/gametypes') as any,
    Messages = require('./message.cts') as any;

const SIGHT = 3, RESPAWN_MS = 90000, CLIMB_MS = 20000, APART = 16, PER_SPIDER = 350;
let floor = new Set<number>(), spots: {x: number; y: number}[] | null = null, spiders: any[] = [], wall = new Set<number>(), width = 0, serial = 0;

// wie webAt im Client (renderer.ts)
const webAt = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) >>> 0;
// Boden zaehlt nur, wenn er von einem Tor aus erreichbar ist: die schwarze Flaeche um eine Hoehle hat auch keine Kollision.
const isFace = (x: number, y: number) => wall.has(y * width + x) && floor.has((y + 1) * width + x);

// Alle von (x, y) zu Fuss erreichbaren Felder, hoechstens so viele wie eine grosse Hoehle hat.
function flood(x: number, y: number, height: number): number[] {
    const start = y * width + x, queue = [start], seen = new Set(queue);
    if(wall.has(start)) { return []; }
    for(let n = 0; n < queue.length && queue.length < 6000; n += 1) {
        const at = queue[n]!;
        [at % width ? at - 1 : -1, at % width < width - 1 ? at + 1 : -1, at - width, at + width].forEach(function(i) {
            if(i >= 0 && i < width * height && !wall.has(i) && !seen.has(i)) { seen.add(i); queue.push(i); }
        });
    }
    return queue;
}

function load() {
    const map = JSON.parse(fs.readFileSync((require('./client-map.cts') as any).file(), 'utf8'));
    width = map.width;
    wall = new Set(map.collisions);
    const found: {x: number; y: number}[] = [], dark: any[] = map.dark || [];
    const isDark = (x: number, y: number) => dark.some(a => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h);
    floor = new Set();
    (Object.values(map.doors || {}) as any[]).forEach(function(door) {
        const x = door.tx, y = door.ty;
        if(!isDark(x, y) || floor.has(y * width + x)) { return; }
        const cave = flood(x, y, map.height);
        cave.forEach(i => floor.add(i));
        // je Hoehle eine Spinne, in grossen eine weitere pro PER_SPIDER Feldern
        const faces = cave.map(i => ({x: i % width, y: Math.floor(i / width) - 1}))
            .filter(p => isDark(p.x, p.y) && isFace(p.x, p.y))
            .sort((a, b) => webAt(a.x, a.y) % 1009 - webAt(b.x, b.y) % 1009);
        const near = faces.filter(p => webAt(p.x, p.y) % 9 <= 1);
        let left = Math.ceil(cave.length / PER_SPIDER);
        (near.length ? near : faces).forEach(function(p) {
            if(left > 0 && !found.some(f => Math.max(Math.abs(f.x - p.x), Math.abs(f.y - p.y)) < APART)) { found.push(p); left -= 1; }
        });
    });
    // genau ein Spinnenboss: in der groessten dunklen Hoehle, die einen Wandplatz hat
    const areas = (map.dark || []).slice().sort((a: any, b: any) => b.w * b.h - a.w * a.h);
    for(const a of areas) {
        const inside = found.filter(f => f.x >= a.x && f.x < a.x + a.w && f.y >= a.y && f.y < a.y + a.h);
        const spot = inside[Math.floor(inside.length / 2)];
        if(spot) { (spot as {boss?: boolean}).boss = true; break; }
    }
    spots = found;
}

function near(world: any, x: number, y: number, range: number) {
    return (Object.values(world.players || {}) as any[]).find(p => p && !p.isDead &&
        !(Date.now() < (p.spawnProtectedUntil || 0)) && Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= range);
}

function create(world: any, spot: {x: number; y: number; boss?: boolean}) {
    const Mob = require('./mob.cts') as any, mob = new Mob('93' + (serial += 1), spot.boss ? Types.Entities.SPIDERBOSS : Types.Entities.SPIDER, spot.x, spot.y);
    mob.onMove(world.onMobMoveCallback.bind(world));
    world.addMob(mob);
    detach(world, mob);
    world.pushToAdjacentGroups(mob.group, new Messages.Spawn(mob));
    return mob;
}

function detach(world: any, mob: any) {
    if(world.brains[mob.id]) { world.brains[mob.id].destroy(); delete world.brains[mob.id]; }
}

function move(world: any, mob: any, x: number, y: number) {
    mob.setPosition(x, y);
    world.onMobMoveCallback(mob);
}

function tick(world: any, now: number) {
    if(!world.map || !Types.Entities.SPIDER) { return; }
    if(!spots) {
        try { load(); } catch(error) { spots = []; }
        spiders = spots!.map(spot => ({spot, mob: null, at: 0, floor: false, calm: 0}));
    }
    spiders.forEach(function(s) {
        if(!s.mob) {
            if(now >= s.at && !near(world, s.spot.x, s.spot.y, 5)) { s.mob = create(world, s.spot); s.floor = false; }
            return;
        }
        const mob = s.mob;
        if(mob.isDead || !world.getEntityById(mob.id)) { s.mob = null; s.at = now + (s.spot.boss ? 10 * 60000 : RESPAWN_MS); return; }
        if(!s.floor) {
            const player = near(world, mob.x, mob.y, SIGHT);
            if(player) {
                const to = [[0, 1], [-1, 1], [1, 1], [0, 2]].map(d => ({x: mob.x + d[0]!, y: mob.y + d[1]!}))
                    .find(p => floor.has(p.y * width + p.x) && world.isValidPosition(p.x, p.y) && !world.isPositionOccupied(p.x, p.y, mob.id));
                if(!to) { return; }
                s.wall = {x: mob.x, y: mob.y};
                s.floor = true;
                s.calm = now;
                move(world, mob, to.x, to.y);
                world.attachBrain(mob);
                world.handleMobHate(mob.id, player.id, 5);
            } else if(now >= (s.crawl || 0)) {
                s.crawl = now + 600 + Math.random() * 1800;
                const x = mob.x + (Math.random() < 0.5 ? -1 : 1), y = mob.y + [0, 0, -1, 1][Math.floor(Math.random() * 4)]!;
                if(isFace(x, y) && Math.abs(x - s.spot.x) <= 4 && Math.abs(y - s.spot.y) <= 2) { move(world, mob, x, y); }
            }
        } else if(near(world, mob.x, mob.y, 8)) {
            s.calm = now;
        } else if(now - s.calm > CLIMB_MS) {
            detach(world, mob);
            mob.hatelist = [];
            mob.clearTarget();
            s.floor = false;
            move(world, mob, s.wall.x, s.wall.y);
        }
    });
}

const api = {tick: tick};
module.exports = api;
export type Api = typeof api;
