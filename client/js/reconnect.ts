const KEY = 'bq-resume',
    RETRY_MS = 3000,
    MIN_SESSION_MS = 20000,
    loadedAt = Date.now();
let timer: ReturnType<typeof setInterval> | null = null,
    wasHidden = false,
    attempt: (() => void) | null = null;

// Nach dem Entsperren sofort versuchen, nicht erst beim naechsten Takt.
function resume() {
    if(document.hidden) {
        wasHidden = true;
    } else if(attempt) {
        attempt();
    }
}
document.addEventListener('visibilitychange', resume);
window.addEventListener('online', resume);

function read(): {name?: string; at: number} | null {
    try {
        const value = JSON.parse(sessionStorage.getItem(KEY) as string);
        sessionStorage.removeItem(KEY);
        return value;
    } catch(error) {
        return null;
    }
}

function reload(name: string): void {
    try {
        sessionStorage.setItem(KEY, JSON.stringify({name: name, at: Date.now()}));
    } catch(error) {
        // ohne Speicher trotzdem neu laden (dann ueber den Startbildschirm)
    }
    window.location.reload();
}

export default {
    // Neu laden und mit diesem Namen direkt wieder beitreten.
    reload: reload,

    // Gibt true zurueck, wenn automatisch neu verbunden wird.
    // expected: der Server hat den Neustart angekuendigt (Schiffsreise).
    start: function(name: string, expected?: boolean): boolean {
        if(timer) { return true; }
        // Schutz vor Neuladeschleifen: kurz nach dem Start nur, wenn das Geraet weg war oder der Neustart angekuendigt ist.
        if(!name || !('fetch' in window && window.fetch) || (!expected && !wasHidden && Date.now() - loadedAt < MIN_SESSION_MS)) { return false; }
        attempt = function() {
            if(document.hidden) { return; }
            fetch('/health', {cache: 'no-store'}).then(function(response) {
                if(response.ok && timer) {
                    clearInterval(timer);
                    timer = null;
                    attempt = null;
                    reload(name);
                }
            }).catch(function() {});
        };
        timer = setInterval(attempt, RETRY_MS);
        return true;
    },

    takeName: function(): string | null {
        const value = read();
        return value && value.name && Date.now() - value.at < 60000 ? value.name : null;
    }
};
