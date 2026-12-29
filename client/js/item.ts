import Entity from './entity.js';
import type {Entity as EntityType} from './entity.js';

export interface Item extends EntityType {
    itemKind: string;
    type: string;
    wasDropped: boolean;
    lootMessage: string;
    onLoot(player: Looter): void;
    getLootMessage(): string;
}
// Was ein Gegenstand beim Aufheben vom Spieler braucht.
export interface Looter {
    switchWeapon(name: string): void;
    armorloot_callback?: (name: string) => void;
    startInvincibility(): void;
}

    var Item = Entity.extend<Item, [id: number, kind: number, type: string]>({
        init: function(id, kind, type) {
            this._super(id, kind);

            this.itemKind = Types.getKindAsString(kind);
            this.type = type;
            this.wasDropped = false;
        },

        hasShadow: function() {
            return true;
        },

        onLoot: function(player) {
            if(this.type === "weapon") {
                player.switchWeapon(this.itemKind);
            }
            else if(this.type === "armor") {
                player.armorloot_callback!(this.itemKind);
            }
        },

        getSpriteName: function() {
            return "item-"+ this.itemKind;
        },

        getLootMessage: function() {
            return this.lootMessage;
        }
    });

export default Item;
