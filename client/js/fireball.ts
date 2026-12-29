import Class from './lib/class.js';

type Ctx = CanvasRenderingContext2D;

export interface Fireball {
    x: number;
    y: number;
    step: [number, number];
    length: number;
    msPerTile: number;
    startedAt: number;
    endsAt: number;
    spell?: string;
    setLength(length: number): void;
    matches(x: number, y: number, dirX: number, dirY: number): boolean;
    isOver(now: number): boolean;
    drawBolt(context: Ctx, scale: number, now: number): void;
    draw(context: Ctx, scale: number, now: number): void;
}

    'use strict';

    // Gleiche Farbpalette wie die Flammen.
    var COLORS = ['#b02010', '#e85210', '#ff9a1c', '#ffde5c', '#fffad6'],
        ICE = ['#1d5fb8', '#3a92e8', '#7cc4ff', '#c4ecff', '#ffffff'];

    var Fireball = Class.extend<Fireball, [x: number, y: number, dirX: number, dirY: number, length: number, now: number, msPerTile: number]>({
        init: function(this: Fireball, x: number, y: number, dirX: number, dirY: number, length: number, now: number, msPerTile: number) {
            this.x = x;
            this.y = y;
            this.step = [dirX / 1000, dirY / 1000];
            this.msPerTile = msPerTile;
            this.startedAt = now;
            this.setLength(length);
        },

        setLength: function(this: Fireball, length: number) {
            this.length = length;
            this.endsAt = this.startedAt + length * this.msPerTile + 120;
        },

        matches: function(this: Fireball, x: number, y: number, dirX: number, dirY: number) {
            return this.x === x && this.y === y && this.step[0] === dirX / 1000 && this.step[1] === dirY / 1000;
        },

        isOver: function(this: Fireball, now: number) {
            return now >= this.endsAt;
        },

        // Gezackter Blitz von der Figur bis zum Ende, flackert kurz.
        drawBolt: function(this: Fireball, context: Ctx, scale: number, now: number) {
            var age = now - this.startedAt, sx = this.x * 16 + 8, sy = this.y * 16 + 4,
                long = this.length * 16, ux = this.step[0], uy = this.step[1], seed = Math.floor(now / 45), n, d, off,
                points: [number, number][] = [[sx, sy]];
            if(age > 320) { return; }
            for(n = 1; n * 7 < long; n += 1) {
                d = n * 7;
                off = (Math.abs(Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453) % 1 - 0.5) * 11;
                points.push([sx + ux * d - uy * off, sy + uy * d + ux * off]);
            }
            points.push([sx + ux * long, sy + uy * long]);
            context.save();
            context.lineJoin = 'miter';
            ([[5, 'rgba(90,150,255,.45)'], [2.5, '#9fd0ff'], [1, '#ffffff']] as [number, string][]).forEach(function(line) {
                context.lineWidth = line[0] * scale;
                context.strokeStyle = line[1];
                context.beginPath();
                context.moveTo(points[0]![0] * scale, points[0]![1] * scale);
                points.forEach(function(p) { context.lineTo(p[0] * scale, p[1] * scale); });
                context.stroke();
            });
            context.restore();
        },

        // Pixelkugel mit Schweif; nach dem Flug ein kurzer Funkenkranz.
        draw: function(this: Fireball, context: Ctx, scale: number, now: number) {
            var flown = (now - this.startedAt) / this.msPerTile,
                travelled = Math.max(0.5, Math.min(this.length, flown)),
                cx = this.x * 16 + 8 + this.step[0] * travelled * 16,
                cy = this.y * 16 + 6 + this.step[1] * travelled * 16,
                tick = Math.floor(now / 50),
                i,
                palette = this.spell === 'ice' ? ICE : COLORS;

            if(this.spell === 'bolt') {
                this.drawBolt(context, scale, now);
                return;
            }

            function dot(x: number, y: number, radius: number, color: string) {
                context.fillStyle = color;
                for(var row = -radius; row <= radius; row += 1) {
                    var half = Math.round(Math.sqrt(radius * radius - row * row + radius * 0.8));
                    context.fillRect((Math.round(x) - half) * scale, (Math.round(y) + row) * scale,
                                     (half * 2 + 1) * scale, scale);
                }
            }

            if(flown >= this.length) {
                for(i = 0; i < 8; i += 1) {
                    var angle = i * Math.PI / 4,
                        spread = 3 + (flown - this.length) * 6;
                    dot(cx + Math.cos(angle) * spread, cy + Math.sin(angle) * spread, 1, palette[1 + i % 3]!);
                }
                return;
            }
            for(i = 3; i >= 1; i -= 1) {
                dot(cx - this.step[0] * i * 4 + ((tick + i) % 3 - 1) * Math.abs(this.step[1]),
                    cy - this.step[1] * i * 4 + ((tick + i) % 3 - 1) * Math.abs(this.step[0]),
                    4 - i, palette[3 - i]!);
            }
            dot(cx, cy, 5, palette[1]!);
            dot(cx, cy, 4, palette[2]!);
            dot(cx + this.step[0], cy + this.step[1], 2, palette[3]!);
            dot(cx + this.step[0], cy + this.step[1], 1, palette[4]!);
        }
    });

export default Fireball;
