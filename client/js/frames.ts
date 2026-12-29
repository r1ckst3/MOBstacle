// Eine gemeinsame Bildschleife fuer Spiel, Nacht, Wetter und Nebel. Auf schnellen Bildschirmen (120 Hz und mehr)
// zeichnet sie nur jedes n-te Bild: so bleiben die Abstaende gleich, anders als bei einer festen Zeitschranke.
type Step = () => void;

let queue: Step[] = [], waiting = false, last = 0, skipped = 0, every = 1;
const gaps: number[] = [];

// Nach einem Wechsel in den Hintergrund ist die naechste Pause kein Haenger.
if(typeof document !== 'undefined') { document.addEventListener('visibilitychange', () => { last = 0; }); }

// Bildschirmtakt in ms -> nur jedes wievielte Bild; mindestens rund 55 je Sekunde bleiben.
export function divisor(gap: number): number {
    return Math.max(1, Math.floor(1000 / 60 / gap + 0.25));
}

function pulse(now: number) {
    const gap = now - last;
    // Lange Haenger bei sichtbarer Seite landen ueber error-report im Server-Log.
    if(last > 0 && gap > 3000 && typeof document !== 'undefined' && !document.hidden) {
        setTimeout(() => { throw new Error('Haenger ' + (gap / 1000).toFixed(1) + ' s'); }, 0);
    }
    last = now;
    // Pausen (Tab im Hintergrund) zaehlen nicht; der Median uebersieht einzelne Ruckler.
    if(gap > 0 && gap < 100) {
        gaps.push(gap);
        if(gaps.length > 30) { gaps.shift(); }
        if(gaps.length >= 10) { every = divisor([...gaps].sort((a, b) => a - b)[gaps.length >> 1]!); }
    }
    skipped += 1;
    if(skipped < every) { requestAnimationFrame(pulse); return; }
    skipped = 0;
    waiting = false;
    const due = queue;
    queue = [];
    for(const step of due) {
        // ein Fehler darf die anderen Schleifen nicht anhalten
        try { step(); }
        catch(error) { setTimeout(() => { throw error; }, 0); }
    }
}

// Wie requestAnimationFrame: ein Schritt beim naechsten gezeichneten Bild.
export default function nextFrame(step: Step) {
    queue.push(step);
    if(!waiting) {
        waiting = true;
        requestAnimationFrame(pulse);
    }
}
