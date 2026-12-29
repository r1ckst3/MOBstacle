
import type {NpcSpawn} from '../../shared/js/protocol';
import type {ClassOf, EntityClass, NpcClass} from '../types/entities.cts';
declare const Entity: ClassOf<EntityClass>;
declare let Npc: ClassOf<NpcClass>;

module.exports = Npc = Entity.extend<NpcClass>({
    init: function(id, kind, x, y, editorData) {
        this._super(id, "npc", kind, x, y);
        this.editorData = editorData || null;
    },

    getState: function() {
        var state: NpcSpawn = this._getBaseState();
        if(this.editorData) {
            state.push(this.editorData);
        }
        return state;
    }
});

export type Api = typeof Npc;
