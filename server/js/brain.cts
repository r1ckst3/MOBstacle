'use strict';
import type {World, Mob, Entity, Point} from '../types/game.cts';
var DayCycle = require('../../shared/js/daycycle') as typeof import('../../shared/js/daycycle');

var Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

type Preset = {
    thinkMs: number; mode: string; vision: number; wanderRadius: number; moveChance: number; fleeFromMobs: boolean;
    fleeBelowHp: number; aggressive: boolean; leash: number; followDistance: number;
};
type BrainConfig = Preset & {preset: string; enabled: boolean; patrol: Point[]};
type BrainInput = Partial<Preset> & {preset?: string; enabled?: boolean; patrol?: Point[]};
type Memory = {lastSeenPlayerId: number | null; lastSeenAt: number; lastThreatId: number | null; lastThreatAt: number; lastDecision: string};
// Mob oder Dorfbewohner: was nur Mobs haben, ist hier optional.
type BrainEntity = Entity & Partial<Mob> & {onDuty?: boolean; move?(x: number, y: number): void; canStep?(now: number): boolean; nextStepAt?: number};
type Candidate = Entity & {isDead?: boolean; spawnProtectedUntil?: number; attackers?: {[id: number]: unknown}};
type Tile = Point & {first: Point | null};

var RETRY_MS = 400,
    MAX_PATH_TILES = 900,
    NEIGHBOURS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

var PRESETS: {[name: string]: Preset} = {
    villager: {
        thinkMs: 1800,
        mode: 'wander',
        vision: 6,
        wanderRadius: 5,
        moveChance: 0.55,
        fleeFromMobs: true,
        fleeBelowHp: 0,
        aggressive: false,
        leash: 8,
        followDistance: 2
    },
    merchant: {
        thinkMs: 2200,
        mode: 'wander',
        vision: 5,
        wanderRadius: 2,
        moveChance: 0.35,
        fleeFromMobs: true,
        fleeBelowHp: 0,
        aggressive: false,
        leash: 4,
        followDistance: 2
    },
    guard: {
        thinkMs: 1100,
        mode: 'patrol',
        vision: 9,
        wanderRadius: 8,
        moveChance: 0.8,
        fleeFromMobs: false,
        fleeBelowHp: 0,
        aggressive: false,
        leash: 12,
        followDistance: 2
    },
    passive: {
        thinkMs: 1600,
        mode: 'wander',
        vision: 5,
        wanderRadius: 6,
        moveChance: 0.55,
        fleeFromMobs: false,
        fleeBelowHp: 0.25,
        aggressive: false,
        leash: 9,
        followDistance: 2
    },
    aggressive: {
        thinkMs: 900,
        mode: 'wander',
        vision: 8,
        wanderRadius: 7,
        moveChance: 0.7,
        fleeFromMobs: false,
        fleeBelowHp: 0,
        aggressive: true,
        leash: 12,
        followDistance: 1
    },
    coward: {
        thinkMs: 950,
        mode: 'wander',
        vision: 8,
        wanderRadius: 7,
        moveChance: 0.7,
        fleeFromMobs: false,
        fleeBelowHp: 0.4,
        aggressive: true,
        leash: 10,
        followDistance: 1
    },
    territorial: {
        thinkMs: 1000,
        mode: 'wander',
        vision: 7,
        wanderRadius: 5,
        moveChance: 0.65,
        fleeFromMobs: false,
        fleeBelowHp: 0.15,
        aggressive: true,
        leash: 6,
        followDistance: 1
    },
    companion: {
        thinkMs: 1000,
        mode: 'follow',
        vision: 12,
        wanderRadius: 4,
        moveChance: 0.8,
        fleeFromMobs: true,
        fleeBelowHp: 0,
        aggressive: false,
        leash: 20,
        followDistance: 2
    }
};

function number(value: unknown, fallback: number, min: number, max: number): number {
    var parsed = Number(value);
    if(!Number.isFinite(parsed)) {
        return fallback;
    }
    return Math.max(min, Math.min(max, parsed));
}

function bool(value: unknown, fallback: boolean): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

function clonePreset(name: string): Preset {
    var preset = PRESETS[name] || PRESETS.villager!;
    return Object.assign({}, preset);
}

function getKindName(entity: Entity): string {
    try {
        return Types.getKindAsString(entity.kind) || '';
    } catch(error) {
        return '';
    }
}

function defaultPresetFor(entity: Entity): string {
    var name = getKindName(entity);
    if(entity.type === 'mob') {
        if(name === 'rat' || name === 'bat' || name === 'crab') {
            return 'coward';
        }
        if(name === 'boss' || name === 'deathknight' || name === 'ogre') {
            return 'territorial';
        }
        return 'aggressive';
    }

    if(name === 'guard' || name === 'king') {
        return 'guard';
    }
    if(name === 'scientist' || name === 'priest' || name === 'coder') {
        return 'merchant';
    }
    return 'villager';
}

function normalizeConfig(entity: Entity, input?: BrainInput | null): BrainConfig {
    input = input || {} as BrainInput;
    var presetName = typeof input.preset === 'string' && PRESETS[input.preset] ? input.preset : defaultPresetFor(entity),
        config = clonePreset(presetName) as BrainConfig,
        mode = ['wander', 'patrol', 'follow'].indexOf(input.mode as string) >= 0 ? input.mode as string : config.mode,
        patrol = Array.isArray(input.patrol) ? input.patrol.slice(0, 32).map(function(point: Point) {
            return {
                x: Math.floor(number(point && point.x, 1, 1, 10000)),
                y: Math.floor(number(point && point.y, 1, 1, 10000))
            };
        }) : [];

    config.preset = presetName;
    config.mode = mode;
    config.enabled = input.enabled !== false;
    config.thinkMs = Math.floor(number(input.thinkMs, config.thinkMs, 400, 10000));
    config.vision = Math.floor(number(input.vision, config.vision, 1, 50));
    config.wanderRadius = Math.floor(number(input.wanderRadius, config.wanderRadius, 1, 50));
    config.moveChance = number(input.moveChance, config.moveChance, 0, 1);
    config.fleeFromMobs = bool(input.fleeFromMobs, config.fleeFromMobs);
    config.fleeBelowHp = number(input.fleeBelowHp, config.fleeBelowHp, 0, 0.95);
    config.aggressive = bool(input.aggressive, config.aggressive);
    config.leash = Math.floor(number(input.leash, config.leash, 2, 100));
    config.followDistance = Math.floor(number(input.followDistance, config.followDistance, 1, 10));
    config.patrol = patrol;
    return config;
}

function distance(a: Point | null | undefined, b: Point | null | undefined): number {
    if(!a || !b) {
        return Number.MAX_SAFE_INTEGER;
    }
    return Utils.distanceTo(a.x, a.y, b.x, b.y);
}

class Brain {
    entity: BrainEntity;
    world: World;
    config: BrainConfig;
    home: Point;
    memory: Memory;
    patrolIndex: number;
    timer: NodeJS.Timeout | null;

    constructor(entity: BrainEntity, world: World, config?: BrainInput | null) {
        this.entity = entity;
        this.world = world;
        this.config = normalizeConfig(entity, config);
        this.home = {x: entity.x, y: entity.y};
        this.memory = {
            lastSeenPlayerId: null,
            lastSeenAt: 0,
            lastThreatId: null,
            lastThreatAt: 0,
            lastDecision: 'idle'
        };
        this.patrolIndex = 0;
        this.timer = null;
    }

    start(): void {
        var self = this;
        if(!this.config.enabled || this.timer) {
            return;
        }
        var jitter = Math.floor(Math.random() * Math.min(400, this.config.thinkMs / 2));
        this.timer = setInterval(function() {
            self.tick();
        }, this.config.thinkMs + jitter);
        if(this.timer && typeof this.timer.unref === 'function') {
            this.timer.unref();
        }
    }

    stop(): void {
        if(this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    destroy(): void {
        this.stop();
    }

    tick(): void {
        var entity = this.entity;
        if(!entity || entity.isDead || !this.world || !this.world.map) {
            return;
        }
        // Leere Welt: gar nicht erst in den Zonen nachsehen.
        if(this.world.playerCount === 0) { return; }
        if(typeof this.world.hasPlayersNear === 'function' && this.world.groups && !this.world.hasPlayersNear(entity)) {
            return;
        }

        if(entity.type === 'mob') {
            this.tickMob();
        } else if(entity.type === 'npc') {
            this.tickNpc();
        }
    }

    tickNpc(): void {
        var threat;

        // Waechter im Einsatz werden von sentry.js gefuehrt.
        if(this.entity.onDuty) { return; }

        if(this.config.fleeFromMobs) {
            threat = this.findNearest('mob', this.config.vision);
            if(threat) {
                this.memory.lastThreatId = threat.id;
                this.memory.lastThreatAt = Date.now();
                this.memory.lastDecision = 'flee';
                if(this.stepAwayFrom(threat)) {
                    return;
                }
            }
        }

        if(this.config.mode === 'follow') {
            var player = this.findNearest('player', this.config.vision);
            if(player) {
                this.memory.lastSeenPlayerId = player.id;
                this.memory.lastSeenAt = Date.now();
                if(distance(this.entity, player) > this.config.followDistance) {
                    this.memory.lastDecision = 'follow';
                    if(this.stepToward(player.x, player.y)) {
                        return;
                    }
                }
            }
        }

        this.idleMovement();
    }

    tickMob(): void {
        var entity = this.entity,
            hpRatio = entity.maxHitPoints ? entity.hitPoints! / entity.maxHitPoints : 1,
            player;

        if(entity.returning) {
            this.memory.lastDecision = 'return-home';
            return;
        }

        if(this.config.fleeBelowHp > 0 && hpRatio <= this.config.fleeBelowHp) {
            player = this.findNearest('player', this.config.vision);
            if(player) {
                this.memory.lastThreatId = player.id;
                this.memory.lastThreatAt = Date.now();
                this.memory.lastDecision = 'flee';
                this.world.disengageMob(entity);
                if(this.stepAwayFrom(player)) {
                    return;
                }
            }
        }

        if(distance(entity, this.home) > this.config.leash && !entity.isFighting!(Date.now())) {
            this.world.releaseMob(entity);
            this.memory.lastDecision = 'return-home';
            return;
        }

        if(entity.hasTarget && entity.hasTarget()) {
            var target = this.world.getEntityById(entity.target);
            if(target && !target.isDead && Date.now() >= (target.spawnProtectedUntil || 0) &&
                Date.now() >= (target.invisibleUntil || 0) &&
                !(target.type === 'player' && this.world.map && this.world.map.isProtectedSpawnTile &&
                  this.world.map.isProtectedSpawnTile(target.x, target.y))) {
                this.memory.lastSeenPlayerId = target.id;
                this.memory.lastSeenAt = Date.now();
                this.memory.lastDecision = 'chase';
                if(target.type === 'player' && (!target.attackers ||
                   target.attackers[entity.id] !== entity) &&
                   typeof this.world.handleMobHate === 'function') {
                    this.world.handleMobHate(entity.id, target.id, 1);
                }
                if(Math.abs(entity.x - target.x) + Math.abs(entity.y - target.y) !== 1) {
                    this.stepToward(target.x, target.y);
                }
                return;
            }
            this.world.releaseMob(entity);
            return;
        }

        if(this.config.aggressive) {
            var world = this.world, vision = this.config.vision;
            if(world && world.map && DayCycle.phase(Date.now(), world.map.dayNight) === 'night') { vision = Math.max(1, vision - 2); }
            // Nebel nur draussen (rechts und unterhalb der Oberwelt liegen Haeuser und Hoehlen).
            if(world && world.map && entity.x < 112 && entity.y < ((world.map.cave && world.map.cave.top) || 314)) {
                vision = DayCycle.sight(vision, Date.now(), world.map.dayNight);
            }
            player = this.findNearest('player', vision);
            if(player) {
                this.memory.lastSeenPlayerId = player.id;
                this.memory.lastSeenAt = Date.now();
                this.memory.lastDecision = 'acquire-target';
                if(!entity.hasTarget!() || entity.target !== player.id ||
                   !player.attackers || player.attackers[entity.id] !== entity) {
                    this.world.handleMobHate(entity.id, player.id, 1);
                }
                if(Math.abs(entity.x - player.x) + Math.abs(entity.y - player.y) !== 1) {
                    this.stepToward(player.x, player.y);
                }
                return;
            }
        }

        this.idleMovement();
    }

    idleMovement() {
        if(this.entity.type === 'npc' && this.config.mode === 'wander' && distance(this.entity, this.home) > this.config.wanderRadius) {
            this.memory.lastDecision = 'return-home';
            return this.stepToward(this.home.x, this.home.y);
        }

        if(Math.random() > this.config.moveChance) {
            this.memory.lastDecision = 'idle';
            return false;
        }

        if(this.config.mode === 'patrol' && this.config.patrol.length > 0) {
            var point = this.config.patrol[this.patrolIndex % this.config.patrol.length]!;
            if(this.entity.x === point.x && this.entity.y === point.y) {
                this.patrolIndex = (this.patrolIndex + 1) % this.config.patrol.length;
                point = this.config.patrol[this.patrolIndex]!;
            }
            this.memory.lastDecision = 'patrol';
            return this.stepToward(point.x, point.y);
        }

        this.memory.lastDecision = 'wander';
        return this.wander();
    }

    wander() {
        if(this.isBusy()) {
            return true;
        }
        var choices: Point[] = [
            {x: this.entity.x + 1, y: this.entity.y},
            {x: this.entity.x - 1, y: this.entity.y},
            {x: this.entity.x, y: this.entity.y + 1},
            {x: this.entity.x, y: this.entity.y - 1}
        ];
        ([[1, 1], [-1, 1], [1, -1], [-1, -1]] as [number, number][]).forEach(function(this: Brain, d) {
            var x = this.entity.x + d[0], y = this.entity.y + d[1];
            if(this.isWalkable(x, this.entity.y) && this.isWalkable(this.entity.x, y)) { choices.push({x: x, y: y}); }
        }, this);

        choices.sort(function() { return Math.random() - 0.5; });
        for(var i = 0; i < choices.length; i += 1) {
            if(Utils.distanceTo(choices[i]!.x, choices[i]!.y, this.home.x, this.home.y) <= this.config.wanderRadius && this.tryMove(choices[i]!.x, choices[i]!.y)) {
                return true;
            }
        }
        return false;
    }

    pursue(now: number): void {
        var entity = this.entity,
            target;

        if(entity.returning) {
            if(distance(entity, this.home) <= 1) {
                entity.returning = false;
            } else if(!this.world.hasPlayersNear(entity)) {
                entity.returning = false;
                entity.move!(this.home.x, this.home.y);
            } else if(!this.stepToward(this.home.x, this.home.y)) {
                entity.nextStepAt = now + RETRY_MS;
            }
            return;
        }

        target = this.world.getEntityById(entity.target);
        if(target && !target.isDead &&
           Math.abs(entity.x - target.x) + Math.abs(entity.y - target.y) !== 1 &&
           !this.stepToward(target.x, target.y)) {
            entity.nextStepAt = now + RETRY_MS;
        }
    }

    isBusy(): boolean {
        return Boolean(this.entity.canStep) && !this.entity.canStep!(Date.now());
    }

    stepToward(targetX: number, targetY: number): boolean {
        var next;

        if(this.isBusy()) {
            return true;
        }
        if(targetX === this.entity.x && targetY === this.entity.y) {
            return NEIGHBOURS.some(function(this: Brain, offset) {
                return this.tryMove(targetX + offset[0], targetY + offset[1]);
            }, this);
        }
        next = this.findStep(targetX, targetY);
        return Boolean(next) && this.tryMove(next!.x, next!.y);
    }

    findStep(targetX: number, targetY: number): Point | null {
        var self = this,
            world = this.world,
            start: Tile = {x: this.entity.x, y: this.entity.y, first: null},
            horizontal = Math.abs(targetX - start.x) >= Math.abs(targetY - start.y),
            taken = new Set(),
            // Zahl statt Text als Kachelschluessel: die Suche laeuft mehrmals je Takt
            tileKey = function(x: number, y: number) { return x * 65536 + y; },
            seen = new Set([tileKey(start.x, start.y)]),
            queue = [start],
            gap = function(tile: Point) { return Math.abs(tile.x - targetX) + Math.abs(tile.y - targetY); },
            best = start,
            offsets = NEIGHBOURS.concat([[1, 1], [-1, 1], [1, -1], [-1, -1]] as [number, number][]).sort(function(a, b) {
                var towards = function(offset: [number, number]) {
                    return (offset[0] * (targetX - start.x) + offset[1] * (targetY - start.y) > 0 ? 2 : 0) +
                        (Boolean(offset[0]) === horizontal ? 1 : 0);
                };
                return towards(b) - towards(a);
            }),
            i: number, j: number, tile: Tile, next: Tile, key: number;

        world.forEachEntity(function(entity) {
            if(entity.id !== self.entity.id && !entity.isDead &&
               (entity.type === 'mob' || entity.type === 'npc' || entity.type === 'player' ||
                entity.kind === Types.Entities.CHEST)) {
                taken.add(tileKey(entity.x, entity.y));
            }
        });

        for(i = 0; i < queue.length && i < MAX_PATH_TILES; i += 1) {
            tile = queue[i]!;
            for(j = 0; j < offsets.length; j += 1) {
                next = {x: tile.x + offsets[j]![0], y: tile.y + offsets[j]![1], first: null};
                key = tileKey(next.x, next.y);
                if(offsets[j]![0] && offsets[j]![1] && ((next.x === targetX && next.y === targetY) ||
                   !this.isWalkable(next.x, tile.y) || !this.isWalkable(tile.x, next.y))) { continue; }
                next.first = tile.first || next;
                if(next.x === targetX && next.y === targetY) {
                    return taken.has(key) && tile === start ? null : next.first;
                }
                if(seen.has(key)) { continue; }
                seen.add(key);
                if(taken.has(key) || !this.isWalkable(next.x, next.y)) { continue; }
                queue.push(next);
                if(gap(next) < gap(best)) { best = next; }
            }
        }
        return best.first;
    }

    isWalkable(x: number, y: number): boolean {
        return this.world.isValidPosition(x, y) &&
            !(this.entity.type === 'mob' && this.world.map && this.world.map.isProtectedSpawnTile &&
              this.world.map.isProtectedSpawnTile(x, y));
    }

    stepAwayFrom(target: Point): boolean {
        if(this.isBusy()) {
            return true;
        }
        var dx = this.entity.x - target.x,
            dy = this.entity.y - target.y,
            candidates: Point[] = [];

        // erst schraeg weg, wenn die Gefahr schraeg steht und die Ecke frei ist
        if(dx !== 0 && dy !== 0 && this.isWalkable(this.entity.x + Math.sign(dx), this.entity.y) &&
           this.isWalkable(this.entity.x, this.entity.y + Math.sign(dy))) {
            candidates.push({x: this.entity.x + Math.sign(dx), y: this.entity.y + Math.sign(dy)});
        }
        if(Math.abs(dx) >= Math.abs(dy)) {
            if(dx !== 0) { candidates.push({x: this.entity.x + Math.sign(dx), y: this.entity.y}); }
            if(dy !== 0) { candidates.push({x: this.entity.x, y: this.entity.y + Math.sign(dy)}); }
        } else {
            if(dy !== 0) { candidates.push({x: this.entity.x, y: this.entity.y + Math.sign(dy)}); }
            if(dx !== 0) { candidates.push({x: this.entity.x + Math.sign(dx), y: this.entity.y}); }
        }

        for(var i = 0; i < candidates.length; i += 1) {
            if((this.entity.type !== 'npc' || Utils.distanceTo(candidates[i]!.x, candidates[i]!.y, this.home.x, this.home.y) <= this.config.wanderRadius) &&
               this.tryMove(candidates[i]!.x, candidates[i]!.y)) {
                return true;
            }
        }
        return this.wander();
    }

    tryMove(x: number, y: number): boolean {
        if(!this.isWalkable(x, y)) {
            return false;
        }
        if(typeof this.world.isPositionOccupied === 'function' && this.world.isPositionOccupied(x, y, this.entity.id)) {
            return false;
        }
        if(typeof this.world.moveBrainEntity === 'function') {
            this.world.moveBrainEntity(this.entity, x, y);
        } else if(typeof this.entity.move === 'function') {
            this.entity.move(x, y);
        } else {
            this.entity.setPosition(x, y);
        }
        return true;
    }

    findNearest(type: string, radius: number): Candidate | null {
        var nearest = null,
            nearestDistance = radius + 1,
            entity = this.entity,
            safeMap = this.world.map;

        this.world.forEachEntity(function(candidate) {
            var d;
            if(!candidate || candidate.id === entity.id || candidate.type !== type || candidate.isDead) {
                return;
            }
            if(type === 'player' && entity.type === 'mob' && Date.now() < (candidate.spawnProtectedUntil || 0)) { return; }
            if(type === 'player' && entity.type === 'mob' && Date.now() < (candidate.invisibleUntil || 0)) { return; }
            if(type === 'player' && entity.type === 'mob' && safeMap &&
                safeMap.isProtectedSpawnTile &&
                safeMap.isProtectedSpawnTile(candidate.x, candidate.y)) {
                return;
            }
            d = distance(entity, candidate);
            if(d <= radius && d < nearestDistance) {
                nearest = candidate;
                nearestDistance = d;
            }
        });
        return nearest;
    }

    getDebugState() {
        return {
            preset: this.config.preset,
            mode: this.config.mode,
            decision: this.memory.lastDecision,
            home: this.home,
            memory: Object.assign({}, this.memory)
        };
    }
}

const api = {Brain, PRESETS, normalizeConfig, defaultPresetFor};
module.exports = api;
export type Api = typeof api;
export type {Brain, BrainEntity};
