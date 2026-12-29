
import type {ClassOf, AreaClass, MobClass} from '../types/entities.cts';
declare const Mob: ClassOf<MobClass>;
var cls = require('./lib/class.cts') as import('./lib/class.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require("../../shared/js/gametypes") as typeof import("../../shared/js/gametypes");

declare let Area: ClassOf<AreaClass>;

module.exports = Area = cls.Class.extend<AreaClass>({
    init: function(id, x, y, width, height, world) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.world = world;
        this.entities = [];
        this.hasCompletelyRespawned = true;
    },

    _getRandomPositionInsideArea: function() {
        var width = Math.max(0, Math.floor(this.width)),
            height = Math.max(0, Math.floor(this.height)),
            count = width * height,
            start = count ? Utils.random(count) : 0;
        for(var offset = 0; offset < count; offset += 1) {
            var index = (start + offset) % count,
                x = this.x + index % width,
                y = this.y + Math.floor(index / width);
            if(this.world.isValidPosition(x, y)) { return {x:x, y:y}; }
        }
        return null;
    },

    removeFromArea: function(entity) {
        var i = this.entities.findIndex(function(member) { return member.id === entity.id; });
        if(i < 0) { return; }
        this.entities.splice(i, 1);

        if(this.isEmpty() && this.hasCompletelyRespawned && this.empty_callback) {
            this.hasCompletelyRespawned = false;
            this.empty_callback();
        }
    },

    addToArea: function(entity) {
        if(entity) {
            this.entities.push(entity);
            entity.area = this;
            if(entity instanceof Mob) {
                this.world.addMob(entity);
            }
        }

        if(this.isFull()) {
            this.hasCompletelyRespawned = true;
        }
    },

    setNumberOfEntities: function(nb) {
        this.nbEntities = nb;
    },

    isEmpty: function() {
        return !this.entities.some(function(entity: import('../types/entities.cts').AreaMember) { return !entity.isDead });
    },

    isFull: function() {
        return !this.isEmpty() && (this.nbEntities === this.entities.length);
    },

    onEmpty: function(callback) {
        this.empty_callback = callback;
    }
});

export type Api = typeof Area;
