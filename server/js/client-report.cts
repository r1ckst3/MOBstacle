'use strict';
// Fehlermeldungen aus dem Browser: nur eigene Seite, begrenzt, als eine Zeile ins Log.
type Request = import('node:http').IncomingMessage;
type Response = import('node:http').ServerResponse;
var NetGuard = require('./net-guard.cts') as import('./net-guard.cts').Api;

var MAX_BYTES = 2048;

function reply(response: Response, status: number, done?: () => void): void {
    response.writeHead(status, {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Connection': status === 204 ? 'keep-alive' : 'close'});
    response.end(done);
}

// Steuer-, Format- (auch Richtungswechsel) und Zeilentrennzeichen werden zu Leerzeichen.
function oneLine(text: unknown) {
    return String(text).replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ').trim().slice(0, 600);
}

function handle(request: Request, response: Response, log: {info(message: string): void}): void {
    if(request.method !== 'POST') { return reply(response, 405); }
    if(!NetGuard.originAllowed(request)) { return reply(response, 403); }
    var ip = NetGuard.clientIp(request);
    if(!NetGuard.limit('report', ip, 0.05, 5) || !NetGuard.limit('report-all', '', 0.5, 30)) {
        return reply(response, 429);
    }

    var chunks: Buffer[] = [], size = 0, finished = false;
    function tooLarge() {
        finished = true;
        reply(response, 413, function() { request.destroy(); });
    }
    if(Number(request.headers['content-length']) > MAX_BYTES) { return tooLarge(); }

    request.on('data', function(chunk: Buffer) {
        if(finished) { return; }
        size += chunk.length;
        if(size > MAX_BYTES) { return tooLarge(); }
        chunks.push(chunk);
    });
    request.on('end', function() {
        if(finished) { return; }
        var text = oneLine(Buffer.concat(chunks).toString('utf8'));
        if(text) { log.info('Client-Fehler [' + ip + '] ' + text); }
        reply(response, 204);
    });
    request.on('error', function() { finished = true; });
}

const api = {handle: handle, oneLine: oneLine};
module.exports = api;
export type Api = typeof api;
