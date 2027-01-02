import Npc from './npc.js';
import type {Npc as NpcType} from './npc.js';

    var NPCs = {
        Champion: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.CHAMPION, 1);
                this.walkSpeed = 130;
                this.restsFacingDown = false;
                this.atkSpeed = 80;
                this.idleSpeed = 500;
                this.sizeFactor = 1.25;
            }
        }),

        Guard: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.GUARD, 1);
            }
        }),

        King: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.KING, 1);
            }
        }),

        Agent: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.AGENT, 1);
            }
        }),

        Rick: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.RICK, 1);
            }
        }),

        VillageGirl: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.VILLAGEGIRL, 1);
            }
        }),

        Villager: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.VILLAGER, 1);
            }
        }),

        Coder: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.CODER, 1);
            }
        }),

        Scientist: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SCIENTIST, 1);
            }
        }),

        Nyan: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.NYAN, 1);
                this.idleSpeed = 50;
            }
        }),

        Sorcerer: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SORCERER, 1);
                this.idleSpeed = 150;
            }
        }),

        Priest: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.PRIEST, 1);
            }
        }),

        BeachNpc: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.BEACHNPC, 1);
            }
        }),

        ForestNpc: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.FORESTNPC, 1);
            }
        }),

        DesertNpc: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.DESERTNPC, 1);
            }
        }),

        LavaNpc: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.LAVANPC, 1);
            }
        }),

        Sheep: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SHEEP, 1);
                this.restsFacingDown = false;
                this.idleSpeed = 600;
            }
        }),

        BlackSheep: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.BLACKSHEEP, 1);
                this.restsFacingDown = false;
                this.idleSpeed = 600;
            }
        }),

        Lumberjack: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.LUMBERJACK, 1);
            }
        }),

        // Baumstamm und Holzstuecke des Holzfaellers: stehen einfach da.
        Log: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.LOG, 1);
                this.restsFacingDown = false;
            }
        }),

        Wood: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.WOOD, 1);
                this.restsFacingDown = false;
            }
        }),

        // Leo am Strand, Leo in Ruestung und seine beiden Fundstuecke.
        Leo: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.LEO, 1);
            }
        }),

        LeoBeach: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.LEOBEACH, 1);
            }
        }),

        LeoSword: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.LEOSWORD, 1);
            }
        }),

        LeoArmor: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.LEOARMOR, 1);
            }
        }),

        Octocat: Npc.extend<NpcType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.OCTOCAT, 1);
            }
        })
    };

export default NPCs;
