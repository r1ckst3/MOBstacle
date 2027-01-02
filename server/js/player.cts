
import type {ClassOf, CharacterClass, ChestClass} from '../types/entities.cts';
import type {PlayerClass} from '../types/server.cts';
import type {PlayerSpawn, SpawnRest, ClientMessage} from '../../shared/js/protocol';
declare const log: {debug(message: string): void; info(message: string): void; error(message: string): void};
declare const Character: ClassOf<CharacterClass>;
declare const Chest: ClassOf<ChestClass>;
declare const FormatChecker: new () => unknown;
var cls = require("./lib/class.cts") as import('./lib/class.cts').Api,
    Messages = require("./message.cts") as import('./message.cts').Api,
    Utils = require("./utils.cts") as import('./utils.cts').Api,
    Properties = require("./properties.cts") as import('./properties.cts').Api,
    Formulas = require("./formulas.cts") as import('./formulas.cts').Api,
    Identity = require("./identity.cts") as import('./identity.cts').Api,
    check = (require("./format.cts") as import('./format.cts').Api).check,
    MissionService = require("../story/mission-service.cts") as import('../story/mission-service.cts').Api,
    CombatGuard = require("./combat-guard.cts") as import('./combat-guard.cts').Api,
    MovementGuard = require("./movement-guard.cts") as import('./movement-guard.cts').Api,
    RegenPolicy = require("./regen-policy.cts") as import('./regen-policy.cts').Api,
    Types = require("../../shared/js/gametypes") as typeof import('../../shared/js/gametypes');

var Progress = require('./progress.cts') as import('./progress.cts').Api,
    Daily = require('../daily/daily.cts') as import('../daily/daily.cts').Api,
    Magic = require('./magic.cts') as import('./magic.cts').Api,
    Gold = require('./gold.cts') as import('./gold.cts').Api;
// auch Vertipper wie "\pin" oder "/ PIN" abfangen, damit keine PIN im Chat landet
var PIN_COMMAND = /^\s*[\/\\]\s*pin/i;
// Wie im Client: gleiche oder schlechtere Ausruestung wird nicht aufgehoben. Nie ein Rueckschritt.
function worse(player: {armor: number; weapon: number; questWeapon?: number | null}, kind: number) {
    if(Types.isArmor(kind)) { return Types.getArmorRank(kind) <= Types.getArmorRank(player.armor); }
    // geliehene Axt: verglichen wird mit der eigenen Waffe
    return Types.isWeapon(kind) && Types.getWeaponRank(kind) <= Types.getWeaponRank(player.questWeapon || player.weapon);
}
var CLAIM_REFUSED: {[claim: string]: string} = {taken: 'name_taken', pin_required: 'pin_required', pin_wrong: 'pin_wrong', pin_locked: 'pin_locked', pin_locked_day: 'pin_locked_day', name_limit: 'name_limit'};

declare let Player: ClassOf<PlayerClass>;

module.exports = Player = Character.extend<PlayerClass>({
    init: function(connection, worldServer) {
        var self = this;

        this.server = worldServer;
        this.connection = connection;
        this.characterPersistence = connection.characterPersistence || null;
        this.storyRuntime = connection.storyRuntime || null;
        this.storyProgress = connection.storyProgress || null;

        this._super(this.connection.id, "player", Types.Entities.WARRIOR, 0, 0, "");

        this.hasEnteredGame = false;
        this.handshakePending = false;
        this.connectionClosed = false;
        this.isDead = false;
        this.spawnProtectedUntil = 0;
        this.lastMobHurtTimes = Object.create(null);
        this.lastDamagedAt = 0;
        this.lastRegenAt = 0;
        this.haters = {};
        this.lastCheckpoint = null;
        this.formatChecker = new FormatChecker();
        this.disconnectTimeout = null;
        this.accountUserId = null;
        this.characterId = null;
        this.storyState = [];
        this.storyInteractionNpcId = null;
        this.storyOperationChain = Promise.resolve();
        this.mutedUntil = 0;
        this.muteReason = '';

        this.connection.listen(function(message: unknown) {
            var action = Array.isArray(message) ? message[0] : undefined;

            if(!Array.isArray(message)) { self.connection.close("Invalid message"); return; }
            if(!check(message)) {
                self.connection.close("Invalid message format");
                return;
            }

            if(!self.hasEnteredGame && action !== Types.Messages.HELLO) {
                self.connection.close("Invalid handshake message");
                return;
            }
            if((self.handshakePending || (self.hasEnteredGame && !self.isDead)) && action === Types.Messages.HELLO) {
                self.connection.close("Cannot initiate handshake twice");
                return;
            }

            self.resetTimeout();

            if(message[0] === Types.Messages.HELLO) {
                self.handshakePending = true;
                self.handleHello(message).catch(function(error) {
                    log.error('Player HELLO failed: ' + (error && error.stack ? error.stack : error));
                    self.connection.close('Dein Held konnte nicht geprüft werden.');
                });
                return;
            }
            else if(self.isDead || self.handshakePending) { return; }
            // In der Faust des Koenigs oder platt: nichts tun koennen.
            else if(self.heldUntil! > Date.now() && ['MOVE', 'LOOTMOVE', 'ATTACK', 'HIT', 'CAST', 'LOOT', 'TELEPORT'].some(function(name) {
                return action === Types.Messages[name as 'MOVE'];
            })) {
                if(action === Types.Messages.MOVE || action === Types.Messages.TELEPORT) { self.send(new Messages.Teleport(self).serialize()); }
            }
            else if((require('./seated.cts') as import('./seated.cts').Api).seated(self) && (require('./chess.cts') as import('./chess.cts').Api).BLOCKED.indexOf(action) >= 0) { return; }
            else if(self.frog && ['CHAT', 'ATTACK', 'HIT', 'CAST', 'LOOT', 'LOOTMOVE', 'AGGRO', 'OPEN'].some(function(name) {
                return action === Types.Messages[name as 'CHAT'];
            })) { return; }
            else if(message[0] === Types.Messages.WHO) {
                message.shift();
                // Kennungen je Sekunde begrenzen; eine volle Nachricht darf auf einmal kommen.
                if((self.whoAllowed || (self.whoAllowed = (require('./net-guard.cts') as import('./net-guard.cts').Api).bucket(100, 512)))(message.length || 1)) {
                    self.server.pushSpawnsToPlayer(self, message as number[]);
                }
            }
            else if(message[0] === Types.Messages.ZONE) {
                self.zone_callback!();
            }
            else if(message[0] === Types.Messages.CHAT && !(self.chatAllowed || (self.chatAllowed = (require('./net-guard.cts') as import('./net-guard.cts').Api).bucket(1, 5)))(1)) {
                // zu viele Chatzeilen: verwerfen
            }
            else if(message[0] === Types.Messages.CHAT && PIN_COMMAND.test(message[1])) {
                // nie weiterreichen oder protokollieren: die Zeile enthaelt die PIN
                self.changePin(String(message[1]).replace(PIN_COMMAND, '').trim());
            }
            else if(message[0] === Types.Messages.CHAT) {
                if(self.isMuted()) {
                    var remainingMinutes = Math.max(1, Math.ceil((self.mutedUntil - Date.now()) / 60000));
                    self.send([Types.Messages.ANNOUNCEMENT, 'Du bist stummgeschaltet. Noch ' + remainingMinutes + ' Min.']);
                    return;
                }
                var msg = Utils.sanitize(message[1]);

                if(msg && msg !== "") {
                    msg = msg.slice(0, 60);
                    self.broadcastToZone(new Messages.Chat(self, msg, true), false);
                }
            }
            else if(message[0] === Types.Messages.MOVE) {
                if(self.move_callback) {
                    var x = message[1],
                        y = message[2];

                    if(x === self.x && y === self.y) { return; }
                    if(MovementGuard.acceptStep(self.server, self, x, y)) {
                        self.setPosition(x, y);
                        self.clearTarget();
                        Progress.step(self);
                        Gold.collect(self.server, self);

                        self.broadcast(new Messages.Move(self));
                        self.move_callback(self.x, self.y);
                    } else {
                        self.send(new Messages.Teleport(self).serialize());
                    }
                }
            }
            else if(message[0] === Types.Messages.LOOTMOVE) {
                if(self.lootmove_callback && self.server.isValidPosition(message[1], message[2])) {
                    var item = self.server.getEntityById(message[3]);
                    if(item && item.type === 'item') {
                        if(item.x !== message[1] || item.y !== message[2]) { return; }
                        self.clearTarget();

                        self.broadcast(new Messages.LootMove(self, item));
                    }
                }
            }
            else if(message[0] === Types.Messages.AGGRO) {
                var seen = self.server.getEntityById(message[1]);
                // nur Monster in Sichtweite koennen aufmerksam werden
                var map = self.server.map, reach = 9;
                if(seen && map && seen.x < 112 && seen.y < ((map.cave && map.cave.top) || 314)) {
                    reach = (require('../../shared/js/daycycle') as typeof import('../../shared/js/daycycle')).sight(reach, Date.now(), map.dayNight);
                }
                if(self.move_callback && seen && seen.type === 'mob' && Math.max(Math.abs(seen.x - self.x), Math.abs(seen.y - self.y)) <= reach) {
                    self.server.handleMobHate(seen.id, self.id, 5);
                }
            }
            else if(message[0] === Types.Messages.ATTACK) {
                var mob = self.server.getEntityById(message[1]);

                if(mob && mob.type === 'mob' && !mob.isDead && mob.hitPoints > 0) {
                    self.setTarget(mob);
                    self.server.broadcastAttacker(self);
                }
            }
            else if(message[0] === Types.Messages.HIT) {
                var mob = self.server.getEntityById(message[1]);
                if(mob && mob.type === 'mob' && !mob.isDead && mob.hitPoints > 0 &&
                   !self.isDead && self.hitPoints > 0 && self.target === mob.id &&
                   (!self.server.mobs || self.server.mobs[mob.id] === mob) &&
                   (!self.server.entities || self.server.entities[mob.id] === mob) &&
                   (!self.server.map || !self.server.map.isColliding ||
                    (!self.server.map.isColliding(mob.x, mob.y) &&
                     !self.server.map.isColliding(self.x, self.y))) &&
                   self.canReach(mob) &&
                   Date.now() >= (self.nextHitAt || 0)) {
                    self.nextHitAt = Date.now() + 450;
                    // Federvieh zaehlt Treffer; am Hahn prallt alles ab.
                    var dmg = mob.poultry ? (mob.poultry === 'rooster' ? 0 : 1) : Formulas.dmg(self.weaponLevel, mob.armorLevel);
                    // Schild des Skelettkoenigs: kein Schaden, aber er bleibt wuetend
                    if((require('./king.cts') as import('./king.cts').Api).deflects(self.server, mob, self)) {
                        dmg = 0;
                        self.server.handleMobHate(mob.id, self.id, 1);
                    }
                    (require('./invisibility.cts') as import('./invisibility.cts').Api).reveal(self.server, self);

                    if(mob.poultry === 'rooster') { mob.receiveDamage(dmg, self.id); }
                    if(dmg > 0) {
                        mob.receiveDamage(dmg, self.id);
                        self.server.handleMobHate(mob.id, self.id, dmg);
                        var killed = mob.hitPoints <= 0,
                            helpers = (mob.hatelist || []).map(function(entry: {id: number}) { return entry.id; });
                        self.server.handleHurtEntity(mob, self, dmg);
                        if(!mob.poultry) { (require('./jewels.cts') as import('./jewels.cts').Api).push(self.server, self, mob); }
                        Daily.onHit(self.server, self, mob, dmg, killed, helpers);
                    }
                }
            }
            else if(message[0] === Types.Messages.SAIL) {
                (require('./voyage.cts') as import('./voyage.cts').Api).depart(self.server, self);
            }
            else if(message[0] === Types.Messages.PLAYERS) {
                if((self.playersAllowed || (self.playersAllowed = (require('./net-guard.cts') as import('./net-guard.cts').Api).bucket(2, 5)))(1)) {
                    self.send((require('./playerlist.cts') as import('./playerlist.cts').Api).message(self.server, self));
                }
            }
            else if(message[0] === Types.Messages.CAULDRON) {
                (require('./witch.cts') as import('./witch.cts').Api).drink(self.server, self);
            }
            else if(message[0] === Types.Messages.MEMORY) {
                (require('./memory.cts') as import('./memory.cts').Api).handle(self.server, self, message[1], message[2]);
            }
            else if(message[0] === Types.Messages.ARENA) {
                (require('./arena.cts') as import('./arena.cts').Api).handle(self.server, self, message[1], message[2]);
            }
            else if(message[0] === Types.Messages.BLACKJACK) {
                (require('./blackjack.cts') as import('./blackjack.cts').Api).handle(self.server, self, message[1], message[2]);
            }
            else if(message[0] === Types.Messages.BAR) {
                (require('./bar.cts') as import('./bar.cts').Api).handle(self.server, self, message[1], message[2]);
            }
            else if(message[0] === Types.Messages.POKER) {
                (require('./poker.cts') as import('./poker.cts').Api).handle(self.server, self, message[1], message[2]);
            }
            else if(message[0] === Types.Messages.CHESS) {
                (require('./chess.cts') as import('./chess.cts').Api).handle(self.server, self, message[1], message[2]);
            }
            else if(message[0] === Types.Messages.CAST) {
                Magic.cast(self.server, self, message[1], message[2]);
            }
            else if(message[0] === Types.Messages.PROGRESS) {
                Progress.importLocal(self, message.slice(1));
            }
            else if(message[0] === Types.Messages.HURT) {
                return;
            }
            else if(message[0] === Types.Messages.LOOT) {
                var item = self.server.getEntityById(message[1]);

                if(item && item.type === 'item' && !worse(self, item.kind) &&
                   Math.max(Math.abs(item.x - self.x), Math.abs(item.y - self.y)) <= 1) {
                    if(item.kind === Types.Entities.GOLD) { Gold.take(self.server, self, item); return; }
                    var kind = item.kind;

                    if(Types.isItem(kind)) {
                        self.broadcast(item.despawn());
                        self.server.removeEntity(item);
                        Progress.loot(self, item);
                        self.progressStoryCollect(kind).catch(function(error) {
                            log.error('Story collect progress failed for ' + self.name + ': ' + (error && error.message ? error.message : error));
                        });

                        if(Types.getScroll(kind)) {
                            (require('./spells.cts') as import('./spells.cts').Api).pick(self, kind);
                        } else if(Types.getJewel(kind)) {
                            (require('./jewels.cts') as import('./jewels.cts').Api).pick(self, kind);
                        } else if(kind === Types.Entities.MANAPOTION) {
                            self.mana = Math.min(Types.Magic.MAX, self.mana + Types.Magic.PER_POTION);
                            self.send(new Messages.Mana(self.mana).serialize());
                        } else if(kind === Types.Entities.INVISPOTION) {
                            (require('./invisibility.cts') as import('./invisibility.cts').Api).start(self.server, self);
                        } else if(kind === Types.Entities.FIREPOTION) {
                            self.updateHitPoints();
                            self.invulnerableUntil = Date.now() + 15000;
                            self.broadcast(self.equip(Types.Entities.FIREFOX));
                            if(self.firepotionTimeout) { clearTimeout(self.firepotionTimeout); }
                            self.firepotionTimeout = setTimeout(function() {
                                self.broadcast(self.equip(self.armor));
                                self.firepotionTimeout = null;
                            }, 15000);
                            self.send(new Messages.HitPoints(self.maxHitPoints).serialize());
                        } else if(kind === Types.Entities.FLASK && self.potions < Types.Potions.MAX && self.hitPoints >= self.maxHitPoints) {
                            self.potions += 1;
                            self.send([Types.Messages.POTIONS, self.potions]);
                        } else if(Types.isHealingItem(kind)) {
                            var amount;

                            switch(kind) {
                                case Types.Entities.FLASK:
                                    amount = 40;
                                    break;
                                case Types.Entities.BURGER:
                                    amount = 100;
                                    break;
                            }

                            if(!self.hasFullHealth()) {
                                self.regenHealthBy(amount!);
                                self.server.pushToPlayer(self, self.health());
                            }
                        } else if(Types.isArmor(kind) || Types.isWeapon(kind)) {
                            (require('../daily/daily.cts') as import('../daily/daily.cts').Api).found(self, item);
                            if(!(require('./woodcutter.cts') as import('./woodcutter.cts').Api).loot(self.server, self, kind)) {
                                self.equipItem(item);
                                self.broadcast(self.equip(kind));
                            }
                        }
                    }
                }
            }
            else if(message[0] === Types.Messages.TELEPORT) {
                var x = message[1],
                    y = message[2];

                if(self.server.isValidPosition(x, y) && self.server.map.canTeleportFrom &&
                   self.server.map.canTeleportFrom(self.x, self.y, x, y)) {
                    var chased = Object.keys(self.attackers || {}).length > 0;
                    self.setPosition(x, y);
                    self.clearTarget();
                    Progress.teleport(self, chased);

                    self.broadcast(new Messages.Teleport(self));

                    self.server.handlePlayerVanish(self);
                    self.server.pushRelevantEntityListTo(self);
                    (require('./giant.cts') as import('./giant.cts').Api).supply(self.server, self);
                } else {
                    self.send(new Messages.Teleport(self).serialize());
                }
            }
            else if(message[0] === Types.Messages.OPEN) {
                var chest = self.server.getEntityById(message[1]);
                if(chest && chest instanceof Chest &&
                   Math.max(Math.abs(chest.x - self.x), Math.abs(chest.y - self.y)) <= 1) {
                    self.server.handleOpenedChest(chest, self);
                }
            }
            else if(message[0] === Types.Messages.CHECK) {
                var checkpoint = self.server.map.getCheckpoint(message[1]);
                if(checkpoint && checkpoint.containsPosition(self.x, self.y)) {
                    self.lastCheckpoint = checkpoint;
                    self.schedulePersistence({checkpointId: checkpoint.id});
                }
            }
            else if(message[0] === Types.Messages.NPC_INTERACT) {
                var npc = self.server.getEntityById(message[1]);
                if(npc && npc.type === 'npc') {
                    var npcDistance = Math.abs(self.x - npc.x) + Math.abs(self.y - npc.y);
                    // 1 = nur angerempelt (controls.ts): Begleiter weichen aus, sonst passiert nichts
                    if(message[2] === 1) {
                        if(npcDistance <= 2) { (require('./yield.cts') as import('./yield.cts').Api).touch(self.server, npc, self); }
                    }
                    else if(npcDistance <= 2) {
                        (require('./talking.cts') as import('./talking.cts').Api).start(npc, self.id, message[2]);
                        Progress.talk(self, npc);
                    }
                    if(npcDistance <= 2 && npc.kind === Types.Entities.CHAMPION) {
                        (require('./champion.cts') as import('./champion.cts').Api).talk(self.server, self);
                    } else if(npcDistance <= 2 && self.npcinteract_callback) {
                        self.progressStoryTalk(npc).catch(function(error) {
                            log.error('Story talk progress failed for ' + self.name + ': ' + (error && error.message ? error.message : error));
                        });
                        self.storyInteractionNpcId = npc.id;
                        try {
                            self.npcinteract_callback(npc);
                        } finally {
                            self.storyInteractionNpcId = null;
                        }
                    }
                }
            }
            else {
                if(self.message_callback) {
                    self.message_callback(message);
                }
            }
        });

        this.connection.onClose(function() {
            self.leave();
        });

        this.connection.sendUTF8("go");
    },

    handleHello: async function(message) {
        var auth = this.connection.authContext || {type: 'guest'},
            authService = this.connection.playerAuthService,
            persisted = null,
            name,
            armor,
            weapon,
            checkpoint;

        if(auth.type === 'account' && auth.character) {
            name = Identity.cleanName(auth.character.name || '');
            if(auth.mute && Number(auth.mute.until) > Date.now()) {
                this.setMute(Number(auth.mute.until), auth.mute.reason);
            }
            this.accountUserId = auth.user ? auth.user.id : null;
            this.characterId = auth.character.id || null;
            if(this.storyProgress && this.characterId) {
                try {
                    this.storyState = await this.storyProgress.list(this.characterId);
                    if(this.storyState.length) {
                        log.info('Story progress loaded for character ' + this.characterId + ': ' + this.storyState.length + ' storie(s).');
                    }
                } catch(error) {
                    this.storyState = [];
                    log.error('Could not load story progress of character ' + this.characterId + ': ' + (error as Error).message);
                }
            }
            armor = Number(auth.character.armorKind);
            weapon = Number(auth.character.weaponKind);

            if(this.characterPersistence && this.characterId) {
                try {
                    persisted = await this.characterPersistence.load(this.characterId);
                } catch(error) {
                    log.error('Could not load persistent state of character ' + this.characterId + ': ' + (error as Error).message);
                }
            }
            if(persisted) {
                if(persisted.armorKind !== null) { armor = persisted.armorKind; }
                if(persisted.weaponKind !== null) { weapon = persisted.weaponKind; }
                if(persisted.checkpointId !== null && this.server.map) {
                    checkpoint = this.server.map.getCheckpoint(persisted.checkpointId);
                    if(checkpoint) { this.lastCheckpoint = checkpoint; }
                }
            }

        } else {
            name = Identity.cleanName(message[1]);
            if(authService && await authService.isCharacterNameReserved(name)) {
                this.connection.close('Dieser Name gehört zu einem registrierten Konto.');
                return;
            }
            var request = this.connection._request,
                device = Identity.deviceId(request && request.headers.cookie);
            // Ein Name gehoert dem Geraet, das ihn zuerst benutzt hat; weitere nur mit PIN.
            var claim = Identity.claim(name, device, message[4], this.connection.ip);
            if(typeof claim !== 'string') { claim = await claim; }
            if(this.connectionClosed) { return; }
            if(claim !== 'ok') {
                this.connection.sendUTF8(CLAIM_REFUSED[claim]);
                this.connection.close('Dieser Name gehört zu einem anderen Gerät.');
                return;
            }
            this.device = device;
            var guestMute = Identity.getMute(name, device);
            if(guestMute) { this.setMute(guestMute.until, guestMute.reason); }
            // Ausruestung kommt vom Server, nicht vom Browser; nach einer Weltfahrt zaehlt sein altes Angebot nicht.
            var voyage = require('./voyage.cts') as import('./voyage.cts').Api;
            var kept = Identity.loadGear(name, voyage.state().world > 1 ? null : {
                armor: Types.isArmor(message[2]) ? message[2] : null,
                weapon: Types.isWeapon(message[3]) ? message[3] : null
            });
            armor = kept.armor!;
            weapon = kept.weapon!;
            this.guest = true;
        }

        if(auth.type === 'account' && auth.character) { await Progress.loadAccount(this, name); }

        if(this.connectionClosed) { return; }
        clearTimeout(this.connection.helloTimer);
        if(!Types.isArmor(armor)) { armor = Types.Entities.CLOTHARMOR; }
        if(!Types.isWeapon(weapon)) { weapon = (require('./voyage.cts') as import('./voyage.cts').Api).startWeapon(); }

        // Jeder Held nur einmal: der neue Beitritt loest den alten ab (zweites Fenster, haengende Verbindung).
        // Ohne await bis addPlayer, damit nicht zwei gleichzeitige Beitritte durchrutschen.
        var lower = name!.toLowerCase(), players = this.server.players || {};
        Object.keys(players).forEach((id) => {
            var other = players[id as unknown as number]!;
            if(other !== this && other.name.toLowerCase() === lower) { other.replace(); }
        });

        // Die Plaetze zaehlen erst hier: beim Verbinden war die Welt vielleicht noch nicht voll.
        if(!this.hasEnteredGame && this.server.playerCount >= this.server.maxPlayers) {
            this.connection.close('All game worlds are full.');
            return;
        }

        (require('./healer.cts') as import('./healer.cts').Api).remember(this.server, this);
        var revived = this.hasEnteredGame && this.isDead;
        if(revived) {
            this.server.handlePlayerVanish(this);
            this.destroy();
        }

        this.name = name;
        this.kind = Types.Entities.WARRIOR;
        this.equipArmor(armor);
        this.equipWeapon(weapon);
        this.orientation = Utils.randomOrientation();
        this.updateHitPoints();
        this.updatePosition();
        var bed = (require('./healer.cts') as import('./healer.cts').Api).wake(this.server, this);
        if(bed) { this.setPosition(bed.x, bed.y); }
        this.spawnProtectedUntil = Date.now() + 10000;
        this.heldUntil = 0;
        this.invisibleUntil = 0;
        this.lastMobHurtTimes = Object.create(null);
        this.lastDamagedAt = 0;
        this.lastRegenAt = 0;
        this.nextHitAt = 0;
        this.nextCastAt = 0;
        this.mana = 0;
        this.potions = 0;
        this.lastStepAt = Date.now();
        this.stepCreditMs = MovementGuard.STEP_MS;

        this.server.addPlayer(this);
        (require('./inactive.cts') as import('./inactive.cts').Api).touch(name);
        this.server.enter_callback(this);
        this.send([Types.Messages.WELCOME, this.id, this.name, this.x, this.y, this.hitPoints]);
        this.send(new Messages.Mana(this.mana).serialize());
        this.send([Types.Messages.POTIONS, this.potions]);
        (require('./jewels.cts') as import('./jewels.cts').Api).load(this);
        (require('./spells.cts') as import('./spells.cts').Api).load(this);
        (require('./witch.cts') as import('./witch.cts').Api).restore(this.server, this);
        Progress.join(this);
        Gold.join(this);
        // nach WELCOME, damit der Client schon zuhoert
        (require('./feast.cts') as import('./feast.cts').Api).join(this.server, this);
        if(revived) { Progress.revive(this); }
        this.send(this.equip(this.armor).serialize());
        this.send(this.equip(this.weapon).serialize());
        (require('./woodcutter.cts') as import('./woodcutter.cts').Api).join(this.server, this);
        if(!revived) { this.remindPin(); }
        this.hasEnteredGame = true;
        this.handshakePending = false;
        this.isDead = false;
    },

    // Verbindung weg oder abgeloest: genau einmal aus der Welt nehmen.
    leave: function() {
        if(this.connectionClosed) { return; }
        this.connectionClosed = true;
        if(this.firepotionTimeout) {
            clearTimeout(this.firepotionTimeout);
        }
        clearTimeout(this.disconnectTimeout!);
        clearTimeout(this.pinReminder);
        this.flushPersistence();
        if(this.exit_callback) {
            this.exit_callback();
        }
    },

    // Sofort aus der Welt: die WebSocket meldet das Schliessen erst, wenn die Gegenseite antwortet.
    replace: function() {
        this.connection.sendUTF8('replaced');
        this.connection.close('Held an anderer Stelle gestartet');
        this.leave();
    },

    notice: function(text) {
        this.send([Types.Messages.ANNOUNCEMENT, text]);
    },

    // Kurz nach dem Beitreten, damit die Begruessungsmeldungen ihn nicht ueberschreiben.
    remindPin: function() {
        var self = this;
        if(!this.guest || Identity.hasPin(this.name)) { return; }
        this.pinReminder = setTimeout(function() {
            if(!Identity.hasPin(self.name)) {
                self.notice('Schütze deinen Namen: Tippe im Chat /pin und eine eigene PIN (4–12 Zeichen).');
            }
        }, module.exports.PIN_REMINDER_MS);
        if(this.pinReminder.unref) { this.pinReminder.unref(); }
    },

    changePin: function(pin) {
        var self = this;
        if(!this.guest) { this.notice('Konten brauchen keine PIN.'); return; }
        if(!Identity.validPin(pin)) { this.notice('So geht es: /pin und dann 4–12 Zeichen ohne Leerzeichen.'); return; }
        Identity.setPin(this.name, this.device, pin).then(function(saved) {
            self.notice(saved ? 'PIN gespeichert. Auf einem neuen Gerät gibst du sie einmal ein.' : 'PIN konnte nicht gespeichert werden.');
        }).catch(function(error) {
            log.error('Saving PIN failed: ' + (error && error.message));
            self.notice('PIN konnte nicht gespeichert werden.');
        });
    },

    destroy: function() {
        var self = this;

        this.forEachAttacker(function(mob) {
            mob.clearTarget();
        });
        this.attackers = {};

        this.forEachHater(function(mob) {
            mob.forgetPlayer(self.id);
        });
        this.haters = {};
    },

    getState: function() {
        var basestate = this._getBaseState(),
            state: SpawnRest<PlayerSpawn> = [this.name, this.orientation, this.armor, this.weapon];

        if(this.target) {
            state.push(this.target);
        }

        return (basestate as unknown[]).concat(state) as PlayerSpawn;
    },

    setMute: function(until, reason) {
        this.mutedUntil = Math.max(Date.now(), Number(until) || 0);
        this.muteReason = String(reason || '').slice(0, 120);
    },

    isMuted: function() {
        if(this.mutedUntil > Date.now()) { return true; }
        this.mutedUntil = 0;
        this.muteReason = '';
        return false;
    },

    send: function(message) {
        this.connection.send(message);
    },

    broadcast: function(message, ignoreSelf) {
        if(this.broadcast_callback) {
            this.broadcast_callback(message, ignoreSelf === undefined ? true : ignoreSelf);
        }
    },

    broadcastToZone: function(message, ignoreSelf) {
        if(this.broadcastzone_callback) {
            this.broadcastzone_callback(message, ignoreSelf === undefined ? true : ignoreSelf);
        }
    },

    onExit: function(callback) {
        this.exit_callback = callback;
    },

    onMove: function(callback) {
        this.move_callback = callback;
    },

    onLootMove: function(callback) {
        this.lootmove_callback = callback;
    },

    onZone: function(callback) {
        this.zone_callback = callback;
    },

    onOrient: function(callback) {
        this.orient_callback = callback;
    },

    onMessage: function(callback) {
        this.message_callback = callback;
    },

    onNpcInteract: function(callback) {
        this.npcinteract_callback = callback;
    },

    onBroadcast: function(callback) {
        this.broadcast_callback = callback;
    },

    onBroadcastToZone: function(callback) {
        this.broadcastzone_callback = callback;
    },

    equip: function(item) {
        return new Messages.EquipItem(this, item);
    },

    addHater: function(mob) {
        if(mob) {
            if(!(mob.id in this.haters)) {
                this.haters[mob.id] = mob;
            }
        }
    },

    removeHater: function(mob) {
        if(mob && mob.id in this.haters) {
            delete this.haters[mob.id];
        }
    },

    forEachHater: function(callback) {
        Object.values(this.haters).forEach(function(mob) {
            callback(mob);
        });
    },

    equipArmor: function(kind) {
        this.armor = kind;
        this.armorLevel = Properties.getArmorLevel(kind)!;
    },

    equipWeapon: function(kind) {
        this.weapon = kind;
        this.weaponLevel = Properties.getWeaponLevel(kind)!;
    },

    // Waffe nur merken, nicht in die Hand nehmen (Holzfaeller: die Axt ist gerade geliehen).
    keepWeapon: function(kind) {
        this.schedulePersistence({weaponKind: kind});
        if(this.guest) { Identity.saveGear(this.name, {weapon: kind}); }
    },

    equipItem: function(item) {
        if(item && !worse(this, item.kind)) {
            log.debug(this.name + " equips " + Types.getKindAsString(item.kind));

            if(Types.isArmor(item.kind)) {
                this.equipArmor(item.kind);
                this.schedulePersistence({armorKind: item.kind});
                if(this.guest) { Identity.saveGear(this.name, {armor: item.kind}); }
                this.updateHitPoints();
                this.send(new Messages.HitPoints(this.maxHitPoints).serialize());
            } else if(Types.isWeapon(item.kind)) {
                this.equipWeapon(item.kind);
                this.schedulePersistence({weaponKind: item.kind});
                if(this.guest) { Identity.saveGear(this.name, {weapon: item.kind}); }
            }
        }
    },

    queueStoryOperation: function(operation) {
        var previous = this.storyOperationChain || Promise.resolve(),
            run = previous.catch(function() {
                return null;
            }).then(operation);

        this.storyOperationChain = run.catch(function() {
            return null;
        });
        return run;
    },

    progressStoryTalk: function(npc) {
        var self = this,
            targetProfileId = npc && npc.editorData ? String(npc.editorData.id || '').trim() : '';

        if(!targetProfileId) {
            return Promise.resolve({changed: false, updates: []});
        }

        return this.queueStoryOperation(function() {
            return MissionService.progressTalkObjectives({
                runtime: self.storyRuntime,
                progressStore: self.storyProgress,
                characterId: self.characterId,
                targetProfileId: targetProfileId,
                states: self.storyState
            }).then(function(result) {
                (result.updates || []).forEach(function(update) {
                    self.storyState = MissionService.upsertStoryState(self.storyState, update.state);
                });
                return result;
            });
        });
    },

    progressStoryCollect: function(kind) {
        var self = this,
            targetKind = String(Types.getKindAsString(kind) || '').trim();

        if(!Types.isItem(kind) || !targetKind) {
            return Promise.resolve({changed: false, updates: []});
        }

        return this.queueStoryOperation(function() {
            return MissionService.progressCollectObjectives({
                runtime: self.storyRuntime,
                progressStore: self.storyProgress,
                characterId: self.characterId,
                targetKind: targetKind,
                states: self.storyState
            }).then(function(result) {
                (result.updates || []).forEach(function(update) {
                    self.storyState = MissionService.upsertStoryState(self.storyState, update.state);
                });
                return result;
            });
        });
    },

    startStoryMission: function(storyId, missionId) {
        var self = this,
            sourceNpcId = this.storyInteractionNpcId;

        return this.queueStoryOperation(function() {
            return MissionService.startMission({
                runtime: self.storyRuntime,
                progressStore: self.storyProgress,
                characterId: self.characterId,
                storyId: storyId,
                missionId: missionId,
                states: self.storyState
            }).then(function(result) {
                self.storyState = MissionService.upsertStoryState(self.storyState, result.state);

                if(result && result.changed && sourceNpcId && result.mission && result.mission.mission) {
                    var dialogue = Array.isArray(result.mission.mission.introDialogue) ? result.mission.mission.introDialogue : [],
                        lines = dialogue.map(function(line) {
                            return Utils.sanitize(line && line.text || '');
                        }).filter(function(text) {
                            return text;
                        });

                    if(lines.length) {
                        self.send([Types.Messages.STORY_DIALOGUE, sourceNpcId, lines]);
                    }
                }

                return result;
            });
        });
    },

    schedulePersistence: function(patch) {
        if(this.characterPersistence && this.characterId) {
            this.characterPersistence.schedule(this.characterId, patch);
        }
    },

    flushPersistence: function() {
        if(this.characterPersistence && this.characterId) {
            return this.characterPersistence.flush(this.characterId).catch(function(error: Error) {
                log.error('Character flush failed: ' + error.message);
                return false;
            });
        }
        return Promise.resolve(false);
    },

    canReach: function(mob) {
        var left = mob.justLeft ? mob.justLeft(Date.now()) : null,
            self = this;

        return [mob, left].some(function(place) {
            return place && Math.abs(place.x - self.x) + Math.abs(place.y - self.y) === 1;
        });
    },

    // Toedlicher Treffer: ein gesammelter Heiltrank rettet.
    usePotion: function() {
        if(!(this.potions > 0)) { return false; }
        this.potions -= 1;
        this.hitPoints = Math.min(this.maxHitPoints, Types.Potions.HEAL);
        this.send([Types.Messages.POTIONS, this.potions]);
        this.send([Types.Messages.ANNOUNCEMENT, 'Ein Heiltrank hat dich gerettet!']);
        return true;
    },

    hasSpikes: function() { return Daily.spiked(this); },

    applyMobHit: function(mob, now) {
        now = Number.isFinite(now) ? now! : Date.now();
        if(!CombatGuard.canMobDamagePlayer(this.server, mob, this, now)) {
            return false;
        }
        if(mob.frozenUntil > now || now < (this.invulnerableUntil || 0)) { return false; }
        var damage = mob.poultry ? (require('./poultry.cts') as import('./poultry.cts').Api).damage(this.server, mob, this, now) :
            Formulas.dmg(mob.weaponLevel, this.armorLevel);
        if(mob.giant) { damage = Formulas.boss(damage, this); }
        if(!Number.isFinite(damage) || damage <= 0) { return false; }
        this.lastMobHurtTimes[mob.id] = now;
        mob.lastStrikeAt = now;
        if(process.env.BQ_COMBAT_DIAGNOSTICS === '1') {
            log.info('[combat] attacker=' + mob.id +
                ' at=' + mob.x + ',' + mob.y +
                ' player=' + this.id + ' at=' + this.x + ',' + this.y +
                ' damage=' + damage + ' hp-before=' + this.hitPoints);
        }
        RegenPolicy.noteDamage(this, now);
        var lost = Math.min(this.hitPoints, damage);
        this.hitPoints = Math.max(0, this.hitPoints - damage);
        if(this.hitPoints <= 0 && !this.usePotion()) {
            this.isDead = true;
            if(this.firepotionTimeout) { clearTimeout(this.firepotionTimeout); }
        }
        this.server.handleHurtEntity(this, mob, lost);
        if(!this.isDead && !mob.poultry) { Daily.onHurt(this.server, this, mob); }
        if(!this.isDead && !mob.poultry && this.armor === Types.Entities.GOLDENARMOR && this.server.burnMob) {
            this.server.burnMob(mob, (require('./magic.cts') as import('./magic.cts').Api).PANIC_MS);
        }
        if(!this.isDead && mob.giant) { (require('./giant.cts') as import('./giant.cts').Api).knockback(this.server, mob, this); }
        return true;
    },

    updateHitPoints: function() {
        this.resetHitPoints(Formulas.hp(this.armorLevel));
    },

    updatePosition: function() {
        if(this.requestpos_callback) {
            var pos = this.requestpos_callback();
            this.setPosition(pos.x, pos.y);
        }
    },

    onRequestPosition: function(callback) {
        this.requestpos_callback = callback;
    },

    resetTimeout: function() {
        clearTimeout(this.disconnectTimeout!);
        this.disconnectTimeout = setTimeout(this.timeout.bind(this), 1000 * 60 * 15);
    },

    timeout: function() {
        this.connection.sendUTF8("timeout");
        this.connection.close("Player was idle for too long");
    }
});

module.exports.PIN_REMINDER_MS = 8000;

export type Api = typeof Player & {PIN_REMINDER_MS: number};
