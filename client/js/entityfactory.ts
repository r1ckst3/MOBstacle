import Mobs from './mobs.js';
import Items from './items.js';
import NPCs from './npcs.js';
import Warrior from './warrior.js';
import Chest from './chest.js';

import type {Entity} from './entity.js';

type Builder = (id: number, name?: string) => Entity;
var EntityFactory = {} as {
    createEntity(kind: number, id: number, name?: string): Entity | undefined;
    builders: Builder[];
};

    EntityFactory.createEntity = function(kind: number, id: number, name?: string) {
        if(!kind) {
            console.error("kind is undefined", new Error().stack);
            return;
        }

        if(typeof EntityFactory.builders[kind] !== 'function') {
            throw Error(kind + " is not a valid Entity type");
        }

        return EntityFactory.builders[kind]!(id, name);
    };

    EntityFactory.builders = [];

    EntityFactory.builders[Types.Entities.WARRIOR] = function(id, name) {
        return new Warrior(id, name!);
    };

    EntityFactory.builders[Types.Entities.RAT] = function(id) {
        return new Mobs.Rat(id);
    };

    EntityFactory.builders[Types.Entities.SKELETON] = function(id) {
        return new Mobs.Skeleton(id);
    };

    EntityFactory.builders[Types.Entities.SKELETON2] = function(id) {
        return new Mobs.Skeleton2(id);
    };

    EntityFactory.builders[Types.Entities.SPECTRE] = function(id) {
        return new Mobs.Spectre(id);
    };

    EntityFactory.builders[Types.Entities.DEATHKNIGHT] = function(id) {
        return new Mobs.Deathknight(id);
    };

    EntityFactory.builders[Types.Entities.WITCH] = function(id) {
        return new Mobs.Witch(id);
    };

    EntityFactory.builders[Types.Entities.GOBLIN] = function(id) {
        return new Mobs.Goblin(id);
    };

    EntityFactory.builders[Types.Entities.OGRE] = function(id) {
        return new Mobs.Ogre(id);
    };

    EntityFactory.builders[Types.Entities.CRAB] = function(id) {
        return new Mobs.Crab(id);
    };

    EntityFactory.builders[Types.Entities.SNAKE] = function(id) {
        return new Mobs.Snake(id);
    };

    EntityFactory.builders[Types.Entities.EYE] = function(id) {
        return new Mobs.Eye(id);
    };

    EntityFactory.builders[Types.Entities.SPIDERBOSS] = function(id) {
        return new Mobs.Spiderboss(id);
    };

    EntityFactory.builders[Types.Entities.SPIDER] = function(id) {
        return new Mobs.Spider(id);
    };

    EntityFactory.builders[Types.Entities.BAT] = function(id) {
        return new Mobs.Bat(id);
    };

    EntityFactory.builders[Types.Entities.WIZARD] = function(id) {
        return new Mobs.Wizard(id);
    };

    EntityFactory.builders[Types.Entities.BOSS] = function(id) {
        return new Mobs.Boss(id);
    };

    EntityFactory.builders[Types.Entities.SWORD2] = function(id) {
        return new Items.Sword2(id);
    };

    EntityFactory.builders[Types.Entities.AXE] = function(id) {
        return new Items.Axe(id);
    };

    EntityFactory.builders[Types.Entities.REDSWORD] = function(id) {
        return new Items.RedSword(id);
    };

    EntityFactory.builders[Types.Entities.BLUESWORD] = function(id) {
        return new Items.BlueSword(id);
    };

    EntityFactory.builders[Types.Entities.GOLDENSWORD] = function(id) {
        return new Items.GoldenSword(id);
    };

    EntityFactory.builders[Types.Entities.MORNINGSTAR] = function(id) {
        return new Items.MorningStar(id);
    };

    EntityFactory.builders[Types.Entities.MAILARMOR] = function(id) {
        return new Items.MailArmor(id);
    };

    EntityFactory.builders[Types.Entities.LEATHERARMOR] = function(id) {
        return new Items.LeatherArmor(id);
    };

    EntityFactory.builders[Types.Entities.PLATEARMOR] = function(id) {
        return new Items.PlateArmor(id);
    };

    EntityFactory.builders[Types.Entities.REDARMOR] = function(id) {
        return new Items.RedArmor(id);
    };

    EntityFactory.builders[Types.Entities.GOLDENARMOR] = function(id) {
        return new Items.GoldenArmor(id);
    };

    EntityFactory.builders[Types.Entities.FLASK] = function(id) {
        return new Items.Flask(id);
    };

    EntityFactory.builders[Types.Entities.MANAPOTION] = function(id) {
        return new Items.ManaPotion(id);
    };

    EntityFactory.builders[Types.Entities.INVISPOTION] = function(id) {
        return new Items.InvisPotion(id);
    };

    EntityFactory.builders[Types.Entities.FIREPOTION] = function(id) {
        return new Items.FirePotion(id);
    };

    EntityFactory.builders[Types.Entities.BURGER] = function(id) {
        return new Items.Burger(id);
    };

    EntityFactory.builders[Types.Entities.CAKE] = function(id) {
        return new Items.Cake(id);
    };

    EntityFactory.builders[Types.Entities.GOLD] = function(id) {
        return new Items.Gold(id);
    };

    EntityFactory.builders[Types.Entities.CHEST] = function(id) {
        return new Chest(id);
    };

    EntityFactory.builders[Types.Entities.CHAMPION] = function(id) {
        return new NPCs.Champion(id);
    };

    EntityFactory.builders[Types.Entities.CHAINARMOR] = function(id) {
        return new Items.ChainArmor(id);
    };

    EntityFactory.builders[Types.Entities.STEELARMOR] = function(id) {
        return new Items.SteelArmor(id);
    };

    EntityFactory.builders[Types.Entities.SPIKEDARMOR] = function(id) {
        return new Items.SpikedArmor(id);
    };

    EntityFactory.builders[Types.Entities.RING_HEALTH] = function(id) {
        return new Items.RING_HEALTH(id);
    };

    EntityFactory.builders[Types.Entities.RING_MANA] = function(id) {
        return new Items.RING_MANA(id);
    };

    EntityFactory.builders[Types.Entities.RING_KNOCKBACK] = function(id) {
        return new Items.RING_KNOCKBACK(id);
    };

    EntityFactory.builders[Types.Entities.RING_SPEED] = function(id) {
        return new Items.RING_SPEED(id);
    };

    EntityFactory.builders[Types.Entities.AMULET_HEALTH] = function(id) {
        return new Items.AMULET_HEALTH(id);
    };

    EntityFactory.builders[Types.Entities.AMULET_MANA] = function(id) {
        return new Items.AMULET_MANA(id);
    };

    EntityFactory.builders[Types.Entities.AMULET_KNOCKBACK] = function(id) {
        return new Items.AMULET_KNOCKBACK(id);
    };

    EntityFactory.builders[Types.Entities.AMULET_SPEED] = function(id) {
        return new Items.AMULET_SPEED(id);
    };

    EntityFactory.builders[Types.Entities.SCROLL_FIRE] = function(id) {
        return new Items.SCROLL_FIRE(id);
    };

    EntityFactory.builders[Types.Entities.SCROLL_ICE] = function(id) {
        return new Items.SCROLL_ICE(id);
    };

    EntityFactory.builders[Types.Entities.SCROLL_BOLT] = function(id) {
        return new Items.SCROLL_BOLT(id);
    };

    EntityFactory.builders[Types.Entities.GUARD] = function(id) {
        return new NPCs.Guard(id);
    };

    EntityFactory.builders[Types.Entities.KING] = function(id) {
        return new NPCs.King(id);
    };

    EntityFactory.builders[Types.Entities.VILLAGEGIRL] = function(id) {
        return new NPCs.VillageGirl(id);
    };

    EntityFactory.builders[Types.Entities.VILLAGER] = function(id) {
        return new NPCs.Villager(id);
    };

    EntityFactory.builders[Types.Entities.CODER] = function(id) {
        return new NPCs.Coder(id);
    };

    EntityFactory.builders[Types.Entities.AGENT] = function(id) {
        return new NPCs.Agent(id);
    };

    EntityFactory.builders[Types.Entities.RICK] = function(id) {
        return new NPCs.Rick(id);
    };

    EntityFactory.builders[Types.Entities.SCIENTIST] = function(id) {
        return new NPCs.Scientist(id);
    };

    EntityFactory.builders[Types.Entities.NYAN] = function(id) {
        return new NPCs.Nyan(id);
    };

    EntityFactory.builders[Types.Entities.PRIEST] = function(id) {
        return new NPCs.Priest(id);
    };

    EntityFactory.builders[Types.Entities.SORCERER] = function(id) {
        return new NPCs.Sorcerer(id);
    };

    EntityFactory.builders[Types.Entities.OCTOCAT] = function(id) {
        return new NPCs.Octocat(id);
    };

    EntityFactory.builders[Types.Entities.CHICK] = function(id) {
        return new Mobs.Chick(id);
    };

    EntityFactory.builders[Types.Entities.HEN] = function(id) {
        return new Mobs.Hen(id);
    };

    EntityFactory.builders[Types.Entities.ROOSTER] = function(id) {
        return new Mobs.Rooster(id);
    };

    EntityFactory.builders[Types.Entities.SHEEP] = function(id) {
        return new NPCs.Sheep(id);
    };

    EntityFactory.builders[Types.Entities.BLACKSHEEP] = function(id) {
        return new NPCs.BlackSheep(id);
    };

    EntityFactory.builders[Types.Entities.LUMBERJACK] = function(id) {
        return new NPCs.Lumberjack(id);
    };

    EntityFactory.builders[Types.Entities.LOG] = function(id) {
        return new NPCs.Log(id);
    };

    EntityFactory.builders[Types.Entities.WOOD] = function(id) {
        return new NPCs.Wood(id);
    };

    EntityFactory.builders[Types.Entities.LEO] = function(id) {
        return new NPCs.Leo(id);
    };

    EntityFactory.builders[Types.Entities.LEOBEACH] = function(id) {
        return new NPCs.LeoBeach(id);
    };

    EntityFactory.builders[Types.Entities.LEOSWORD] = function(id) {
        return new NPCs.LeoSword(id);
    };

    EntityFactory.builders[Types.Entities.LEOARMOR] = function(id) {
        return new NPCs.LeoArmor(id);
    };

    EntityFactory.builders[Types.Entities.BEACHNPC] = function(id) {
        return new NPCs.BeachNpc(id);
    };

    EntityFactory.builders[Types.Entities.FORESTNPC] = function(id) {
        return new NPCs.ForestNpc(id);
    };

    EntityFactory.builders[Types.Entities.DESERTNPC] = function(id) {
        return new NPCs.DesertNpc(id);
    };

    EntityFactory.builders[Types.Entities.LAVANPC] = function(id) {
        return new NPCs.LavaNpc(id);
    };

export default EntityFactory;
