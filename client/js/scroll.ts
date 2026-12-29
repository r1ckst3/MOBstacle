// Gemeinsames fuer die Spielfenster auf der Schriftrolle (css/scroll.css):
// das rote Lesezeichen mit dem "i" und das Regelblatt, das es aufrollt.

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
    const node = document.createElement(tag);
    if(className) { node.className = className; }
    if(text !== undefined) { node.textContent = text; }
    return node;
}

/** Schliesst das offene Regelblatt; false, wenn keines offen war. */
export function closeRules() {
    const open = document.querySelector('.bq-bj-rules');
    open?.remove();
    return Boolean(open);
}

export function showRules(host: HTMLElement, title: string, entries: [string, string][]) {
    closeRules();
    const veil = element('div', 'bq-bj-rules'), scroll = element('div', 'bq-bj-scroll'), text = element('div', 'bq-bj-ruletext');
    text.appendChild(element('h2', '', title));
    const list = element('dl');
    for(const [term, line] of entries) {
        list.appendChild(element('dt', '', term));
        list.appendChild(element('dd', '', line));
    }
    text.appendChild(list);
    const done = element('button', 'bq-bj-button bq-bj-close-rules', 'Schließen');
    done.type = 'button';
    done.addEventListener('click', event => { event.stopPropagation(); closeRules(); });
    text.appendChild(done);
    scroll.appendChild(text);
    veil.appendChild(scroll);
    veil.addEventListener('click', event => { event.stopPropagation(); closeRules(); });
    scroll.addEventListener('click', event => event.stopPropagation());
    host.appendChild(veil);
}

export function infoRibbon(action: () => void) {
    const node = element('button', 'bq-info');
    node.type = 'button';
    node.title = 'Spielregeln';
    node.setAttribute('aria-label', 'Spielregeln');
    node.appendChild(element('span', 'top'));
    node.appendChild(element('span', 'bottom'));
    node.addEventListener('click', event => { event.stopPropagation(); action(); });
    return node;
}
