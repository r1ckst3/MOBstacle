
import type {ClassOf, MobAreaClass} from '../types/entities.cts';
var Area = require('./area.cts') as import('./area.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require("../../shared/js/gametypes") as typeof import("../../shared/js/gametypes"),
    Entity = require('./entity.cts') as import('./entity.cts').Api,
    Character = require('./character.cts') as import('./character.cts').Api,
    Mob = require('./mob.cts') as import('./mob.cts').Api,
    DayCycle = require('../../shared/js/daycycle') as typeof import('../../shared/js/daycycle'),
    MobBudget = require('./mob-budget.cts') as import('./mob-budget.cts').Api;

var nextMobId = 100000000;

declare let MobArea: ClassOf<MobAreaClass>;

module.exports = MobArea = Area.extend<MobAreaClass>({
    init: function(id, nb, kind, x, y, width, height, world, editorData, period) {
        this._super(id, x, y, width, height, world);
        this.nb = nb;
        this.kind = kind;
        this.period = period === 'day' || period === 'night' ? period : 'always';
        this.editorData = editorData || null;
        this.respawns = [];
        this.setNumberOfEntities(this.nb);
    },

    isActive: function() {
        return DayCycle.isPeriodActive(this.period, Date.now(), this.world.map.dayNight);
    },

    syncPeriod: function() {
        var self = this;
        if(!this.isActive()) {
            if(this.entities.length) {
                var old = this.entities.slice();
                this.entities.length = 0;
                old.forEach(function(mob) {
                    if(!mob.isDead && mob.id in self.world.mobs) {
                        self.world.despawn(mob);
                    }
                });
            }
            return;
        }
        this.spawnMobs();
    },

    spawnMobs: function() {
        // Eine besiegte Hexe wartet ihre Zeit ab; sonst holte der 15-s-Takt sie sofort zurueck.
        if(!this.isActive() || Date.now() < (this.restUntil || 0)) { return; }
        var remaining = Math.max(0, this.nb - this.entities.length);
        for(var i = 0; i < remaining; i += 1) {
            var mob = this._createMobInsideArea();
            if(!mob) { break; }
            this.addToArea(mob);
        }
    },

    _getSafeSpawnPosition: function() {
        var positions: {x: number; y: number}[] = [], x, y, world = this.world, map = world.map;
        for(y = this.y; y < this.y + this.height; y += 1) {
            for(x = this.x; x < this.x + this.width; x += 1) {
                if(MobBudget.canSpawn(world, x, y, this.kind)) {
                    positions.push({x:x, y:y});
                }
            }
        }
        return positions.length ? positions[Math.floor(Math.random() * positions.length)]! : null;
    },

    _createMobInsideArea: function() {
        var k = Types.getKindFromString(this.kind),
            pos = this.isActive() ? this._getSafeSpawnPosition() : null;
        if(!pos) { return null; }
        var mob = new Mob(nextMobId++, k, pos.x, pos.y, this.editorData);

        mob.onMove(this.world.onMobMoveCallback.bind(this.world));
        return mob;
    },

    respawnMob: function(mob, delay) {
        this.removeFromArea(mob);
        if(this.kind === 'witch') { this.restUntil = Date.now() + delay; }
        this.scheduleRespawn(mob, delay);
    },

    scheduleRespawn: function(mob, delay) {
        var self = this;
        setTimeout(function() {
            if(!self.isActive() || self.entities.length >= self.nb) { return; }
            var pos = self._getSafeSpawnPosition();
            if(!pos) {
                self.scheduleRespawn(mob, 5000);
                return;
            }
            mob.setPosition(pos.x, pos.y);
            mob.spawningX = pos.x;
            mob.spawningY = pos.y;
            mob.isDead = false;
            self.addToArea(mob);
        }, delay);
    }
});

export type Api = typeof MobArea;
