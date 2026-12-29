import Class from './lib/class.js';
import Timer from './timer.js';

export interface Bubble {
    id: number | string;
    element: HTMLElement;
    timer: Timer;
    isOver(time: number): boolean;
    destroy(): void;
    reset(time: number): void;
}

export interface BubbleManager {
    container: string | HTMLElement;
    bubbles: Record<string, Bubble>;
    getBubbleById(id: number | string): Bubble | null;
    create(id: number | string, message: string, time: number): void;
    update(time: number): void;
    clean(): void;
    destroyBubble(id: number | string): void;
    forEachBubble(callback: (bubble: Bubble) => void): void;
}

// server/js/talking.cts rechnet genauso.
export const bubbleTime = (message: string) => Math.max(5000, message.length * 70);

    var Bubble = Class.extend<Bubble, [id: number | string, element: HTMLElement, time: number]>({
        init: function(this: Bubble, id: number | string, element: HTMLElement, time: number) {
            this.id = id;
            this.element = element;
            this.timer = new Timer(5000, time);
        },

        isOver: function(this: Bubble, time: number) {
            if(this.timer.isOver(time)) {
                return true;
            }
            return false;
        },

        destroy: function(this: Bubble) {
            this.element.remove();
        },

        reset: function(this: Bubble, time: number) {
            this.timer.lastTime = time;
        }
    });

    var BubbleManager = Class.extend<BubbleManager, [container: string | HTMLElement]>({
        init: function(this: BubbleManager, container: string | HTMLElement) {
            this.container = container;
            this.bubbles = {};
        },

        getBubbleById: function(this: BubbleManager, id: number | string) {
            if(id in this.bubbles) {
                return this.bubbles[id]!;
            }
            return null;
        },

        create: function(this: BubbleManager, id: number | string, message: string, time: number) {
            if(this.bubbles[id]) {
                this.bubbles[id].reset(time);
                this.bubbles[id].element.querySelector('p')!.textContent = message;
            }
            else {
                var el = document.createElement('div'),
                    text = document.createElement('p'),
                    thingy = document.createElement('div');
                el.className = 'bubble';
                el.setAttribute('id', id as string);
                thingy.className = 'thingy';
                text.textContent = message;
                el.appendChild(text);
                el.appendChild(thingy);
                var container = typeof this.container === 'string' ?
                    document.querySelector(this.container) : this.container;
                container!.appendChild(el);

                this.bubbles[id] = new Bubble(id, el, time);
            }
            this.bubbles[id]!.timer.duration = bubbleTime(message);
        },

        update: function(this: BubbleManager, time: number) {
            var self = this,
                bubblesToDelete: (number | string)[] = [];

            for(const key in this.bubbles) {
                const bubble = this.bubbles[key]!;
                if(bubble.isOver(time)) {
                    bubble.destroy();
                    bubblesToDelete.push(bubble.id);
                }
            }

            bubblesToDelete.forEach(function(id) {
                delete self.bubbles[id];
            });
        },

        clean: function(this: BubbleManager) {
            var self = this,
                bubblesToDelete: (number | string)[] = [];

            for(const key in this.bubbles) {
                const bubble = this.bubbles[key]!;
                bubble.destroy();
                bubblesToDelete.push(bubble.id);
            }

            bubblesToDelete.forEach(function(id) {
                delete self.bubbles[id];
            });

            this.bubbles = {};
        },

        destroyBubble: function(this: BubbleManager, id: number | string) {
            var bubble = this.getBubbleById(id);

            if(bubble) {
                bubble.destroy();
                delete this.bubbles[id];
            }
        },

        forEachBubble: function(this: BubbleManager, callback: (bubble: Bubble) => void) {
            for(const key in this.bubbles) {
                callback(this.bubbles[key]!);
            }
        }
    });

export default BubbleManager;
