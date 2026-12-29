import Character from './character.js';
import type {Character as CharacterType} from './character.js';

export interface Mob extends CharacterType {
    aggroRange: number;
    isAggressive: boolean;
    label?: boolean;
}

    var Mob = Character.extend<Mob, [id: number, kind: number]>({
        init: function(id, kind) {
            this._super(id, kind);

            this.moveSpeed = Types.getMobStepMs(kind);
            this.aggroRange = 1;
            this.isAggressive = true;
        }
    });

export default Mob;
