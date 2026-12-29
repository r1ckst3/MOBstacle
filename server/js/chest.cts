
import type {ClassOf, ChestClass} from '../types/entities.cts';
var Item = require('./item.cts') as import('./item.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require("../../shared/js/gametypes") as typeof import("../../shared/js/gametypes");

declare let Chest: ClassOf<ChestClass>;

module.exports = Chest = Item.extend<ChestClass>({
    init: function(id, x, y) {
        this._super(id, Types.Entities.CHEST, x, y);
    },

    setItems: function(items) {
        this.items = items;
    },

    getRandomItem: function() {
        var nbItems = this.items.length,
            item: number | null = null;

        if(nbItems > 0) {
            item = this.items[Utils.random(nbItems)]!;
        }
        return item;
    }
});

export type Api = typeof Chest;
