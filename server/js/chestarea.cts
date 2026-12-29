
import type {ClassOf, ChestAreaClass} from '../types/entities.cts';
var Area = require('./area.cts') as import('./area.cts').Api,
    Types = require("../../shared/js/gametypes") as typeof import("../../shared/js/gametypes");

declare let ChestArea: ClassOf<ChestAreaClass>;

module.exports = ChestArea = Area.extend<ChestAreaClass>({
    init: function(id, x, y, width, height, cx, cy, items, world) {
        this._super(id, x, y, width, height, world);
        this.items = items;
        this.chestX = cx;
        this.chestY = cy;
    },

    contains: function(entity) {
        if(entity) {
            return entity.x >= this.x
                && entity.y >= this.y
                && entity.x < this.x + this.width
                && entity.y < this.y + this.height;
        } else {
            return false;
        }
    }
});

export type Api = typeof ChestArea;
