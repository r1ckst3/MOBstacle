// Spielerzahl auf dem Startbildschirm und Anzeige der Warteschlange.
const REFRESH_MS = 3000;

function panel(): HTMLElement | null {
    return document.getElementById('bq-queue');
}

function showPopulation(data: {players: number; max: number; waiting: number}): void {
    const full = data.players >= data.max,
        text = 'Spieler: ' + data.players + '/' + data.max +
            (full ? ' – voll! Beim Start kommst du in die Warteschlange' +
                (data.waiting ? ' (' + data.waiting + ' warten)' : '') + '.' : '');
    document.querySelectorAll<HTMLElement>('.bq-population').forEach(function(line) {
        line.textContent = text;
        line.classList.toggle('full', full);
    });
}

export default {
    // Nur solange der Startbildschirm zu sehen ist.
    watch: function(): void {
        const leave = document.getElementById('bq-queue-leave');
        if(leave) { leave.addEventListener('click', function() { window.location.reload(); }); }
        function refresh() {
            if(!('fetch' in window && window.fetch) || document.hidden || !document.body.classList.contains('intro')) { return; }
            fetch('/population', {cache: 'no-store'}).then(function(response) {
                return response.ok ? response.json() : null;
            }).then(function(data) {
                if(data) { showPopulation(data); }
            }).catch(function() {});
        }
        refresh();
        setInterval(refresh, REFRESH_MS);
    },

    // Nachricht "queue:Platz:Anzahl" des Servers.
    update: function(message: string): void {
        const parts = message.split(':'), box = panel();
        if(!box) { return; }
        document.getElementById('bq-queue-place')!.textContent = 'Platz ' + parts[1] + ' von ' + parts[2];
        box.hidden = false;
    },

    hide: function(): void {
        const box = panel();
        if(box) { box.hidden = true; }
    }
};
