// Gemeinsame Spieltypen. `npm run build` erzeugt daraus gametypes.js: im Browser ein klassisches Skript
// (globales `Types`), in Node ein CommonJS-Modul. Nur loeschbare Syntax, kein import/export von Werten.
type Table<K extends string> = {[key in K]: number};
type MessageIds = import('./protocol').MessageIds;
type EntityName =
    | 'WARRIOR' | 'RAT' | 'SKELETON' | 'GOBLIN' | 'OGRE' | 'SPECTRE' | 'CRAB' | 'BAT' | 'SPIDER' | 'SPIDERBOSS' | 'WIZARD' | 'EYE' | 'SNAKE'
    | 'SKELETON2' | 'BOSS' | 'DEATHKNIGHT' | 'FIREFOX' | 'CLOTHARMOR' | 'LEATHERARMOR' | 'MAILARMOR' | 'PLATEARMOR'
    | 'REDARMOR' | 'GOLDENARMOR' | 'FLASK' | 'BURGER' | 'CHEST' | 'FIREPOTION' | 'CAKE' | 'GUARD' | 'KING'
    | 'OCTOCAT' | 'VILLAGEGIRL' | 'VILLAGER' | 'PRIEST' | 'SCIENTIST' | 'AGENT' | 'RICK' | 'NYAN' | 'SORCERER'
    | 'BEACHNPC' | 'FORESTNPC' | 'DESERTNPC' | 'LAVANPC' | 'CODER' | 'SWORD1' | 'SWORD2' | 'REDSWORD'
    | 'GOLDENSWORD' | 'MORNINGSTAR' | 'AXE' | 'BLUESWORD' | 'MANAPOTION' | 'CHAMPION' | 'CHAINARMOR' | 'STEELARMOR'
    | 'SPIKEDARMOR' | 'RING_HEALTH' | 'RING_MANA' | 'RING_KNOCKBACK' | 'RING_SPEED' | 'AMULET_HEALTH'
    | 'AMULET_MANA' | 'AMULET_KNOCKBACK' | 'AMULET_SPEED' | 'SCROLL_FIRE' | 'SCROLL_ICE' | 'SCROLL_BOLT' | 'WITCH'
    | 'SHEEP' | 'BLACKSHEEP' | 'GOLD' | 'INVISPOTION' | 'CHICK' | 'HEN' | 'ROOSTER' | 'LUMBERJACK' | 'LOG' | 'WOOD'
    | 'LEO' | 'LEOBEACH' | 'LEOSWORD' | 'LEOARMOR';
type EffectName =
    | 'FIRE' | 'GIANT' | 'SPIN' | 'SLASH' | 'CHAMPION' | 'STRIKE' | 'ICE' | 'RAISE' | 'HEALTH' | 'ENCHANT' | 'SIGN'
    | 'SPIKES' | 'POISON' | 'DRAIN' | 'ZAP' | 'DANCE' | 'INVISIBLE'
    | 'GRAB' | 'PREY' | 'LIFT' | 'HELD' | 'TRAMPLE' | 'FLAT' | 'SUMMON' | 'FLUNG' | 'BLOCK' | 'DEFLECT';
type KindCallback = (kind: number, name: string) => void;
type Jewel = {amulet: boolean; effect: string};
type KindTable = {[name: string]: [number, string]};

interface GameTypes {
    Messages: MessageIds;
    Entities: Table<EntityName>;
    Orientations: Table<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'>;
    Effects: Table<EffectName>;
    rankedWeapons: number[];
    rankedArmors: number[];
    MobStepMs: {[name: string]: number};
    SPELLS: string[];
    Potions: {MAX: number; HEAL: number};
    Magic: {MAX: number; COST: {[spell: string]: number}; PER_POTION: number; COOLDOWN_MS: number; MS_PER_TILE: number;
        BURN_LEVEL: number; BLAST_LEVEL: number; FIELD_MS: number};
    getWeaponRank(weaponKind: number): number;
    getArmorRank(armorKind: number): number;
    getMobStepMs(kind: number): number;
    isPlayer(kind: number): boolean;
    isMob(kind: number): boolean;
    isNpc(kind: number): boolean;
    isCharacter(kind: number): boolean;
    isArmor(kind: number): boolean;
    isWeapon(kind: number): boolean;
    isObject(kind: number): boolean;
    isChest(kind: number): boolean;
    isItem(kind: number): boolean;
    isHealingItem(kind: number): boolean;
    isExpendableItem(kind: number): boolean;
    getJewel(kind: number): Jewel | null;
    getStepMs(power: number): number;
    getScroll(kind: number): string | null;
    getScrollKind(spell: string): number;
    getMagicLevel(weaponKind: number, armorKind: number): number;
    getFireballRange(level: number): number;
    // Bei unbekannten Namen oder Arten kommt zur Laufzeit `undefined` zurueck.
    getKindFromString(kind: string): number;
    getKindAsString(kind: number): string;
    forEachKind(callback: KindCallback): void;
    forEachMobOrNpcKind(callback: KindCallback): void;
    forEachArmorKind(callback: KindCallback): void;
    getOrientationAsString(orientation: number): string;
    getMessageTypeAsString(type: number): string;
}

declare var require: (id: string) => unknown;
declare var module: {exports: unknown};
declare var exports: unknown;
// Ohne `var`: `Types` bleibt wie bisher eine globale Variable.
declare var Types: GameTypes;


Types = {
    Messages: {
        HELLO: 0,
        WELCOME: 1,
        SPAWN: 2,
        DESPAWN: 3,
        MOVE: 4,
        LOOTMOVE: 5,
        AGGRO: 6,
        ATTACK: 7,
        HIT: 8,
        HURT: 9,
        HEALTH: 10,
        CHAT: 11,
        LOOT: 12,
        EQUIP: 13,
        DROP: 14,
        TELEPORT: 15,
        DAMAGE: 16,
        POPULATION: 17,
        KILL: 18,
        LIST: 19,
        WHO: 20,
        ZONE: 21,
        DESTROY: 22,
        HP: 23,
        BLINK: 24,
        OPEN: 25,
        CHECK: 26,
        ANNOUNCEMENT: 27,
        NPC_INTERACT: 28,
        STORY_DIALOGUE: 29,
        EFFECT: 40,
        MANA: 41,
        CAST: 42,
        FIREBALL: 43,
        POTIONS: 44,
        MARK: 45,
        JEWELS: 46,
        FEAT: 47,
        SPELL: 48,
        FROG: 49,
        WITCHPOTION: 50,
        CROWN: 51,
        SAIL: 52,
        BLAST: 53,
        PROGRESS: 54,
        FEAST: 55,
        QUESTSPOTS: 56,
        QUESTBOARD: 57,
        HEXBALL: 58,
        GOLD: 59,
        CHESS: 60,
        CAULDRON: 61,
        MEMORY: 69,
        BLACKJACK: 70,
        POKER: 71,
        ARENA: 72,
        BAR: 73,
        PLAYERS: 74
    } satisfies MessageIds,

    Entities: {
        WARRIOR: 1,

        RAT: 2,
        SKELETON: 3,
        GOBLIN: 4,
        OGRE: 5,
        SPECTRE: 6,
        CRAB: 7,
        BAT: 8,
        WIZARD: 9,
        EYE: 10,
        SNAKE: 11,
        SKELETON2: 12,
        BOSS: 13,
        DEATHKNIGHT: 14,

        FIREFOX: 20,
        CLOTHARMOR: 21,
        LEATHERARMOR: 22,
        MAILARMOR: 23,
        PLATEARMOR: 24,
        REDARMOR: 25,
        GOLDENARMOR: 26,

        FLASK: 35,
        BURGER: 36,
        CHEST: 37,
        FIREPOTION: 38,
        CAKE: 39,

        GUARD: 40,
        KING: 41,
        OCTOCAT: 42,
        VILLAGEGIRL: 43,
        VILLAGER: 44,
        PRIEST: 45,
        SCIENTIST: 46,
        AGENT: 47,
        RICK: 48,
        NYAN: 49,
        SORCERER: 50,
        BEACHNPC: 51,
        FORESTNPC: 52,
        DESERTNPC: 53,
        LAVANPC: 54,
        CODER: 55,

        SWORD1: 60,
        SWORD2: 61,
        REDSWORD: 62,
        GOLDENSWORD: 63,
        MORNINGSTAR: 64,
        AXE: 65,
        BLUESWORD: 66,

        MANAPOTION: 67,
        CHAMPION: 68,
        CHAINARMOR: 69,
        STEELARMOR: 70,
        SPIKEDARMOR: 71,
        RING_HEALTH: 72,
        RING_MANA: 73,
        RING_KNOCKBACK: 74,
        RING_SPEED: 75,
        AMULET_HEALTH: 76,
        AMULET_MANA: 77,
        AMULET_KNOCKBACK: 78,
        AMULET_SPEED: 79,
        SCROLL_FIRE: 80,
        SCROLL_ICE: 81,
        SCROLL_BOLT: 82,
        WITCH: 83,
        SHEEP: 84,
        BLACKSHEEP: 85,
        GOLD: 86,
        INVISPOTION: 87,
        CHICK: 88,
        HEN: 89,
        ROOSTER: 90,
        SPIDER: 91,
        SPIDERBOSS: 92,
        LUMBERJACK: 93,
        LOG: 94,
        WOOD: 95,
        LEO: 96,
        LEOBEACH: 97,
        LEOSWORD: 98,
        LEOARMOR: 99
    } satisfies Table<EntityName>,

    Orientations: {
        UP: 1,
        DOWN: 2,
        LEFT: 3,
        RIGHT: 4
    }
} as GameTypes;

var kinds = {
    warrior: [Types.Entities.WARRIOR, "player"],

    rat: [Types.Entities.RAT, "mob"],
    skeleton: [Types.Entities.SKELETON , "mob"],
    goblin: [Types.Entities.GOBLIN, "mob"],
    witch: [Types.Entities.WITCH, "mob"],
    ogre: [Types.Entities.OGRE, "mob"],
    spectre: [Types.Entities.SPECTRE, "mob"],
    deathknight: [Types.Entities.DEATHKNIGHT, "mob"],
    crab: [Types.Entities.CRAB, "mob"],
    snake: [Types.Entities.SNAKE, "mob"],
    bat: [Types.Entities.BAT, "mob"],
    spider: [Types.Entities.SPIDER, "mob"],
    spiderboss: [Types.Entities.SPIDERBOSS, "mob"],
    wizard: [Types.Entities.WIZARD, "mob"],
    eye: [Types.Entities.EYE, "mob"],
    skeleton2: [Types.Entities.SKELETON2, "mob"],
    boss: [Types.Entities.BOSS, "mob"],

    sword1: [Types.Entities.SWORD1, "weapon"],
    sword2: [Types.Entities.SWORD2, "weapon"],
    axe: [Types.Entities.AXE, "weapon"],
    redsword: [Types.Entities.REDSWORD, "weapon"],
    bluesword: [Types.Entities.BLUESWORD, "weapon"],
    goldensword: [Types.Entities.GOLDENSWORD, "weapon"],
    morningstar: [Types.Entities.MORNINGSTAR, "weapon"],

    firefox: [Types.Entities.FIREFOX, "armor"],
    clotharmor: [Types.Entities.CLOTHARMOR, "armor"],
    leatherarmor: [Types.Entities.LEATHERARMOR, "armor"],
    mailarmor: [Types.Entities.MAILARMOR, "armor"],
    platearmor: [Types.Entities.PLATEARMOR, "armor"],
    chainarmor: [Types.Entities.CHAINARMOR, "armor"],
    steelarmor: [Types.Entities.STEELARMOR, "armor"],
    spikedarmor: [Types.Entities.SPIKEDARMOR, "armor"],
    champion: [Types.Entities.CHAMPION, "npc"],
    redarmor: [Types.Entities.REDARMOR, "armor"],
    goldenarmor: [Types.Entities.GOLDENARMOR, "armor"],

    flask: [Types.Entities.FLASK, "object"],
    cake: [Types.Entities.CAKE, "object"],
    burger: [Types.Entities.BURGER, "object"],
    chest: [Types.Entities.CHEST, "object"],
    gold: [Types.Entities.GOLD, "object"],
    firepotion: [Types.Entities.FIREPOTION, "object"],
    manapotion: [Types.Entities.MANAPOTION, "object"],
    invispotion: [Types.Entities.INVISPOTION, "object"],
    "scroll-fire": [Types.Entities.SCROLL_FIRE, "object"],
    "scroll-ice": [Types.Entities.SCROLL_ICE, "object"],
    "scroll-bolt": [Types.Entities.SCROLL_BOLT, "object"],
    "ring-health": [Types.Entities.RING_HEALTH, "object"],
    "ring-mana": [Types.Entities.RING_MANA, "object"],
    "ring-knockback": [Types.Entities.RING_KNOCKBACK, "object"],
    "ring-speed": [Types.Entities.RING_SPEED, "object"],
    "amulet-health": [Types.Entities.AMULET_HEALTH, "object"],
    "amulet-mana": [Types.Entities.AMULET_MANA, "object"],
    "amulet-knockback": [Types.Entities.AMULET_KNOCKBACK, "object"],
    "amulet-speed": [Types.Entities.AMULET_SPEED, "object"],

    guard: [Types.Entities.GUARD, "npc"],
    villagegirl: [Types.Entities.VILLAGEGIRL, "npc"],
    villager: [Types.Entities.VILLAGER, "npc"],
    coder: [Types.Entities.CODER, "npc"],
    scientist: [Types.Entities.SCIENTIST, "npc"],
    priest: [Types.Entities.PRIEST, "npc"],
    king: [Types.Entities.KING, "npc"],
    rick: [Types.Entities.RICK, "npc"],
    nyan: [Types.Entities.NYAN, "npc"],
    sorcerer: [Types.Entities.SORCERER, "npc"],
    agent: [Types.Entities.AGENT, "npc"],
    octocat: [Types.Entities.OCTOCAT, "npc"],
    beachnpc: [Types.Entities.BEACHNPC, "npc"],
    forestnpc: [Types.Entities.FORESTNPC, "npc"],
    desertnpc: [Types.Entities.DESERTNPC, "npc"],
    lavanpc: [Types.Entities.LAVANPC, "npc"],
    sheep: [Types.Entities.SHEEP, "npc"],
    lumberjack: [Types.Entities.LUMBERJACK, "npc"],
    log: [Types.Entities.LOG, "npc"],
    wood: [Types.Entities.WOOD, "npc"],
    leo: [Types.Entities.LEO, "npc"],
    leobeach: [Types.Entities.LEOBEACH, "npc"],
    leosword: [Types.Entities.LEOSWORD, "npc"],
    leoarmor: [Types.Entities.LEOARMOR, "npc"],
    blacksheep: [Types.Entities.BLACKSHEEP, "npc"],
    chick: [Types.Entities.CHICK, "mob"],
    hen: [Types.Entities.HEN, "mob"],
    rooster: [Types.Entities.ROOSTER, "mob"],

    getType: function(kind: number): string | null | undefined {
        var definition = (kinds as unknown as KindTable)[Types.getKindAsString(kind)];
        return Array.isArray(definition) ? definition[1] : null;
    }
};

Types.rankedWeapons = [
    Types.Entities.SWORD1,
    Types.Entities.SWORD2,
    Types.Entities.AXE,
    Types.Entities.MORNINGSTAR,
    Types.Entities.BLUESWORD,
    Types.Entities.REDSWORD,
    Types.Entities.GOLDENSWORD
];

Types.rankedArmors = [
    Types.Entities.CLOTHARMOR,
    Types.Entities.LEATHERARMOR,
    Types.Entities.MAILARMOR,
    Types.Entities.CHAINARMOR,
    Types.Entities.PLATEARMOR,
    Types.Entities.STEELARMOR,
    Types.Entities.REDARMOR,
    Types.Entities.SPIKEDARMOR,
    Types.Entities.GOLDENARMOR
];

Types.getWeaponRank = function(weaponKind: number) {
    return Types.rankedWeapons.indexOf(weaponKind);
};

Types.getArmorRank = function(armorKind: number) {
    return Types.rankedArmors.indexOf(armorKind);
};

Types.Effects = {
    FIRE: 1,
    GIANT: 2,
    SPIN: 3,
    SLASH: 4,
    CHAMPION: 5,
    STRIKE: 6,
    ICE: 7,
    RAISE: 8,
    HEALTH: 9,
    ENCHANT: 10,
    SIGN: 11,
    SPIKES: 12,
    POISON: 13,
    DRAIN: 14,
    ZAP: 15,
    DANCE: 16,
    INVISIBLE: 17,
    // Skelettkoenig: GRAB/LIFT/TRAMPLE am Koenig, PREY/HELD/FLAT am Spieler
    GRAB: 18,
    PREY: 19,
    LIFT: 20,
    HELD: 21,
    TRAMPLE: 22,
    FLAT: 23,
    // am Spieler: vom Rundumschlag des Koenigs weggeschleudert
    FLUNG: 25,
    // Skelettkoenig hebt den Schild (Wert: Dauer * 10 + Richtung 0 unten, 1 links, 2 rechts, 3 oben); Treffer prallt ab
    BLOCK: 26,
    DEFLECT: 27,
    // beschworenes Skelett (sorcery.cts): Restzeit des Aufbaus in ms
    SUMMON: 24
} satisfies Table<EffectName>;

Types.MobStepMs = {
    rat: 350,
    skeleton: 350,
    skeleton2: 200,
    spectre: 150,
    deathknight: 220,
    goblin: 150,
    ogre: 300,
    crab: 200,
    snake: 200,
    eye: 200,
    bat: 120,
    spider: 150,
    spiderboss: 220,
    wizard: 200,
    boss: 300
};

Types.getMobStepMs = function(kind: number) {
    return Types.MobStepMs[Types.getKindAsString(kind)] || 200;
};

Types.isPlayer = function(kind: number) {
    return kinds.getType(kind) === "player";
};

Types.isMob = function(kind: number) {
    return kinds.getType(kind) === "mob";
};

Types.isNpc = function(kind: number) {
    return kinds.getType(kind) === "npc";
};

Types.isCharacter = function(kind: number) {
    return Types.isMob(kind) || Types.isNpc(kind) || Types.isPlayer(kind);
};

Types.isArmor = function(kind: number) {
    return kinds.getType(kind) === "armor";
};

Types.isWeapon = function(kind: number) {
    return kinds.getType(kind) === "weapon";
};

Types.isObject = function(kind: number) {
    return kinds.getType(kind) === "object";
};

Types.isChest = function(kind: number) {
    return kind === Types.Entities.CHEST;
};

Types.isItem = function(kind: number) {
    return Types.isWeapon(kind)
        || Types.isArmor(kind)
        || (Types.isObject(kind) && !Types.isChest(kind));
};

Types.isHealingItem = function(kind: number) {
    return kind === Types.Entities.FLASK
        || kind === Types.Entities.BURGER;
};

Types.isExpendableItem = function(kind: number) {
    return Types.isHealingItem(kind)
        || kind === Types.Entities.FIREPOTION
        || kind === Types.Entities.MANAPOTION
        || kind === Types.Entities.INVISPOTION
        || Boolean(Types.getScroll(kind))
        || Boolean(Types.getJewel(kind))
        || kind === Types.Entities.CAKE;
};

// Heiltraenke im Vorrat; rettet bei einem toedlichen Treffer.
Types.getJewel = function(kind: number) {
    var first = Types.Entities.RING_HEALTH, index = kind - first,
        effects = ['health', 'mana', 'knockback', 'speed'];
    if(!(index >= 0 && index < 8)) { return null; }
    return {amulet: index >= 4, effect: effects[index % 4]!};
};

// Schrittdauer in ms nach Staerke des Tempo-Schmucks.
Types.getStepMs = function(power: number) {
    return 120 - Math.min(3, power || 0) * 10;
};

Types.SPELLS = ['fire', 'ice', 'bolt'];
Types.getScroll = function(kind: number) {
    return Types.SPELLS[kind - Types.Entities.SCROLL_FIRE] || null;
};
Types.getScrollKind = function(spell: string) {
    return Types.Entities.SCROLL_FIRE + Types.SPELLS.indexOf(spell);
};

Types.Potions = {MAX: 5, HEAL: 40};

Types.Magic = {
    MAX: 100,
    COST: {fire: 10, ice: 15, bolt: 20},
    PER_POTION: 40,
    COOLDOWN_MS: 600,
    MS_PER_TILE: 70,
    BURN_LEVEL: 3,
    BLAST_LEVEL: 4,
    FIELD_MS: 3000
};

// Magiestufe 1 bis 7 aus der Ausruestung.
Types.getMagicLevel = function(weaponKind: number, armorKind: number) {
    var ranks = Math.max(0, Types.getWeaponRank(weaponKind)) + Math.max(0, Types.getArmorRank(armorKind));
    return Math.min(7, 1 + Math.floor(ranks / 2));
};

Types.getFireballRange = function(level: number) {
    return 5 + level;
};

Types.getKindFromString = function(kind: string) {
    if(kind in kinds) {
        return (kinds as unknown as KindTable)[kind]![0];
    }
} as GameTypes['getKindFromString'];

Types.getKindAsString = function(kind: number) {
    for(var k in kinds) {
        if((kinds as unknown as KindTable)[k]![0] === kind) {
            return k;
        }
    }
} as GameTypes['getKindAsString'];

Types.forEachKind = function(callback: KindCallback) {
    for(var k in kinds) {
        callback((kinds as unknown as KindTable)[k]![0], k);
    }
};

Types.forEachMobOrNpcKind = function(callback: KindCallback) {
    Types.forEachKind(function(kind: number, kindName: string) {
        if(Types.isMob(kind) || Types.isNpc(kind)) {
            callback(kind, kindName);
        }
    });
};

Types.forEachArmorKind = function(callback: KindCallback) {
    Types.forEachKind(function(kind: number, kindName: string) {
        if(Types.isArmor(kind)) {
            callback(kind, kindName);
        }
    });
};

Types.getOrientationAsString = function(orientation: number) {
    switch(orientation) {
        case Types.Orientations.LEFT: return "left"; break;
        case Types.Orientations.RIGHT: return "right"; break;
        case Types.Orientations.UP: return "up"; break;
        case Types.Orientations.DOWN: return "down"; break;
    }
} as GameTypes['getOrientationAsString'];

Types.getMessageTypeAsString = function(type: number) {
    var typeName: string | undefined;
    var messages = Types.Messages as unknown as Record<string, number>;
    for(var name in messages) {
        if(messages[name] === type) {
            typeName = name;
        }
    }
    if(!typeName) {
        typeName = "UNKNOWN";
    }
    return typeName;
};

if(!(typeof exports === 'undefined')) {
    module.exports = Types;
}

export type Api = GameTypes;
