
import type {ClassOf, ChestClass, ChestAreaClass, ItemClass, MapClass, MobAreaClass, MobClass, NpcClass} from '../types/entities.cts';
import type {WorldServerClass, PlayerClass} from '../types/server.cts';
declare const log: {debug(message: string): void; info(message: string): void; error(message: string): void};
var cls = require("./lib/class.cts") as import('./lib/class.cts').Api,
    Entity = require('./entity.cts') as import('./entity.cts').Api,
    Character = require('./character.cts') as import('./character.cts').Api,
    Mob = require('./mob.cts') as import('./mob.cts').Api,
    Map = require('./map.cts') as import('./map.cts').Api,
    Npc = require('./npc.cts') as import('./npc.cts').Api,
    Player = require('./player.cts') as import('./player.cts').Api,
    Item = require('./item.cts') as import('./item.cts').Api,
    MobArea = require('./mobarea.cts') as import('./mobarea.cts').Api,
    ChestArea = require('./chestarea.cts') as import('./chestarea.cts').Api,
    Chest = require('./chest.cts') as import('./chest.cts').Api,
    Messages = require('./message.cts') as import('./message.cts').Api,
    Properties = require("./properties.cts") as import('./properties.cts').Api,
    Utils = require("./utils.cts") as import('./utils.cts').Api,
    Types = require("../../shared/js/gametypes") as typeof import('../../shared/js/gametypes'),
    Brain = require("./brain.cts").Brain as import('./brain.cts').Api['Brain'],
    MobBudget = require('./mob-budget.cts') as import('./mob-budget.cts').Api,
    Magic = require('./magic.cts') as import('./magic.cts').Api,
    Giant = require('./giant.cts') as import('./giant.cts').Api,
    Escort = require('./escort.cts') as import('./escort.cts').Api,
    Sentry = require('./sentry.cts') as import('./sentry.cts').Api,
    Champion = require('./champion.cts') as import('./champion.cts').Api,
    King = require('./king.cts') as import('./king.cts').Api,
    Sorcery = require('./sorcery.cts') as import('./sorcery.cts').Api,
    Village = require('./village.cts') as import('./village.cts').Api,
    Jewels = require('./jewels.cts') as import('./jewels.cts').Api,
    Witch = require('./witch.cts') as import('./witch.cts').Api,
    Voyage = require('./voyage.cts') as import('./voyage.cts').Api,
    Sheep = require('./sheep.cts') as import('./sheep.cts').Api,
    Feast = require('./feast.cts') as import('./feast.cts').Api,
    Life = require('./life.cts') as import('./life.cts').Api,
    Poultry = require('./poultry.cts') as import('./poultry.cts').Api,
    Loot = require('./loot.cts') as import('./loot.cts').Api,
    Gold = require('./gold.cts') as import('./gold.cts').Api,
    Progress = require('./progress.cts') as import('./progress.cts').Api,
    RegenPolicy = require('./regen-policy.cts') as import('./regen-policy.cts').Api;

declare let World: ClassOf<WorldServerClass>;

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
module.exports = World = cls.Class.extend<WorldServerClass>({
    init: function(id, maxPlayers, websocketServer) {
        var self = this;

        this.id = id;
        this.maxPlayers = maxPlayers;
        this.server = websocketServer;
        this.ups = 50;

        this.map = null as unknown as MapClass;

        this.entities = {};
        this.players = {};
        this.mobs = {};
        this.attackers = {};
        this.items = {};
        this.equipping = {};
        this.hurt = {};
        this.npcs = {};
        this.brains = {};
        this.staticMobs = [];
        this.mobAreas = [];
        this.chestAreas = [];
        this.groups = {};
        this.groupsWithIncoming = {};

        this.outgoingQueues = {};

        this.itemCount = 0;
        this.playerCount = 0;

        this.zoneGroupsReady = false;

        this.onPlayerConnect(function(player) {
            player.onRequestPosition(function() {
                var origin = player.lastCheckpoint ?
                    player.lastCheckpoint.getRandomPosition() :
                    self.map.getRandomStartingPosition();
                return self.findSafeSpawnPosition(origin, player.id, player.lastCheckpoint);
            });
        });

        this.onPlayerEnter(function(player) {
            (require('../daily/daily.cts') as import('../daily/daily.cts').Api).onEnter(self);
            log.info(player.name + " has joined "+ self.id + " from " + (player.connection?.source || 'unknown'));

            if(!player.hasEnteredGame) {
                self.incrementPlayerCount();
            }

            self.pushToPlayer(player, new Messages.Population(self.playerCount, undefined));
            self.pushRelevantEntityListTo(player);

            var move_callback = function(x: number, y: number) {
                log.debug(player.name + " is moving to (" + x + ", " + y + ").");

                if(self.handleEntityGroupMembership(player)) {
                    self.pushToPreviousGroups(player, new Messages.Destroy(player));
                    self.pushRelevantEntityListTo(player);
                }
                player.forEachAttacker(function(mob) {
                    var target = self.getEntityById(mob.target);
                    if(target) {
                        if(mob.distanceToSpawningPoint(target.x, target.y) > (mob.aggroDistance || 50)) {
                            self.releaseMob(mob);
                        } else if(self.brains[mob.id] &&
                                  typeof self.brains[mob.id]!.stepToward === 'function' &&
                                  Math.abs(mob.x - target.x) + Math.abs(mob.y - target.y) !== 1) {
                            self.brains[mob.id]!.stepToward(target.x, target.y);
                        }
                    }
                });
            };

            // Beim Wiederbeleben laeuft dies erneut: die Story-Umhuellungen muessen dann neu angelegt werden.
            var marks = player as unknown as Record<string, boolean>;
            marks.__storyVisitMoveWrapped = marks.__storyInteractNpcWrapped = marks.__storyCompletionDialogueWrapped = false;

            player.onMove(move_callback);
            player.onLootMove(move_callback);

            player.onNpcInteract(function(npc) {
                if(Life.inBed(self as unknown as Parameters<typeof Life.inBed>[0], npc)) { return; }
                // Botengaenge auch an die Dorfbewohner, die sonst nur ihre eigene Aufgabe kennen
                if((require('../daily/daily.cts') as import('../daily/daily.cts').Api).quests.deliver(player, npc)) { return; }
                if(Village.talk(self, player, npc) || Sheep.talk(self, player, npc) ||
                   (require('./woodcutter.cts') as import('./woodcutter.cts').Api).talk(self, player, npc) ||
                   (require('./leo.cts') as import('./leo.cts').Api).talk(self, player, npc)) { return; }
                (require('../daily/daily.cts') as import('../daily/daily.cts').Api).onTalk(player, npc);
                var story = npc && npc.editorData ? String(npc.editorData.storyId || '').trim() : '',
                    mission = npc && npc.editorData ? String(npc.editorData.missionId || '').trim() : '';
                if(!story || !mission) { return; }

                player.startStoryMission(story, mission).then(function(result) {
                    if(result && result.changed) {
                        log.info(player.name + ' started story mission ' + story + '/' + mission + ' via NPC ' + npc.id);
                    }
                }).catch(function(error) {
                    if(error && (error.code === 'MISSION_ALREADY_ACTIVE' || error.code === 'MISSION_NOT_FOUND')) {
                        log.debug('NPC mission start ignored for ' + player.name + ': ' + error.code);
                        return;
                    }
                    log.error('NPC mission start failed for ' + player.name + ': ' + (error && error.message ? error.message : error));
                });
            });

            player.onZone(function() {
                var hasChangedGroups = self.handleEntityGroupMembership(player);

                if(hasChangedGroups) {
                    self.pushToPreviousGroups(player, new Messages.Destroy(player));
                    self.pushRelevantEntityListTo(player);
                }
            });

            player.onBroadcast(function(message, ignoreSelf) {
                self.pushToAdjacentGroups(player.group, message, ignoreSelf ? player.id : null);
            });

            player.onBroadcastToZone(function(message, ignoreSelf) {
                self.pushToGroup(player.group, message, ignoreSelf ? player.id : null);
            });

            player.onExit(function() {
                log.info(player.name + " has left the game. (" + (player.connection?.source || 'unknown') + ")");
                self.removePlayer(player);
                self.decrementPlayerCount();
            });
        });

        this.onEntityAttack(function(attacker) {
            var target = self.getEntityById(attacker.target),
                brain = self.brains[attacker.id];
            if(target && attacker.type === "mob" && brain &&
               typeof brain.stepToward === 'function' &&
               Math.abs(attacker.x - target.x) + Math.abs(attacker.y - target.y) !== 1) {
                brain.stepToward(target.x, target.y);
            }
        });

        this.onRegenTick(function() {
            var now = Date.now();
            self.forEachCharacter(function(character) {
                if(RegenPolicy.recover(character, now) > 0 && character.type === 'player') {
                    self.pushToPlayer(character, character.regen());
                }
            });
        });
    },

    run: function(mapFilePath) {
        var self = this;

        this.map = new Map(mapFilePath);

        this.map.ready(function() {
            self.initZoneGroups();

            self.map.generateCollisionGrid();

            (self.map.mobAreas || []).forEach(function(a) {
                var profile = a.profileId && self.map.editorProfiles && self.map.editorProfiles.mobs ? self.map.editorProfiles.mobs[a.profileId] : null,
                    area = new MobArea(a.id, a.nb, a.type, a.x, a.y, a.width, a.height, self, profile, a.period);
                area.spawnMobs();
                area.onEmpty(self.handleEmptyMobArea.bind(self, area));

                self.mobAreas.push(area);
            });

            (self.map.chestAreas || []).forEach(function(a) {
                var area = new ChestArea(a.id, a.x, a.y, a.w, a.h, a.tx, a.ty, a.i, self);
                self.chestAreas.push(area);
                area.onEmpty(self.handleEmptyChestArea.bind(self, area));
            });

            (self.map.staticChests || []).forEach(function(chest) {
                var c = self.createChest(chest.x, chest.y, chest.i);
                self.addStaticItem(c);
            });

            self.spawnStaticEntities();

            self.chestAreas.forEach(function(area) {
                area.setNumberOfEntities(area.entities.length);
            });

            log.info(Giant.spawnAll(self) + " Riesen erwacht.");
            Giant.spawnCave(self);
            Escort.register(self);
            Champion.spawn(self);
            (require('./healer.cts') as import('./healer.cts').Api).spawn(self);
            Village.spawn(self);
            (require('./woodcutter.cts') as import('./woodcutter.cts').Api).spawn(self);
            (require('./leo.cts') as import('./leo.cts').Api).spawn(self);
            Life.spawn(self as unknown as Parameters<typeof Life.spawn>[0]);
            Poultry.spawn(self);
        });

        setInterval(function() {
            self.mobAreas.forEach(function(area) { area.syncPeriod(); });
        }, 15000);

        setInterval(function() {
            self.forEachPlayer(function(player) {
                if(!player.isDead) {
                    self.pushRelevantEntityListTo(player);
                }
            });
        }, 5000);

        var regenCount = this.ups * 2;
        var updateCount = 0;
        var combatCount = 0;
        // Ohne Spieler reicht ein Schlag je Sekunde; 30 s nach dem letzten laeuft noch alles voll, zum Aufraeumen.
        var lastPlayerAt = Date.now(), idleCount = 0;
        setInterval(function() {
            var now = Date.now();
            if(self.playerCount > 0) {
                lastPlayerAt = now;
            } else if(now - lastPlayerAt > 30000) {
                if(++idleCount % self.ups) { return; }
                self.updateMobMovement(now);
                self.updateMobCombat(now);
                self.processGroups();
                self.processQueues();
                if(idleCount % (self.ups * 2) === 0 && self.regen_callback) { self.regen_callback(); }
                return;
            }
            if(updateCount % 3 === 0) { self.updateMobMovement(Date.now()); }
            if(++combatCount >= Math.max(1, Math.floor(self.ups / 4))) {
                combatCount = 0;
                self.updateMobCombat(Date.now());
            }
            self.processGroups();
            self.processQueues();

            if(updateCount < regenCount) {
                updateCount += 1;
            } else {
                if(self.regen_callback) {
                    self.regen_callback();
                }
                updateCount = 0;
            }
        }, 1000 / this.ups);

        log.info(""+this.id+" created (capacity: "+this.maxPlayers+" players).");
    },

    setUpdatesPerSecond: function(ups) {
        this.ups = ups;
    },

    onInit: function(callback) {
        this.init_callback = callback;
    },

    onPlayerConnect: function(callback) {
        this.connect_callback = callback;
    },

    onPlayerEnter: function(callback) {
        this.enter_callback = callback;
    },

    onRegenTick: function(callback) {
        this.regen_callback = callback;
    },

    pushRelevantEntityListTo: function(player) {
        var entities;

        if(player && (player.group! in this.groups)) {
            entities = Object.keys(this.groups[player.group!]!.entities);
            entities = entities.filter(function(id) { return id != (player.id as unknown); });
            entities = entities.map(function(id) { return parseInt(id, 10); });
            this.pushToPlayer(player, new Messages.List(entities));
        }
    },

    pushSpawnsToPlayer: function(player, ids) {
        var self = this;

        new Set(ids).forEach(function(id) {
            var entity = self.getEntityById(id);
            if(entity && self.groups[player.group!] &&
               self.groups[player.group!]!.entities[id] === entity) {
                self.pushToPlayer(player, new Messages.Spawn(entity));
                if(entity === self.champion) {
                    self.pushToPlayer(player, new Messages.Effect(entity, Types.Effects.CHAMPION, Math.max(1, Math.round(100 * (entity as NonNullable<WorldServerClass['champion']>).hitPoints / (entity as NonNullable<WorldServerClass['champion']>).maxHitPoints))));
                }
                if((entity as {companion?: boolean}).companion) {
                    self.pushToPlayer(player, new Messages.Effect(entity, Types.Effects.CHAMPION, (require('./leo.cts') as import('./leo.cts').Api).share(entity as unknown as import('./leo.cts').Knight)));
                }
                if(entity.giant && entity.maxHitPoints > 0) {
                    self.pushToPlayer(player, new Messages.Effect(entity, Types.Effects.HEALTH, King.share(entity)));
                }
                if(entity.giant) {
                    self.pushToPlayer(player, new Messages.Effect(entity, Types.Effects.GIANT, entity.size!));
                }
                if(entity.summoned) {
                    self.pushToPlayer(player, new Messages.Effect(entity, Types.Effects.SUMMON, Math.max(1, entity.summoned.risesAt - Date.now())));
                }
                if(entity.burningUntil! > Date.now()) {
                    self.pushToPlayer(player, new Messages.Effect(entity, Types.Effects.FIRE, entity.burningUntil! - Date.now()));
                }
            }
        });

        log.debug("Pushed "+ids.length+" new spawns to "+player.id);
    },

    pushToPlayer: function(player, message) {
        if(player && player.id in this.outgoingQueues) {
            const data = message.serialize() as unknown[];
            if(data[0] === Types.Messages.CHAT) { (require('./talking.cts') as import('./talking.cts').Api).said(this.entities[data[1] as number] as {kind: number; talks?: Record<string, number>} | undefined, player.id, data[2] as string); }
            this.outgoingQueues[player.id]!.push(message.serialize());
        } else {
            log.error("pushToPlayer: player was undefined");
        }
    },

    pushToGroup: function(groupId, message, ignoredPlayer) {
        var self = this,
            group = this.groups[groupId!];

        if(group) {
            group.players.forEach(function(playerId) {
                if(playerId != ignoredPlayer) {
                    self.pushToPlayer(self.getEntityById(playerId), message);
                }
            });
        } else {
            log.error("groupId: "+groupId+" is not a valid group");
        }
    },

    pushToAdjacentGroups: function(groupId, message, ignoredPlayer) {
        var self = this;
        self.map.forEachAdjacentGroup(groupId, function(id) {
            self.pushToGroup(id, message, ignoredPlayer);
        });
    },

    pushToPreviousGroups: function(entity, message) {
        var self = this;

        (entity.recentlyLeftGroups || []).forEach(function(id) {
            self.pushToGroup(id, message);
        });
        entity.recentlyLeftGroups = [];
    },

    pushBroadcast: function(message, ignoredPlayer) {
        for(var id in this.outgoingQueues) {
            if(id != (ignoredPlayer as unknown)) {
                this.outgoingQueues[id]!.push(message.serialize());
            }
        }
    },

    processQueues: function() {
        var self = this,
            connection;

        for(var id in this.outgoingQueues) {
            if(this.outgoingQueues[id]!.length > 0) {
                connection = this.server.getConnection(id);
                if(connection) {
                    connection.send(this.outgoingQueues[id]);
                }
                this.outgoingQueues[id] = [];
            }
        }
    },

    addEntity: function(entity) {
        this.entities[entity.id] = entity;
        this.handleEntityGroupMembership(entity);
    },

    removeEntity: function(entity) {
        if(entity.id in this.entities) {
            delete this.entities[entity.id];
        }
        if(entity.id in this.mobs) {
            delete this.mobs[entity.id];
        }
        if(entity.id in this.items) {
            delete this.items[entity.id];
        }

        if(entity.type === "mob") {
            this.clearMobAggroLink(entity);
            this.clearMobHateLinks(entity);
        }

        if(this.brains[entity.id]) {
            this.brains[entity.id]!.destroy();
            delete this.brains[entity.id];
        }

        entity.destroy();
        this.removeFromGroups(entity);
        log.debug("Removed "+ Types.getKindAsString(entity.kind) +" : "+ entity.id);
    },

    addPlayer: function(player) {
        this.addEntity(player);
        this.players[player.id] = player;
        this.outgoingQueues[player.id] = [];
    },

    removePlayer: function(player) {
        player.broadcast(player.despawn());
        this.removeEntity(player);
        delete this.players[player.id];
        delete this.outgoingQueues[player.id];
    },

    addMob: function(mob) {
        this.addEntity(mob);
        this.mobs[mob.id] = mob;
        this.attachBrain(mob);
    },

    addNpc: function(kind, x, y, editorData) {
        var npc = new Npc(800000000 + y * 10000 + x, kind, x, y, editorData);
        this.addEntity(npc);
        this.npcs[npc.id] = npc;
        this.attachBrain(npc);

        return npc;
    },

    attachBrain: function(entity) {
        var config;
        if(!entity || (entity.type !== 'npc' && entity.type !== 'mob')) { return null; }
        if(this.brains[entity.id]) { return this.brains[entity.id]!; }
        config = entity.editorData && entity.editorData.brain ? entity.editorData.brain : null;
        this.brains[entity.id] = new Brain(entity, this, config);
        this.brains[entity.id]!.start();
        return this.brains[entity.id]!;
    },

    moveBrainEntity: function(entity, x, y) {
        if(!entity || !this.isValidPosition(x, y) ||
            (entity.type === 'mob' && entity.poultry !== 'rooster' && this.map.isProtectedSpawnTile && this.map.isProtectedSpawnTile(x, y))) { return false; }
        if(Date.now() < ((entity as {yieldUntil?: number}).yieldUntil || 0)) { return false; }
        if(entity.type === 'npc' && (require('./talking.cts') as import('./talking.cts').Api).held(entity as {talks?: Record<string, number>})) { return false; }
        if(entity.type === 'mob' && typeof entity.move === 'function') {
            entity.noteStep(entity.x, entity.y, Date.now());
            entity.move(x, y);
        } else {
            entity.setPosition(x, y);
            this.onMobMoveCallback(entity);
        }
        return true;
    },

    isTileTaken: function(x, y, ignoredId, includePlayers, ignore) {
        // Wer auf dem Feld steht, ist in der Zone des Feldes eingetragen: nicht die ganze Welt absuchen.
        var zone = this.zoneGroupsReady && this.groups[this.map.getGroupIdFromPosition(x, y)],
            near = zone ? zone.entities : this.entities;
        for(var id in near) {
            var entity = near[id]!;
            if(entity.x === x && entity.y === y && entity.id !== ignoredId && !entity.isDead && !entity.passable &&
               !(ignore && ignore(entity)) &&
               (entity.type === 'mob' || entity.type === 'npc' ||
                entity.kind === Types.Entities.CHEST ||
                (includePlayers && entity.type === 'player'))) {
                return true;
            }
        }
        return false;
    },

    isPositionOccupied: function(x, y, ignoredId) {
        return this.isTileTaken(x, y, ignoredId, true);
    },

    isPlayerTileBlocked: function(x, y, ignoredId) {
        var now = Date.now();
        return this.isTileTaken(x, y, ignoredId, false, function(entity) {
            return entity.previousStep && now - entity.previousStep.at < 200;
        });
    },

    addItem: function(item) {
        this.addEntity(item);
        this.items[item.id] = item;

        return item;
    },

    createItem: function(kind, x, y) {
        var id = '9'+this.itemCount++,
            item = null;

        if(kind === Types.Entities.CHEST) {
            item = new Chest(id, x, y);
        } else {
            item = new Item(id, kind, x, y);
        }
        return item;
    },

    createChest: function(x, y, items) {
        var chest = this.createItem(Types.Entities.CHEST, x, y) as ChestClass;
        chest.setItems(items);
        return chest;
    },

    addStaticItem: function(item) {
        item.isStatic = true;
        item.onRespawn(this.addStaticItem.bind(this, item));

        return this.addItem(item);
    },

    addItemFromChest: function(kind, x, y) {
        var item = this.createItem(kind, x, y);
        item.isFromChest = true;

        return this.addItem(item);
    },

    releaseMob: function(mob) {
        this.disengageMob(mob);
        this.clearMobHateLinks(mob);
        mob.forgetEveryone();
    },

    disengageMob: function(mob) {
        this.clearMobAggroLink(mob);
        if(mob.hasTarget()) {
            mob.clearTarget();
            this.pushToAdjacentGroups(mob.group, new Messages.Attack(mob.id, 0));
        }
    },

    clearMobAggroLink: function(mob) {
        var player = null;
        if(mob.target) {
            player = this.getEntityById(mob.target) as PlayerClass | undefined;
            if(player) {
                player.removeAttacker(mob);
            }
        }
    },

    clearMobHateLinks: function(mob) {
        var self = this;
        if(mob) {
            mob.hatelist.forEach(function(obj) {
                var player = self.getEntityById(obj.id) as PlayerClass | undefined;
                if(player) {
                    player.removeHater(mob);
                }
            });
        }
    },

    forEachEntity: function(callback) {
        for(var id in this.entities) {
            callback(this.entities[id]!);
        }
    },

    forEachPlayer: function(callback) {
        for(var id in this.players) {
            callback(this.players[id]!);
        }
    },

    forEachMob: function(callback) {
        for(var id in this.mobs) {
            callback(this.mobs[id]!);
        }
    },

    updateMobMovement: function(now) {
        (require('./leo.cts') as import('./leo.cts').Api).run(this, now);
        var self = this;
        Sheep.tick(this, now);
        King.run(this, now);

        this.forEachMob(function(mob) {
            var brain = self.brains[mob.id];

            if(mob.panicUntil) {
                if(mob.panicUntil > now) {
                    if(!mob.isDead && mob.canStep(now)) { Magic.panicStep(self, mob, now); }
                    return;
                }
                mob.panicUntil = 0;
                if(!mob.isDead && mob.hatelist.length) { self.chooseMobTarget(mob); }
            }

            if(brain && (mob.returning || mob.hasTarget()) && mob.canStep(now)) {
                brain.pursue(now);
            }
        });
    },

    updateMobCombat: function(now) {
        var self = this;
        if(!this.players || !this.mobs) { return 0; }
        var strikes = 0;
        Giant.tick(this, now);
        Escort.tick(this, now);
        Sentry.tick(this, now);
        Champion.tick(this, now);
        King.tick(this, now);
        Sorcery.tick(this, now);
        Village.tick(this, now);
        (require('./woodcutter.cts') as import('./woodcutter.cts').Api).tick(this, now);
        (require('./leo.cts') as import('./leo.cts').Api).tick(this, now);
        Jewels.tick(this, now);
        Witch.tick(this, now);
        (require('./invisibility.cts') as import('./invisibility.cts').Api).tick(this, now);
        Voyage.tick(this, now);
        (require('./inactive.cts') as import('./inactive.cts').Api).tick(this, now);
        (require('./chess.cts') as import('./chess.cts').Api).tick(this, now);
        (require('./memory.cts') as import('./memory.cts').Api).tick(this, now);
        (require('./blackjack.cts') as import('./blackjack.cts').Api).tick(this, now);
        (require('./poker.cts') as import('./poker.cts').Api).tick(this, now);
        (require('./arena.cts') as import('./arena.cts').Api).tick(this, now);
        Feast.tick(this, now);
        Life.tick(this as unknown as Parameters<typeof Life.tick>[0], now);
        Poultry.tick(this, now);
        (require('./spiders.cts') as import('./spiders.cts').Api).tick(this, now);
        (require('../daily/daily.cts') as import('../daily/daily.cts').Api).tick(this, now);
        (require('./journal.cts') as import('./journal.cts').Api).tick(this, now);
        if(this.map && (this.map.forEachAdjacentGroup as unknown) && now - (this.enchantTickAt || 0) >= 1500) {
            this.enchantTickAt = now;
            var daily = require('../daily/daily.cts') as import('../daily/daily.cts').Api, self = this;
            Object.keys(this.players).forEach(function(id) {
                var player = self.players[id];
                self.pushToAdjacentGroups(player!.group, new Messages.Effect(player!, Types.Effects.ENCHANT, daily.enchant(player!)));
            });
        }
        this.forEachMob(function(mob) {
            if(!mob || !mob.hasTarget || !mob.hasTarget() || mob.panicUntil > now) { return; }
            var player = self.players[mob.target!];
            if(!player || typeof player.applyMobHit !== 'function') { return; }
            if(player.applyMobHit(mob, now)) { strikes += 1; }
        });
        return strikes;
    },

    forEachCharacter: function(callback) {
        this.forEachPlayer(callback);
        this.forEachMob(callback);
    },

    handleMobHate: function(mobId, playerId, hatePoints) {
        var mob = this.getEntityById(mobId),
            player = this.getEntityById(playerId);

        // Federvieh wehrt sich nicht selbst, dafuer gibt es den Hahn (poultry.cts).
        if(this.mobs[mobId]?.poultry) { return; }
        if(mob && mob.returning) {
            if(Date.now() - (mob.lastDamagedAt || 0) > 1000) { return; }
            mob.returning = false;
        }
        if(player && mob && mob.type === 'mob' && player.type === 'player' && !player.isDead &&
            Date.now() >= (player.spawnProtectedUntil || 0) && Date.now() >= (player.invisibleUntil || 0) &&
            !(this.map.isProtectedSpawnTile && this.map.isProtectedSpawnTile(player.x, player.y))) {
            mob.increaseHateFor(playerId, hatePoints);
            player.addHater(mob);

            if(mob.hitPoints > 0) {
                this.chooseMobTarget(mob);
            }
        }
    },

    chooseMobTarget: function(mob, hateRank) {
        if(mob && mob.poultry) { return; }
        var player = this.getEntityById(mob.getHatedPlayerId(hateRank));

        if(player && mob && !mob.isDead && mob.hitPoints > 0 &&
            this.mobs[mob.id] === mob && this.entities[mob.id] === mob &&
            this.players[player.id] === player && !player.isDead &&
            Date.now() >= (player.spawnProtectedUntil || 0) && Date.now() >= (player.invisibleUntil || 0) &&
            !(this.map.isProtectedSpawnTile && this.map.isProtectedSpawnTile(player.x, player.y)) &&
            (mob.target !== player.id || !player.attackers ||
             player.attackers[mob.id] !== mob)) {
            this.clearMobAggroLink(mob);

            player.addAttacker(mob);
            mob.setTarget(player);

            this.broadcastAttacker(mob);
            log.debug(mob.id + " is now attacking " + player.id);
        }
    },

    onEntityAttack: function(callback) {
        this.attack_callback = callback;
    },

    getEntityById: function(id) {
        if(id! in this.entities) {
            return this.entities[id!];
        } else {
            log.debug("Unknown entity : " + id);
        }
    },

    getPlayerCount: function() {
        return Object.keys(this.players).length;
    },

    broadcastAttacker: function(character) {
        if(character) {
            this.pushToAdjacentGroups(character.group, character.attack(), character.id);
        }
        if(this.attack_callback) {
            this.attack_callback(character);
        }
    },

    burnMob: function(mob, duration) {
        mob.burningUntil = Date.now() + duration;
        this.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.FIRE, duration));
    },

    handleHurtEntity: function(entity, attacker, damage) {
        var self = this;

        if(entity.type === 'player') {
            this.pushToPlayer(entity, entity.health());
            Progress.hurt(entity, damage);
        }

        // Federvieh: keine Beute, keine Wertung, kein Erfolg.
        if(entity.type === 'mob' && entity.poultry) {
            if(entity.poultry !== 'rooster') { this.pushToPlayer(attacker, new Messages.Damage(entity, 1)); }
            if(entity.hitPoints <= 0) {
                this.pushToAdjacentGroups(entity.group, entity.despawn());
                this.removeEntity(entity);
            }
            return;
        }

        if(entity.type === 'mob') {
            this.pushToPlayer(attacker, new Messages.Damage(entity, damage));
        }

        if(entity.hitPoints <= 0) {
            if(entity.type === "mob") {
                // Beschworene lassen nichts fallen.
                var mob = entity,
                    item = mob.summoned ? null : this.getDroppedItem(mob);

                this.pushToPlayer(attacker, new Messages.Kill(mob));
                if(attacker && attacker.type === 'player' && this.entities[mob.id] === mob) { Progress.kill(attacker, mob.kind); }
                Champion.onKill(this, attacker as PlayerClass, mob);
                Village.onKill(this, attacker as PlayerClass, mob);
                (require('./leo.cts') as import('./leo.cts').Api).onKill(this, attacker as PlayerClass, mob);
                if(Voyage.onKill(this, attacker as PlayerClass, mob)) { Feast.start(this); }
                this.pushToAdjacentGroups(mob.group, mob.despawn());
                if(item) {
                    // je weiter im Norden, desto staerker die Magie eines Fundstuecks
                    item.magicTier = Loot.tier(mob.spawningX, Stretch.original(this.map.stretch, mob.spawningX, mob.spawningY), this.map.cave && this.map.cave.top);
                    // fuer "Beutedieb": wer an diesem Monster beteiligt war
                    item.involved = (mob.hatelist || []).map(function(entry) { return entry.id; }).concat(attacker ? attacker.id : []);
                    this.pushToAdjacentGroups(mob.group, mob.drop(item)!);
                    this.handleItemDespawn(item);
                }
                if(!mob.summoned) { Gold.drop(this, mob); }
            }

            if(entity.type === "player") {
                this.handlePlayerVanish(entity);
                this.pushToAdjacentGroups(entity.group, entity.despawn());
            }

            this.removeEntity(entity);
        }
    },

    despawn: function(entity) {
        this.pushToAdjacentGroups(entity.group, entity.despawn());

        if(entity.id in this.entities) {
            this.removeEntity(entity);
        }
    },

    registerStaticMob: function(mob) {
        var self = this;

        mob.onRespawn(function() {
            mob.isDead = false;
            self.addMob(mob);
            if(mob.area && mob.area instanceof ChestArea) {
                mob.area.addToArea(mob);
            }
        });
        mob.onMove(this.onMobMoveCallback.bind(this));
        // Der Koenig kommt wie die Riesen erst nach zehn Minuten wieder.
        if(mob.kind === Types.Entities.BOSS) { mob.respawnDelay = 10 * 60000; }
        mob.blocked = function() {
            if(mob.kind === Types.Entities.BOSS) { return Voyage.kingBlocked(self); }
            var Underground = require('./underground.cts') as import('./underground.cts').Api;
            return Underground.applies(self.map, mob.x, mob.y) && Underground.playerNear(self, mob.x, mob.y);
        };
        this.addMob(mob);
    },

    changeMobKind: function(mob, kind) {
        if(mob.kind === kind) { return; }
        if(this.mobs[mob.id] !== mob) {
            mob.kind = kind;
            mob.refreshStats();
            return;
        }
        this.clearMobAggroLink(mob);
        this.clearMobHateLinks(mob);
        mob.clearTarget();
        mob.hatelist = [];
        this.pushToAdjacentGroups(mob.group, new Messages.Destroy(mob));
        this.brains[mob.id]!.destroy();
        delete this.brains[mob.id];
        this.removeFromGroups(mob);
        mob.kind = kind;
        mob.refreshStats();
        mob.resetPosition();
        this.handleEntityGroupMembership(mob);
        this.attachBrain(mob);
    },

    hasPlayersNear: function(entity) {
        var self = this;

        return Boolean(entity.group) && this.map.getAdjacentGroupPositions(entity.group!).some(function(position) {
            return self.groups[position.x + '-' + position.y]!.players.length > 0;
        });
    },

    spawnStaticEntities: function() {
        var self = this,
            count = 0;

        Object.entries(this.map.staticEntities || {}).forEach(function([tid, kindName]) {
            var kind = Types.getKindFromString(kindName),
                pos = self.map.tileIndexToGridPosition(tid as unknown as number),
                metadata = self.map.editorMetadata ? self.map.editorMetadata[String(tid)] : null,
                editorData = null;

            if(metadata && self.map.editorProfiles) {
                if(metadata.type === 'npc' && self.map.editorProfiles.npcs) {
                    editorData = self.map.editorProfiles.npcs[metadata.profileId] || null;
                } else if(metadata.type === 'mob' && self.map.editorProfiles.mobs) {
                    editorData = self.map.editorProfiles.mobs[metadata.profileId] || null;
                }
            }

            // Die Wuestenfigur setzt Village.spawn: sie ist der gesuchte Mann mit dem Cowboyhut.
            if(Types.isNpc(kind) && (kind !== Types.Entities.DESERTNPC || editorData)) {
                self.addNpc(kind, pos.x + 1, pos.y, editorData);
            }
            if(Types.isMob(kind) && !self.map.isProtectedSpawnTile(pos.x + 1, pos.y)) {
                var mob = new Mob('7' + kind + count++, kind, pos.x + 1, pos.y, editorData);
                self.registerStaticMob(mob);
                self.tryAddingMobToChestArea(mob);
                self.staticMobs.push(mob);
            }
            if(Types.isItem(kind)) {
                self.addStaticItem(self.createItem(kind, pos.x + 1, pos.y));
            }
        });
    },

    findSafeSpawnPosition: function(origin, playerId, checkpoint) {
        if(!origin || !this.isValidPosition(origin.x, origin.y)) {
            return origin;
        }

        var self = this,
            radius = 10,
            minMobDistance = 6,
            queue = [{x: origin.x, y: origin.y, distance: 0}],
            visited: {[key: string]: boolean} = {},
            index = 0;

        function isOccupied(x: number, y: number) {
            return Object.values(self.entities).some(function(entity) {
                return entity && entity.id !== playerId && !entity.isDead &&
                    (entity.type === 'player' || entity.type === 'mob' || entity.type === 'npc') &&
                    entity.x === x && entity.y === y;
            });
        }

        function nearMob(x: number, y: number) {
            return Object.values(self.mobs).some(function(mob) {
                return mob && !mob.isDead &&
                    Math.max(Math.abs(mob.x - x), Math.abs(mob.y - y)) < minMobDistance;
            });
        }

        visited[origin.x + ',' + origin.y] = true;
        while(index < queue.length) {
            var next = queue[index++]!;
            if(!isOccupied(next.x, next.y) && !nearMob(next.x, next.y)) {
                return {x: next.x, y: next.y};
            }
            if(next.distance >= radius) { continue; }
            [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(function(offset) {
                var x = next.x + offset[0]!,
                    y = next.y + offset[1]!,
                    key = x + ',' + y;
                if(!visited[key] && self.isValidPosition(x, y) &&
                    (!checkpoint || checkpoint.containsPosition(x, y))) {
                    visited[key] = true;
                    queue.push({x: x, y: y, distance: next.distance + 1});
                }
            });
        }
        return origin;
    },

    isValidPosition: function(x, y) {
        if(this.map && typeof x === 'number' && typeof y === 'number' && !this.map.isOutOfBounds(x, y) && !this.map.isColliding(x, y)) {
            return true;
        }
        return false;
    },

    handlePlayerVanish: function(player) {
        var self = this,
            previousAttackers: MobClass[] = [];

        player.forEachAttacker(function(mob) {
            previousAttackers.push(mob);
        });

        previousAttackers.forEach(function(mob) {
            player.removeAttacker(mob);
            player.removeHater(mob);
            mob.clearTarget();
            self.pushToAdjacentGroups(mob.group, new Messages.Attack(mob.id, 0));
            mob.forgetPlayer(player.id, 1000);
            if(mob.hatelist.length) {
                self.chooseMobTarget(mob);
            }
        });

        if(this.handleEntityGroupMembership(player)) {
            this.pushToPreviousGroups(player, new Messages.Destroy(player));
        }
    },

    setPlayerCount: function(count) {
        this.playerCount = count;
    },

    incrementPlayerCount: function() {
        this.setPlayerCount(this.playerCount + 1);
    },

    decrementPlayerCount: function() {
        if(this.playerCount > 0) {
            this.setPlayerCount(this.playerCount - 1);
        }
    },

    getDroppedItem: function(mob) {
        var kind = Types.getKindAsString(mob.kind),
            customDrops = mob.editorData && Array.isArray(mob.editorData.drops) ? mob.editorData.drops : null,
            drops = Properties[kind]!.drops,
            v = Utils.random(100),
            p = 0,
            item: ItemClass | null = null,
            itemKind;

        var top = this.map.cave && this.map.cave.top,
            row = top && mob.spawningY >= top ? mob.spawningY : Stretch.original(this.map.stretch, mob.spawningX, mob.spawningY);
        var level = Loot.tier(mob.spawningX, row, top);

        if(mob.kind === Types.Entities.WITCH) {
            var victor = (mob.hatelist || []).map(function(this: WorldServerClass, entry) { return this.players[entry.id]; }, this).filter(Boolean)[0];
            return this.addItem(this.createItem(Witch.loot(victor), mob.x, mob.y));
        }

        // Spruchrollen erst nach Norden hin, mit Zauber selten und dafuer mehr Manatraenke.
        var self = this, hunter = (mob.hatelist || []).map(function(entry) { return self.players[entry.id]; }).filter(Boolean)[0],
            // die Riesenratte gibt keine Rolle her: die Feuerrolle vergibt nur der Zauberer
            magicDrop = mob.giant && mob.kind === Types.Entities.RAT ? null : (require('./spells.cts') as import('./spells.cts').Api).drop(level, hunter);
        if(magicDrop) {
            return this.addItem(this.createItem(magicDrop, mob.x, mob.y));
        }

        // Seltener Schmuck; Amulette noch seltener.
        if(Utils.random(1000) < 20) {
            var first = Utils.random(5) ? Types.Entities.RING_HEALTH : Types.Entities.AMULET_HEALTH;
            return this.addItem(this.createItem(first + Utils.random(4), mob.x, mob.y));
        }

        if(Utils.random(1000) < (require('./invisibility.cts') as import('./invisibility.cts').Api).dropPerMille(mob)) {
            return this.addItem(this.createItem(Types.Entities.INVISPOTION, mob.x, mob.y));
        }

        // Zusatzchance auf Ausruestung der jeweiligen Gegend.
        if(Loot.TIERS[level]!.extra.length && Utils.random(100) < 6) {
            var extra = Loot.TIERS[level]!.extra;
            return this.addItem(this.createItem(extra[Utils.random(extra.length)]!, mob.x, mob.y));
        }

        if(customDrops && customDrops.length) {
            customDrops.forEach(function(this: WorldServerClass, drop) {
                if(item) { return; }
                p += Number(drop.chance) || 0;
                itemKind = Types.getKindFromString(drop.kind);
                if(itemKind && v <= p && Loot.allowed(itemKind, level)) {
                    item = this.addItem(this.createItem(itemKind, mob.x, mob.y));
                }
            }, this);
            return item;
        }

        for(var itemName in drops) {
            var percentage = drops[itemName];
            p += percentage!;
            if(v <= p) {
                // zu gut fuer diese Gegend: stattdessen ein Heiltrank
                var kindId = Types.getKindFromString(itemName);
                item = this.addItem(this.createItem(Loot.allowed(kindId, level) ? kindId : Types.Entities.FLASK, mob.x, mob.y));
                break;
            }
        }
        // Blauer Trank: zusaetzliche Chance, wenn sonst nichts faellt.
        if(!item && Utils.random(100) < 25) {
            item = this.addItem(this.createItem(Types.Entities.MANAPOTION, mob.x, mob.y));
        }
        return item;
    },

    onMobMoveCallback: function(mob) {
        // "Hasenfuss": ein Angreifer muss dem Spieler nachlaufen (Regel wie bisher im Client)
        var chased = mob.type === 'mob' && !mob.poultry && mob.target && this.players && this.players[mob.target];
        if(chased && chased.attackers && chased.attackers[mob.id] === mob) { Progress.unlock(chased, 8); }

        if(this.handleEntityGroupMembership(mob)) {
            this.pushToPreviousGroups(mob, new Messages.Destroy(mob));
        }
        this.pushToAdjacentGroups(mob.group, new Messages.Move(mob));
    },

    findPositionNextTo: function(entity, target) {
        var offsets = [[0,-1],[1,0],[0,1],[-1,0]];
        for(var i = 0; i < offsets.length; i += 1) {
            var pos = {x:target.x + offsets[i]![0]!, y:target.y + offsets[i]![1]!};
            if(this.isValidPosition(pos.x, pos.y)) { return pos; }
        }
        return null;
    },

    initZoneGroups: function() {
        var self = this;

        this.map.forEachGroup(function(id) {
            self.groups[id] = { entities: {},
                                players: [],
                                incoming: []};
        });
        this.zoneGroupsReady = true;
    },

    removeFromGroups: function(entity) {
        var self = this,
            oldGroups: string[] = [];

        if(entity && entity.group) {
            var group = this.groups[entity.group];
            if(entity instanceof Player) {
                group!.players = group!.players.filter(function(id) { return id !== entity.id; });
            }

            this.map.forEachAdjacentGroup(entity.group, function(id) {
                if(entity.id in self.groups[id]!.entities) {
                    delete self.groups[id]!.entities[entity.id];
                    oldGroups.push(id);
                }
            });
            entity.group = null;
        }
        return oldGroups;
    },

    addAsIncomingToGroup: function(entity, groupId) {
        var self = this,
            isChest = entity && entity instanceof Chest,
            isItem = entity && entity instanceof Item,
            isDroppedItem =  entity && isItem && !entity.isStatic && !entity.isFromChest;

        if(entity && groupId) {
            this.map.forEachAdjacentGroup(groupId, function(id) {
                var group = self.groups[id];

                if(group) {
                    if(!(entity.id in group.entities)
                    && (!isItem || isChest || (isItem && !isDroppedItem))) {
                        group.incoming.push(entity);
                        self.groupsWithIncoming[id] = true;
                    }
                }
            });
        }
    },

    addToGroup: function(entity, groupId) {
        var self = this,
            newGroups: string[] = [];

        if(entity && groupId && (groupId in this.groups)) {
            this.map.forEachAdjacentGroup(groupId, function(id) {
                self.groups[id]!.entities[entity.id] = entity;
                newGroups.push(id);
            });
            entity.group = groupId;

            if(entity instanceof Player) {
                this.groups[groupId]!.players.push(entity.id);
            }
        }
        return newGroups;
    },

    logGroupPlayers: function(groupId) {
        log.debug("Players inside group "+groupId+":");
        this.groups[groupId]!.players.forEach(function(id) {
            log.debug("- player "+id);
        });
    },

    handleEntityGroupMembership: function(entity) {
        var hasChangedGroups = false;
        if(entity) {
            var groupId = this.map.getGroupIdFromPosition(entity.x, entity.y);
            if(!entity.group || (entity.group && entity.group !== groupId)) {
                hasChangedGroups = true;
                this.addAsIncomingToGroup(entity, groupId);
                var oldGroups = this.removeFromGroups(entity);
                var newGroups = this.addToGroup(entity, groupId);

                if(oldGroups && oldGroups.length > 0) {
                    entity.recentlyLeftGroups = oldGroups.filter(function(id) { return !newGroups.includes(id); });
                    log.debug("group diff: " + entity.recentlyLeftGroups);
                }
            }
        }
        return hasChangedGroups;
    },

    processGroups: function() {
        var self = this;

        if(!this.zoneGroupsReady) { return; }
        Object.keys(this.groupsWithIncoming).forEach(function(id) {
            var group = self.groups[id],
                incoming = Array.from(new Set(group!.incoming));

            group!.incoming = [];
            incoming.forEach(function(entity) {
                if(group!.entities[entity.id] === entity) {
                    self.pushToGroup(id, new Messages.Spawn(entity), entity.id);
                    if(entity === self.champion) {
                        self.pushToGroup(id, new Messages.Effect(entity, Types.Effects.CHAMPION, 100), entity.id);
                    }
                    if((entity as {companion?: boolean}).companion) {
                        self.pushToGroup(id, new Messages.Effect(entity, Types.Effects.CHAMPION, (require('./leo.cts') as import('./leo.cts').Api).share(entity as unknown as import('./leo.cts').Knight)), entity.id);
                    }
                    if(entity.giant && entity.maxHitPoints > 0) {
                        self.pushToGroup(id, new Messages.Effect(entity, Types.Effects.HEALTH, King.share(entity)), entity.id);
                    }
                    if(entity.giant) {
                        self.pushToGroup(id, new Messages.Effect(entity, Types.Effects.GIANT, entity.size!), entity.id);
                    }
                    if(entity.summoned) {
                        self.pushToGroup(id, new Messages.Effect(entity, Types.Effects.SUMMON, Math.max(1, entity.summoned.risesAt - Date.now())), entity.id);
                    }
                    if(entity.burningUntil! > Date.now()) {
                        self.pushToGroup(id, new Messages.Effect(entity, Types.Effects.FIRE, entity.burningUntil! - Date.now()), entity.id);
                    }
                }
            });
        });
        this.groupsWithIncoming = {};
    },

    moveEntity: function(entity, x, y) {
        if(entity && entity.type === 'mob' && this.map && this.map.isProtectedSpawnTile &&
            this.map.isProtectedSpawnTile(x, y)) { return; }
        if(entity) {
            entity.setPosition(x, y);
            this.handleEntityGroupMembership(entity);
        }
    },

    handleItemDespawn: function(item) {
        var self = this;

        if(item) {
            item.handleDespawn({
                beforeBlinkDelay: 24000,
                blinkCallback: function() {
                    self.pushToAdjacentGroups(item.group, new Messages.Blink(item));
                },
                blinkingDuration: 4000,
                despawnCallback: function() {
                    self.pushToAdjacentGroups(item.group, new Messages.Destroy(item));
                    self.removeEntity(item);
                }
            });
        }
    },

    handleEmptyMobArea: function(area) {
    },

    handleEmptyChestArea: function(area) {
        if(area) {
            var chest = this.addItem(this.createChest(area.chestX, area.chestY, area.items));
            this.handleItemDespawn(chest);
        }
    },

    handleOpenedChest: function(chest, player) {
        this.pushToAdjacentGroups(chest.group, chest.despawn());
        this.removeEntity(chest);

        if(chest.treasure) {
            Giant.openTreasure(this, chest);
            return;
        }

        var kind = chest.getRandomItem();
        if(kind) {
            var item = this.addItemFromChest(kind, chest.x, chest.y);
            this.handleItemDespawn(item);
        }
    },

    tryAddingMobToChestArea: function(mob) {
        this.chestAreas.forEach(function(area) {
            if(area.contains(mob)) {
                area.addToArea(mob);
            }
        });
    },

    updatePopulation: function(totalPlayers) {
        this.pushBroadcast(new Messages.Population(this.playerCount, totalPlayers ? totalPlayers : this.playerCount));
    }
});

export type Api = typeof World;
