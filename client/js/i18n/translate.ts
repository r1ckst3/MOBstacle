// Uebersetzt deutschen Text ins Englische. Schluessel ist der deutsche Text selbst.
// Schluessel mit Platzhaltern sind Muster fuer zusammengesetzte Meldungen:
//   {n} {m}   Zahl
//   {$name}   bleibt unveraendert (Spielernamen); {$names} ist eine Aufzaehlung, nur "und" wird "and"
//   {x}       wird seinerseits uebersetzt, falls bekannt (Gegenstand, Figur, Teilsatz)
export type Dictionary = Record<string, string>;
export type Translate = (text: string) => string | null;

const PLACEHOLDER = /\{(\$?[a-z]\w*)\}/g;
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function createTranslator(dictionary: Dictionary): Translate {
    const exact = new Map<string, string>();
    const patterns: {regex: RegExp; names: string[]; english: string; weight: number}[] = [];
    for(const [german, english] of Object.entries(dictionary)) {
        const key = squash(german);
        if(!key.match(PLACEHOLDER)) { exact.set(key, english); continue; }
        const names: string[] = [];
        let source = '', last = 0;
        for(const match of key.matchAll(PLACEHOLDER)) {
            const name = match[1]!;
            names.push(name);
            source += escape(key.slice(last, match.index)) + (/^[nm]\d*$/.test(name) ? '(\\d+)' : '(.+?)');
            last = match.index + match[0].length;
        }
        source += escape(key.slice(last));
        patterns.push({regex: new RegExp('^' + source + '$'), names, english, weight: key.replace(PLACEHOLDER, '').length});
    }
    // Das Muster mit dem meisten festen Text gewinnt.
    patterns.sort((a, b) => b.weight - a.weight);

    function find(key: string, depth: number): string | null {
        const known = exact.get(key);
        if(known !== undefined) { return known; }
        if(depth > 6) { return null; }
        for(const pattern of patterns) {
            const match = pattern.regex.exec(key);
            if(!match) { continue; }
            const values: Record<string, string> = {};
            pattern.names.forEach((name, i) => {
                const value = match[i + 1]!;
                values[name] = name === '$names' ? value.replace(/ und /g, ' and ') : name.startsWith('$') || /^[nm]\d*$/.test(name) ? value : find(value, depth + 1) ?? value;
            });
            return pattern.english.replace(PLACEHOLDER, (all, name: string) => values[name] ?? all);
        }
        // Der Server haengt Saetze aneinander: beide Haelften muessen fuer sich bekannt sein.
        for(const gap of key.matchAll(/(?<=[.!?…“"]) /g)) {
            const head = find(key.slice(0, gap.index), depth + 1);
            if(head === null) { continue; }
            const tail = find(key.slice(gap.index + 1), depth + 1);
            if(tail !== null) { return head + ' ' + tail; }
        }
        return null;
    }

    return function(text: string) {
        const key = squash(String(text));
        if(!key) { return null; }
        const english = find(key, 0);
        if(english === null) { return null; }
        return /^\s*/.exec(text)![0] + english + /\s*$/.exec(text)![0];
    };
}
