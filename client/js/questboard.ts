// Aufgabenjournal: Knopf mit der Zahl der Aufgaben, dahinter die Liste. Angenommen wird durch Ansprechen der Figur.
import GameClient from './gameclient.js';
import type {GameClient as Client} from './gameclient.js';
import type {JournalEntry} from '../../shared/js/protocol.js';

    'use strict';

    let entries: JournalEntry[] = [];

    function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string | null, text?: unknown) {
        var node = document.createElement(tag);
        if(className) { node.className = className; }
        if(text != null) { node.textContent = String(text); }
        return node;
    }

    // Eingaben auf Knopf und Fenster duerfen das Spiel nicht steuern.
    function shield(node: HTMLElement) {
        ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu'].forEach(function(type) {
            node.addEventListener(type, function(event) { event.stopPropagation(); });
        });
    }

    function mark(open: boolean) {
        var button = document.getElementById('bq-journalbutton');
        if(button) { button.classList.toggle('active', open); }
    }

    function close() {
        var panel = document.getElementById('bq-quests');
        if(panel) { panel.classList.remove('open'); }
        mark(false);
    }

    function ensurePanel() {
        var panel = document.getElementById('bq-quests');
        if(panel) { return panel; }
        panel = element('div');
        panel.id = 'bq-quests';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Aufgaben');
        shield(panel);
        panel.addEventListener('click', function(event) { if(event.target === panel) { close(); } });
        document.addEventListener('keydown', function(event: KeyboardEvent) { if(event.key === 'Escape') { close(); } });
        document.body.appendChild(panel);
        return panel;
    }

    function fill(panel: HTMLElement) {
        var box = element('div', 'bq-quest-box'), head = element('div', 'bq-quest-head'), list = element('div', 'bq-quest-list'),
            shut = element('button', 'bq-quest-small', 'Schließen');
        shut.type = 'button';
        shut.addEventListener('click', close);
        head.appendChild(element('span', '', 'Aufgabenjournal'));
        head.appendChild(shut);
        box.appendChild(head);
        if(!entries.length) { box.appendChild(element('div', 'bq-quest-text', 'Keine Aufgaben. Sprich Figuren mit Ausrufezeichen an.')); }
        entries.forEach(function([title, text, progress, reward, from, ready]) {
            var card = element('div', 'bq-quest-card' + (ready ? ' ready' : ''));
            card.appendChild(element('span', 'bq-quest-title', title));
            card.appendChild(element('span', 'bq-quest-from', from));
            card.appendChild(element('span', 'bq-quest-text', text));
            card.appendChild(element('span', 'bq-quest-reward', reward));
            card.appendChild(element('span', 'bq-quest-state', ready ? 'Erledigt! Hol dir die Belohnung.' : progress));
            list.appendChild(card);
        });
        box.appendChild(list);
        panel.replaceChildren(box);
    }

    function toggle() {
        var panel = ensurePanel();
        var open = panel.classList.toggle('open');
        mark(open);
        if(open) { fill(panel); }
    }

    function ensureButton() {
        var button = document.getElementById('bq-journalbutton');
        if(button) { return button; }
        button = element('button');
        button.id = 'bq-journalbutton';
        button.className = 'barbutton';
        button.title = 'Aufgaben';
        button.setAttribute('aria-label', 'Aufgaben');
        (button as HTMLButtonElement).type = 'button';
        shield(button);
        button.addEventListener('click', function() { button!.blur(); toggle(); });
        document.addEventListener('keydown', function(event: KeyboardEvent) {
            var target = event.target as HTMLElement | null;
            if(event.code === 'KeyJ' && !event.repeat && !(target && /^(INPUT|TEXTAREA)$/.test(target.tagName))) { toggle(); }
        });
        (document.getElementById('barbuttons') || document.body).prepend(button);
        return button;
    }

    function render(list: JournalEntry[]) {
        entries = list;
        var button = ensureButton(), panel = document.getElementById('bq-quests');
        button.replaceChildren.apply(button, list.length ? [element('b', '', String(list.length))] : []);
        button.classList.toggle('ready', list.some(function(entry) { return entry[5] === 1; }));
        if(panel && panel.classList.contains('open')) { fill(panel); }
    }

    GameClient.prototype.receiveQuestBoard = function(this: Client, data) {
        render(data[1]);
    };

export default {render: render, close: close};
