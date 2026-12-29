import Class from './lib/class.js';

type Ctx = CanvasRenderingContext2D;
interface Burning {x: number; y: number; sprite?: {width: number} | null}

export interface Flame {
    startedAt: number;
    endsAt: number;
    fadeMs: number;
    frame: number;
    extend(now: number, duration: number): void;
    extinguish(now: number): void;
    isOver(now: number): boolean;
    getSize(now: number): number;
    update(now: number): boolean;
    getBounds(entity: Burning): {x: number; y: number; w: number; h: number};
    draw(context: Ctx, entity: Burning, scale: number, now: number): void;
    drawTongue(context: Ctx, x: number, y: number, size: number, shift: number, scale: number): void;
}

    var FRAMES = 14,
        SIZES = 7,
        WIDTH = 14,
        HEIGHT = 20,
        FRAME_MS = 70,
        GROW_MS = 250,
        FADE_SHARE = 0.55,
        COLORS = [[176, 32, 16, 210], [232, 82, 16, 235], [255, 154, 28, 245], [255, 222, 92, 255], [255, 250, 214, 255]],
        sheet: HTMLCanvasElement | null = null;

    function heat(px: number, py: number, size: number, phase: number) {
        var height = HEIGHT * 0.86 * size,
            width = (WIDTH / 2 - 1) * (0.45 + 0.55 * size),
            up = (HEIGHT - py) / height,
            sway, flicker, half;

        if(up < 0 || up > 1.25) { return 0; }
        sway = Math.sin(phase + up * 4.2) * 1.9 * up * size + Math.sin(phase * 2 - up * 6) * 0.8 * up * size;
        flicker = 1 + 0.16 * Math.sin(phase * 3 + px * 1.7) + 0.1 * Math.sin(phase * 2 + px * 0.9);
        up = up / flicker;
        if(up >= 1) { return 0; }
        half = width * Math.pow(1 - up, 0.75) * Math.min(1, 0.62 + up * 2.2);
        return Math.max(0, 1 - Math.abs(px - WIDTH / 2 + 0.5 - sway) / Math.max(0.6, half)) * (1.15 - up * 0.75);
    }

    function paintFrame(image: ImageData, frame: number, level: number) {
        var size = (level + 1) / SIZES,
            phase = frame / FRAMES * Math.PI * 2,
            x, y, value, color, offset: number, spark, rise;

        function put(px: number, py: number, rgba: number[]) {
            if(px < 0 || px >= WIDTH || py < 0 || py >= HEIGHT) { return; }
            offset = ((level * HEIGHT + py) * WIDTH * FRAMES + frame * WIDTH + px) * 4;
            for(var i = 0; i < 4; i += 1) { image.data[offset + i] = rgba[i]!; }
        }

        for(y = 0; y < HEIGHT; y += 1) {
            for(x = 0; x < WIDTH; x += 1) {
                value = heat(x, y + 0.5, size, phase);
                if(value > 0.06) {
                    color = value > 0.86 ? 4 : value > 0.64 ? 3 : value > 0.4 ? 2 : value > 0.2 ? 1 : 0;
                    put(x, y, COLORS[color]!);
                }
            }
        }
        for(spark = 0; spark < 3; spark += 1) {
            rise = (frame / FRAMES + spark / 3) % 1;
            if(rise > 0.35 && rise < 0.95) {
                put(Math.round(WIDTH / 2 + Math.sin(spark * 2.4 + rise * 5) * 4 * size),
                    Math.round(HEIGHT - rise * HEIGHT * size), COLORS[rise > 0.7 ? 1 : 3]!);
            }
        }
    }

    function getSheet() {
        var context, image, frame, level;

        if(!sheet) {
            sheet = document.createElement('canvas');
            sheet.width = WIDTH * FRAMES;
            sheet.height = HEIGHT * SIZES;
            context = sheet.getContext('2d')!;
            image = context.createImageData(sheet.width, sheet.height);
            for(level = 0; level < SIZES; level += 1) {
                for(frame = 0; frame < FRAMES; frame += 1) {
                    paintFrame(image, frame, level);
                }
            }
            context.putImageData(image, 0, 0);
        }
        return sheet;
    }

    var Flame = Class.extend<Flame, [now: number, duration: number]>({
        init: function(this: Flame, now: number, duration: number) {
            this.startedAt = now;
            this.endsAt = now + duration;
            this.fadeMs = duration * FADE_SHARE;
            this.frame = -1;
        },

        extend: function(this: Flame, now: number, duration: number) {
            this.endsAt = Math.max(this.endsAt, now + duration);
            this.fadeMs = Math.max(this.fadeMs, duration * FADE_SHARE);
        },

        extinguish: function(this: Flame, now: number) {
            if(this.endsAt > now + GROW_MS) {
                this.endsAt = now + GROW_MS;
                this.fadeMs = GROW_MS;
            }
        },

        isOver: function(this: Flame, now: number) {
            return now >= this.endsAt;
        },

        getSize: function(this: Flame, now: number) {
            return Math.max(0, Math.min(1, (now - this.startedAt) / GROW_MS, (this.endsAt - now) / this.fadeMs));
        },

        update: function(this: Flame, now: number) {
            var frame = Math.floor((now - this.startedAt) / FRAME_MS);

            if(frame === this.frame) { return false; }
            this.frame = frame;
            return true;
        },

        getBounds: function(this: Flame, entity: Burning) {
            return {x: entity.x - 10, y: entity.y - 10, w: 36, h: 36};
        },

        draw: function(this: Flame, context: Ctx, entity: Burning, scale: number, now: number) {
            var size = this.getSize(now),
                big = entity.sprite && entity.sprite.width >= 40,
                spread = big ? 10 : 6,
                x = entity.x + 8,
                y = entity.y + 16;

            if(size <= 0) { return; }
            context.save();
            context.globalAlpha *= 0.22 * size;
            context.fillStyle = '#ff9a1c';
            context.beginPath();
            context.arc(x * scale, (y - 5) * scale, (7 + 5 * size) * scale, 0, Math.PI * 2);
            context.fill();
            context.restore();
            this.drawTongue(context, x - spread, y, size * 0.5, 5, scale);
            this.drawTongue(context, x + spread, y, size * 0.45, 9, scale);
            this.drawTongue(context, x, y + 1, size * 0.85, 0, scale);
        },

        drawTongue: function(this: Flame, context: Ctx, x: number, y: number, size: number, shift: number, scale: number) {
            var level = Math.min(SIZES, Math.ceil(size * SIZES)) - 1;

            if(level < 0) { return; }
            context.drawImage(getSheet(),
                (this.frame + shift) % FRAMES * WIDTH, level * HEIGHT, WIDTH, HEIGHT,
                Math.round((x - WIDTH / 2) * scale), Math.round((y - HEIGHT) * scale), WIDTH * scale, HEIGHT * scale);
        }
    });

export default Flame;
