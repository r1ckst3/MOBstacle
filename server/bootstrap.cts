'use strict';

import type {IncomingMessage, ServerResponse} from 'http';
import type {ConnectionClass, GameConfig, Handler, ServerClass} from './types/net.cts';
import type {CodedError} from './types/admin.cts';
type Body = {[key: string]: unknown};
/** `browserquest.json`: Spielserver plus Datenbanken. Wird nicht geprueft. */
type InstalledConfig = GameConfig & {infrastructure?: Parameters<import('./storage/infrastructure.cts').Api['createServices']>[0]};

var http = require('http') as typeof import('http'),
    fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    crypto = require('crypto') as typeof import('crypto'),
    gameMain = require('./js/main.cts') as import('./js/main.cts').Api,
    AdminAuth = require('./admin/auth.cts') as import('./admin/auth.cts').Api,
    AdminHttp = require('./admin/http.cts') as import('./admin/http.cts').Api,
    PlayerAuthModule = require('./auth/player-auth.cts') as import('./auth/player-auth.cts').Api,
    PlayerAuthHttp = require('./auth/http.cts') as import('./auth/http.cts').Api,
    SetupPage = require('./setup/page.cts') as import('./setup/page.cts').Api,
    SetupInfrastructure = require('./setup/infrastructure-setup.cts') as import('./setup/infrastructure-setup.cts').Api,
    Infrastructure = require('./storage/infrastructure.cts') as import('./storage/infrastructure.cts').Api,
    Migrations = require('./storage/migrations.cts') as import('./storage/migrations.cts').Api,
    CharacterStore = require('./persistence/character-store.cts').CharacterStore as import('./persistence/character-store.cts').Api['CharacterStore'],
    StoryStore = require('./admin/story-store.cts').StoryStore as import('./admin/story-store.cts').Api['StoryStore'],
    StoryRuntime = require('./story/runtime.cts').StoryRuntime as import('./story/runtime.cts').Api['StoryRuntime'],
    StoryProgressStore = require('./story/progress-store.cts').StoryProgressStore as import('./story/progress-store.cts').Api['StoryProgressStore'],
    GracefulShutdown = require('./lifecycle/graceful-shutdown.cts') as import('./lifecycle/graceful-shutdown.cts').Api;

var root = path.join(__dirname, '..'),
    configDir = process.env.BROWSERQUEST_CONFIG_DIR || path.join(root, 'var', 'config'),
    installedConfigPath = path.join(configDir, 'browserquest.json'),
    adminConfigPath = path.join(configDir, 'admin.json'),
    setupTokenPath = path.join(configDir, 'setup-token.txt'),
    defaultConfigPath = path.join(root, 'server', 'config.json'),
    host = process.env.HOST || '127.0.0.1',
    port = parseInt(process.env.PORT || '8000', 10),
    setupAttempts = new Map<string, {count: number; resetAt: number}>(),
    // Grenze ueber alle Adressen: der Code hat nur 6 Stellen.
    setupFailures = {count: 0, resetAt: 0};

function ensureConfigDir() {
    fs.mkdirSync(configDir, {recursive: true, mode: 0o700});
}

function readJson(filepath: string) {
    try { return JSON.parse(fs.readFileSync(filepath, 'utf8')); }
    catch(error) { return null; }
}

function writePrivateJson(filepath: string, value: unknown) {
    var temporary = filepath + '.tmp-' + process.pid;
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', {mode: 0o600});
    fs.chmodSync(temporary, 0o600);
    fs.renameSync(temporary, filepath);
}

function getSetupToken() {
    var current;
    ensureConfigDir();
    try { current = fs.readFileSync(setupTokenPath, 'utf8').trim(); }
    catch(error) { current = ''; }
    if(!/^\d{6}$/.test(current)) {
        current = String(crypto.randomInt(100000, 1000000));
        fs.writeFileSync(setupTokenPath, current + '\n', {mode: 0o600});
    }
    return current;
}

function sendJson(response: ServerResponse, statusCode: number, payload: unknown) {
    response.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY'
    });
    response.end(JSON.stringify(payload));
}

function redirect(response: ServerResponse, location: string) {
    response.writeHead(302, {'Location': location, 'Cache-Control': 'no-store'});
    response.end();
}

function readRequestJson(request: IncomingMessage) {
    return new Promise(function(resolve, reject) {
        var chunks: Buffer[] = [], size = 0, finished = false;
        request.on('data', function(chunk: Buffer) {
            if(finished) { return; }
            size += chunk.length;
            if(size > 64 * 1024) {
                finished = true;
                reject(new Error('Payload too large'));
                request.destroy();
                return;
            }
            chunks.push(chunk);
        });
        request.on('end', function() {
            if(finished) { return; }
            finished = true;
            try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
            catch(error) { reject(error); }
        });
        request.on('error', reject);
    });
}

function requestIp(request: IncomingMessage) {
    var NetGuard = require('./js/net-guard.cts') as import('./js/net-guard.cts').Api;
    return NetGuard.netKey(NetGuard.clientIp(request));
}

function setupCodeAllowed(ip: string) {
    var now = Date.now(), state = setupAttempts.get(ip);
    if(!state || state.resetAt <= now) {
        state = {count: 0, resetAt: now + 15 * 60 * 1000};
        setupAttempts.set(ip, state);
    }
    return state.count < 10;
}

function validateSetupCode(request: IncomingMessage, body: Body, token: string) {
    var ip = requestIp(request), state;
    if(setupFailures.resetAt <= Date.now()) {
        setupFailures.count = 0;
        setupFailures.resetAt = Date.now() + 15 * 60 * 1000;
    }
    if(setupFailures.count >= 100 || !setupCodeAllowed(ip)) {
        var limited: CodedError = new Error('Too many code attempts. Please try again later.');
        limited.statusCode = 429;
        throw limited;
    }
    if(String(body.code || '') !== token) {
        state = setupAttempts.get(ip);
        state!.count += 1;
        setupFailures.count += 1;
        var invalid: CodedError = new Error('Wrong installation code.');
        invalid.statusCode = 403;
        throw invalid;
    }
    setupAttempts.delete(ip);
}

function validateInstall(body: Body) {
    var worlds = Number(body.worlds), players = Number(body.players),
        adminUsername = String(body.adminUsername || '').trim(),
        adminPassword = String(body.adminPassword || ''),
        accessMode = String(body.accessMode || 'mixed');

    if(!Number.isInteger(worlds) || worlds < 1 || worlds > 20) { throw new Error('Worlds must be between 1 and 20.'); }
    if(!Number.isInteger(players) || players < 1 || players > 1000) { throw new Error('Players per world must be between 1 and 1000.'); }
    if(['name_only', 'account_only', 'mixed'].indexOf(accessMode) === -1) { throw new Error('Invalid access policy.'); }
    if(!/^[A-Za-z0-9_-]{3,32}$/.test(adminUsername)) { throw new Error('Invalid admin username.'); }
    if(adminPassword.length < 10 || adminPassword.length > 128) { throw new Error('The admin password needs 10 to 128 characters.'); }
    if(adminPassword !== String(body.adminPasswordConfirm || '')) { throw new Error('The admin passwords do not match.'); }

    return {worlds: worlds, players: players, adminUsername: adminUsername, adminPassword: adminPassword, accessMode: accessMode};
}

async function startGame(config: InstalledConfig) {
    var services = null,
        playerAuth: InstanceType<import('./auth/player-auth.cts').Api['PlayerAuth']> | null = null,
        playerAuthHandler: ReturnType<import('./auth/http.cts').Api['createPlayerAuthHandler']> | null = null,
        characterStore = null,
        storyRuntime = null,
        storyProgressStore = null,
        adminRuntime = {startedAt: Date.now(), server: null as ServerClass | null, config: null as GameConfig | null},
        adminHandler: ReturnType<import('./admin/http.cts').Api['createAdminHandler']>,
        combinedHttpHandler;

    if(config.infrastructure && config.infrastructure.postgres && config.infrastructure.redis) {
        await Migrations.runMigrations(config.infrastructure.postgres);
        services = Infrastructure.createServices(config.infrastructure);
        await services.connect();
        // Nach dem Aufbruch zur naechsten Insel: Fortschritt sichern und leeren.
        await (require('./js/voyage.cts') as import('./js/voyage.cts').Api).resetDatabase(services.postgres);
        (require('./js/inactive.cts') as import('./js/inactive.cts').Api).useDatabase(services.postgres);
        playerAuth = new PlayerAuthModule.PlayerAuth({services: services, accessMode: config.access_mode || 'mixed'});
        characterStore = new CharacterStore({postgres: services.postgres});
        storyRuntime = new StoryRuntime(new StoryStore(path.join(configDir, 'stories.json')));
        storyProgressStore = new StoryProgressStore({postgres: services.postgres});
        playerAuthHandler = PlayerAuthHttp.createPlayerAuthHandler({auth: playerAuth});
        console.log('[Mobstacle] PostgreSQL connected.');
        console.log('[Mobstacle] Redis connected.');
    } else {
        console.warn('[Mobstacle] Legacy installation without PostgreSQL/Redis. The game keeps starting until the migration is done.');
    }

    adminHandler = AdminHttp.createAdminHandler({configDir: configDir, infrastructure: services, runtime: adminRuntime, playerAuth: playerAuth, storyRuntime: storyRuntime});
    combinedHttpHandler = function(request: IncomingMessage, response: ServerResponse) {
        if(playerAuthHandler && playerAuthHandler(request, response)) { return true; }
        return adminHandler(request, response);
    };

    config = Object.assign({}, config, {
        port: port,
        host: host,
        serve_client: true,
        http_handler: combinedHttpHandler,
        player_authenticator: playerAuth ? function(connection: ConnectionClass) {
            if(!connection.headers && connection._request) {
                connection.headers = connection._request.headers || {};
            }
            return playerAuth!.authorizeConnection(connection);
        } : null,
        player_auth_service: playerAuth,
        player_persistence: characterStore,
        story_runtime: storyRuntime,
        story_progress: storyProgressStore,
        manage_process_signals: services ? false : true
    });

    adminRuntime.config = config;

    console.log('[Mobstacle] Installation found. Starting the game...');
    console.log('[Mobstacle] Admin panel: /admin');
    if(playerAuth) {
        console.log('[Mobstacle] Player authentication: ' + (config.access_mode || 'mixed'));
    }
    adminRuntime.server = gameMain.start(config);

    if(services) {
        GracefulShutdown.install({
            characterStore: characterStore,
            services: services,
            logger: console,
            timeoutMs: 5000
        });
    }
}

function startInstaller() {
    var token = getSetupToken(), server: import('http').Server;

    console.log('');
    console.log('============================================================');
    console.log(' MOBSTACLE - FIRST-TIME SETUP');
    console.log(' INSTALLATION CODE: ' + token);
    console.log(' Open /setup on the domain configured.');
    console.log(' PostgreSQL and Redis are tested before installing.');
    console.log('============================================================');
    console.log('');

    server = http.createServer(async function(request, response) {
        var pathname = (request.url || '/').split('?')[0], body;
        try {
            if(request.method === 'GET' && (pathname === '/' || pathname === '/setup')) {
                response.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Cache-Control': 'no-store',
                    'X-Content-Type-Options': 'nosniff',
                    'X-Frame-Options': 'DENY',
                    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
                        "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
                });
                response.end(SetupPage.render());
                return;
            }

            // Skript der Einrichtungsseite (gebaut aus setup/public/setup.ts), ohne Anmeldung wie die Seite selbst.
            if(request.method === 'GET' && pathname === '/setup/setup.js') {
                var script = fs.readFileSync(path.join(__dirname, 'setup', 'public', 'setup.js'));
                response.writeHead(200, {
                    'Content-Type': 'application/javascript; charset=utf-8',
                    'Cache-Control': 'no-store',
                    'X-Content-Type-Options': 'nosniff'
                });
                response.end(script);
                return;
            }

            if(request.method === 'GET' && pathname === '/health') {
                sendJson(response, 200, {status: 'setup', installed: false, requires: ['postgresql', 'redis']});
                return;
            }

            if(request.method === 'GET' && pathname === '/setup/status') {
                sendJson(response, 200, {installed: false, database: 'postgresql', cache: 'redis'});
                return;
            }

            if(request.method === 'POST' && pathname === '/setup/test-postgres') {
                body = await readRequestJson(request) as Body;
                validateSetupCode(request, body, token);
                sendJson(response, 200, await SetupInfrastructure.testPostgresFromBody(body));
                return;
            }

            if(request.method === 'POST' && pathname === '/setup/test-redis') {
                body = await readRequestJson(request) as Body;
                validateSetupCode(request, body, token);
                sendJson(response, 200, await SetupInfrastructure.testRedisFromBody(body));
                return;
            }

            if(request.method === 'POST' && pathname === '/setup/install') {
                body = await readRequestJson(request) as Body;
                validateSetupCode(request, body, token);
                var validated = validateInstall(body), defaults = readJson(defaultConfigPath), passwordHash, initialized, config: InstalledConfig;
                if(!defaults) { throw new Error('The default game configuration was not found.'); }

                passwordHash = AdminAuth.hashPassword(validated.adminPassword);
                initialized = await SetupInfrastructure.initialize(body, {
                    username: validated.adminUsername,
                    passwordHash: passwordHash,
                    accessMode: validated.accessMode
                });

                config = Object.assign({}, defaults, {
                    port: port,
                    host: host,
                    nb_worlds: validated.worlds,
                    nb_players_per_world: validated.players,
                    serve_client: true,
                    access_mode: validated.accessMode,
                    infrastructure: initialized.infrastructure
                });

                ensureConfigDir();
                writePrivateJson(installedConfigPath, config);
                writePrivateJson(adminConfigPath, {
                    username: validated.adminUsername,
                    passwordHash: passwordHash,
                    role: 'owner',
                    storage: 'postgresql',
                    createdAt: new Date().toISOString()
                });

                try { fs.unlinkSync(setupTokenPath); } catch(ignoreUnlink) {}
                sendJson(response, 200, {ok: true, adminPath: '/admin', accessMode: validated.accessMode});
                setTimeout(function() {
                    server.close(function() {
                        startGame(config).catch(function(error) {
                            console.error('[Mobstacle] Could not start after setup:', error);
                            process.exitCode = 1;
                        });
                    });
                }, 250);
                return;
            }

            redirect(response, '/setup');
        } catch(error) {
            console.error('[Mobstacle] Setup:', (error as CodedError).message);
            sendJson(response, (error as CodedError).statusCode || 400, {error: (error as CodedError).message || 'Setup failed.'});
        }
    });

    server.listen(port, host, function() {
        console.log('[Mobstacle] Installer running at http://' + host + ':' + port + '/setup');
    });
}

async function autoInstall() {
    var e = Object.assign({}, process.env), body;
    if(!e.ADMIN_PASSWORD || e.ADMIN_PASSWORD.length < 10) {
        e.ADMIN_PASSWORD = (require('crypto') as typeof import('crypto')).randomBytes(12).toString('hex');
        // nicht ins Log: Datei nur fuer den Spielbenutzer, nach dem ersten Login loeschen
        var passwordFile = path.join(configDir, 'admin-password.txt');
        ensureConfigDir();
        fs.writeFileSync(passwordFile, e.ADMIN_PASSWORD + '\n', {mode: 0o600});
        fs.chmodSync(passwordFile, 0o600);
        console.log('ADMIN_PASSWORD missing or shorter than 10 characters. Generated admin password written to ' + passwordFile + ' (delete it after the first login).');
    }
    body = {worlds: 1, players: 42, accessMode: 'name_only',
        adminUsername: 'admin', adminPassword: e.ADMIN_PASSWORD, adminPasswordConfirm: e.ADMIN_PASSWORD,
        pgHost: 'postgres', pgPort: 5432, pgDatabase: 'browserquest', pgUser: 'browserquest', pgPassword: e.DB_PASSWORD, pgSsl: false,
        redisHost: 'redis', redisPort: 6379, redisUsername: '', redisPassword: e.REDIS_PASSWORD || '', redisDatabase: 0, redisTls: false};
    var v = validateInstall(body), passwordHash = AdminAuth.hashPassword(v.adminPassword), initialized;
    for(var attempt = 1; !initialized; attempt += 1) {
        try {
            initialized = await SetupInfrastructure.initialize(body, {username: v.adminUsername, passwordHash: passwordHash, accessMode: v.accessMode});
        } catch(error: any) {
            if(attempt >= 30) { throw error; }
            console.log('Waiting for database (' + attempt + '/30): ' + error.message);
            await new Promise(function(resolve) { setTimeout(resolve, 2000); });
        }
    }
    writePrivateJson(installedConfigPath, Object.assign({}, readJson(defaultConfigPath), {
        port: port, host: host, nb_worlds: v.worlds, nb_players_per_world: v.players,
        serve_client: true, access_mode: v.accessMode, infrastructure: initialized.infrastructure}));
    writePrivateJson(adminConfigPath, {username: v.adminUsername, passwordHash: passwordHash, role: 'owner',
        storage: 'postgresql', createdAt: new Date().toISOString()});
    console.log('Automatic setup finished.');
}

async function start() {
    ensureConfigDir();
    if(process.env.DB_PASSWORD && !(readJson(installedConfigPath) && readJson(adminConfigPath))) {
        await autoInstall();
    }
    var installedConfig = readJson(installedConfigPath), adminConfig = readJson(adminConfigPath);
    if(installedConfig && adminConfig) {
        try { fs.unlinkSync(setupTokenPath); } catch(ignore) {}
        await startGame(installedConfig);
    } else {
        startInstaller();
    }
}

exports.start = start;

export type Api = {
    start: typeof start;
};
