
import type {ClassOf, EntityClass} from '../types/entities.cts';
import type {Point} from '../types/game.cts';
var cls = require("./lib/class.cts") as import("./lib/class.cts").Api,
    Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api;

declare let Entity: ClassOf<EntityClass>;

module.exports = Entity = cls.Class.extend<EntityClass>({
    init: function(id, type, kind, x, y) {
        this.id = parseInt(id as string);
        this.type = type;
        this.kind = kind;
        this.x = x;
        this.y = y;
    },

    destroy: function() {
    },

    _getBaseState: function() {
        return [
            parseInt(this.id as unknown as string),
            this.kind,
            this.x,
            this.y
        ];
    },

    getState: function() {
        return this._getBaseState();
    },

    spawn: function() {
        return new Messages.Spawn(this);
    },

    despawn: function() {
        return new Messages.Despawn(this.id);
    },

    setPosition: function(x, y) {
        this.x = x;
        this.y = y;
    },

    getPositionNextTo: function(entity) {
        var pos: Point | null = null;
        if(entity) {
            pos = {} as Point;
            var r = Utils.random(4);

            pos.x = entity.x;
            pos.y = entity.y;
            if(r === 0)
                pos.y -= 1;
            if(r === 1)
                pos.y += 1;
            if(r === 2)
                pos.x -= 1;
            if(r === 3)
                pos.x += 1;
        }
        return pos;
    }
});

export type Api = typeof Entity;
