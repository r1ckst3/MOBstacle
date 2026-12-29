'use strict';

process.umask(0o077);

(require('./server/bootstrap.cts') as import('./server/bootstrap.cts').Api).start().catch(function(error: unknown) {
    console.error('[Mobstacle] Fatal startup error:', error);
    process.exitCode = 1;
});
