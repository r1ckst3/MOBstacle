// Spielerliste als Schriftrolle: alle in der Welt, die Staerksten oben, mit Krone und Erfolgsmuenzen.
import GameClient from './gameclient.js';
import type {GameClient as Client} from './gameclient.js';
import type {PlayerListEntry} from '../../shared/js/protocol.js';

    'use strict';

    function element(tag: string, className: string, text?: string) {
        var node = document.createElement(tag);
        node.className = className;
        if(text != null) { node.textContent = text; }
        return node;
    }

    var panel = function() { return document.getElementById('population')!; };
    var isOpen = function() { return panel().classList.contains('visible'); };

    // Die Muenze sieht aus wie in der Erfolgsliste: Bild und Ausschnitt von dort, auf Zeilenhoehe verkleinert.
    function medal(id: number) {
        var source = document.querySelector('#achievements li.achievement' + id + ' .coin');
        if(!source) { return null; }
        var style = getComputedStyle(source), scale = 22 / (parseFloat(style.height) || 22),
            slot = element('span', 'bq-medal'), coin = element('i', '');
        coin.style.width = style.width;
        coin.style.height = style.height;
        coin.style.backgroundImage = style.backgroundImage;
        coin.style.backgroundSize = style.backgroundSize;
        coin.style.backgroundPosition = style.backgroundPosition;
        coin.style.transform = 'scale(' + scale + ')';
        slot.appendChild(coin);
        var name = source.parentElement && source.parentElement.querySelector('.achievement-name');
        if(name) { slot.title = name.textContent || ''; }
        return slot;
    }

    function render(list: PlayerListEntry[]) {
        var rows = panel().querySelector('.bq-players-list')!;
        rows.replaceChildren.apply(rows, list.map(function([name, strength, crown, self, achievements]) {
            var row = element('li', self ? 'self' : ''), who = element('span', 'bq-player-name');
            if(crown) {
                var mark = element('i', 'bq-player-crown');
                mark.title = 'Kronenträger';
                who.appendChild(mark);
            }
            var label = element('span', '', name);
            label.setAttribute('data-no-i18n', '');
            who.appendChild(label);
            if(self) { who.appendChild(element('b', '', 'du')); }
            var medals = element('span', 'bq-player-medals');
            achievements.forEach(function(id) {
                var coin = medal(id);
                if(coin) { medals.appendChild(coin); }
            });
            row.appendChild(who);
            row.appendChild(element('span', 'bq-player-strength', String(strength)));
            row.appendChild(medals);
            return row;
        }));
    }

    var client: Client | null = null;
    function refresh() { if(client && isOpen()) { client.sendPlayers(); } }

    function close() { panel().classList.remove('visible'); }

    function toggle(current: Client | null | undefined) {
        client = current || null;
        panel().classList.toggle('visible');
        refresh();
    }

    GameClient.prototype.receivePlayers = function(this: Client, data) {
        render(data[1]);
    };

export default {toggle: toggle, close: close, refresh: refresh};
