import Mob from './mob.js';
import Timer from './timer.js';
import type {Mob as MobType} from './mob.js';

export interface Boss extends MobType {
    atkRate: number;
}

    var Mobs = {
        Chick: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.CHICK);
                this.moveSpeed = 250;
                this.atkSpeed = 80;
                this.idleSpeed = 600;
                this.isAggressive = false;
            }
        }),

        Hen: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.HEN);
                this.moveSpeed = 250;
                this.atkSpeed = 80;
                this.idleSpeed = 600;
                this.isAggressive = false;
            }
        }),

        Rooster: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.ROOSTER);
                this.moveSpeed = 120;
                this.atkSpeed = 80;
                this.idleSpeed = 600;
                this.isAggressive = false;
            }
        }),

        Rat: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.RAT);
                this.idleSpeed = 700;
                this.shadowOffsetY = -2;
                this.isAggressive = false;
            }
        }),

        Skeleton: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SKELETON);
                this.atkSpeed = 100;
                this.idleSpeed = 800;
                this.shadowOffsetY = 1;
                this.setAttackRate(1300);
            }
        }),

        Skeleton2: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SKELETON2);
                this.atkSpeed = 100;
                this.idleSpeed = 800;
                this.walkSpeed = 200;
                this.shadowOffsetY = 1;
                this.setAttackRate(1300);
            }
        }),

        Spectre: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SPECTRE);
                this.atkSpeed = 50;
                this.idleSpeed = 200;
                this.walkSpeed = 200;
                this.shadowOffsetY = 1;
                this.setAttackRate(900);
            }
        }),

        Deathknight: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.DEATHKNIGHT);
                this.atkSpeed = 50;
                this.walkSpeed = 100;
                this.idleSpeed = 450;
                this.setAttackRate(800);
                this.aggroRange = 3;
            },

            idle: function(orientation) {
                if(!this.hasTarget()) {
                    this._super(Types.Orientations.DOWN);
                } else {
                    this._super(orientation);
                }
            }
        }),

        Witch: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.WITCH);
                this.moveSpeed = 160;
                this.atkSpeed = 90;
                this.idleSpeed = 500;
                this.aggroRange = 4;
            }
        }),

        Goblin: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.GOBLIN);
                this.atkSpeed = 60;
                this.idleSpeed = 600;
                this.setAttackRate(700);
            }
        }),

        Ogre: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.OGRE);
                this.atkSpeed = 100;
                this.idleSpeed = 600;
            }
        }),

        Crab: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.CRAB);
                this.atkSpeed = 40;
                this.idleSpeed = 500;
            }
        }),

        Snake: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SNAKE);
                this.atkSpeed = 40;
                this.idleSpeed = 250;
                this.walkSpeed = 100;
                this.shadowOffsetY = -4;
            }
        }),

        Eye: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.EYE);
                this.atkSpeed = 40;
                this.idleSpeed = 50;
            }
        }),

        Spiderboss: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SPIDERBOSS);
                (this as {leaps?: boolean}).leaps = true;
                this.atkSpeed = 110;
                this.idleSpeed = 350;
                this.walkSpeed = 100;
                this.isAggressive = false;
            }
        }),

        Spider: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SPIDER);
                (this as {leaps?: boolean}).leaps = true;
                this.atkSpeed = 80;
                this.idleSpeed = 300;
                this.walkSpeed = 70;
                this.isAggressive = false;
            }
        }),

        Bat: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.BAT);
                this.atkSpeed = 90;
                this.idleSpeed = 90;
                this.walkSpeed = 85;
                this.isAggressive = false;
            }
        }),

        Wizard: Mob.extend<MobType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.WIZARD);
                this.atkSpeed = 100;
                this.idleSpeed = 150;
            }
        }),

        Boss: Mob.extend<Boss, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.BOSS);
                this.atkSpeed = 50;
                this.idleSpeed = 400;
                this.atkRate = 2000;
                this.attackCooldown = new Timer(this.atkRate);
                this.aggroRange = 3;
            },

            idle: function(orientation) {
                if(!this.hasTarget()) {
                    this._super(Types.Orientations.DOWN);
                } else {
                    this._super(orientation);
                }
            }
        })
    };

export default Mobs;
