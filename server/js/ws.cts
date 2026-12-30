'use strict';

import type {IncomingMessage, ServerResponse, OutgoingHttpHeaders} from 'http';
import type {Stats} from 'fs';
import type {ConnectionClass, ServerClass, SocketModule, Ws} from '../types/net.cts';
type Entry = {version: string; content: Buffer; gzip: Buffer | null; br: Buffer | null};

var cls = require('./lib/class.cts') as import('./lib/class.cts').Api,
    http = require('http') as typeof import('http'),
    fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    WebSocket = require('ws') as SocketModule,
    WebSocketServer = WebSocket.WebSocketServer,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Assets = require('./assets.cts') as import('./assets.cts').Api,
    Identity = require('./identity.cts') as import('./identity.cts').Api,
    NetGuard = require('./net-guard.cts') as import('./net-guard.cts').Api,
    ClientReport = require('./client-report.cts') as import('./client-report.cts').Api,
    MAX_PER_IP = Number(process.env.BQ_MAX_PER_IP) || 60,
    MAX_SOCKETS = Number(process.env.BQ_MAX_SOCKETS) || 150,
    zlib = require('zlib') as typeof import('zlib'),
    WS = {} as Ws;

module.exports = WS;
export type Api = Ws;

var HEARTBEAT_MS = 20000,
    MAX_BUFFERED_BYTES = 2 * 1024 * 1024,
    MAX_CACHED_FILE_BYTES = 1024 * 1024,
    COMPRESSIBLE = /\.(?:html|css|js|json|svg|txt|webmanifest)$/i,
    staticCache = new Map<string, Entry>();

var projectRoot = path.resolve(__dirname, '../..'),
    clientRoot = path.join(projectRoot, 'client'),
    sharedRoot = path.join(projectRoot, 'shared'),
    publishedClientRoot = process.env.BROWSERQUEST_CONFIG_DIR || path.join(projectRoot, 'var', 'config');

// Stand der ausgelieferten Dateien, einmal je Serverstart.
let assets: import('./assets.cts').Assets | undefined;
function currentAssets() { return assets || (assets = Assets.create(clientRoot, sharedRoot)); }

function logger() {
    return global.log || console;
}

function mimeType(filepath: string) {
    var extension = path.extname(filepath).toLowerCase(),
        types: {[extension: string]: string} = {
            '.html': 'text/html; charset=utf-8',
            '.css': 'text/css; charset=utf-8',
            '.js': 'application/javascript; charset=utf-8',
            '.json': 'application/json; charset=utf-8',
            '.webmanifest': 'application/manifest+json; charset=utf-8',
            '.txt': 'text/plain; charset=utf-8',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.gif': 'image/gif',
            '.svg': 'image/svg+xml',
            '.xml': 'application/xml; charset=utf-8',
            '.ico': 'image/x-icon',
            '.mp3': 'audio/mpeg',
            '.ogg': 'audio/ogg',
            '.wav': 'audio/wav',
            '.m4a': 'audio/mp4',
            '.woff': 'font/woff',
            '.woff2': 'font/woff2',
            '.ttf': 'font/ttf'
        };

    return types[extension] || 'application/octet-stream';
}

function sendText(response: ServerResponse, statusCode: number, text: string, contentType?: string) {
    response.writeHead(statusCode, {
        'Content-Type': contentType || 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });
    response.end(text);
}

function resolveStaticFile(requestPath: string) {
    var root,
        relative,
        resolved,
        published;

    if(requestPath === '/maps/world_client.json') {
        published = path.join(publishedClientRoot, 'world_client_published.json');
        if(fs.existsSync(published)) {
            return published;
        }
    }

    if(requestPath.indexOf('/shared/') === 0) {
        root = sharedRoot;
        relative = requestPath.slice('/shared/'.length);
    } else {
        root = clientRoot;
        relative = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
    }

    if(relative === '') {
        relative = 'index.html';
    }

    resolved = path.resolve(root, relative);
    if(resolved !== root && resolved.indexOf(root + path.sep) !== 0) {
        return null;
    }

    return resolved;
}

// Stufe 9 statt 11: kaum groesser, aber um ein Vielfaches schneller fuer den ersten Aufruf.
var BROTLI_QUALITY = 9;

// Steht die Kodierung in Accept-Encoding und ist sie nicht mit q=0 abgelehnt?
function accepts(header: unknown, name: string) {
    return String(header || '').split(',').some(function(part) {
        var [coding, ...params] = part.trim().toLowerCase().split(';');
        return coding!.trim() === name && !params.some(function(param) { return /^\s*q=0(\.0*)?\s*$/.test(param); });
    });
}

function compress(content: Buffer, entry: Entry, done: () => void) {
    var open = 2, next = function() { open -= 1; if(!open) { done(); } };
    zlib.gzip(content, function(error: Error | null, compressed: Buffer) {
        if(!error) { entry.gzip = compressed; }
        next();
    });
    zlib.brotliCompress(content, {params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: content.length
    }}, function(error: Error | null, compressed: Buffer) {
        if(!error) { entry.br = compressed; }
        next();
    });
}

function loadStatic(filepath: string, stats: Stats, callback: (error: NodeJS.ErrnoException | null, entry?: Entry) => void) {
    // Die Startseite und das zusammengelegte CSS haengen am Stand aller Dateien.
    var page = filepath === path.join(clientRoot, 'index.html'), sheet = filepath === path.join(clientRoot, 'css', 'all.css'),
        cached = staticCache.get(filepath),
        version = stats.mtimeMs + '-' + stats.size + (page || sheet ? '-' + currentAssets().version : '');

    if(cached && cached.version === version) {
        callback(null, cached);
        return;
    }
    var read = function(done: (error: NodeJS.ErrnoException | null, content: Buffer) => void) {
        if(sheet) { done(null, currentAssets().css()); return; }
        fs.readFile(filepath, function(error, content) {
            done(error, !error && page ? Buffer.from(currentAssets().page(content.toString('utf8'))) : content);
        });
    };
    read(function(error, content) {
        if(error) {
            callback(error);
            return;
        }
        var entry: Entry = {version: version, content: content, gzip: null as Buffer | null, br: null as Buffer | null},
            finish = function() {
                if(content.length <= MAX_CACHED_FILE_BYTES) {
                    staticCache.set(filepath, entry);
                }
                callback(null, entry);
            };

        if(content.length < 1024 || !COMPRESSIBLE.test(filepath)) {
            finish();
            return;
        }
        compress(content, entry, finish);
    });
}

// Nur eigene Skripte; style-Attribute braucht das alte jQuery noch.
function securityHeaders(request: IncomingMessage, response: ServerResponse) {
    var host = String(request.headers.host || ''), socket = NetGuard.ownHost(host) && /^[\w.\-:\[\]]+$/.test(host) ? ' ws://' + host + ' wss://' + host : '';
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; " +
        "img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'" + socket + "; worker-src 'self'; " +
        "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function serveStatic(request: IncomingMessage, response: ServerResponse, requestPath: string) {
    // /v/<Stand>/x ist dieselbe Datei wie /x; dauerhaft haltbar nur beim aktuellen Stand.
    var versioned = /^\/v\/([0-9a-f]{12})(\/.+)$/.exec(requestPath);
    if(versioned) { requestPath = versioned[2]!; }
    var filepath = resolveStaticFile(requestPath);

    if(!filepath) {
        sendText(response, 403, 'Forbidden');
        return;
    }

    // all.css gibt es nur im Speicher: Zeitstempel der Seite nehmen.
    fs.stat(requestPath === '/css/all.css' ? path.join(clientRoot, 'index.html') : filepath, function(statError: Error | null, stats: Stats) {
        if(statError || !stats.isFile()) {
            sendText(response, 404, 'Not found');
            return;
        }

        loadStatic(filepath!, stats, function(readError, entry) {
            if(readError) {
                sendText(response, readError.code === 'ENOENT' ? 404 : 500, 'Not found');
                return;
            }

            var accepted = request.headers['accept-encoding'],
                encoding = entry!.br && accepts(accepted, 'br') ? 'br' : entry!.gzip && accepts(accepted, 'gzip') ? 'gzip' : '',
                body = encoding === 'br' ? entry!.br! : encoding === 'gzip' ? entry!.gzip! : entry!.content,
                // je Kodierung ein eigenes ETag: ein 304 bestaetigt nie eine andere Fassung
                etag = 'W/"' + entry!.version + (encoding ? '-' + encoding : '') + '"';
            var headers: OutgoingHttpHeaders = {
                    'Content-Type': mimeType(filepath!),
                    'Cache-Control': 'no-cache',
                    'ETag': etag,
                    'Vary': 'Accept-Encoding',
                    'X-Content-Type-Options': 'nosniff'
                };

            if(/\.(?:png|jpe?g|gif|mp3|ogg|wav|m4a|woff2?|ttf|cur)$/i.test(filepath!)) {
                headers['Cache-Control'] = 'public, max-age=86400';
            }
            if(versioned && versioned[1] === currentAssets().version) {
                headers['Cache-Control'] = 'public, max-age=31536000, immutable';
            }
            if(request.headers['if-none-match'] === etag) {
                response.writeHead(304, headers);
                response.end();
                return;
            }
            if(encoding) { headers['Content-Encoding'] = encoding; }
            headers['Content-Length'] = body.length;
            response.writeHead(200, headers);
            response.end(request.method === 'HEAD' ? undefined : body);
        });
    });
}

var Server = cls.Class.extend<ServerClass>({
    init: function(port) {
        this.port = port;
    },

    onConnect: function(callback) {
        this.connection_callback = callback;
    },

    onError: function(callback) {
        this.error_callback = callback;
    },

    broadcast: function() {
        throw new Error('Not implemented');
    },

    forEachConnection: function(callback) {
        Object.values(this._connections).forEach(callback);
    },

    addConnection: function(connection) {
        this._connections[connection.id] = connection;
    },

    removeConnection: function(id) {
        delete this._connections[id];
    },

    getConnection: function(id) {
        return this._connections[id];
    }
});

var Connection = cls.Class.extend<ConnectionClass>({
    init: function(id, connection, server, request) {
        this._connection = connection;
        this._server = server;
        this._request = request;
        this.id = id;
        this.closed = false;
        this.remoteAddress = request && request.socket ? request.socket.remoteAddress : undefined;
    },

    onClose: function(callback) {
        this.close_callback = callback;
    },

    listen: function(callback) {
        this.listen_callback = callback;
    },

    broadcast: function() {
        throw new Error('Not implemented');
    },

    send: function() {
        throw new Error('Not implemented');
    },

    sendUTF8: function() {
        throw new Error('Not implemented');
    },

    close: function(reason) {
        logger().info('Closing connection to ' + (this.remoteAddress || 'unknown') + '. Error: ' + reason);
        // ws liefert bis zur Antwort der Gegenseite (bis 30 s) weiter Nachrichten: die zaehlen nicht mehr.
        this.closed = true;
        if(this._connection.readyState === WebSocket.OPEN || this._connection.readyState === WebSocket.CONNECTING) {
            var text = '';
            for(var character of String(reason || 'Connection closed')) {
                if(Buffer.byteLength(text + character, 'utf8') > 123) { break; }
                text += character;
            }
            this._connection.close(1008, text);
        }
    }
});

WS.MultiVersionWebsocketServer = Server.extend<ServerClass>({
    _connections: {},
    _counter: 0,

    init: function(port, options) {
        var self = this;

        options = options || {};
        this._super(port);
        this._connections = {};
        this._counter = 0;
        this.host = options.host || '127.0.0.1';
        this.serveClient = options.serveClient !== false;
        this.httpHandler = typeof options.httpHandler === 'function' ? options.httpHandler : null;

        this._httpServer = http.createServer(function(request, response) {
            var requestPath;

            try {
                requestPath = decodeURIComponent(String(request.url || '/').split(/[?#]/)[0] || '/');
                if(requestPath.indexOf('\0') !== -1) { throw new Error('null byte'); }
            } catch(error) {
                sendText(response, 400, 'Bad request');
                return;
            }

            var ip = NetGuard.clientIp(request);
            if(requestPath !== '/health' && !NetGuard.limit('http', ip, 100, 1500)) {
                sendText(response, 429, 'Too many requests');
                return;
            }
            if(requestPath === '/') {
                var issued = Identity.cookie(request.headers.cookie, request.headers['x-forwarded-proto'] === 'https');
                if(issued) { response.setHeader('Set-Cookie', issued); }
            }

            if(requestPath === '/client-error') {
                ClientReport.handle(request, response, logger());
                return;
            }

            if(self.httpHandler && self.httpHandler(request, response)) {
                return;
            }

            if(requestPath === '/status' && self.status_callback) {
                sendText(response, 200, self.status_callback(), 'application/json; charset=utf-8');
                return;
            }

            if(requestPath === '/population' && self.population_callback) {
                sendText(response, 200, self.population_callback(), 'application/json; charset=utf-8');
                return;
            }

            // fuer das Abzeichen in der README (shields.io/endpoint)
            if(requestPath === '/badge.json' && self.population_callback) {
                var population = JSON.parse(self.population_callback());
                sendText(response, 200, JSON.stringify({schemaVersion: 1, label: 'Spieler', message: population.players + '/' + population.max,
                    color: population.players >= population.max ? 'red' : 'brightgreen'}), 'application/json; charset=utf-8');
                return;
            }

            if(requestPath === '/health') {
                sendText(response, 200, JSON.stringify({status: 'ok'}), 'application/json; charset=utf-8');
                return;
            }

            if(requestPath === '/ready') {
                sendText(response, self.status_callback ? 200 : 503, JSON.stringify({
                    status: self.status_callback ? 'ready' : 'starting'
                }), 'application/json; charset=utf-8');
                return;
            }

            if(self.serveClient && (request.method === 'GET' || request.method === 'HEAD')) {
                securityHeaders(request, response);
                serveStatic(request, response, requestPath);
                return;
            }

            sendText(response, 404, 'Not found');
        });

        this._webSocketServer = new WebSocketServer({
            server: this._httpServer,
            verifyClient: function(info) {
                var ip = NetGuard.netKey(NetGuard.clientIp(info.req)), open = 0, same = 0;
                self.forEachConnection(function(client) {
                    open += 1;
                    if(client.ip === ip) { same += 1; }
                });
                return NetGuard.originAllowed(info.req) && open < MAX_SOCKETS && same < MAX_PER_IP &&
                    NetGuard.limit('connect', ip, 2, 30);
            },
            maxPayload: 8 * 1024,
            perMessageDeflate: false
        });

        this._webSocketServer.on('connection', function(connection, request) {
            var client = new WS.WebSocketConnection(self._createId(), connection, self, request);

            self.addConnection(client);
            if(self.connection_callback) {
                self.connection_callback(client);
            }
        });

        this._heartbeat = setInterval(function() {
            self.forEachConnection(function(client) { client.checkAlive(); });
        }, HEARTBEAT_MS);
        this._heartbeat.unref();

        this._webSocketServer.on('error', function(error) {
            if(self.error_callback) {
                self.error_callback(error);
            } else {
                logger().error(error);
            }
        });

        this._httpServer.on('error', function(error) {
            if(self.error_callback) {
                self.error_callback(error);
            } else {
                logger().error(error);
            }
        });

        this._httpServer.listen(port, this.host, function() {
            logger().info('Server is listening on http://' + self.host + ':' + port);
        });
    },

    _createId: function() {
        return String(500000000 + this._counter++);
    },

    broadcast: function(message) {
        this.forEachConnection(function(connection) {
            connection.send(message);
        });
    },

    onRequestStatus: function(status_callback) {
        this.status_callback = status_callback;
    }
});

WS.WebSocketConnection = Connection.extend<ConnectionClass>({
    init: function(id, connection, server, request) {
        var self = this;

        this._super(id, connection, server, request);

        this.alive = true;
        this.ip = request ? NetGuard.netKey(NetGuard.clientIp(request)) : 'unknown';
        this.source = NetGuard.source(request);
        var take = NetGuard.bucket(40, 160);
        // Wer sich nicht anmeldet, fliegt raus.
        this.helloTimer = setTimeout(function() { self.close('No handshake'); }, 15000);
        this._connection.on('error', function(error) { logger().info('Socket error: ' + error.message); });
        this._connection.on('pong', function() { self.alive = true; });

        this._connection.on('message', function(data, isBinary) {
            self.alive = true;
            if(!self.listen_callback || self.closed) {
                return;
            }
            if(!take(1)) {
                self.closed = true;
                self.close('Too many messages');
                return;
            }

            if(isBinary) {
                self.close('Binary websocket messages are not supported.');
                return;
            }

            try {
                self.listen_callback(JSON.parse(data.toString('utf8')));
            } catch(error: any) {
                if(error instanceof SyntaxError) {
                    self.close('Received message was not valid JSON.');
                } else {
                    logger().error('Message failed: ' + (error && error.stack || error));
                    self.close('Invalid message');
                }
            }
        });

        this._connection.on('close', function() {
            clearTimeout(self.helloTimer);
            self.closed = true;
            if(self.close_callback) {
                self.close_callback();
            }
            self._server.removeConnection(self.id);
        });

        this._connection.on('error', function(error) {
            if(self._server.error_callback) {
                self._server.error_callback(error);
            } else {
                logger().error(error);
            }
        });
    },

    send: function(message) {
        this.sendUTF8(JSON.stringify(message));
    },

    checkAlive: function() {
        if(!this.alive) {
            logger().info('Dropping unresponsive connection ' + this.id);
            this._connection.terminate();
            return;
        }
        this.alive = false;
        if(this._connection.readyState === WebSocket.OPEN) {
            this._connection.ping();
        }
    },

    sendUTF8: function(data) {
        if(this._connection.bufferedAmount > MAX_BUFFERED_BYTES) {
            this._connection.terminate();
            return;
        }
        if(this._connection.readyState === WebSocket.OPEN) {
            this._connection.send(data);
        }
    }
});
