// Bildschirm beim Spielen anlassen. Gibt es nur im sicheren Kontext (HTTPS oder localhost);
// ueber reines HTTP im Heimnetz passiert stillschweigend nichts.
let lock: WakeLockSentinel | null = null,
    wanted = false,
    pending = false;

function request(): void {
    if(!wanted || lock || pending || document.hidden || !navigator.wakeLock) { return; }
    pending = true;
    navigator.wakeLock.request('screen').then(function(sentinel) {
        pending = false;
        if(!wanted) {
            sentinel.release().catch(function() {});
            return;
        }
        lock = sentinel;
        sentinel.addEventListener('release', function() {
            if(lock === sentinel) { lock = null; }
        });
    }, function() {
        pending = false;
    });
}

// Das System gibt die Sperre beim Sperren/Wechseln frei; danach neu holen.
document.addEventListener('visibilitychange', request);
document.addEventListener('pointerup', request, true);

export default {
    enable: function(): void {
        wanted = true;
        request();
    },

    disable: function(): void {
        const current = lock;
        wanted = false;
        lock = null;
        if(current) { current.release().catch(function() {}); }
    }
};
