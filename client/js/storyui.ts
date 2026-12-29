// questboard: Aufgabenjournal, laedt so vor dem Spiel mit.
import GameClient from './gameclient.js';
import './questboard.js';
import './chessui.js';
import './memoryui.js';
import './bjui.js';
import './pokerui.js';
import './arenaui.js';
import type {GameClient as Client} from './gameclient.js';
import type {StoryStateView} from '../../shared/js/protocol.js';
var StoryProtocol = window.StoryProtocol;

    'use strict';

    var originalInit = GameClient.prototype.init,
        originalStoryDialogue = GameClient.prototype.receiveStoryDialogue;

    function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: unknown) {
        var node = document.createElement(tag);
        if(className) { node.className = className; }
        if(text != null) { node.textContent = String(text); }
        return node;
    }

    function ensureUi() {
        var panel = document.getElementById('story-tracker');
        if(panel) { return panel; }

        panel = element('div');
        panel.id = 'story-tracker';
        panel.setAttribute('aria-live', 'polite');
        panel.appendChild(element('div', 'story-head', 'Aufträge'));
        panel.appendChild(element('div', 'story-missions'));
        panel.appendChild(element('div', 'story-choices'));
        panel.appendChild(element('div', 'story-narrative'));
        var host = document.getElementById('canvasborder') || document.getElementById('container') || document.body;
        host.appendChild(panel);
        return panel;
    }

    function hasContent(panel: HTMLElement) {
        return panel.querySelector('.story-missions')!.childNodes.length > 0 ||
            panel.querySelector('.story-choices')!.childNodes.length > 0 ||
            panel.querySelector('.story-narrative')!.childNodes.length > 0;
    }

    function renderState(client: Pick<Client, 'sendMessage'>, payload: Partial<StoryStateView> | null | undefined) {
        var panel = ensureUi(),
            missions = panel.querySelector('.story-missions')!,
            choices = panel.querySelector('.story-choices')!,
            list = payload && Array.isArray(payload.missions) ? payload.missions : [],
            pending = payload && Array.isArray(payload.choices) ? payload.choices : [];

        while(missions.firstChild) { missions.removeChild(missions.firstChild); }
        while(choices.firstChild) { choices.removeChild(choices.firstChild); }

        list.forEach(function(mission) {
            var box = element('div', 'story-mission');
            box.appendChild(element('div', 'story-title', mission.title || mission.missionId || 'Auftrag'));
            if(mission.objective) { box.appendChild(element('div', 'story-objective', mission.objective)); }
            box.appendChild(element('div', 'story-progress', String(mission.progress || 0) + ' / ' + String(mission.amount || 1)));
            missions.appendChild(box);
        });

        pending.forEach(function(group) {
            var box = element('div', 'story-choice-box');
            box.appendChild(element('div', 'story-choice-title', (group.missionTitle || 'Entscheidung') + ':'));
            (Array.isArray(group.choices) ? group.choices : []).forEach(function(choice) {
                var button = element('button', '', choice.text || 'Wählen');
                button.type = 'button';
                button.onclick = function() {
                    var buttons = box.querySelectorAll('button');
                    for(var i = 0; i < buttons.length; i += 1) { buttons[i]!.disabled = true; }
                    client.sendMessage([
                        StoryProtocol.STORY_CHOICE_SELECT,
                        String(group.storyId || ''),
                        String(group.missionId || ''),
                        Number(choice.index)
                    ]);
                };
                box.appendChild(button);
            });
            choices.appendChild(box);
        });

        panel.style.display = hasContent(panel) ? 'block' : 'none';
    }

    function renderNarrative(lines: unknown) {
        var panel = ensureUi(), narrative = panel.querySelector('.story-narrative')!;
        while(narrative.firstChild) { narrative.removeChild(narrative.firstChild); }
        (Array.isArray(lines) ? lines : []).slice(0, 100).forEach(function(line) {
            if(String(line || '').trim()) { narrative.appendChild(element('p', '', line)); }
        });
        panel.style.display = hasContent(panel) ? 'block' : 'none';
    }

    GameClient.prototype.init = function(this: Client, host: string, port: number | string) {
        originalInit.call(this, host, port);
        this.handlers[StoryProtocol.STORY_STATE] = this.receiveStoryState;
    };

    GameClient.prototype.receiveStoryState = function(this: Client, data) {
        renderState(this, data && data[1] || {});
    };

    GameClient.prototype.receiveStoryDialogue = function(this: Client, data) {
        if(data && Number(data[1]) === 0) {
            renderNarrative(Array.isArray(data[2]) ? data[2] : []);
            return;
        }
        return originalStoryDialogue.call(this, data);
    };

export default {
        ensureUi: ensureUi,
        renderState: renderState,
        renderNarrative: renderNarrative
    };
