
import type {MobSpawn, SpawnRest} from '../../shared/js/protocol';
import type {ClassOf, CharacterClass, EntityClass} from '../types/entities.cts';
declare const log: {debug(message: string): void};
declare const Entity: ClassOf<EntityClass>;
var cls = require("./lib/class.cts") as import("./lib/class.cts").Api,
    Messages = require("./message.cts") as import("./message.cts").Api,
    Utils = require("./utils.cts") as import("./utils.cts").Api,
    Properties = require("./properties.cts") as import("./properties.cts").Api,
    Types = require("../../shared/js/gametypes") as typeof import("../../shared/js/gametypes");

declare let Character: ClassOf<CharacterClass>;

module.exports = Character = Entity.extend<CharacterClass>({
    init: function(id, type, kind, x, y) {
        this._super(id, type, kind, x, y);

        this.orientation = Utils.randomOrientation();
        this.attackers = {};
        this.target = null;
    },

    getState: function() {
        var basestate = this._getBaseState(),
            state: unknown[] = [];

        state.push(this.orientation);
        if(this.target) {
            state.push(this.target);
        }

        return (basestate as unknown[]).concat(state) as MobSpawn;
    },

    resetHitPoints: function(maxHitPoints) {
        this.maxHitPoints = maxHitPoints;
        this.hitPoints = this.maxHitPoints;
    },

    regenHealthBy: function(value) {
        var hp = this.hitPoints,
            max = this.maxHitPoints;

        if(hp < max) {
            if(hp + value <= max) {
                this.hitPoints += value;
            }
            else {
                this.hitPoints = max;
            }
        }
    },

    hasFullHealth: function() {
        return this.hitPoints === this.maxHitPoints;
    },

    setTarget: function(entity) {
        this.target = entity.id;
    },

    clearTarget: function() {
        this.target = null;
    },

    hasTarget: function() {
        return this.target !== null;
    },

    attack: function() {
        return new Messages.Attack(this.id, this.target);
    },

    health: function() {
        return new Messages.Health(this.hitPoints, false);
    },

    regen: function() {
        return new Messages.Health(this.hitPoints, true);
    },

    addAttacker: function(entity) {
        if(entity) {
            this.attackers[entity.id] = entity;
        }
    },

    removeAttacker: function(entity) {
        if(entity && entity.id in this.attackers) {
            delete this.attackers[entity.id];
            log.debug(this.id +" REMOVED ATTACKER "+ entity.id);
        }
    },

    forEachAttacker: function(callback) {
        for(var id in this.attackers) {
            callback(this.attackers[id]!);
        }
    }
});

export type Api = typeof Character;
