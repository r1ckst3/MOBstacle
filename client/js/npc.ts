import Character from './character.js';
import type {Character as Character_} from './character.js';
import type {EditorData, GridPos} from './entity.js';

export interface Npc extends Character_ {
    itemKind: string;
    customDialogue: string[] | null;
    storyDialogue: string[];
    storyTalkIndex: number;
    talkCount: number;
    talkIndex: number;
    restsFacingDown: boolean;
    restTimer: ReturnType<typeof setTimeout> | null;
    lastStepAt: number;
    // Nur der Champion.
    sizeFactor?: number;
    // Schafquest: Namensschild immer zeigen; durch Schafe laeuft man hindurch.
    label?: boolean;
    passable?: boolean;
    voiced?: boolean;
    paceStep(now: number): void;
    restAfter(ms: number): void;
    face(other: GridPos | null | undefined): void;
    setEditorData(data: EditorData | null | undefined): void;
    setStoryDialogue(lines: unknown): void;
    talk(): string | null;
}

    var NpcTalk: Record<string, string[]> = {"guard": ["Im Norden ziehen Schatten auf.", "Der Zauberer sucht Helfer."], "king": ["Der Schattenkönig bedroht mein Reich.", "Hilf dem Zauberer, und man wird Lieder über dich singen."], "villagegirl": ["Nachts höre ich Knochen klappern.", "Sprich mit dem Zauberer im roten Mantel!"], "villager": ["Die Ratten fressen unser Korn.", "Früher war es hier friedlich."], "agent": ["Ich beobachte den Norden.", "Etwas regt sich dort."], "rick": ["Ich war einst Barde.", "Seit der Schatten kam, fehlen mir die Lieder."], "scientist": ["Der Sonnenstein hielt die Dunkelheit fern."], "nyan": ["Miau!"], "beachnpc": ["Die Krabben horten alles, was glänzt."], "forestnpc": ["Im Wald treiben Goblins ihr Unwesen."], "desertnpc": ["Die Toten im Sand hüten alte Karten."], "lavanpc": ["Hinter dem Feuer wartet der Schattenkönig."], "priest": ["Möge das Licht dich schützen."], "sorcerer": ["Ah, ein Abenteurer ..."], "octocat": ["Blubb. Sprich mit dem Zauberer."], "coder": ["Ich schreibe die Chronik dieses Landes."], "othernpc": ["Pass auf dich auf."]};

    var Npc = Character.extend<Npc, [id: number, kind: number]>({
        init: function(id, kind) {
            this._super(id, kind, 1);
            this.itemKind = Types.getKindAsString(this.kind);
            this.editorData = null;
            this.customDialogue = null;
            this.storyDialogue = [];
            this.storyTalkIndex = 0;
            this.talkCount = (NpcTalk[this.itemKind] || []).length;
            this.talkIndex = 0;
            // ein Bildwechsel je 110 ms: ein Schrittzyklus (4 Bilder) je Feld
            this.walkSpeed = 110;
            this.restsFacingDown = true;
            this.restTimer = null;
            this.lastStepAt = 0;
        },

        // Schrittdauer dem Takt anpassen, in dem der Server diese Figur bewegt (Dorfleben 450 ms,
        // Cowboy 180 ms, Schafe 100 ms ...); nach einer Pause gilt wieder das gemaechliche Tempo.
        paceStep: function(now) {
            this.moveSpeed = Math.max(90, Math.min(470, now - this.lastStepAt + 15));
            this.lastStepAt = now;
            clearTimeout(this.restTimer!);
        },

        nextStep: function() {
            this._super();
            if(!this.isMoving()) { this.restAfter(600); }
        },

        // nach dem Gehen oder Reden wieder nach vorn schauen
        restAfter: function(ms) {
            var self = this;

            clearTimeout(this.restTimer!);
            if(!this.restsFacingDown) { return; }
            this.restTimer = setTimeout(function() {
                if(!self.isMoving() && !self.isDead && self.orientation !== Types.Orientations.DOWN) {
                    self.turnTo(Types.Orientations.DOWN);
                }
            }, ms);
        },

        // beim Ansprechen zum Spieler drehen (nur Figuren mit Seiten- und Rueckansicht)
        face: function(other) {
            if(other && !this.isMoving() && this.animations && this.animations.idle_up) {
                this.turnTo(this.getOrientationTo(other));
                this.restAfter(5000);
            }
        },

        setEditorData: function(data) {
            this.editorData = data || null;
            if(data && data.label) { this.label = this.voiced = true; }
            this.passable = Boolean(data && data.passable);
            this.customDialogue = data && data.dialogue && data.dialogue.length ? data.dialogue.slice() : null;
            this.talkCount = this.customDialogue ? this.customDialogue.length : (NpcTalk[this.itemKind] || []).length;
            this.talkIndex = 0;
        },

        setStoryDialogue: function(lines) {
            this.storyDialogue = Array.isArray(lines) ? lines.slice(0, 100) : [];
            this.storyTalkIndex = 0;
        },

        talk: function() {
            var msg: string | null = null,
                lines;

            if(this.storyDialogue.length) {
                msg = this.storyDialogue[this.storyTalkIndex] || null;
                this.storyTalkIndex += 1;
                if(this.storyTalkIndex >= this.storyDialogue.length) {
                    this.storyDialogue = [];
                    this.storyTalkIndex = 0;
                }
                return msg;
            }

            lines = this.customDialogue || NpcTalk[this.itemKind] || [];
            if(this.talkIndex >= lines.length) { this.talkIndex = 0; }
            if(this.talkIndex < lines.length) { msg = lines[this.talkIndex]!; }
            this.talkIndex += 1;
            return msg;
        }
    });

export default Npc;
