// Sprache je Spieler (Deutsch ist Standard). Deutsch: es wird nichts angefasst. Englisch: ein Beobachter
// uebersetzt Texte und Attribute, sobald sie ins Dokument kommen; die deutschen Originale werden gemerkt.
// Leinwand-Namen und prompt/alert rufen tr() selbst auf.
import {createTranslator} from './translate.js';
import dictionary from './en/index.js';

export type Language = 'de' | 'en';

const KEY = 'bq-lang';
const ATTRIBUTES = ['title', 'placeholder', 'aria-label', 'alt', 'href'];
// Nie uebersetzen: Spielernamen, Spielerchat und frei geschriebene Texte.
const NEVER = '[data-notranslate], #playername, .story-narrative, .story-title, .story-choice-title, .story-choice-box button, script, style';
// Hier stehen Spielernamen neben festen Woertern.
const NAMES = '.bq-chess-name, .bq-bj-name, .bq-pk-name';
const FIXED = /^(Du|Bank|frei)\b|\((Weiß|Schwarz)\)$/;

export const translate = createTranslator(dictionary);

function stored(): Language {
    try { return window.localStorage.getItem(KEY) === 'en' ? 'en' : 'de'; } catch(error) { return 'de'; }
}

let language: Language = typeof window === 'undefined' ? 'de' : stored();

export const getLanguage = (): Language => language;

export function tr(text: string): string {
    return language === 'en' && text ? translate(text) ?? text : text;
}

type Memory = {german: string; shown: string};
const texts = new WeakMap<Text, Memory>();
const attributes = new WeakMap<Element, Record<string, Memory>>();

// Liefert, was jetzt angezeigt werden soll, und merkt sich das deutsche Original.
function next(memory: Memory | undefined, current: string): Memory {
    const german = memory && memory.shown === current ? memory.german : current;
    return {german, shown: tr(german)};
}

function text(node: Text) {
    const parent = node.parentElement;
    if(!parent || parent.closest(NEVER) || (parent.closest(NAMES) && !FIXED.test(node.data.trim()) && !texts.has(node))) { return; }
    const memory = next(texts.get(node), node.data);
    texts.set(node, memory);
    if(memory.shown !== node.data) { node.data = memory.shown; }
}

function attribute(element: Element, name: string) {
    const value = element.getAttribute(name);
    if(value === null || element.closest('[data-notranslate]')) { return; }
    const known = attributes.get(element) || {};
    const memory = next(known[name], value);
    known[name] = memory;
    attributes.set(element, known);
    if(memory.shown !== value) { element.setAttribute(name, memory.shown); }
}

// Uebersetzt (oder stellt wieder her) alles unterhalb von root, sofort.
export function apply(root: Node) {
    if(root.nodeType === 3) { text(root as Text); return; }
    if(root.nodeType !== 1) { return; }
    const element = root as Element;
    ATTRIBUTES.forEach((name) => attribute(element, name));
    element.childNodes.forEach(apply);
}

let observer: MutationObserver | null = null;

function watch() {
    if(observer || typeof MutationObserver === 'undefined') { return; }
    observer = new MutationObserver((records) => {
        for(const record of records) {
            if(record.type === 'characterData') { text(record.target as Text); }
            else if(record.type === 'attributes') { attribute(record.target as Element, record.attributeName!); }
            else { record.addedNodes.forEach(apply); }
        }
    });
    observer.observe(document.documentElement, {subtree: true, childList: true, characterData: true,
        attributes: true, attributeFilter: ATTRIBUTES});
}

function markButtons() {
    document.querySelectorAll('#bq-lang button').forEach((button) => {
        button.setAttribute('aria-pressed', String(button.getAttribute('data-lang') === language));
    });
}

export function setLanguage(value: Language) {
    language = value === 'en' ? 'en' : 'de';
    try { window.localStorage.setItem(KEY, language); } catch(error) { /* ohne Speicher gilt die Wahl bis zum Neuladen */ }
    document.documentElement.setAttribute('data-lang', language);
    markButtons();
    if(language === 'en') { watch(); } else if(observer) { observer.disconnect(); observer = null; }
    apply(document.documentElement);
}

// Spielerchat bleibt, wie er geschrieben wurde; alles andere in der Blase wird sofort uebersetzt,
// damit die Blase gleich in der richtigen Breite sitzt.
export function markBubble(element: Element | null | undefined, typed: unknown) {
    if(!element || !element.setAttribute) { return; }
    if(typed) { element.setAttribute('data-notranslate', ''); }
    else {
        element.removeAttribute('data-notranslate');
        if(language === 'en') { apply(element); }
    }
}

// Umschalter im Pergament der Startseite.
export function start() {
    const host = document.querySelector && document.querySelector('#parchment .parchment-middle');
    if(!host || document.getElementById('bq-lang')) { return; }
    const box = document.createElement('div');
    box.id = 'bq-lang';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Sprache / Language');
    box.setAttribute('data-notranslate', '');
    ([['de', 'Deutsch'], ['en', 'English']] as const).forEach(([code, label]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.setAttribute('data-lang', code);
        button.setAttribute('lang', code);
        button.addEventListener('click', (event) => { event.stopPropagation(); setLanguage(code); });
        box.appendChild(button);
    });
    host.insertBefore(box, host.firstChild);
    markButtons();
    if(language === 'en') { setLanguage('en'); }
}
