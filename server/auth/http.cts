'use strict';

import type {IncomingMessage, ServerResponse, OutgoingHttpHeaders} from 'http';
import type {AuthError, AuthInput, Policy, PublicSession} from '../types/auth.cts';
type Auth = import('./player-auth.cts').Api['PlayerAuth']['prototype'];
type Progress = import('../persistence/account-progress.cts').Api['AccountProgress']['prototype'];

var PlayerAuthModule = require('./player-auth.cts') as import('./player-auth.cts').Api,
    AccountProgress = (require('../persistence/account-progress.cts') as import('../persistence/account-progress.cts').Api).AccountProgress;

function sendJson(response: ServerResponse, statusCode: number, payload: unknown, extraHeaders?: OutgoingHttpHeaders) {
    var headers = Object.assign({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY'
    }, extraHeaders || {});
    response.writeHead(statusCode, headers);
    response.end(JSON.stringify(payload));
}

function readJson(request: IncomingMessage) {
    return new Promise(function(resolve, reject) {
        var chunks: Buffer[] = [], size = 0, finished = false;
        request.on('data', function(chunk: Buffer) {
            if(finished) { return; }
            size += chunk.length;
            if(size > 32 * 1024) {
                finished = true;
                reject(Object.assign(new Error('Die Anfrage ist zu groß.'), {statusCode: 413}));
                request.destroy();
                return;
            }
            chunks.push(chunk);
        });
        request.on('end', function() {
            if(finished) { return; }
            finished = true;
            try {
                var value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
                if(!value || typeof value !== 'object' || Array.isArray(value)) { throw new Error('JSON object expected'); }
                resolve(value);
            }
            catch(error) { reject(Object.assign(new Error('Ungültiges JSON.'), {statusCode: 400})); }
        });
        request.on('error', reject);
    });
}

function requestIp(request: IncomingMessage) {
    var NetGuard = require('../js/net-guard.cts') as import('../js/net-guard.cts').Api;
    return NetGuard.netKey(NetGuard.clientIp(request));
}

function secureRequest(request: IncomingMessage) {
    return request.headers['x-forwarded-proto'] === 'https' || Boolean((request.socket as {encrypted?: boolean}).encrypted);
}

function originAllowed(request: IncomingMessage) {
    var origin = request.headers.origin,
        host = request.headers.host;
    if(!origin || !host) { return true; }
    try { return new URL(origin).host === host; }
    catch(error) { return false; }
}

function sessionCookie(token: unknown, maxAge: number, secure: boolean) {
    return PlayerAuthModule.SESSION_COOKIE + '=' + encodeURIComponent((token || '') as string) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + String(maxAge || 0) + (secure ? '; Secure' : '');
}

async function publicSession(session: PublicSession | null, policy: Policy, progress: Progress, initializeProgress: boolean) {
    var achievements: unknown = null;
    if(session && session.character && progress) {
        achievements = initializeProgress ?
            await progress.ensureAchievements(session.character.id) :
            await progress.getAchievements(session.character.id);
    }
    return {
        loggedIn: Boolean(session),
        accessMode: policy.accessMode,
        registrationEnabled: policy.registrationEnabled,
        user: session ? session.user : null,
        character: session ? session.character : null,
        progress: session ? {achievements: achievements} : null
    };
}

function accountsDisabledError(response: ServerResponse) {
    sendJson(response, 403, {
        error: 'Dieser Server erlaubt nur den Zugang mit Namen.',
        code: 'ACCOUNTS_DISABLED'
    });
}

function createPlayerAuthHandler(options?: {auth?: Auth; progress?: Progress}) {
    options = options || {};
    var auth = options.auth as Auth,
        progress: Progress;
    if(!auth) { throw new Error('Player auth HTTP requires PlayerAuth.'); }
    progress = options.progress || new AccountProgress({postgres: auth.services.postgres});

    async function requireAccountSession(request: IncomingMessage) {
        var policy = await auth.getPolicy(), session;
        if(!policy.accountsEnabled) {
            var disabled = new Error('Konten sind abgeschaltet.') as AuthError;
            disabled.statusCode = 403;
            disabled.code = 'ACCOUNTS_DISABLED';
            throw disabled;
        }
        session = await auth.getSessionFromCookieHeader(request.headers.cookie, true);
        if(!session || !session.character) {
            var error = new Error('Melde dich an, um den Fortschritt abzugleichen.') as AuthError;
            error.statusCode = 401;
            error.code = 'ACCOUNT_REQUIRED';
            throw error;
        }
        return {policy: policy, session: session};
    }

    async function handle(request: IncomingMessage, response: ServerResponse, pathname: string) {
        var body, policy, session, rate, result, state, achievements;
        try {
            if(request.method !== 'GET' && request.method !== 'HEAD' && !originAllowed(request)) {
                sendJson(response, 403, {error: 'Diese Anfrage kommt von einer nicht erlaubten Adresse.', code: 'ORIGIN_NOT_ALLOWED'});
                return;
            }

            if(request.method === 'GET' && pathname === '/api/auth/policy') {
                policy = await auth.getPolicy();
                sendJson(response, 200, policy);
                return;
            }

            if(request.method === 'GET' && pathname === '/api/auth/session') {
                policy = await auth.getPolicy();
                session = policy.accountsEnabled ? await auth.getSessionFromCookieHeader(request.headers.cookie, true) : null;
                sendJson(response, 200, await publicSession(session, policy, progress, false));
                return;
            }

            if(request.method === 'POST' && pathname === '/api/auth/register') {
                rate = await auth.consumeRateLimit('register', requestIp(request), 5, 10 * 60);
                if(!rate.allowed) {
                    sendJson(response, 429, {error: 'Zu viele Registrierungsversuche. Bitte später noch einmal versuchen.', retryAfter: rate.retryAfter});
                    return;
                }
                body = await readJson(request) as AuthInput;
                result = await auth.register(body, (require('../js/identity.cts') as import('../js/identity.cts').Api).deviceId(request.headers.cookie));
                policy = await auth.getPolicy();
                sendJson(response, 201, await publicSession(result, policy, progress, true), {
                    'Set-Cookie': sessionCookie(result.token, result.expiresIn, secureRequest(request))
                });
                return;
            }

            if(request.method === 'POST' && pathname === '/api/auth/login') {
                policy = await auth.getPolicy();
                if(!policy.accountsEnabled) {
                    accountsDisabledError(response);
                    return;
                }
                rate = await auth.consumeRateLimit('login', requestIp(request), 8, 10 * 60);
                if(!rate.allowed) {
                    sendJson(response, 429, {error: 'Zu viele Anmeldeversuche. Bitte später noch einmal versuchen.', retryAfter: rate.retryAfter});
                    return;
                }
                body = await readJson(request) as AuthInput;
                // zusaetzlich je Konto, grosszuegig: sonst verteilt sich das Raten auf viele Adressen
                rate = await auth.consumeRateLimit('login-user', String(body.username || '').trim().toLowerCase(), 30, 10 * 60);
                if(!rate.allowed) {
                    sendJson(response, 429, {error: 'Zu viele Anmeldeversuche. Bitte später noch einmal versuchen.', retryAfter: rate.retryAfter});
                    return;
                }
                result = await auth.login(body);
                sendJson(response, 200, await publicSession(result, policy, progress, false), {
                    'Set-Cookie': sessionCookie(result.token, result.expiresIn, secureRequest(request))
                });
                return;
            }

            if(request.method === 'POST' && pathname === '/api/auth/progress/achievements') {
                state = await requireAccountSession(request);
                rate = await auth.consumeRateLimit('achievement-sync', String(state.session.user.id), 120, 60);
                if(!rate.allowed) {
                    sendJson(response, 429, {error: 'Zu viele Speichervorgänge. Bitte gleich noch einmal versuchen.', retryAfter: rate.retryAfter});
                    return;
                }
                // Erfolge zaehlt nur noch der Spielserver: Angaben des Browsers werden nicht uebernommen.
                achievements = await progress.ensureAchievements(state.session.character.id);
                sendJson(response, 200, {achievements: achievements});
                return;
            }

            if(request.method === 'GET' && pathname === '/api/auth/progress/achievements') {
                state = await requireAccountSession(request);
                achievements = await progress.getAchievements(state.session.character.id);
                sendJson(response, 200, {achievements: achievements});
                return;
            }

            if(request.method === 'POST' && pathname === '/api/auth/logout') {
                await auth.destroySessionFromCookieHeader(request.headers.cookie);
                policy = await auth.getPolicy();
                sendJson(response, 200, await publicSession(null, policy, progress, false), {
                    'Set-Cookie': sessionCookie('', 0, secureRequest(request))
                });
                return;
            }

            sendJson(response, 404, {error: 'Diese Anmeldefunktion gibt es nicht.'});
        } catch(caught) {
            var error = caught as AuthError;
            if(!error.statusCode) {
                console.error('[Mobstacle] Player auth request failed:', error && error.stack ? error.stack : error);
            }
            // ohne statusCode ist es ein interner Fehler (z. B. Datenbank): nichts davon an den Browser
            sendJson(response, error.statusCode || 500, {
                error: error.statusCode ? error.message : 'Bei der Anmeldung ist ein Fehler aufgetreten.',
                code: error.statusCode && error.code || undefined
            });
        }
    }

    return function playerAuthHandler(request: IncomingMessage, response: ServerResponse) {
        var pathname = String(request.url || '/').split('?')[0];
        if(pathname!.indexOf('/api/auth/') !== 0) { return false; }
        handle(request, response, pathname!).catch(function(error) {
            console.error('[Mobstacle] Player auth HTTP:', error && error.stack ? error.stack : error);
            if(!response.headersSent) {
                sendJson(response, 500, {error: 'Bei der Anmeldung ist ein Fehler aufgetreten.'});
            } else {
                response.end();
            }
        });
        return true;
    };
}

exports.createPlayerAuthHandler = createPlayerAuthHandler;

export type Api = {
    createPlayerAuthHandler: typeof createPlayerAuthHandler;
};
