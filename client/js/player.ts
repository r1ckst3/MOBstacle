import Character from './character.js';
import Exceptions from './exceptions.js';
import type {Character as Character_} from './character.js';
import type {Item, Looter} from './item.js';
import type {Sprite} from './sprite.js';

export interface Player extends Character_, Looter {
    MAX_LEVEL: number;
    nameOffsetY: number;
    spriteName: string;
    weaponName: string | null;
    isLootMoving: boolean;
    currentArmorSprite?: Sprite | null;
    invincible?: boolean;
    invincibleTimeout?: ReturnType<typeof setTimeout>;
    weaponBlanking?: ReturnType<typeof setInterval>;
    // beim Waffenwechsel blinkt die Waffe: ihr Name fehlt dann nur kurz
    weaponSwitching?: boolean;
    armorBlanking?: ReturnType<typeof setInterval>;
    switch_callback?: () => void;
    invincible_callback?: () => void;
    loot(item: Item | null | undefined): void;
    isMovingToLoot(): boolean;
    setSpriteName(name: string): void;
    getArmorName(): string;
    getArmorSprite(): Sprite;
    getWeaponName(): string | null;
    setWeaponName(name: string | null): void;
    switchArmor(newArmorSprite: Sprite | null | undefined): void;
    onArmorLoot(callback: (name: string) => void): void;
    onSwitchItem(callback: () => void): void;
    onInvincible(callback: () => void): void;
    stopInvincibility(): void;
}

    var Player = Character.extend<Player, [id: number, name: string, kind: number]>({
        MAX_LEVEL: 10,

        init: function(id, name, kind) {
            this._super(id, kind);

            this.name = name;

            this.nameOffsetY = -10;

            this.spriteName = "clotharmor";
            this.diagonalSteps = true;
            this.weaponName = "sword1";

            this.isLootMoving = false;
        },

        loot: function(item) {
            if(item) {
                var rank, currentRank, msg, currentArmorName;

                if(this.currentArmorSprite) {
                    currentArmorName = this.currentArmorSprite.name;
                } else {
                    currentArmorName = this.spriteName;
                }

                if(item.type === "armor") {
                    rank = Types.getArmorRank(item.kind);
                    currentRank = Types.getArmorRank(Types.getKindFromString(currentArmorName));
                    msg = "Du trägst schon eine bessere Rüstung";
                } else if(item.type === "weapon") {
                    rank = Types.getWeaponRank(item.kind);
                    currentRank = Types.getWeaponRank(Types.getKindFromString(this.weaponName!));
                    msg = "Du führst schon eine bessere Waffe";
                }

                if(rank && currentRank) {
                    if(rank === currentRank) {
                        throw new Exceptions.LootException("You already have this "+item.type);
                    } else if(rank <= currentRank) {
                        throw new Exceptions.LootException(msg!);
                    }
                }

                if(Types.isArmor(item.kind) && this.invincible) {
                    this.stopInvincibility();
                }
                item.onLoot(this);
            }
        },

        isMovingToLoot: function() {
            return this.isLootMoving;
        },

        getSpriteName: function() {
            return this.spriteName;
        },

        setSpriteName: function(name) {
            this.spriteName = name;
        },

        getArmorName: function() {
            var sprite = this.getArmorSprite();
            return sprite.id;
        },

        getArmorSprite: function() {
            if(this.invincible) {
                return this.currentArmorSprite!;
            } else {
                // nicht this.sprite: beim Trefferblitz ist das die weisse Kopie ohne Bilddaten
                return this.normalSprite;
            }
        },

        getWeaponName: function() {
            return this.weaponName;
        },

        setWeaponName: function(name) {
            this.weaponName = name;
        },

        hasWeapon: function() {
            return this.weaponName !== null;
        },

        switchWeapon: function(newWeaponName) {
            var count = 14,
                value = false,
                self = this;

            var toggle = function() {
                value = !value;
                return value;
            };

            if(newWeaponName !== this.getWeaponName()) {
                clearInterval(this.weaponBlanking!);
                this.weaponSwitching = true;
                this.weaponBlanking = setInterval(function() {
                    if(toggle()) {
                        self.setWeaponName(newWeaponName);
                    } else {
                        self.setWeaponName(null);
                    }

                    count -= 1;
                    if(count === 1) {
                        clearInterval(self.weaponBlanking);
                        self.weaponSwitching = false;

                        if(self.switch_callback) {
                            self.switch_callback();
                        }
                    }
                }, 90);
            }
        },

        switchArmor: function(newArmorSprite) {
            var count = 14,
                value = false,
                self = this;

            var toggle = function() {
                value = !value;
                return value;
            };

            if(newArmorSprite && newArmorSprite.id !== this.getSpriteName()) {
                clearInterval(this.armorBlanking!);
                self.setSprite(newArmorSprite);
                self.setSpriteName(newArmorSprite.id);
                this.armorBlanking = setInterval(function() {
                    self.setVisible(toggle());

                    count -= 1;
                    if(count === 1) {
                        clearInterval(self.armorBlanking);

                        if(self.switch_callback) {
                            self.switch_callback();
                        }
                    }
                }, 90);
            }
        },

        onArmorLoot: function(callback) {
            this.armorloot_callback = callback;
        },

        onSwitchItem: function(callback) {
            this.switch_callback = callback;
        },

        onInvincible: function(callback) {
            this.invincible_callback = callback;
        },

        startInvincibility: function() {
            var self = this;

            if(!this.invincible) {
                this.currentArmorSprite = this.normalSprite;
                this.invincible = true;
                this.invincible_callback!();
            } else {
                if(this.invincibleTimeout) {
                    clearTimeout(this.invincibleTimeout);
                }
            }

            this.invincibleTimeout = setTimeout(function() {
                self.stopInvincibility();
                self.idle();
            }, 15000);
        },

        stopInvincibility: function() {
            this.invincible_callback!();
            this.invincible = false;

            if(this.currentArmorSprite) {
                this.setSprite(this.currentArmorSprite);
                this.setSpriteName(this.currentArmorSprite.id);
                this.currentArmorSprite = null;
            }
            if(this.invincibleTimeout) {
                clearTimeout(this.invincibleTimeout);
            }
        }
    });

export default Player;
