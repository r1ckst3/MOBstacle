
import type {MobSpawn} from '../../shared/js/protocol';
import type {ClassOf, MobClass, CharacterClass, MobAreaClass, ChestAreaClass} from '../types/entities.cts';
declare const Character: ClassOf<CharacterClass>;
declare const MobArea: ClassOf<MobAreaClass>;
declare const ChestArea: ClassOf<ChestAreaClass>;
var cls = require("./lib/class.cts") as import("./lib/class.cts").Api,
    Utils = require("./utils.cts") as import("./utils.cts").Api,
    Messages = require("./message.cts") as import("./message.cts").Api,
    Properties = require("./properties.cts") as import("./properties.cts").Api,
    Types = require("../../shared/js/gametypes") as typeof import("../../shared/js/gametypes"),
    RegenPolicy = require("./regen-policy.cts") as import("./regen-policy.cts").Api;

declare let Mob: ClassOf<MobClass>;

module.exports = Mob = Character.extend<MobClass>({
    init: function(id, kind, x, y, editorData) {
        this.editorData = editorData || null;
        this._super(id, "mob", kind, x, y);

        this.refreshStats();
        this.spawningX = x;
        this.spawningY = y;
        this.aggroDistance = this.editorData && Number.isFinite(Number(this.editorData.aggroDistance)) ? Number(this.editorData.aggroDistance) : 50;
        this.respawnDelay = this.editorData && Number.isFinite(Number(this.editorData.respawnMs)) ? Number(this.editorData.respawnMs) : kind === Types.Entities.WITCH ? 120000 : 30000;
        this.hatelist = [];
        this.respawnTimeout = null;
        this.returnTimeout = null;
        this.isDead = false;
        this.resetMovement();
    },

    resetMovement: function() {
        this.returning = false;
        this.nextStepAt = 0;
        this.frozenUntil = 0;
        this.burningUntil = 0;
        this.panicUntil = 0;
        this.icedUntil = 0;
        this.lastStrikeAt = 0;
        this.previousStep = null;
        this.potion = null;
    },

    canStep: function(now) {
        return now >= this.nextStepAt && now >= this.frozenUntil;
    },

    noteStep: function(fromX, fromY, now) {
        this.previousStep = {x: fromX, y: fromY, at: now};
        this.nextStepAt = now + Types.getMobStepMs(this.kind);
    },

    justLeft: function(now) {
        var step = this.previousStep;
        return step && now - step.at <= Types.getMobStepMs(this.kind) + 150 ? step : null;
    },

    isFighting: function(now) {
        return now - Math.max(this.lastDamagedAt || 0, this.lastStrikeAt) < 6000;
    },

    refreshStats: function() {
        this.armorLevel = this.editorData && Number.isFinite(Number(this.editorData.armorLevel)) ? Number(this.editorData.armorLevel) : Properties.getArmorLevel(this.kind)!;
        this.weaponLevel = this.editorData && Number.isFinite(Number(this.editorData.weaponLevel)) ? Number(this.editorData.weaponLevel) : Properties.getWeaponLevel(this.kind)!;
        this.updateHitPoints();
    },

    getState: function() {
        var state: MobSpawn = this._super();
        if(this.editorData) {
            if(!this.target) {
                state.push(null);
            }
            state.push(this.editorData);
        }
        return state;
    },

    destroy: function() {
        if(this.returnTimeout) { clearTimeout(this.returnTimeout); this.returnTimeout = null; }
        this.isDead = true;
        this.hatelist = [];
        this.clearTarget();
        this.updateHitPoints();
        this.resetPosition();
        this.resetMovement();
        this.handleRespawn();
    },

    receiveDamage: function(points, playerId) {
        if(Number.isFinite(points) && points > 0) {
            RegenPolicy.noteDamage(this);
            this.hitPoints = Math.max(0, this.hitPoints - points);
        }
    },

    hates: function(playerId) {
        return this.hatelist.some(function(obj: import('../types/game.cts').Hate) {
            return obj.id === playerId;
        });
    },

    increaseHateFor: function(playerId, points) {
        if(this.hates(playerId)) {
            this.hatelist.find(function(obj: import('../types/game.cts').Hate) {
                return obj.id === playerId;
            })!.hate += points;
        } else {
            this.hatelist.push({ id: playerId, hate: points });
        }

        if(this.returnTimeout) {
            clearTimeout(this.returnTimeout);
            this.returnTimeout = null;
        }
    },

    getHatedPlayerId: function(hateRank) {
        var i, playerId,
            sorted = this.hatelist.slice().sort(function(a: import('../types/game.cts').Hate, b: import('../types/game.cts').Hate) { return a.hate - b.hate; }),
            size = this.hatelist.length;

        if(hateRank && hateRank <= size) {
            i = size - hateRank;
        } else {
            i = size - 1;
        }
        if(sorted && sorted[i]) {
            playerId = sorted[i]!.id;
        }
        return playerId;
    },

    forgetPlayer: function(playerId, duration) {
        this.hatelist = this.hatelist.filter(function(obj: import('../types/game.cts').Hate) { return obj.id !== playerId; });
        if(this.hatelist.length === 0) {
            this.returnToSpawningPosition(duration);
        }
    },

    forgetEveryone: function() {
        this.hatelist = [];
        this.returnToSpawningPosition(1);
    },

    drop: function(item) {
        if(item) {
            return new Messages.Drop(this, item);
        }
    },

    handleRespawn: function(wait) {
        var delay = wait || this.respawnDelay,
            self = this;

        if(this.area && this.area instanceof MobArea) {
            this.area.respawnMob(this, delay);
        } else {
            if(this.area && this.area instanceof ChestArea) {
                this.area.removeFromArea(this);
            }
            this.respawnAt = Date.now() + delay;
            this.respawnTimeout = setTimeout(function() {
                // Koenig: erst 15 Minuten nach dem Kronentraeger; in Hoehlen nicht direkt neben Spielern.
                // gesperrt: bald wieder nachsehen, nicht die ganze Wartezeit von vorn
                if(self.blocked && self.blocked()) { return self.handleRespawn(Math.min(self.respawnDelay, 30000)); }
                self.respawnTimeout = null;
                if(self.respawn_callback) {
                    self.respawn_callback();
                }
            }, delay);
        }
    },

    onRespawn: function(callback) {
        this.respawn_callback = callback;
    },

    resetPosition: function() {
        this.setPosition(this.spawningX, this.spawningY);
    },

    returnToSpawningPosition: function(waitDuration) {
        var self = this,
            delay = waitDuration || 4000;

        this.clearTarget();
        if(this.returnTimeout) { clearTimeout(this.returnTimeout); }
        this.returnTimeout = setTimeout(function() {
            self.returnTimeout = null;
            if(self.isDead) { return; }
            self.returning = true;
        }, delay);
    },

    onMove: function(callback) {
        this.move_callback = callback;
    },

    move: function(x, y) {
        this.setPosition(x, y);
        if(this.move_callback) {
            this.move_callback(this);
        }
    },

    updateHitPoints: function() {
        var hp = this.editorData && Number.isFinite(Number(this.editorData.hitPoints)) ? Number(this.editorData.hitPoints) : Properties.getHitPoints(this.kind);
        this.resetHitPoints(hp);
    },

    distanceToSpawningPoint: function(x, y) {
        return Utils.distanceTo(x, y, this.spawningX, this.spawningY);
    }
});

export type Api = typeof Mob;
