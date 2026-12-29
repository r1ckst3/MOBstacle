import Entity from './entity.js';
import type {Entity as EntityType} from './entity.js';

export interface Chest extends EntityType {
    open_callback?: () => void;
    isMoving(): boolean;
    open(): void;
    onOpen(callback: () => void): void;
}

    var Chest = Entity.extend<Chest, [id: number, kind?: number]>({
        init: function(id, kind) {
            this._super(id, Types.Entities.CHEST);
        },

        getSpriteName: function() {
            return "chest";
        },

        isMoving: function() {
            return false;
        },

        open: function() {
            if(this.open_callback) {
                this.open_callback();
            }
        },

        onOpen: function(callback) {
            this.open_callback = callback;
        }
    });

export default Chest;
