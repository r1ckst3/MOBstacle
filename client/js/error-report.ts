// Kurze Fehlermeldungen an den eigenen Server, hoechstens drei je Seitenaufruf.
(function() {
    'use strict';
    var MAX_REPORTS = 3, sent = 0, seen: Record<string, boolean> = {};

    function report(message: string) {
        // Abfrageteile aus Adressen entfernen, kurz halten, nichts doppelt.
        var text = String(message).replace(/\?[^\s:)]*/g, '').slice(0, 500);
        if(sent >= MAX_REPORTS || !window.fetch || Object.prototype.hasOwnProperty.call(seen, text)) { return; }
        seen[text] = true;
        sent += 1;
        try {
            // Modus "cors" (Standard) beibehalten: nur so kommt trotz no-referrer ein Origin mit.
            window.fetch('/client-error', {method: 'POST', body: text, keepalive: true, referrerPolicy: 'same-origin'}).catch(function() {});
        } catch(error) {}
    }

    window.addEventListener('error', function(event) {
        report('error: ' + event.message + ' @ ' + event.filename + ':' + event.lineno + ':' + event.colno);
    });
    window.addEventListener('unhandledrejection', function(event) {
        var reason = event.reason as {stack?: string; message?: string} | null | undefined;
        report('rejection: ' + (reason && (reason.stack || reason.message) || reason));
    });
})();
