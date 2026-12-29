'use strict';

import type {ServerMessage} from '../../shared/js/protocol';
import type {ConnectionClass, GameConfig, PlayerSummary} from '../types/net.cts';
import type {PlayerClass, WorldServerClass} from '../types/server.cts';

var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Logger = require('./logger.cts') as import('./logger.cts').Api;

function resolvePublishedMap(config: GameConfig) {
    var configDir = process.env.BROWSERQUEST_CONFIG_DIR || path.join(process.cwd(), 'var', 'config'),
        published = path.join(configDir, 'world_server_published.json');

    if(fs.existsSync(published)) {
        config.map_filepath = published;
        config.world_editor_published = true;
    }
    return config;
}

function start(config: GameConfig) {
    var ws = require('./ws.cts') as import('./ws.cts').Api,
        WorldServer = require('./worldserver.cts') as import('./worldserver.cts').Api & import('../types/story.cts').WorldClass,
        Player = require('./player.cts') as import('./player.cts').Api,
        StoryKillProgress = require('../story/kill-progress.cts') as import('../story/kill-progress.cts').Api,
        worlds: WorldServerClass[] = [],
        server: InstanceType<import('./ws.cts').Api['MultiVersionWebsocketServer']>,
        queueInterval: NodeJS.Timeout;

    StoryKillProgress.attach(WorldServer);
    config = resolvePublishedMap(Object.assign({}, config));
    config.port = parseInt((process.env.PORT || config.port || 8000) as string, 10);
    config.host = process.env.HOST || config.host || '127.0.0.1';

    global.log = new Logger(config.debug_level);
    log.info('Starting Mobstacle game server...');
    if(config.world_editor_published) {
        log.info('Loading published world from World Editor: ' + config.map_filepath);
    }

    server = new ws.MultiVersionWebsocketServer(config.port, {
        host: config.host,
        serveClient: config.serve_client !== false,
        httpHandler: config.http_handler || null
    });
    var queue = (require('./queue.cts') as import('./queue.cts').Api).create<WorldServerClass>({
        capacity: config.nb_players_per_world,
        worlds: function() { return worlds; },
        admit: function(connection, world) {
            var player = new Player(connection, world);
            world.updatePopulation();
            world.connect_callback!(player);
            return player;
        }
    });
    queueInterval = setInterval(queue.pump, 1000);
    server.population_callback = function() { return JSON.stringify(queue.status()); };

    server.onConnect(function(connection) {
        var authorize = config.player_authenticator;

        if(!authorize) {
            connection.authContext = {allowed: true, type: 'guest', accessMode: 'name_only'};
            connection.characterPersistence = null;
            connection.storyRuntime = config.story_runtime || null;
            connection.storyProgress = null;
            queue.join(connection);
            return;
        }

        Promise.resolve(authorize(connection)).then(function(context) {
            if(!context || context.allowed === false) {
                connection.close((context && context.reason) || 'Zugriff verweigert.');
                return;
            }
            connection.authContext = context;
            connection.playerAuthService = config.player_auth_service || null;
            connection.characterPersistence = config.player_persistence || null;
            connection.storyRuntime = config.story_runtime || null;
            connection.storyProgress = context.type === 'account' ? (config.story_progress || null) : null;
            queue.join(connection);
        }).catch(function(error) {
            log.error('Player authorization failed: ' + (error && error.stack ? error.stack : error));
            connection.close('Deine Sitzung konnte nicht geprüft werden.');
        });
    });

    server.onError(function(error) {
        log.error(error && error.stack ? error.stack : String(error));
    });

    Array.from({length: config.nb_worlds}).forEach(function(_, i) {
        var world = new WorldServer('world' + (i + 1), config.nb_players_per_world, server);
        world.run(config.map_filepath);
        worlds.push(world);
    });

    server.onRequestStatus(function() {
        return JSON.stringify(getWorldDistribution(worlds));
    });

    server.adminRuntime = {
        startedAt: Date.now(),
        getSnapshot: function() {
            var distribution = getWorldDistribution(worlds);
            return {
                onlinePlayers: distribution.reduce(function(total, count) { return total + count; }, 0),
                worldCount: worlds.length,
                maxPlayersPerWorld: config.nb_players_per_world,
                worlds: worlds.map(function(world, index) {
                    return {
                        id: world.id || ('world' + (index + 1)),
                        index: index + 1,
                        players: world.playerCount,
                        capacity: config.nb_players_per_world
                    };
                }),
                websocket: true
            };
        },
        listPlayers: function() {
            var players: PlayerSummary[] = [];
            worlds.forEach(function(world, worldIndex) {
                Object.keys(world.players || {}).forEach(function(playerId) {
                    var player = world.players[playerId],
                        auth = player && player.connection ? player.connection.authContext : null;
                    if(!player) { return; }
                    players.push({
                        id: String(player.id),
                        name: player.name || null,
                        type: auth && auth.type === 'account' ? 'account' : 'guest',
                        world: world.id || ('world' + (worldIndex + 1)),
                        worldIndex: worldIndex + 1,
                        userId: auth && auth.user ? Number(auth.user.id) : null,
                        username: auth && auth.user ? auth.user.username : null,
                        characterId: auth && auth.character ? Number(auth.character.id) : null,
                        connected: true
                    });
                });
            });
            return players;
        },
        broadcastAnnouncement: function(message: string) {
            var delivered = 0, payload: ServerMessage<'ANNOUNCEMENT'> = [(require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes')).Messages.ANNOUNCEMENT, message, 1];   // 1: freier Text, nie uebersetzen
            worlds.forEach(function(world) {
                Object.keys(world.players || {}).forEach(function(playerId) {
                    var player = world.players[playerId];
                    if(player && player.connection) {
                        player.connection.send(payload);
                        delivered += 1;
                    }
                });
            });
            return delivered;
        },
        mutePlayer: async function(playerId: string, durationSeconds: number, reason: string) {
            var targetPlayer = null as PlayerClass | null, found = null as PlayerSummary | null;
            worlds.some(function(world, worldIndex) {
                var player = world.players && world.players[String(playerId)], auth;
                if(!player) { return false; }
                auth = player.connection && player.connection.authContext;
                targetPlayer = player;
                found = {
                    id: String(player.id),
                    name: player.name || null,
                    world: world.id || ('world' + (worldIndex + 1)),
                    userId: auth && auth.user ? Number(auth.user.id) : null,
                    username: auth && auth.user ? auth.user.username : null,
                    characterId: auth && auth.character ? Number(auth.character.id) : null,
                    type: auth && auth.type === 'account' ? 'account' : 'guest'
                };
                return true;
            });
            if(!targetPlayer) { return null; }

            var seconds = Math.floor(Number(durationSeconds)), until = Date.now() + (seconds * 1000), persistent = false;
            if(found!.userId && targetPlayer.connection.playerAuthService && typeof targetPlayer.connection.playerAuthService.setMuteForUser === 'function') {
                var stored = await targetPlayer.connection.playerAuthService.setMuteForUser(found!.userId, seconds, reason);
                until = stored.until;
                persistent = true;
            } else if(!found!.userId) {
                (require('./identity.cts') as import('./identity.cts').Api).setMute(targetPlayer.name, targetPlayer.device, until, String(reason || '').slice(0, 120));
                persistent = true;
            }
            if(typeof targetPlayer.setMute === 'function') { targetPlayer.setMute(until, reason); }
            targetPlayer.send([(require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes')).Messages.ANNOUNCEMENT, 'Du wurdest für ' + Math.ceil(seconds / 60) + ' Min. stummgeschaltet.']);
            found!.until = until;
            found!.durationSeconds = seconds;
            found!.persistent = persistent;
            return found;
        },
        kickPlayer: async function(playerId: string, reason: string) {
            var found = null as PlayerSummary | null, targetPlayer = null as PlayerClass | null;
            worlds.some(function(world, worldIndex) {
                var player = world.players && world.players[String(playerId)], auth;
                if(!player) { return false; }
                auth = player.connection && player.connection.authContext;
                targetPlayer = player;
                found = {
                    id: String(player.id),
                    name: player.name || null,
                    world: world.id || ('world' + (worldIndex + 1)),
                    userId: auth && auth.user ? Number(auth.user.id) : null,
                    username: auth && auth.user ? auth.user.username : null,
                    characterId: auth && auth.character ? Number(auth.character.id) : null
                };
                return true;
            });
            if(!targetPlayer) { return null; }

            targetPlayer.connection.close(String(reason || 'Der Administrator hat die Verbindung beendet.').slice(0, 120));
            if(typeof targetPlayer.flushPersistence === 'function') {
                await targetPlayer.flushPersistence();
            }
            return found;
        },
        kickByUserId: function(userId: number, reason: string) {
            var count = 0;
            userId = Number(userId);
            worlds.forEach(function(world) {
                Object.keys(world.players || {}).forEach(function(playerId) {
                    var player = world.players[playerId],
                        auth = player && player.connection ? player.connection.authContext : null;
                    if(player && auth && auth.user && Number(auth.user.id) === userId) {
                        count += 1;
                        player.connection.close(String(reason || 'Der Administrator hat deine Sitzung beendet.').slice(0, 120));
                    }
                });
            });
            return count;
        }
    };

    function shutdown() {
        clearInterval(queueInterval);
    }

    if(config.manage_process_signals !== false) {
        process.once('SIGINT', function() {
            shutdown();
            process.exit(0);
        });

        process.once('SIGTERM', function() {
            shutdown();
            process.exit(0);
        });
    }

    process.on('uncaughtException', function(error) {
        log.error('uncaughtException, Neustart: ' + (error && error.stack ? error.stack : error));
        // SIGTERM speichert die Spielstaende; Docker startet den Server neu.
        setTimeout(function() { process.exit(1); }, 10000).unref();
        process.exitCode = 1;
        process.kill(process.pid, 'SIGTERM');
    });

    return server;
}

function getWorldDistribution(worlds: WorldServerClass[]) {
    return worlds.map(function(world: WorldServerClass) { return world.playerCount; });
}

function readConfigFile(filepath: string, callback: (config: GameConfig | null) => void) {
    fs.readFile(filepath, 'utf8', function(error, jsonString) {
        if(error) {
            if(error.code !== 'ENOENT') {
                console.error('Could not open config file:', error.path || filepath, error.message);
            }
            callback(null);
            return;
        }
        try {
            callback(JSON.parse(jsonString));
        } catch(parseError) {
            console.error('Could not parse config file:', filepath, (parseError as Error).message);
            callback(null);
        }
    });
}

function startFromFiles(customConfigPath?: string) {
    var defaultConfigPath = './server/config.json',
        localPath = customConfigPath || './server/config_local.json';

    readConfigFile(defaultConfigPath, function(defaultConfig) {
        readConfigFile(localPath, function(localConfig) {
            var config = localConfig || defaultConfig;
            if(!config) {
                console.error('Server cannot start without a valid configuration file.');
                process.exitCode = 1;
                return;
            }
            start(config);
        });
    });
}

exports.start = start;
exports.startFromFiles = startFromFiles;
exports.readConfigFile = readConfigFile;
exports.resolvePublishedMap = resolvePublishedMap;

// `node server/js/main.cts [config]`
if(require.main === module) { startFromFiles(process.argv[2]); }

export type Api = {
    start: typeof start;
    startFromFiles: typeof startFromFiles;
    readConfigFile: typeof readConfigFile;
    resolvePublishedMap: typeof resolvePublishedMap;
};
