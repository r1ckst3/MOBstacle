import {tr} from './i18n/i18n.js';
import Class from './lib/class.js';
import Player from './player.js';
import EntityFactory from './entityfactory.js';
import Reconnect from './reconnect.js';
import Queue from './queue.js';
import type {Entity} from './entity.js';
import type {Npc} from './npc.js';
import type {Player as PlayerType} from './player.js';
import type {Item} from './item.js';
import type {ServerMessages, ServerMessage, ClientMessages, ClientMessage, ServerHandlers, SpawnEditorData, PlayerSpawn, MobSpawn, NpcSpawn} from '../../shared/js/protocol.js';

// Das Protokoll steht in shared/js/protocol.d.ts. receiveMessage behauptet diese Form; geprueft wird sie zur Laufzeit nicht.
type SpawnAs<T extends unknown[]> = [action: number, ...T];
type Cb<T extends unknown[] = []> = ((...args: T) => void) | null | undefined;
type Id = number;
export interface QuestSpot {x: number; y: number; icon: number}

export interface GameClient {
    connection: WebSocket;
    host: string;
    port: number | string;
    useBison: boolean;
    isListening: boolean;
    isTimeout?: boolean;
    refusal?: string;
    helloName?: string;
    received: number;
    probing?: boolean;
    handlers: ServerHandlers;
    init(host: string, port: number | string): void;
    pendingNpcInteractions: Record<string, Npc>;

    enable(): void;
    disable(): void;
    connect(dispatcherMode?: boolean): void;
    probe(playerId: Id, waitMs?: number): void;
    sendMessage(json: ClientMessage): void;
    receiveMessage(message: string): void;
    receiveAction(data: ServerMessage): void;
    receiveActionBatch(actions: ServerMessage[]): void;

    receiveWelcome(data: ServerMessage<'WELCOME'>): void;
    receiveMove(data: ServerMessage<'MOVE'>): void;
    receiveLootMove(data: ServerMessage<'LOOTMOVE'>): void;
    receiveAttack(data: ServerMessage<'ATTACK'>): void;
    receiveSpawn(data: ServerMessage<'SPAWN'>): void;
    receiveDespawn(data: ServerMessage<'DESPAWN'>): void;
    receiveHealth(data: ServerMessage<'HEALTH'>): void;
    receiveChat(data: ServerMessage<'CHAT'>): void;
    receiveAnnouncement(data: ServerMessage<'ANNOUNCEMENT'>): void;
    receiveStoryDialogue(data: ServerMessage<'STORY_DIALOGUE'>): void;
    receiveStoryState?(data: ServerMessage<'STORY_STATE'>): void;
    receiveEquipItem(data: ServerMessage<'EQUIP'>): void;
    receiveDrop(data: ServerMessage<'DROP'>): void;
    receiveTeleport(data: ServerMessage<'TELEPORT'>): void;
    receiveDamage(data: ServerMessage<'DAMAGE'>): void;
    receivePopulation(data: ServerMessage<'POPULATION'>): void;
    receiveKill(data: ServerMessage<'KILL'>): void;
    receiveList(data: ServerMessage<'LIST'>): void;
    receiveDestroy(data: ServerMessage<'DESTROY'>): void;
    receiveHitPoints(data: ServerMessage<'HP'>): void;
    receiveBlink(data: ServerMessage<'BLINK'>): void;
    receiveEffect(data: ServerMessage<'EFFECT'>): void;
    receiveCrown(data: ServerMessage<'CROWN'>): void;
    receivePlayers(data: ServerMessage<'PLAYERS'>): void;
    receiveFeast(data: ServerMessage<'FEAST'>): void;
    receiveQuestSpots(data: ServerMessage<'QUESTSPOTS'>): void;
    receiveQuestBoard?(data: ServerMessage<'QUESTBOARD'>): void;
    receiveChess?(data: ServerMessage<'CHESS'>): void;
    receiveMemory?(data: ServerMessage<'MEMORY'>): void;
    receiveBlackjack?(data: ServerMessage<'BLACKJACK'>): void;
    receiveBar?(data: ServerMessage<'BAR'>): void;
    receivePoker?(data: ServerMessage<'POKER'>): void;
    receiveArena?(data: ServerMessage<'ARENA'>): void;
    receiveSail(data: ServerMessage<'SAIL'>): void;
    receiveCauldron(): void;
    receiveFrog(data: ServerMessage<'FROG'>): void;
    receiveWitchPotion(data: ServerMessage<'WITCHPOTION'>): void;
    receiveSpell(data: ServerMessage<'SPELL'>): void;
    receiveProgress(data: ServerMessage<'PROGRESS'>): void;
    receiveFeat(data: ServerMessage<'FEAT'>): void;
    receiveJewels(data: ServerMessage<'JEWELS'>): void;
    receiveBlast(data: ServerMessage<'BLAST'>): void;
    receiveMark(data: ServerMessage<'MARK'>): void;
    receiveHexBall(data: ServerMessage<'HEXBALL'>): void;
    receivePotions(data: ServerMessage<'POTIONS'>): void;
    receiveGold(data: ServerMessage<'GOLD'>): void;
    receiveMana(data: ServerMessage<'MANA'>): void;
    receiveFireball(data: ServerMessage<'FIREBALL'>): void;

    dispatched_callback: Cb<[host: string, port: number]>;
    connected_callback: Cb;
    disconnected_callback: Cb<[message: string, reconnect: boolean]>;
    welcome_callback: Cb<ServerMessages['WELCOME']>;
    spawn_character_callback: Cb<[character: Entity, x: number, y: number, orientation?: number, target?: Id]>;
    spawn_item_callback: Cb<[item: Entity, x: number, y: number]>;
    spawn_chest_callback: Cb<[chest: Entity, x: number, y: number]>;
    spawn_callback?: Cb;
    movement_callback?: Cb;
    despawn_callback: Cb<ServerMessages['DESPAWN']>;
    move_callback: Cb<ServerMessages['MOVE']>;
    lootmove_callback: Cb<ServerMessages['LOOTMOVE']>;
    attack_callback: Cb<[attacker: Id, target: Id]>;
    disengage_callback: Cb<[attacker: Id]>;
    health_callback: Cb<[points: number, isRegen: boolean]>;
    equip_callback: Cb<ServerMessages['EQUIP']>;
    teleport_callback: Cb<ServerMessages['TELEPORT']>;
    chat_callback: Cb<ServerMessages['CHAT']>;
    announcement_callback: Cb<ServerMessages['ANNOUNCEMENT']>;
    drop_callback: Cb<[item: Entity, mobId: Id]>;
    dmg_callback: Cb<ServerMessages['DAMAGE']>;
    kill_callback: Cb<ServerMessages['KILL']>;
    population_callback: Cb<ServerMessages['POPULATION']>;
    list_callback: Cb<[ids: ServerMessages['LIST']]>;
    destroy_callback: Cb<ServerMessages['DESTROY']>;
    hp_callback: Cb<ServerMessages['HP']>;
    effect_callback: Cb<ServerMessages['EFFECT']>;
    crown_callback: Cb<[id: Id, newWorld: boolean, lost: boolean]>;
    feast_callback: Cb<ServerMessages['FEAST']>;
    questspots_callback: Cb<[spots: QuestSpot[]]>;
    sail_callback: Cb<ServerMessages['SAIL']>;
    cauldron_callback: Cb<[]>;
    frog_callback: Cb<[id: Id, frog: boolean, stepMs: number]>;
    potionthrow_callback: Cb<[values: ServerMessages['WITCHPOTION']]>;
    spell_callback: Cb<ServerMessages['SPELL']>;
    progress_callback: Cb<ServerMessages['PROGRESS']>;
    feat_callback: Cb<ServerMessages['FEAT']>;
    jewels_callback: Cb<ServerMessages['JEWELS']>;
    blast_callback: Cb<ServerMessages['BLAST']>;
    mark_callback: Cb<ServerMessages['MARK']>;
    hexball_callback: Cb<ServerMessages['HEXBALL']>;
    potions_callback: Cb<ServerMessages['POTIONS']>;
    gold_callback: Cb<ServerMessages['GOLD']>;
    mana_callback: Cb<ServerMessages['MANA']>;
    fireball_callback: Cb<ServerMessages['FIREBALL']>;
    blink_callback: Cb<ServerMessages['BLINK']>;

    onDispatched(callback: GameClient['dispatched_callback']): void;
    onConnected(callback: GameClient['connected_callback']): void;
    onDisconnected(callback: GameClient['disconnected_callback']): void;
    onWelcome(callback: GameClient['welcome_callback']): void;
    onSpawnCharacter(callback: GameClient['spawn_character_callback']): void;
    onSpawnItem(callback: GameClient['spawn_item_callback']): void;
    onSpawnChest(callback: GameClient['spawn_chest_callback']): void;
    onDespawnEntity(callback: GameClient['despawn_callback']): void;
    onEntityMove(callback: GameClient['move_callback']): void;
    onEntityAttack(callback: GameClient['attack_callback']): void;
    onPlayerChangeHealth(callback: GameClient['health_callback']): void;
    onPlayerEquipItem(callback: GameClient['equip_callback']): void;
    onPlayerMoveToItem(callback: GameClient['lootmove_callback']): void;
    onPlayerTeleport(callback: GameClient['teleport_callback']): void;
    onChatMessage(callback: GameClient['chat_callback']): void;
    onAnnouncement(callback: GameClient['announcement_callback']): void;
    onDropItem(callback: GameClient['drop_callback']): void;
    onPlayerDamageMob(callback: GameClient['dmg_callback']): void;
    onPlayerKillMob(callback: GameClient['kill_callback']): void;
    onPopulationChange(callback: GameClient['population_callback']): void;
    onEntityList(callback: GameClient['list_callback']): void;
    onEntityDestroy(callback: GameClient['destroy_callback']): void;
    onPlayerChangeMaxHitPoints(callback: GameClient['hp_callback']): void;
    onEntityDisengage(callback: GameClient['disengage_callback']): void;
    onEntityEffect(callback: GameClient['effect_callback']): void;
    onItemBlink(callback: GameClient['blink_callback']): void;
    onCrown(callback: GameClient['crown_callback']): void;
    onFeast(callback: GameClient['feast_callback']): void;
    onQuestSpots(callback: GameClient['questspots_callback']): void;
    onSail(callback: GameClient['sail_callback']): void;
    onFrog(callback: GameClient['frog_callback']): void;
    onWitchPotion(callback: GameClient['potionthrow_callback']): void;
    onSpell(callback: GameClient['spell_callback']): void;
    onProgress(callback: GameClient['progress_callback']): void;
    onFeat(callback: GameClient['feat_callback']): void;
    onJewels(callback: GameClient['jewels_callback']): void;
    onBlast(callback: GameClient['blast_callback']): void;
    onMark(callback: GameClient['mark_callback']): void;
    onHexBall(callback: GameClient['hexball_callback']): void;
    onPlayerPotions(callback: GameClient['potions_callback']): void;
    onPlayerGold(callback: GameClient['gold_callback']): void;
    onPlayerMana(callback: GameClient['mana_callback']): void;
    onFireball(callback: GameClient['fireball_callback']): void;

    sendHello(player: PlayerType): void;
    sendMove(x: number, y: number): void;
    sendLootMove(item: {id: Id}, x: number, y: number): void;
    sendAggro(mob: {id: Id}): void;
    sendAttack(mob: {id: Id}): void;
    sendHit(mob: {id: Id}): void;
    sendHurt(mob: {id: Id}): void;
    sendChat(text: string): void;
    sendLoot(item: {id: Id}): void;
    sendTeleport(x: number, y: number): void;
    sendWho(ids: Id[]): void;
    sendZone(): void;
    sendOpen(chest: {id: Id}): void;
    sendCheck(id: Id): void;
    sendSail(): void;
    sendPlayers(): void;
    sendCauldron(): void;
    onCauldron(callback: GameClient['cauldron_callback']): void;
    sendProgressImport(values: ClientMessages['PROGRESS']): void;
    sendCast(dx: number, dy: number): void;
    sendNpcInteract(npc: Npc | null | undefined, bubbleMs?: number): void;
}

    // Antworten des Servers, wenn der Name einem anderen Geraet gehoert.
    var PIN_PROMPTS: Record<string, string> = {
        pin_required: 'Dieser Name ist mit einer PIN geschützt.\nWenn es deiner ist, gib sie einmal ein:',
        pin_wrong: 'Falsche PIN. Bitte noch einmal:'
    }, REFUSALS: Record<string, string> & {pin_cancelled: string} = {
        name_taken: 'Name vergeben. Ist es deiner? Dann setze auf dem alten Gerät im Chat /pin und eine PIN.',
        pin_locked: 'Zu viele falsche PINs. Bitte in 15 Minuten noch einmal versuchen.',
        pin_locked_day: 'Heute gab es zu viele falsche PINs für diesen Namen. Bitte morgen noch einmal versuchen.',
        name_limit: 'Heute wurden von hier schon sehr viele neue Namen angelegt. Nimm einen vorhandenen oder versuch es morgen.',
        pin_cancelled: 'Name vergeben. Bitte einen anderen wählen.',
        replaced: 'Dein Held wurde in einem anderen Fenster oder auf einem anderen Gerät gestartet.'
    };

    var GameClient = Class.extend<GameClient, [host: string, port: number | string]>({
        init: function(host, port) {
            this.connection = null!;    // bis connect()
            this.host = host;
            this.port = port;

            this.connected_callback = null;
            this.spawn_callback = null;
            this.movement_callback = null;
            this.pendingNpcInteractions = {};

            this.handlers = [] as object;
            this.handlers[Types.Messages.WELCOME] = this.receiveWelcome;
            this.handlers[Types.Messages.MOVE] = this.receiveMove;
            this.handlers[Types.Messages.LOOTMOVE] = this.receiveLootMove;
            this.handlers[Types.Messages.ATTACK] = this.receiveAttack;
            this.handlers[Types.Messages.SPAWN] = this.receiveSpawn;
            this.handlers[Types.Messages.DESPAWN] = this.receiveDespawn;
            this.handlers[Types.Messages.HEALTH] = this.receiveHealth;
            this.handlers[Types.Messages.CHAT] = this.receiveChat;
            this.handlers[Types.Messages.ANNOUNCEMENT] = this.receiveAnnouncement;
            this.handlers[Types.Messages.STORY_DIALOGUE] = this.receiveStoryDialogue;
            this.handlers[Types.Messages.EQUIP] = this.receiveEquipItem;
            this.handlers[Types.Messages.DROP] = this.receiveDrop;
            this.handlers[Types.Messages.TELEPORT] = this.receiveTeleport;
            this.handlers[Types.Messages.DAMAGE] = this.receiveDamage;
            this.handlers[Types.Messages.POPULATION] = this.receivePopulation;
            this.handlers[Types.Messages.LIST] = this.receiveList;
            this.handlers[Types.Messages.DESTROY] = this.receiveDestroy;
            this.handlers[Types.Messages.KILL] = this.receiveKill;
            this.handlers[Types.Messages.HP] = this.receiveHitPoints;
            this.handlers[Types.Messages.BLINK] = this.receiveBlink;
            this.handlers[Types.Messages.EFFECT] = this.receiveEffect;
            this.handlers[Types.Messages.MANA] = this.receiveMana;
            this.handlers[Types.Messages.POTIONS] = this.receivePotions;
            this.handlers[Types.Messages.GOLD] = this.receiveGold;
            this.handlers[Types.Messages.MARK] = this.receiveMark;
            this.handlers[Types.Messages.HEXBALL] = this.receiveHexBall;
            this.handlers[Types.Messages.JEWELS] = this.receiveJewels;
            this.handlers[Types.Messages.FEAT] = this.receiveFeat;
            this.handlers[Types.Messages.PROGRESS] = this.receiveProgress;
            this.handlers[Types.Messages.SPELL] = this.receiveSpell;
            this.handlers[Types.Messages.FROG] = this.receiveFrog;
            this.handlers[Types.Messages.CROWN] = this.receiveCrown;
            this.handlers[Types.Messages.SAIL] = this.receiveSail;
            this.handlers[Types.Messages.PLAYERS] = this.receivePlayers;
            this.handlers[Types.Messages.CAULDRON] = this.receiveCauldron;
            this.handlers[Types.Messages.FEAST] = this.receiveFeast;
            this.handlers[Types.Messages.QUESTSPOTS] = this.receiveQuestSpots;
            // Aufgabenjournal, siehe questboard.js
            this.handlers[Types.Messages.QUESTBOARD] = this.receiveQuestBoard;
            // Schach, siehe chessui.js
            this.handlers[Types.Messages.CHESS] = this.receiveChess;
            // Memory, siehe memoryui.js
            this.handlers[Types.Messages.MEMORY] = this.receiveMemory;
            // Black Jack, siehe bjui.js
            this.handlers[Types.Messages.BLACKJACK] = this.receiveBlackjack;
            this.handlers[Types.Messages.BAR] = this.receiveBar;
            // Poker, siehe pokerui.js
            this.handlers[Types.Messages.POKER] = this.receivePoker;
            // Kellerarena, siehe arenaui.js
            this.handlers[Types.Messages.ARENA] = this.receiveArena;
            this.handlers[Types.Messages.BLAST] = this.receiveBlast;
            this.handlers[Types.Messages.WITCHPOTION] = this.receiveWitchPotion;
            this.handlers[Types.Messages.FIREBALL] = this.receiveFireball;

            this.useBison = false;
            this.enable();
        },

        enable: function() {
            this.isListening = true;
        },

        disable: function() {
            this.isListening = false;
        },

        connect: function(dispatcherMode) {
            var scheme = window.location.protocol === "https:" ? "wss://" : "ws://",
                url = scheme + this.host + ":" + this.port + "/",
                self = this;

            this.connection = new WebSocket(url);

            this.received = 0;

            if(dispatcherMode) {
                this.connection.onmessage = function(e) {
                    var reply = JSON.parse(e.data);

                    if(reply.status === 'OK') {
                        self.dispatched_callback!(reply.host, reply.port);
                    } else if(reply.status === 'FULL') {
                        alert("Mobstacle ist gerade voll. Bitte versuch es später noch einmal.");
                    } else {
                        alert("Unbekannter Fehler beim Verbinden mit Mobstacle.");
                    }
                };
            } else {
                this.connection.onmessage = function(e) {
                    self.received += 1;
                    if(typeof e.data === 'string' && e.data.indexOf('queue:') === 0) {
                        Queue.update(e.data);
                        return;
                    }
                    if(e.data === "go") {
                        Queue.hide();
                        if(self.connected_callback) {
                            self.connected_callback();
                        }
                        return;
                    }
                    if(Object.prototype.hasOwnProperty.call(PIN_PROMPTS, e.data)) {
                        var pin = (window.prompt(tr(PIN_PROMPTS[e.data]!)) || '').trim();
                        if(pin.length >= 4 && pin.length <= 12) {
                            // ueberlebt nur das Neuladen; sendHello loescht sie beim Absenden
                            window.sessionStorage.setItem('bq_pin', JSON.stringify({name: self.helloName, pin: pin}));
                            Reconnect.reload(self.helloName!);
                        } else {
                            self.refusal = REFUSALS.pin_cancelled;
                        }
                        return;
                    }
                    if(Object.prototype.hasOwnProperty.call(REFUSALS, e.data)) {
                        self.refusal = REFUSALS[e.data as string]!;
                        return;
                    }
                    if(e.data === 'timeout') {
                        self.isTimeout = true;
                        return;
                    }

                    self.receiveMessage(e.data);
                };

                this.connection.onerror = function(e) {
                    console.error(e, new Error().stack);   // e ist das Ereignisobjekt
                };

                this.connection.onclose = function(event) {
                    Queue.hide();
                    document.getElementById('container')!.classList.add('error');

                    if(!self.disconnected_callback && self.refusal) {
                        // abgelehnt, bevor das Spiel begonnen hat: erklaeren und zurueck zur Namenswahl
                        window.alert(tr(self.refusal));
                        window.location.reload();
                        return;
                    }
                    if(self.disconnected_callback) {
                        if(self.refusal) {
                            self.disconnected_callback(self.refusal, false);
                        } else if(self.isTimeout) {
                            self.disconnected_callback("Du warst zu lange inaktiv.", false);
                        } else {
                            self.disconnected_callback("Verbindung unterbrochen.", event.code !== 1008);
                        }
                    }
                };
            }
        },

        // Nach dem Entsperren kann die Verbindung tot sein, ohne dass der Browser es merkt.
        // Der Server antwortet auf WHO mit der eigenen Kennung; kommt zweimal nichts, gilt sie als weg.
        probe: function(playerId, waitMs) {
            var self = this,
                connection = this.connection,
                wait = waitMs || 4000,
                seen = this.received,
                tries = 0;

            if(this.probing || !connection || connection.readyState !== 1) { return; }
            this.probing = true;

            function step() {
                if(self.connection !== connection || connection.readyState !== 1 ||
                   self.received !== seen || document.hidden) {
                    self.probing = false;
                    return;
                }
                if(tries < 2) {
                    tries += 1;
                    self.sendWho([playerId]);
                    setTimeout(step, wait);
                    return;
                }
                var closed = connection.onclose;
                self.probing = false;
                connection.onopen = connection.onmessage = connection.onerror = connection.onclose = null;
                connection.close();
                if(closed) { (closed as (event: {code: number}) => void)({code: 1006}); }
            }

            step();
        },

        sendMessage: function(json) {
            var data;
            if(this.connection.readyState === 1) {
                data = JSON.stringify(json);
                this.connection.send(data);
            }
        },

        receiveMessage: function(message) {
            var data: ServerMessage | ServerMessage[], action;

            if(this.isListening) {
                data = JSON.parse(message);

                if(data instanceof Array) {
                    if(data[0] instanceof Array) {
                        this.receiveActionBatch(data as ServerMessage[]);
                    } else {
                        this.receiveAction(data as ServerMessage);
                    }
                }
            }
        },

        receiveAction: function(data) {
            var action = data[0];
            var handler = (this.handlers as Record<number, ((this: GameClient, data: ServerMessage) => void) | undefined>)[action];
            if(handler && typeof handler === 'function') {
                handler.call(this, data);
            }
            else {
                console.error("Unknown action : " + action);
            }
        },

        receiveActionBatch: function(actions) {
            var self = this;

            actions?.forEach(function(action) {
                try {
                    self.receiveAction(action);
                } catch(caught) {
                    const error = caught as {stack?: string} | null;
                    console.error("Action " + action[0] + " failed: " + (error && error.stack ? error.stack : error));
                }
            });
        },

        receiveWelcome: function(data) {
            var id = data[1],
                name = data[2],
                x = data[3],
                y = data[4],
                hp = data[5];

            if(this.welcome_callback) {
                this.welcome_callback(id, name, x, y, hp);
            }
        },

        receiveMove: function(data) {
            var id = data[1],
                x = data[2],
                y = data[3];

            if(this.move_callback) {
                this.move_callback(id, x, y);
            }
        },

        receiveLootMove: function(data) {
            var id = data[1],
                item = data[2];

            if(this.lootmove_callback) {
                this.lootmove_callback(id, item);
            }
        },

        receiveAttack: function(data) {
            var attacker = data[1],
                target = data[2];

            if(!target) {
                if(this.disengage_callback) {
                    this.disengage_callback(attacker);
                }
            } else if(this.attack_callback) {
                this.attack_callback(attacker, target);
            }
        },

        receiveSpawn: function(data) {
            var id = data[1],
                kind = data[2],
                x = data[3],
                y = data[4];

            if(Types.isItem(kind)) {
                var item = EntityFactory.createEntity(kind, id)!;
                if(this.spawn_item_callback) { this.spawn_item_callback(item, x, y); }
            } else if(Types.isChest(kind)) {
                var chest = EntityFactory.createEntity(kind, id)!;
                if(this.spawn_chest_callback) { this.spawn_chest_callback(chest, x, y); }
            } else {
                var name: string | undefined, orientation: number | undefined, target: number | undefined,
                    weapon: number | undefined, armor: number | undefined, editorData: SpawnEditorData | null = null;

                if(Types.isPlayer(kind)) {
                    name = (data as SpawnAs<PlayerSpawn>)[5]; orientation = (data as SpawnAs<PlayerSpawn>)[6];
                    armor = (data as SpawnAs<PlayerSpawn>)[7]; weapon = (data as SpawnAs<PlayerSpawn>)[8];
                    if(data.length > 9) { target = (data as SpawnAs<PlayerSpawn>)[9]; }
                } else if(Types.isMob(kind)) {
                    orientation = (data as SpawnAs<MobSpawn>)[5];
                    if(typeof data[6] === 'number') { target = data[6]; }
                    editorData = (data as SpawnAs<MobSpawn>)[7] || (data[6] && typeof data[6] === 'object' ? data[6] : null);
                } else if(Types.isNpc(kind)) {
                    editorData = data[5] && typeof data[5] === 'object' ? data[5] : null;
                }

                var character = EntityFactory.createEntity(kind, id, name!) as Npc;    // setEditorData: nur NPCs
                if((character as unknown) instanceof Player) {
                    const player = character as unknown as PlayerType;
                    player.weaponName = Types.getKindAsString(weapon!) || null;
                    player.spriteName = Types.getKindAsString(armor!);
                }
                if(editorData) {
                    character.editorData = editorData;
                    character.name = editorData.name || character.name;
                    if(character.setEditorData) { character.setEditorData(editorData); }
                }
                if(this.spawn_character_callback) {
                    this.spawn_character_callback(character, x, y, orientation, target);
                }
            }
        },

        receiveDespawn: function(data) {
            var id = data[1];

            if(this.despawn_callback) {
                this.despawn_callback(id);
            }
        },

        receiveHealth: function(data) {
            var points = data[1],
                isRegen = false;

            if(data[2]) {
                isRegen = true;
            }

            if(this.health_callback) {
                this.health_callback(points, isRegen);
            }
        },

        receiveChat: function(data) {
            var id = data[1],
                text = data[2];

            if(this.chat_callback) {
                // data[3]: von einem Spieler getippt, wird nie uebersetzt
                this.chat_callback(id, text, data[3]);
            }
        },

        receiveAnnouncement: function(data) {
            var text = data[1];
            // data[2]: freier Text der Verwaltung, wird nie uebersetzt
            document.querySelector('#admin-announcement .announcement-message')?.toggleAttribute('data-notranslate', Boolean(data[2]));
            if(this.announcement_callback) {
                this.announcement_callback(text);
            }
        },

        receiveStoryDialogue: function(data) {
            var npcId = data[1],
                lines = Array.isArray(data[2]) ? data[2] : [],
                npc = this.pendingNpcInteractions[npcId],
                message;

            if(npc && lines.length && typeof npc.setStoryDialogue === 'function') {
                npc.setStoryDialogue(lines);
                message = npc.talk();
                if(message && this.chat_callback) {
                    this.chat_callback(npcId, message);
                }
            }
            delete this.pendingNpcInteractions[npcId];
        },

        receiveEquipItem: function(data) {
            var id = data[1],
                itemKind = data[2];

            if(this.equip_callback) {
                this.equip_callback(id, itemKind);
            }
        },

        receiveDrop: function(data) {
            var mobId = data[1],
                id = data[2],
                kind = data[3];

            var item = EntityFactory.createEntity(kind, id)! as Item & {playersInvolved: number[]; dropX: number; dropY: number};
            item.wasDropped = true;
            item.playersInvolved = data[4];
            item.dropX = data[5];
            item.dropY = data[6];

            if(this.drop_callback) {
                this.drop_callback(item, mobId);
            }
        },

        receiveTeleport: function(data) {
            var id = data[1],
                x = data[2],
                y = data[3];

            if(this.teleport_callback) {
                this.teleport_callback(id, x, y);
            }
        },

        receiveDamage: function(data) {
            var id = data[1],
                dmg = data[2];

            if(this.dmg_callback) {
                this.dmg_callback(id, dmg);
            }
        },

        receivePopulation: function(data) {
            var worldPlayers = data[1],
                totalPlayers = data[2];

            if(this.population_callback) {
                this.population_callback(worldPlayers, totalPlayers);
            }
        },

        receiveKill: function(data) {
            var mobKind = data[1];

            if(this.kill_callback) {
                this.kill_callback(mobKind);
            }
        },

        receiveList: function(data) {
            data.shift();   // ohne die Aktionsnummer bleiben die Kennungen

            if(this.list_callback) {
                this.list_callback(data);
            }
        },

        receiveDestroy: function(data) {
            var id = data[1];

            if(this.destroy_callback) {
                this.destroy_callback(id);
            }
        },

        receiveHitPoints: function(data) {
            var maxHp = data[1];

            if(this.hp_callback) {
                this.hp_callback(maxHp);
            }
        },

        receiveEffect: function(data) {
            if(this.effect_callback) {
                this.effect_callback(data[1], data[2], data[3]);
            }
        },

        receiveCrown: function(data) {
            if(this.crown_callback) { this.crown_callback(data[1], data[2] === 1, data[3] === 1); }
        },

        onCrown: function(callback) {
            this.crown_callback = callback;
        },

        receiveFeast: function(data) {
            if(this.feast_callback) { this.feast_callback(data[1]); }
        },

        onFeast: function(callback) {
            this.feast_callback = callback;
        },

        receiveQuestSpots: function(data) {
            var spots: QuestSpot[] = [];
            for(var i = 1; i + 2 < data.length; i += 3) { spots.push({x: data[i]!, y: data[i + 1]!, icon: data[i + 2]!}); }
            if(this.questspots_callback) { this.questspots_callback(spots); }
        },

        onQuestSpots: function(callback) {
            this.questspots_callback = callback;
        },

        receiveSail: function(data) {
            if(this.sail_callback) { this.sail_callback(data[1]); }
        },

        onSail: function(callback) {
            this.sail_callback = callback;
        },

        sendCauldron: function() {
            this.sendMessage([Types.Messages.CAULDRON]);
        },

        receiveCauldron: function() {
            if(this.cauldron_callback) { this.cauldron_callback(); }
        },

        onCauldron: function(callback) {
            this.cauldron_callback = callback;
        },

        sendPlayers: function() {
            this.sendMessage([Types.Messages.PLAYERS]);
        },

        sendSail: function() {
            this.sendMessage([Types.Messages.SAIL]);
        },

        receiveFrog: function(data) {
            if(this.frog_callback) { this.frog_callback(data[1], data[2] === 1, data[3]); }
        },

        onFrog: function(callback) {
            this.frog_callback = callback;
        },

        receiveWitchPotion: function(data) {
            if(this.potionthrow_callback) { this.potionthrow_callback(data.slice(1) as ServerMessages['WITCHPOTION']); }
        },

        onWitchPotion: function(callback) {
            this.potionthrow_callback = callback;
        },

        receiveSpell: function(data) {
            if(this.spell_callback) { this.spell_callback(data[1]); }
        },

        onSpell: function(callback) {
            this.spell_callback = callback;
        },

        receiveProgress: function(data) {
            if(this.progress_callback) { this.progress_callback(data[1], data[2], data[3], data[4]); }
        },

        onProgress: function(callback) {
            this.progress_callback = callback;
        },

        sendProgressImport: function(values) {
            this.sendMessage(([Types.Messages.PROGRESS] as number[]).concat(values) as ClientMessage<'PROGRESS'>);
        },

        receiveFeat: function() {
            if(this.feat_callback) { this.feat_callback(); }
        },

        onFeat: function(callback) {
            this.feat_callback = callback;
        },

        receiveJewels: function(data) {
            if(this.jewels_callback) { this.jewels_callback(data[1], data[2], data[3]); }
        },

        onJewels: function(callback) {
            this.jewels_callback = callback;
        },

        receiveBlast: function(data) {
            if(this.blast_callback) { this.blast_callback(data[1], data[2], data[3], data[4]); }
        },

        onBlast: function(callback) {
            this.blast_callback = callback;
        },

        receiveHexBall: function(data) {
            if(this.hexball_callback) { this.hexball_callback(data[1], data[2], data[3], data[4], data[5], data[6], data[7]); }
        },

        onHexBall: function(callback) {
            this.hexball_callback = callback;
        },

        receiveMark: function(data) {
            if(this.mark_callback) { this.mark_callback(data[1], data[2], data[3], data[4]); }
        },

        onMark: function(callback) {
            this.mark_callback = callback;
        },

        receiveGold: function(data) {
            if(this.gold_callback) { this.gold_callback(data[1], data[2]); }
        },

        onPlayerGold: function(callback) {
            this.gold_callback = callback;
        },

        receivePotions: function(data) {
            if(this.potions_callback) { this.potions_callback(data[1]); }
        },

        onPlayerPotions: function(callback) {
            this.potions_callback = callback;
        },

        receiveMana: function(data) {
            if(this.mana_callback) { this.mana_callback(data[1]); }
        },

        receiveFireball: function(data) {
            if(this.fireball_callback) { this.fireball_callback(data[1], data[2], data[3], data[4], data[5], data[6]); }
        },

        onPlayerMana: function(callback) {
            this.mana_callback = callback;
        },

        onFireball: function(callback) {
            this.fireball_callback = callback;
        },

        sendCast: function(dx, dy) {
            this.sendMessage([Types.Messages.CAST, dx, dy]);
        },

        receiveBlink: function(data) {
            var id = data[1];

            if(this.blink_callback) {
                this.blink_callback(id);
            }
        },

        onDispatched: function(callback) {
            this.dispatched_callback = callback;
        },

        onConnected: function(callback) {
            this.connected_callback = callback;
        },

        onDisconnected: function(callback) {
            this.disconnected_callback = callback;
        },

        onWelcome: function(callback) {
            this.welcome_callback = callback;
        },

        onSpawnCharacter: function(callback) {
            this.spawn_character_callback = callback;
        },

        onSpawnItem: function(callback) {
            this.spawn_item_callback = callback;
        },

        onSpawnChest: function(callback) {
            this.spawn_chest_callback = callback;
        },

        onDespawnEntity: function(callback) {
            this.despawn_callback = callback;
        },

        onEntityMove: function(callback) {
            this.move_callback = callback;
        },

        onEntityAttack: function(callback) {
            this.attack_callback = callback;
        },

        onPlayerChangeHealth: function(callback) {
            this.health_callback = callback;
        },

        onPlayerEquipItem: function(callback) {
            this.equip_callback = callback;
        },

        onPlayerMoveToItem: function(callback) {
            this.lootmove_callback = callback;
        },

        onPlayerTeleport: function(callback) {
            this.teleport_callback = callback;
        },

        onChatMessage: function(callback) {
            this.chat_callback = callback;
        },

        onAnnouncement: function(callback) {
            this.announcement_callback = callback;
        },

        onDropItem: function(callback) {
            this.drop_callback = callback;
        },

        onPlayerDamageMob: function(callback) {
            this.dmg_callback = callback;
        },

        onPlayerKillMob: function(callback) {
            this.kill_callback = callback;
        },

        onPopulationChange: function(callback) {
            this.population_callback = callback;
        },

        onEntityList: function(callback) {
            this.list_callback = callback;
        },

        onEntityDestroy: function(callback) {
            this.destroy_callback = callback;
        },

        onPlayerChangeMaxHitPoints: function(callback) {
            this.hp_callback = callback;
        },

        onEntityDisengage: function(callback) {
            this.disengage_callback = callback;
        },

        onEntityEffect: function(callback) {
            this.effect_callback = callback;
        },

        onItemBlink: function(callback) {
            this.blink_callback = callback;
        },

        sendHello: function(player) {
            var hello: ClientMessage<'HELLO'> = [Types.Messages.HELLO,
                         player.name,
                         Types.getKindFromString(player.getSpriteName()),
                         player.getWeaponName() ? Types.getKindFromString(player.getWeaponName()!) : 0],
                pending: {name: string; pin: string} | null = null;
            this.helloName = player.name;
            try {
                pending = JSON.parse(window.sessionStorage.getItem('bq_pin')!);
                window.sessionStorage.removeItem('bq_pin');
                window.localStorage.removeItem('bq_device_code'); // Altlast des frueheren Codes
            } catch(error) {}
            if(pending && pending.name === player.name) { hello.push(pending.pin); }
            this.sendMessage(hello);
        },

        sendMove: function(x, y) {
            this.sendMessage([Types.Messages.MOVE,
                              x,
                              y]);
        },

        sendLootMove: function(item, x, y) {
            this.sendMessage([Types.Messages.LOOTMOVE,
                              x,
                              y,
                              item.id]);
        },

        sendAggro: function(mob) {
            this.sendMessage([Types.Messages.AGGRO,
                              mob.id]);
        },

        sendAttack: function(mob) {
            this.sendMessage([Types.Messages.ATTACK,
                              mob.id]);
        },

        sendHit: function(mob) {
            this.sendMessage([Types.Messages.HIT,
                              mob.id]);
        },

        sendHurt: function(mob) {
            this.sendMessage([Types.Messages.HURT,
                              mob.id]);
        },

        sendChat: function(text) {
            this.sendMessage([Types.Messages.CHAT,
                              text]);
        },

        sendLoot: function(item) {
            this.sendMessage([Types.Messages.LOOT,
                              item.id]);
        },

        sendTeleport: function(x, y) {
            this.sendMessage([Types.Messages.TELEPORT,
                              x,
                              y]);
        },

        sendWho: function(ids) {
            this.sendMessage(([Types.Messages.WHO] as number[]).concat(ids) as ClientMessage<'WHO'>);
        },

        sendZone: function() {
            this.sendMessage([Types.Messages.ZONE]);
        },

        sendOpen: function(chest) {
            this.sendMessage([Types.Messages.OPEN,
                              chest.id]);
        },

        sendCheck: function(id) {
            this.sendMessage([Types.Messages.CHECK,
                              id]);
        },

        sendNpcInteract: function(npc, bubbleMs) {
            if(npc) {
                this.pendingNpcInteractions[npc.id] = npc;
                this.sendMessage(bubbleMs === undefined ? [Types.Messages.NPC_INTERACT, npc.id] : [Types.Messages.NPC_INTERACT, npc.id, bubbleMs]);
            }
        }
    });

export default GameClient;
