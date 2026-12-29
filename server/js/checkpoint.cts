
import type {ClassOf, CheckpointClass} from '../types/entities.cts';
import type {Point} from '../types/game.cts';
declare let Checkpoint: ClassOf<CheckpointClass>;
var cls = require('./lib/class.cts') as import('./lib/class.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require("../../shared/js/gametypes") as typeof import("../../shared/js/gametypes");

module.exports = Checkpoint = cls.Class.extend<CheckpointClass>({
    init: function(id, x, y, width, height) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
    },

    containsPosition: function(x, y) {
        return typeof x === 'number'
            && typeof y === 'number'
            && x >= this.x
            && y >= this.y
            && x < this.x + this.width
            && y < this.y + this.height;
    },

    getVisitLocationId: function() {
        var checkpointId = String(this.id == null ? '' : this.id).trim();
        return checkpointId ? 'checkpoint:' + checkpointId : '';
    },

    getRandomPosition: function() {
        var pos = {} as Point;

        pos.x = this.x + Utils.randomInt(0, this.width - 1);
        pos.y = this.y + Utils.randomInt(0, this.height - 1);
        return pos;
    }
});

export type Api = typeof Checkpoint;
