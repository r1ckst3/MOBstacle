import Player from './player.js';
import type {Player as PlayerType} from './player.js';

    var Warrior = Player.extend<PlayerType, [id: number | string, name: string]>({
        init: function(id, name) {
            this._super(id, name, Types.Entities.WARRIOR);
        },
    });

export default Warrior;
