'use strict';
// Schaden und Lebenspunkte.
const Utils = require('./utils.cts') as { randomInt(min: number, max: number): number };

const ROLL_SEED = 0xf0ee23b4;

const Formulas = {
    dmg(weaponLevel: number, armorLevel: number): number {
        const dealt = weaponLevel * Utils.randomInt(5, 10),
            absorbed = armorLevel * Utils.randomInt(1, 3),
            dmg = dealt - absorbed;

        if(dmg <= 0) {
            return Utils.randomInt(2, 4);
        } else {
            return dmg;
        }
    },

    // Bosse und Riesen: anderthalbfach, und auch durch gute Ruestung mindestens ein Zehntel des Lebens.
    boss(damage: number, player: { maxHitPoints?: number }): number {
        return Math.max(Math.round(damage * 1.5), Math.round((player.maxHitPoints || 0) * 0.1));
    },

    hp(armorLevel: number): number {
        return 80 + ((armorLevel - 1) * 30);
    }
};

module.exports = Formulas;
export type Api = typeof Formulas;
