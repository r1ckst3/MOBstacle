'use strict';

type Options = {
    characterStore?: {flushAll(): Promise<unknown>} | null;
    services?: {close(): Promise<unknown>} | null;
    timeoutMs?: number | string;
    exit?: (code: number) => void;
    logger?: {log(message: string): void; error(message: string): void};
};

function createGracefulShutdown(options?: Options) {
    options = options || {};
    var characterStore = options.characterStore || null,
        services = options.services || null,
        timeoutMs = Number(options.timeoutMs || 5000),
        exit = options.exit || function(code: number) { process.exit(code); },
        logger = options.logger || console,
        shuttingDown = false;

    return async function gracefulShutdown(signal?: string) {
        var forceTimer: NodeJS.Timeout | undefined, exitCode = 0;
        if(shuttingDown) { return; }
        shuttingDown = true;

        logger.log('[Mobstacle] Shutdown requested (' + String(signal || 'shutdown') + '). Saving state...');
        forceTimer = setTimeout(function() {
            logger.error('[Mobstacle] Graceful shutdown exceeded the limit of ' + timeoutMs + 'ms.');
            exit(1);
        }, timeoutMs);
        if(forceTimer && typeof forceTimer.unref === 'function') { forceTimer.unref(); }

        try {
            if(characterStore) {
                await characterStore.flushAll();
            }
            if(services) {
                await services.close();
            }
            logger.log('[Mobstacle] Persistent state saved. Exiting.');
        } catch(error) {
            exitCode = 1;
            logger.error('[Mobstacle] Error during graceful shutdown: ' + (error && (error as Error).message ? (error as Error).message : error));
            if(services) {
                try { await services.close(); } catch(ignore) {}
            }
        } finally {
            clearTimeout(forceTimer);
            exit(exitCode);
        }
    };
}

function install(options?: Options) {
    var handler = createGracefulShutdown(options);
    process.once('SIGTERM', function() { handler('SIGTERM'); });
    process.once('SIGINT', function() { handler('SIGINT'); });
    return handler;
}

const api = {createGracefulShutdown, install};
module.exports = api;
export type Api = typeof api;
