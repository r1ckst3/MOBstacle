var Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

type Stats = {drops: {[item: string]: number}; hp: number; armor: number; weapon: number};
type Table = {[name: string]: Stats} & {
    getArmorLevel(kind: number): number | undefined;
    getWeaponLevel(kind: number): number | undefined;
    getHitPoints(kind: number): number;
};
declare const log: {error(message: string): void};

var Properties = {
    rat: {
        drops: {
            flask: 40,
            burger: 10,
            firepotion: 5
        },
        hp: 25,
        armor: 1,
        weapon: 1
    },

    skeleton: {
        drops: {
            flask: 40,
            mailarmor: 10,
            axe: 20,
            firepotion: 5
        },
        hp: 110,
        armor: 2,
        weapon: 2
    },

    witch: {
        drops: {},
        hp: 120,
        armor: 2,
        weapon: 2
    },

    goblin: {
        drops: {
            flask: 50,
            leatherarmor: 20,
            axe: 10,
            firepotion: 5
        },
        hp: 90,
        armor: 2,
        weapon: 1
    },

    ogre: {
        drops: {
            burger: 10,
            flask: 50,
            platearmor: 20,
            morningstar: 20,
            firepotion: 5
        },
        hp: 200,
        armor: 3,
        weapon: 2
    },

    spectre: {
        drops: {
            flask: 30,
            redarmor: 40,
            redsword: 30,
            firepotion: 5
        },
        hp: 250,
        armor: 2,
        weapon: 4
    },

    deathknight: {
        drops: {
            burger: 95,
            firepotion: 5
        },
        hp: 250,
        armor: 3,
        weapon: 3
    },

    crab: {
        drops: {
            flask: 50,
            axe: 20,
            leatherarmor: 10,
            firepotion: 5
        },
        hp: 60,
        armor: 2,
        weapon: 1
    },

    snake: {
        drops: {
            flask: 50,
            mailarmor: 10,
            morningstar: 10,
            firepotion: 5
        },
        hp: 150,
        armor: 3,
        weapon: 2
    },

    skeleton2: {
        drops: {
            flask: 60,
            platearmor: 15,
            bluesword: 15,
            firepotion: 5
        },
        hp: 200,
        armor: 3,
        weapon: 3
    },

    eye: {
        drops: {
            flask: 50,
            redarmor: 20,
            redsword: 10,
            firepotion: 5
        },
        hp: 200,
        armor: 3,
        weapon: 3
    },

    spiderboss: {
        drops: {
            firepotion: 100
        },
        hp: 900,
        armor: 4,
        weapon: 5
    },

    spider: {
        drops: {
            flask: 50,
            firepotion: 5
        },
        hp: 90,
        armor: 2,
        weapon: 3
    },

    bat: {
        drops: {
            flask: 50,
            axe: 10,
            firepotion: 5
        },
        hp: 80,
        armor: 2,
        weapon: 1
    },

    wizard: {
        drops: {
            flask: 50,
            platearmor: 20,
            firepotion: 5
        },
        hp: 100,
        armor: 2,
        weapon: 6
    },

    boss: {
        drops: {
            goldensword: 100
        },
        hp: 1337,
        armor: 6,
        weapon: 7
    },

    // Federvieh (poultry.cts): jeder Treffer zaehlt eins, nie Beute
    chick: {drops: {}, hp: 1, armor: 1, weapon: 1},
    hen: {drops: {}, hp: 3, armor: 1, weapon: 1},
    rooster: {drops: {}, hp: 1, armor: 1, weapon: 1}
} as unknown as Table;

Properties.getArmorLevel = function(kind: number) {
    try {
        if(Types.isMob(kind)) {
            return Properties[Types.getKindAsString(kind)]!.armor;
        } else {
            return Types.getArmorRank(kind) + 1;
        }
    } catch(e) {
        log.error("No level found for armor: "+Types.getKindAsString(kind));
    }
};

Properties.getWeaponLevel = function(kind: number) {
    try {
        if(Types.isMob(kind)) {
            return Properties[Types.getKindAsString(kind)]!.weapon;
        } else {
            return Types.getWeaponRank(kind) + 1;
        }
    } catch(e) {
        log.error("No level found for weapon: "+Types.getKindAsString(kind));
    }
};

Properties.getHitPoints = function(kind: number) {
    return Properties[Types.getKindAsString(kind)]!.hp;
};

module.exports = Properties;
export type Api = typeof Properties;
