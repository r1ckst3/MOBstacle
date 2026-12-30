'use strict';
// Hoehlenspinnen: krabbeln an der Wand, springen bei Annaeherung herunter und greifen an.
var fs = require('fs') as typeof import('fs'),
    Types = require('../../shared/js/gametypes') as any,
    Messages = require('./message.cts') as any;

const SIGHT = 3, RESPAWN_MS = 90000, CLIMB_MS = 20000, APART = 9;
let spots: {x: number; y: number}[] | null = null, spiders: any[] = [], wall = new Set<number>(), width = 0, serial = 0;

// wie webAt im Client (renderer.ts)
const webAt = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) >>> 0;
const isFace = (x: number, y: number) => wall.has(y * width + x) && !wall.has((y + 1) * width + x);

function load() {
    const map = JSON.parse(fs.readFileSync((require('./client-map.cts') as any).file(), 'utf8'));
    width = map.width;
    wall = new Set(map.collisions);
    const found: {x: number; y: number}[] = [];
    (map.dark || []).forEach(function(a: any) {
        for(let y = a.y; y < a.y + a.h; y += 1) {
            for(let x = a.x; x < a.x + a.w; x += 1) {
                if(isFace(x, y) && webAt(x, y) % 9 <= 1 && !found.some(f => Math.max(Math.abs(f.x - x), Math.abs(f.y - y)) < APART)) { found.push({x, y}); }
            }
        }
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
                    .find(p => world.isValidPosition(p.x, p.y) && !world.isPositionOccupied(p.x, p.y, mob.id));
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
