// Einstellungen "Grafik": Stufe und einzelne Effekte, im Browser gespeichert. Knopf und Fenster gibt es schon auf dem
// Startbildschirm; bedienbar mit Maus, Finger und Tastatur (Pfeile, Leertaste, Tab, Escape).
import type {Quality} from './types.js';

export type Mode = 'auto' | Quality;
export interface Choice {
    mode: Mode;
    /** Kurznamen abgewaehlter Effekte. */
    off: string[];
}
export interface EffectName {
    id: string;
    label: string;
    minQuality: Quality;
}
export interface Status {
    /** Stufe, die gerade gezeigt wird. */
    quality: Quality;
    /** false: dieses Geraet kann die Effekte nicht zeigen; null: noch nicht versucht. */
    supported: boolean | null;
    failed: readonly string[];
}

const KEY = 'bq-gfx', STEPS = ['Aus', 'Niedrig', 'Mittel', 'Hoch'] as const,
    MODES: readonly (readonly [Mode, string])[] = [['auto', 'Automatisch'], [0, 'Aus'], [1, 'Niedrig'], [2, 'Mittel'], [3, 'Hoch']];

/** Gespeichertes ungeprueft annehmen waere riskant: alles Unbekannte faellt auf die Vorgabe zurueck. */
export function parseChoice(text: string | null | undefined): Choice {
    let raw: {mode?: unknown; off?: unknown} = {};
    try { raw = JSON.parse(text || '{}') as typeof raw || {}; } catch { /* beschaedigt */ }
    const mode = MODES.find(([value]) => value === raw.mode)?.[0] ?? 'auto',
        off = Array.isArray(raw.off) ? raw.off.filter((id): id is string => typeof id === 'string' && /^[a-z]{1,20}$/.test(id)).slice(0, 40) : [];
    return {mode, off: Array.from(new Set(off))};
}

export function loadChoice(): Choice {
    try { return parseChoice(window.localStorage.getItem(KEY)); } catch { return parseChoice(null); }
}

export function saveChoice(choice: Choice): void {
    try { window.localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* privater Modus: gilt nur fuer diesmal */ }
}

/** Startstufe bei "Automatisch"; hoeher geht es erst nach einer Messung. */
export function startQuality(mode: Mode, handheld: boolean): Quality {
    return mode === 'auto' ? handheld ? 3 : 2 : mode;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, id?: string, text?: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if(id) { element.id = id; }
    if(text) { element.textContent = text; }
    return element;
}

export default class Options {
    choice: Choice = loadChoice();
    readonly button: HTMLButtonElement;
    readonly panel: HTMLElement;
    private readonly note: HTMLElement;
    private readonly list: HTMLElement;
    private readonly modes: HTMLInputElement[] = [];
    private boxes: HTMLInputElement[] = [];
    private names: EffectName[] = [];
    private readonly effects: () => Promise<EffectName[]>;
    private readonly changed: (choice: Choice) => void;
    private status: Status = {quality: 0, supported: null, failed: []};

    constructor(effects: () => Promise<EffectName[]>, changed: (choice: Choice) => void) {
        this.effects = effects;
        this.changed = changed;
        const button = this.button = make('button', 'bq-gfx-button', 'Grafik');
        button.type = 'button';
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-expanded', 'false');
        button.addEventListener('click', event => {
            event.stopPropagation();
            this.toggle();
        });

        const panel = this.panel = make('section', 'bq-gfx-panel'), box = make('div', 'bq-gfx-box'), close = make('button', 'bq-gfx-close', '×'),
            steps = make('fieldset'), effectsBox = make('fieldset');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-labelledby', 'bq-gfx-title');
        panel.hidden = true;
        close.type = 'button';
        close.setAttribute('aria-label', 'Grafik-Einstellungen schließen');
        close.addEventListener('click', () => this.close());
        steps.className = 'bq-gfx-steps';
        steps.appendChild(make('legend', undefined, 'Stufe'));
        for(const [mode, text] of MODES) {
            const input = this.option(steps, 'radio', text);
            input.name = 'bq-gfx-mode';
            input.value = String(mode);
            input.addEventListener('change', () => { if(input.checked) { this.update({...this.choice, mode}); } });
            this.modes.push(input);
        }
        this.note = make('p', 'bq-gfx-note');
        this.note.setAttribute('aria-live', 'polite');
        effectsBox.appendChild(make('legend', undefined, 'Effekte'));
        this.list = make('div', 'bq-gfx-effects');
        effectsBox.appendChild(this.list);
        box.append(close, make('h2', 'bq-gfx-title', 'Grafik'), steps, this.note, effectsBox);
        panel.appendChild(box);
        // Klick neben das Fenster schliesst; nichts davon darf beim Spiel ankommen (Laufen, Chat, Zaubern).
        panel.addEventListener('click', event => {
            event.stopPropagation();
            if(event.target === panel) { this.close(); }
        });
        panel.addEventListener('keydown', event => this.key(event));
        document.body.append(button, panel);
        this.refresh();
    }

    get isOpen(): boolean { return !this.panel.hidden; }

    private option(parent: HTMLElement, type: 'radio' | 'checkbox', text: string): HTMLInputElement {
        const label = make('label'), input = make('input');
        input.type = type;
        label.append(input, make('span', undefined, text));
        parent.appendChild(label);
        return input;
    }

    private key(event: KeyboardEvent): void {
        event.stopPropagation();
        if(event.key === 'Escape') {
            event.preventDefault();
            this.close();
        } else if(event.key === 'Tab') {
            // Fokus bleibt im Fenster; von der Auswahlgruppe zaehlt nur der gewaehlte Punkt.
            const stops = Array.from(this.panel.querySelectorAll<HTMLElement>('button, input:not(:disabled)'))
                    .filter(element => (element as HTMLInputElement).type !== 'radio' || (element as HTMLInputElement).checked),
                last = stops[stops.length - 1], from = event.shiftKey ? stops[0] : last;
            if(document.activeElement === from) {
                event.preventDefault();
                (event.shiftKey ? last : stops[0])?.focus();
            }
        }
    }

    toggle(): void { if(this.isOpen) { this.close(); } else { this.open(); } }

    open(): void {
        this.panel.hidden = false;
        this.button.setAttribute('aria-expanded', 'true');
        this.modes.find(input => input.checked)?.focus();
        if(!this.names.length) {
            this.effects().then(names => {
                this.names = names;
                this.boxes = names.map(({id, label}) => {
                    const input = this.option(this.list, 'checkbox', label);
                    input.value = id;
                    input.addEventListener('change', () => {
                        this.update({...this.choice, off: input.checked ? this.choice.off.filter(one => one !== id) : [...this.choice.off, id]});
                    });
                    return input;
                });
                this.refresh();
            }, () => { this.note.textContent = 'Die Effekte konnten nicht geladen werden.'; });
        }
    }

    close(): void {
        if(!this.isOpen) { return; }
        this.panel.hidden = true;
        this.button.setAttribute('aria-expanded', 'false');
        // Der Knopf darf den Fokus nicht behalten, sonst oeffnet die Leertaste im Spiel das Fenster wieder.
        (document.activeElement as HTMLElement | null)?.blur?.();
    }

    private update(choice: Choice): void {
        this.choice = choice;
        saveChoice(choice);
        this.changed(choice);
        this.refresh();
    }

    /** Meldung der Ebene: gezeigte Stufe und was nicht geht. */
    show(status: Status): void {
        this.status = status;
        this.refresh();
    }

    private refresh(): void {
        const {mode, off} = this.choice, {quality, supported, failed} = this.status, target = mode === 'auto' ? quality : mode;
        for(const input of this.modes) { input.checked = input.value === String(mode); }
        this.note.textContent = mode === 0 ? 'Das gewohnte Bild ohne Effekte.' :
            supported === false ? 'Dieses Gerät kann die Effekte nicht zeigen, das gewohnte Bild bleibt.' :
            mode === 'auto' ? 'Passt sich dem Gerät an.' + (supported ? ' Zurzeit: ' + STEPS[quality] + '.' : '') :
            mode === 3 ? 'Für gute Grafikkarten.' : mode === 1 ? 'Für Handy und Tablet.' : 'Für normale PCs.';
        this.boxes.forEach((input, n) => {
            const name = this.names[n]!, broken = failed.includes(name.id);
            input.checked = !off.includes(name.id) && !broken;
            input.disabled = mode === 0 || supported === false || broken;
            // blass: auf dieser Stufe nicht dabei, die Wahl bleibt aber gespeichert
            const early = supported !== false && (mode !== 'auto' || supported === true) && target < name.minQuality && mode !== 0;
            input.parentElement!.className = early ? 'later' : '';
            input.parentElement!.title = broken ? 'Läuft auf diesem Gerät nicht' : early ? 'Ab Stufe ' + STEPS[name.minQuality] : '';
        });
    }
}
