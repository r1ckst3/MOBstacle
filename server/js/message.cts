'use strict';
import type {Entity, Item, Mob, Message as Serializable} from '../types/game.cts';
import type {ServerMessage, ServerMessages} from '../../shared/js/protocol';
var cls = require("./lib/class.cts") as typeof import('../types/class.cts'),
    Types = require("../../shared/js/gametypes") as typeof import('../../shared/js/gametypes');

type Base = {extend<A extends unknown[]>(prop: {init(...args: A): void; serialize(): ServerMessage}): new (...args: A) => Serializable};
const Message = cls.Class.extend({}) as unknown as Base;

const Spawn = Message.extend({
    init: function(this: {entity: Entity}, entity: Entity) {
        this.entity = entity;
    },
    serialize: function(this: {entity: Entity}): ServerMessage<'SPAWN'> {
        var spawn: unknown[] = [Types.Messages.SPAWN];
        return spawn.concat(this.entity.getState()) as ServerMessage<'SPAWN'>;
    }
});

const Despawn = Message.extend({
    init: function(this: {entityId: number}, entityId: number) {
        this.entityId = entityId;
    },
    serialize: function(this: {entityId: number}): ServerMessage<'DESPAWN'> {
        return [Types.Messages.DESPAWN, this.entityId];
    }
});

const Move = Message.extend({
    init: function(this: {entity: Entity}, entity: Entity) {
        this.entity = entity;
    },
    serialize: function(this: {entity: Entity}): ServerMessage<'MOVE'> {
        return [Types.Messages.MOVE,
                this.entity.id,
                this.entity.x,
                this.entity.y];
    }
});

const LootMove = Message.extend({
    init: function(this: {entity: Entity; item: Entity}, entity: Entity, item: Entity) {
        this.entity = entity;
        this.item = item;
    },
    serialize: function(this: {entity: Entity; item: Entity}): ServerMessage<'LOOTMOVE'> {
        return [Types.Messages.LOOTMOVE,
                this.entity.id,
                this.item.id];
    }
});

const Attack = Message.extend({
    init: function(this: {attackerId: number; targetId: number | null}, attackerId: number, targetId: number | null) {
        this.attackerId = attackerId;
        this.targetId = targetId;
    },
    serialize: function(this: {attackerId: number; targetId: number | null}): ServerMessage<'ATTACK'> {
        return [Types.Messages.ATTACK,
                this.attackerId,
                this.targetId];
    }
});

const Health = Message.extend({
    init: function(this: {points: number; isRegen?: boolean}, points: number, isRegen?: boolean) {
        this.points = points;
        this.isRegen = isRegen;
    },
    serialize: function(this: {points: number; isRegen?: boolean}): ServerMessage<'HEALTH'> {
        var health: ServerMessage<'HEALTH'> = [Types.Messages.HEALTH,
                      this.points];

        if(this.isRegen) {
            health.push(1);
        }
        return health;
    }
});

const HitPoints = Message.extend({
    init: function(this: {maxHitPoints: number}, maxHitPoints: number) {
        this.maxHitPoints = maxHitPoints;
    },
    serialize: function(this: {maxHitPoints: number}): ServerMessage<'HP'> {
        return [Types.Messages.HP,
                this.maxHitPoints];
    }
});

const EquipItem = Message.extend({
    init: function(this: {playerId: number; itemKind: number}, player: {id: number}, itemKind: number) {
        this.playerId = player.id;
        this.itemKind = itemKind;
    },
    serialize: function(this: {playerId: number; itemKind: number}): ServerMessage<'EQUIP'> {
        return [Types.Messages.EQUIP,
                this.playerId,
                this.itemKind];
    }
});

const Drop = Message.extend({
    init: function(this: {mob: Mob; item: Item}, mob: Mob, item: Item) {
        this.mob = mob;
        this.item = item;
    },
    serialize: function(this: {mob: Mob; item: Item}): ServerMessage<'DROP'> {
        var drop: ServerMessage<'DROP'> = [Types.Messages.DROP,
                    this.mob.id,
                    this.item.id,
                    this.item.kind,
                    this.mob.hatelist.map(function(hate) { return hate.id; }),
                    this.item.x,
                    this.item.y];

        return drop;
    }
});

const Chat = Message.extend({
    init: function(this: {playerId: number; message: string; typed?: boolean}, player: {id: number}, message: string, typed?: boolean) {
        this.playerId = player.id;
        this.message = message;
        this.typed = typed;
    },
    serialize: function(this: {playerId: number; message: string; typed?: boolean}): ServerMessage<'CHAT'> {
        const data: ServerMessage<'CHAT'> = [Types.Messages.CHAT,
                this.playerId,
                this.message];
        // getippter Spielerchat: der Client uebersetzt ihn nicht
        if(this.typed) { data.push(1); }
        return data;
    }
});

const Teleport = Message.extend({
    init: function(this: {entity: Entity}, entity: Entity) {
        this.entity = entity;
    },
    serialize: function(this: {entity: Entity}): ServerMessage<'TELEPORT'> {
        return [Types.Messages.TELEPORT,
                this.entity.id,
                this.entity.x,
                this.entity.y];
    }
});

const Damage = Message.extend({
    init: function(this: {entity: Entity; points: number}, entity: Entity, points: number) {
        this.entity = entity;
        this.points = points;
    },
    serialize: function(this: {entity: Entity; points: number}): ServerMessage<'DAMAGE'> {
        return [Types.Messages.DAMAGE,
                this.entity.id,
                this.points];
    }
});

const Population = Message.extend({
    init: function(this: {world: number; total?: number}, world: number, total?: number) {
        this.world = world;
        this.total = total;
    },
    serialize: function(this: {world: number; total?: number}): ServerMessage<'POPULATION'> {
        return [Types.Messages.POPULATION,
                this.world,
                this.total];
    }
});

const Kill = Message.extend({
    init: function(this: {mob: {kind: number}}, mob: {kind: number}) {
        this.mob = mob;
    },
    serialize: function(this: {mob: {kind: number}}): ServerMessage<'KILL'> {
        return [Types.Messages.KILL,
                this.mob.kind];
    }
});

const List = Message.extend({
    init: function(this: {ids: number[]}, ids: number[]) {
        this.ids = ids;
    },
    serialize: function(this: {ids: number[]}): ServerMessage<'LIST'> {
        return ([Types.Messages.LIST] as number[]).concat(this.ids) as ServerMessage<'LIST'>;
    }
});

const Destroy = Message.extend({
    init: function(this: {entity: Entity}, entity: Entity) {
        this.entity = entity;
    },
    serialize: function(this: {entity: Entity}): ServerMessage<'DESTROY'> {
        return [Types.Messages.DESTROY,
                this.entity.id];
    }
});

const Blink = Message.extend({
    init: function(this: {item: Entity}, item: Entity) {
        this.item = item;
    },
    serialize: function(this: {item: Entity}): ServerMessage<'BLINK'> {
        return [Types.Messages.BLINK,
                this.item.id];
    }
});


const Mana = Message.extend({
    init: function(this: {points: number}, points: number) {
        this.points = points;
    },
    serialize: function(this: {points: number}): ServerMessage<'MANA'> {
        return [Types.Messages.MANA, this.points];
    }
});

const Fireball = Message.extend({
    init: function(this: {data: ServerMessages['FIREBALL']}, x: number, y: number, dirX: number, dirY: number, length: number, spell?: string | null) {
        this.data = [x, y, dirX, dirY, length];
        if(spell && spell !== 'fire') { this.data.push(spell); }
    },
    serialize: function(this: {data: ServerMessages['FIREBALL']}): ServerMessage<'FIREBALL'> {
        return ([Types.Messages.FIREBALL] as unknown[]).concat(this.data) as ServerMessage<'FIREBALL'>;
    }
});

const Mark = Message.extend({
    init: function(this: {data: ServerMessages['MARK']}, x: number, y: number, delay: number, fire: number) {
        this.data = [x, y, delay, fire];
    },
    serialize: function(this: {data: ServerMessages['MARK']}): ServerMessage<'MARK'> {
        return ([Types.Messages.MARK] as number[]).concat(this.data) as ServerMessage<'MARK'>;
    }
});

const HexBall = Message.extend({
    init: function(this: {data: ServerMessages['HEXBALL']}, ...data: ServerMessages['HEXBALL']) {
        this.data = data;
    },
    serialize: function(this: {data: ServerMessages['HEXBALL']}): ServerMessage<'HEXBALL'> {
        return ([Types.Messages.HEXBALL] as number[]).concat(this.data) as ServerMessage<'HEXBALL'>;
    }
});

const Effect = Message.extend({
    init: function(this: {entity: Entity; effect: number; duration: number}, entity: Entity, effect: number, duration: number) {
        this.entity = entity;
        this.effect = effect;
        this.duration = duration;
    },
    serialize: function(this: {entity: Entity; effect: number; duration: number}): ServerMessage<'EFFECT'> {
        return [Types.Messages.EFFECT,
                this.entity.id,
                this.effect,
                Math.round(this.duration)];
    }
});

const Messages = {Spawn, Despawn, Move, LootMove, Attack, Health, HitPoints, EquipItem, Drop, Chat, Teleport, Damage, Population, Kill, List, Destroy, Blink, Mana, Fireball, HexBall, Mark, Effect};
module.exports = Messages;
export type Api = typeof Messages;
