import Item from './item.js';
import type {Item as ItemType} from './item.js';

    var Items = {
        Sword2: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SWORD2, "weapon");
                this.lootMessage = "Du hebst ein Stahlschwert auf";
            },
        }),

        Axe: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.AXE, "weapon");
                this.lootMessage = "Du hebst eine Axt auf";
            },
        }),

        RedSword: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.REDSWORD, "weapon");
                this.lootMessage = "Du hebst ein Flammenschwert auf";
            },
        }),

        BlueSword: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.BLUESWORD, "weapon");
                this.lootMessage = "Du hebst ein Zauberschwert auf";
            },
        }),

        GoldenSword: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.GOLDENSWORD, "weapon");
                this.lootMessage = "Du hebst das mächtigste Schwert auf";
            },
        }),

        MorningStar: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.MORNINGSTAR, "weapon");
                this.lootMessage = "Du hebst einen Morgenstern auf";
            },
        }),

        LeatherArmor: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.LEATHERARMOR, "armor");
                this.lootMessage = "Du legst eine Lederrüstung an";
            },
        }),

        MailArmor: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.MAILARMOR, "armor");
                this.lootMessage = "Du legst ein Kettenhemd an";
            },
        }),

        PlateArmor: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.PLATEARMOR, "armor");
                this.lootMessage = "Du legst eine Plattenrüstung an";
            },
        }),

        RedArmor: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.REDARMOR, "armor");
                this.lootMessage = "Du legst eine Rubinrüstung an";
            },
        }),

        GoldenArmor: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.GOLDENARMOR, "armor");
                this.lootMessage = "Du legst eine goldene Rüstung an";
            },
        }),

        Flask: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.FLASK, "object");
                this.lootMessage = "Ein Heiltrank";
            },
        }),

        Gold: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.GOLD, "object");
                this.lootMessage = "Gold";
            },
        }),

        Cake: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.CAKE, "object");
                this.lootMessage = "Du isst ein Stück Kuchen";
            },
        }),

        Burger: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.BURGER, "object");
                this.lootMessage = "Du isst einen Burger";
            },
        }),

        ManaPotion: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.MANAPOTION, "object");
                this.lootMessage = "Du trinkst einen Zaubertrank";
            },
        }),

        ChainArmor: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.CHAINARMOR, "armor");
                this.lootMessage = "Du legst ein Ringpanzerhemd an";
            },
        }),

        SteelArmor: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.STEELARMOR, "armor");
                this.lootMessage = "Du legst eine Stahlrüstung an";
            },
        }),

        SpikedArmor: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SPIKEDARMOR, "armor");
                this.lootMessage = "Du legst eine Stachelrüstung an";
            },
        }),

        RING_HEALTH: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.RING_HEALTH, "object");
                this.itemKind = "ring-health";
                this.lootMessage = "Ein Ring der Heilung!";
            },
        }),

        RING_MANA: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.RING_MANA, "object");
                this.itemKind = "ring-mana";
                this.lootMessage = "Ein Ring der Magie!";
            },
        }),

        RING_KNOCKBACK: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.RING_KNOCKBACK, "object");
                this.itemKind = "ring-knockback";
                this.lootMessage = "Ein Ring des Rückstoßes!";
            },
        }),

        RING_SPEED: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.RING_SPEED, "object");
                this.itemKind = "ring-speed";
                this.lootMessage = "Ein Ring der Eile!";
            },
        }),

        AMULET_HEALTH: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.AMULET_HEALTH, "object");
                this.itemKind = "amulet-health";
                this.lootMessage = "Ein Amulett der Heilung!";
            },
        }),

        AMULET_MANA: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.AMULET_MANA, "object");
                this.itemKind = "amulet-mana";
                this.lootMessage = "Ein Amulett der Magie!";
            },
        }),

        AMULET_KNOCKBACK: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.AMULET_KNOCKBACK, "object");
                this.itemKind = "amulet-knockback";
                this.lootMessage = "Ein Amulett des Rückstoßes!";
            },
        }),

        AMULET_SPEED: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.AMULET_SPEED, "object");
                this.itemKind = "amulet-speed";
                this.lootMessage = "Ein Amulett der Eile!";
            },
        }),

        SCROLL_FIRE: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SCROLL_FIRE, "object");
                this.itemKind = "scroll-fire";
                this.lootMessage = "Eine Spruchrolle: Feuerball!";
            },
        }),

        SCROLL_ICE: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SCROLL_ICE, "object");
                this.itemKind = "scroll-ice";
                this.lootMessage = "Eine Spruchrolle: Eiskugel!";
            },
        }),

        SCROLL_BOLT: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.SCROLL_BOLT, "object");
                this.itemKind = "scroll-bolt";
                this.lootMessage = "Eine Spruchrolle: Blitz!";
            },
        }),

        InvisPotion: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.INVISPOTION, "object");
                this.itemKind = "invispotion";
                this.lootMessage = "Unsichtbar! 10 Sekunden lang übersehen dich die Monster.";
            },
        }),

        FirePotion: Item.extend<ItemType, [id: number]>({
            init: function(id) {
                this._super(id, Types.Entities.FIREPOTION, "object");
                this.lootMessage = "Du spürst eine uralte Kraft!";
            },

            onLoot: function(player) {
                player.startInvincibility();
            },
        }),
    };

export default Items;
