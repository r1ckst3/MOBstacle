'use strict';

import type {ClientFormats, ClientMessage} from '../../shared/js/protocol';
// Die Muster stehen hier; ob sie zum Protokoll passen, prueft der Compiler.
type Checker = {formats: ClientFormats; textLimits: number[]};
var cls = require('./lib/class.cts') as typeof import('../types/class.cts'),
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    StoryProtocol = require('../../shared/js/storyprotocol') as typeof import('../../shared/js/storyprotocol');

var FormatChecker = cls.Class.extend({
    init: function(this: Checker) {
        this.formats = [] as object;
        this.formats[Types.Messages.HELLO] = ['s', 'n', 'n'];
        // groesste Textlaenge je Nachricht
        this.textLimits = [];
        this.textLimits[Types.Messages.HELLO] = 64;
        this.textLimits[Types.Messages.CHAT] = 240;
        this.formats[Types.Messages.MOVE] = ['n', 'n'];
        this.formats[Types.Messages.LOOTMOVE] = ['n', 'n', 'n'];
        this.formats[Types.Messages.AGGRO] = ['n'];
        this.formats[Types.Messages.ATTACK] = ['n'];
        this.formats[Types.Messages.HIT] = ['n'];
        this.formats[Types.Messages.HURT] = ['n'];
        this.formats[Types.Messages.CHAT] = ['s'];
        this.formats[Types.Messages.LOOT] = ['n'];
        this.formats[Types.Messages.TELEPORT] = ['n', 'n'];
        this.formats[Types.Messages.ZONE] = [];
        this.formats[Types.Messages.OPEN] = ['n'];
        this.formats[Types.Messages.CHECK] = ['n'];
        this.formats[Types.Messages.CAST] = ['n', 'n'];
        this.formats[Types.Messages.SAIL] = [];
        this.formats[Types.Messages.PLAYERS] = [];
        this.formats[Types.Messages.CAULDRON] = [];
        this.formats[Types.Messages.CHESS] = ['s', 's'];
        this.textLimits[Types.Messages.CHESS] = 240;
        this.formats[Types.Messages.MEMORY] = ['s', 's'];
        this.textLimits[Types.Messages.MEMORY] = 240;
        this.formats[Types.Messages.BLACKJACK] = ['s', 's'];
        this.formats[Types.Messages.POKER] = ['s', 's'];
        this.textLimits[Types.Messages.POKER] = 240;
        this.formats[Types.Messages.ARENA] = ['s', 's'];
        this.formats[Types.Messages.BAR] = ['s', 's'];
        this.formats[Types.Messages.NPC_INTERACT] = ['n'];
        this.formats[StoryProtocol.STORY_CHOICE_SELECT] = ['s', 's', 'n'];
    },

    check: function(this: Checker, msg: unknown) {
        if(!Array.isArray(msg) || msg.length > 1025 || !Number.isInteger(msg[0])) { return false; }
        var message = msg.slice(0),
            type = message[0],
            format = (this.formats as Record<number, string[] | undefined>)[type as number],
            i,
            n;

        message.shift();

        // Anmeldung darf zusaetzlich die PIN tragen
        if(type === Types.Messages.HELLO && message.length === 4) {
            if(typeof message[3] !== 'string' || message[3].length > 12) { return false; }
            message.pop();
        }

        // Ansprechen darf zusaetzlich die Dauer der Sprechblase nennen
        if(type === Types.Messages.NPC_INTERACT && message.length === 2) {
            return message.every(function(param: unknown) { return Number.isSafeInteger(param); });
        }

        if(format) {
            if(message.length !== format.length) {
                return false;
            }

            for(i = 0, n = message.length; i < n; i += 1) {
                if(format[i] === 'n' && !Number.isSafeInteger(message[i])) {
                    return false;
                }
                if(format[i] === 's' && (typeof message[i] !== 'string' || message[i].length > (this.textLimits[type as number] || 128))) {
                    return false;
                }
            }
            return true;
        }

        // Einmalige Uebernahme alter Erfolge: fuenf Zaehler, dann hoechstens 27 Erfolgsnummern
        if(type === Types.Messages.PROGRESS) {
            return message.length >= 5 && message.length <= 32 && message.every(function(value: number, index: number) {
                return Number.isSafeInteger(value) && (index < 5 ? value >= 0 : value >= 1 && value <= 27);
            });
        }

        if(type === Types.Messages.WHO) {
            return message.length > 0 && message.length <= 512 && message.every(function(param: unknown) {
                return Number.isSafeInteger(param);
            });
        }

        return false;
    }
});

(global as {FormatChecker?: unknown}).FormatChecker = FormatChecker;

var checker = new FormatChecker() as unknown as Checker & {check(msg: unknown): boolean};

const api = {FormatChecker: FormatChecker, check: checker.check.bind(checker) as (msg: unknown) => msg is ClientMessage};
module.exports = api;
export type Api = typeof api;
