import Class from './lib/class.js';
import type {Player as BasePlayer} from './player.js';
import type {GameMap} from './map.js';

type Player = BasePlayer & {isOnPlateau?: boolean};
type Direction = [number, number];
interface ScreenPoint {x: number; y: number}
type TapHandler = (event: PointerEvent) => void;

// Was die Steuerung vom Spiel braucht (game.js).
export interface ControlsGame {
    player: Player | null;
    map: GameMap | null;
    pathfinder: unknown;
    started: boolean;
    drinkFromCauldron(): boolean;
    currentTime: number;
    ready: boolean;
    playerId: number | undefined;
    renderer: {scale: number; camera: {x: number; y: number}; getWidth(): number};
    isZoning(): boolean;
    findPath(character: Player, x: number, y: number): [number, number][];
    makePlayerGoTo(x: number, y: number): void;
    castFireball(): boolean;
    castFireballAtCursor(): boolean;
    attackNearestAdjacentMob(): boolean;
    swingSword?(): boolean;
    bumpInto?(x: number, y: number): void;
}

export interface Controls {
    game: ControlsGame;
    pressed: string[];
    touchDirection: Direction | null;
    pointerId: number | null;
    joystick: HTMLElement | null;
    thumb: HTMLElement | null;
    attackButton: HTMLButtonElement | null;
    touchSurface: HTMLElement | null;
    touchOrigin: ScreenPoint | null;
    touchDragged: boolean;
    actionPointerId: number | null;
    actionOrigin: ScreenPoint | null;
    autoRunActive: boolean;
    settleUntil?: number;
    holding?: boolean;
    holdPoint: ScreenPoint;
    holdTimer?: number | null;

    canMove(): boolean;
    installKeyboard(): void;
    installJoystick(): void;
    cast(atCursor?: boolean): boolean;
    attack(): boolean;
    attachTouchSurface(surface: HTMLElement | null, onTap?: TapHandler): void;
    holdDirection(): Direction | null;
    releaseJoystick(): void;
    reset(stopMotion?: boolean): void;
    currentDirection(): Direction | null | undefined;
    extendRun(direction: Direction): void;
    update(): void;
}

    'use strict';

    var RUN_TILES = 4;
    var TOUCH_DEAD_ZONE = 16;
    var HOLD_MS = 220;
    var SETTLE_MS = 45;
    var DIRECTION: Record<string, Direction> = {
        KeyW: [0, -1], ArrowUp: [0, -1],
        KeyS: [0, 1], ArrowDown: [0, 1],
        KeyA: [-1, 0], ArrowLeft: [-1, 0],
        KeyD: [1, 0], ArrowRight: [1, 0]
    };

    // Zuletzt gedrueckte Taste je Achse: zwei zusammen laufen schraeg.
    function combine(pressed: string[]): Direction | null {
        var x = 0, y = 0;
        pressed.forEach(function(code) {
            var d = DIRECTION[code]!;
            if(d[0]) { x = d[0]; } else { y = d[1]; }
        });
        return x || y ? [x, y] : null;
    }

    // Acht Sektoren zu je 45 Grad.
    function eightWay(dx: number, dy: number): Direction {
        var sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
        return [Math.round(Math.cos(sector * Math.PI / 4)) || 0, Math.round(Math.sin(sector * Math.PI / 4)) || 0];
    }

    function canStep(game: ControlsGame, x: number, y: number, direction: Direction) {
        var map = game.map!, player = game.player!, nx = x + direction[0], ny = y + direction[1],
            grid = (game as ControlsGame & {pathingGrid?: number[][]}).pathingGrid;
        function free(tx: number, ty: number) {
            return !map.isOutOfBounds(tx, ty) && !map.isColliding(tx, ty) &&
                !(map.isPlateau && map.isPlateau(tx, ty) !== Boolean(player.isOnPlateau));
        }
        return free(nx, ny) && free(nx, y) && free(x, ny) && !(grid && grid[ny]![nx]);
    }

    function isEditable(target: EventTarget | null) {
        var element = target as HTMLElement | null;
        while(element) {
            if(element.isContentEditable ||
                /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName || '')) {
                return true;
            }
            element = element.parentElement;
        }
        return false;
    }

    var Controls = Class.extend<Controls, [game: ControlsGame]>({
        init: function(game) {
            this.game = game;
            this.pressed = [];
            this.touchDirection = null;
            this.pointerId = null;
            this.joystick = null;
            this.thumb = null;
            this.attackButton = null;
            this.touchSurface = null;
            this.touchOrigin = null;
            this.touchDragged = false;
            this.actionPointerId = null;
            this.actionOrigin = null;
            this.autoRunActive = false;
            this.installKeyboard();
            this.installJoystick();
        },

        canMove: function() {
            var game = this.game,
                player = game.player;
            if(document.querySelector &&
                document.querySelector('#chatbox.active, #instructions.active, #achievements.active, #bq-gfx-panel:not([hidden]), #bq-chess.open, #bq-memory.open, #bq-bj.open')) {
                return false;
            }
            return Boolean(game.started && game.ready && game.playerId !== undefined &&
                game.map && game.pathfinder && player && !player.isDead && !(player.caught && player.caught.kind !== 'prey' && game.currentTime < player.caught.until) &&
                !game.isZoning());
        },

        installKeyboard: function() {
            var self = this;
            document.addEventListener('keydown', function(event) {
                var code = event.code;
                if(code === 'KeyF' && !event.repeat && !event.ctrlKey && !event.metaKey &&
                   !isEditable(event.target) && self.canMove()) {
                    event.preventDefault();
                    self.cast();
                    return;
                }
                // E: aus dem Hexenkessel nebenan trinken
                if(code === 'KeyE' && !event.repeat && !event.ctrlKey && !event.metaKey &&
                   !isEditable(event.target) && self.canMove()) {
                    if(self.game.drinkFromCauldron()) { event.preventDefault(); }
                    return;
                }
                if(!DIRECTION[code] || isEditable(event.target) || !self.canMove()) {
                    return;
                }
                event.preventDefault();
                if(self.pressed.indexOf(code) !== -1) { return; }
                if(self.game.player!.isMoving()) {
                    self.game.player!.stop();
                }
                self.pressed.push(code);
                // Kurz auf die zweite Taste warten, sonst beginnt jeder Schraeglauf mit einem geraden Schritt.
                if(event.timeStamp) { self.settleUntil = Date.now() + SETTLE_MS; }
            }, true);
            document.addEventListener('keyup', function(event) {
                var code = event.code,
                    index = self.pressed.indexOf(code);
                if(index !== -1) {
                    var before = String(combine(self.pressed));
                    self.pressed.splice(index, 1);
                    // Beim Loslassen von zwei Tasten nicht noch gerade weiterlaufen.
                    var rest = combine(self.pressed);
                    if(event.timeStamp && rest && !(rest[0] && rest[1])) { self.settleUntil = Date.now() + SETTLE_MS * 2; }
                    if(String(combine(self.pressed)) !== before && self.game.player && self.game.player.isMoving() &&
                       self.autoRunActive) {
                        self.game.player.stop();
                    }
                    event.preventDefault();
                }
            }, true);
            window.addEventListener('blur', function() { self.reset(true); });
            document.addEventListener('visibilitychange', function() {
                if(document.hidden) { self.reset(true); }
            });
        },

        installJoystick: function() {
            if(!document.createElement || !document.body) { return; }
            var base = document.createElement('div'),
                thumb = document.createElement('div');
            base.id = 'bq-joystick';
            base.setAttribute('aria-hidden', 'true');
            thumb.className = 'bq-joystick-thumb';
            base.appendChild(thumb);
            document.body.appendChild(base);
            this.joystick = base;
            this.thumb = thumb;

            var button = document.createElement('button'),
                self = this;
            button.id = 'bq-attack-button';
            button.type = 'button';
            // Das Schwertsymbol kommt aus controls.css.
            button.setAttribute('aria-label', 'Angreifen');
            button.setAttribute('title', 'Angreifen');
            button.addEventListener('click', function(event) {
                if(event.stopPropagation) { event.stopPropagation(); }
                if(event.preventDefault) { event.preventDefault(); }
                self.attack();
            });
            document.body.appendChild(button);
            this.attackButton = button;

            var magic = document.createElement('button');
            magic.id = 'bq-magic-button';
            magic.type = 'button';
            magic.textContent = 'MAG';
            magic.setAttribute('aria-label', 'Feuerball werfen');
            magic.setAttribute('title', 'Feuerball werfen');
            magic.addEventListener('click', function(event) {
                if(event.stopPropagation) { event.stopPropagation(); }
                if(event.preventDefault) { event.preventDefault(); }
                self.cast();
                if(magic.blur) { magic.blur(); }
            });
            document.body.appendChild(magic);
        },

        cast: function(atCursor) {
            if(!this.canMove() || typeof this.game.castFireball !== 'function') { return false; }
            return atCursor ? this.game.castFireballAtCursor() : this.game.castFireball();
        },

        attack: function() {
            if(!this.canMove() ||
               typeof this.game.attackNearestAdjacentMob !== 'function') {
                return false;
            }
            var attacked = this.game.attackNearestAdjacentMob();
            // Mit Gegner schlaegt der Kampftakt, ohne ihn der Knopf.
            if(!attacked && this.game.swingSword) { this.game.swingSword(); }
            return attacked;
        },

        attachTouchSurface: function(surface, onTap) {
            if(!surface || !surface.addEventListener) { return; }
            var self = this;
            this.touchSurface = surface;

            function consume(event: PointerEvent) {
                if(event.preventDefault) { event.preventDefault(); }
                if(event.stopPropagation) { event.stopPropagation(); }
            }

            function updateFromPointer(event: PointerEvent) {
                var origin = self.touchOrigin;
                if(!origin) { return; }
                var dx = event.clientX - origin.x,
                    dy = event.clientY - origin.y,
                    distance = Math.sqrt(dx * dx + dy * dy),
                    rect = self.joystick!.getBoundingClientRect(),
                    radius = Math.max(1, Math.min(rect.width, rect.height) * .28),
                    ratio = distance ? Math.min(1, radius / distance) : 0,
                    previous = self.touchDirection,
                    direction: Direction | null = null;
                self.thumb!.style.transform = 'translate(' +
                    Math.round(dx * ratio) + 'px, ' +
                    Math.round(dy * ratio) + 'px)';
                if(distance >= TOUCH_DEAD_ZONE) {
                    self.touchDragged = true;
                    direction = eightWay(dx, dy);
                }
                if(previous && (!direction ||
                   previous[0] !== direction[0] || previous[1] !== direction[1]) &&
                   self.autoRunActive && self.game.player &&
                   self.game.player.isMoving()) {
                    self.game.player.stop();
                    self.autoRunActive = false;
                }
                self.touchDirection = direction;
            }

            function capture(event: PointerEvent) {
                // surface ist oben geprueft; die Funktionsdeklaration verliert das.
                if((surface as Partial<HTMLElement>).setPointerCapture) {
                    surface!.setPointerCapture(event.pointerId);
                }
            }

            surface.addEventListener('pointerdown', function(event) {
                if(event.pointerType !== 'touch') { return; }
                if(self.pointerId !== null) {
                    if(self.actionPointerId === null && self.canMove()) {
                        self.actionPointerId = event.pointerId;
                        self.actionOrigin = {x:event.clientX, y:event.clientY};
                        capture(event);
                    }
                    consume(event);
                    return;
                }
                if(!self.canMove()) { return; }
                self.pointerId = event.pointerId;
                self.touchOrigin = {x:event.clientX, y:event.clientY};
                self.touchDragged = false;
                self.touchDirection = null;
                self.autoRunActive = false;
                self.pressed.length = 0;
                if(self.game.player!.isMoving()) { self.game.player!.stop(); }
                self.joystick!.style.left = event.clientX + 'px';
                self.joystick!.style.top = event.clientY + 'px';
                self.joystick!.classList.add('is-active');
                self.thumb!.style.transform = 'translate(0px, 0px)';
                capture(event);
                consume(event);
                // Finger ruhig halten: die Figur laeuft zum Finger.
                self.holdPoint = {x:event.clientX, y:event.clientY};
                if((window as Partial<Window>).setTimeout) {
                    var id = event.pointerId;
                    self.holdTimer = window.setTimeout(function() {
                        if(self.pointerId !== id || self.touchDragged) { return; }
                        self.holding = true;
                        self.touchDragged = true;
                        self.joystick!.classList.remove('is-active');
                    }, HOLD_MS);
                }
            });

            surface.addEventListener('pointermove', function(event) {
                if(event.pointerId === self.pointerId) {
                    if(self.holding) { self.holdPoint = {x:event.clientX, y:event.clientY}; }
                    else { updateFromPointer(event); }
                    consume(event);
                } else if(event.pointerId === self.actionPointerId) {
                    consume(event);
                }
            });

            function release(event: PointerEvent, cancelled: boolean) {
                if(event.pointerId === self.pointerId) {
                    var wasTap = !cancelled && !self.touchDragged;
                    self.releaseJoystick();
                    consume(event);
                    if(wasTap && self.canMove() && typeof onTap === 'function') {
                        onTap(event);
                    }
                } else if(event.pointerId === self.actionPointerId) {
                    var origin = self.actionOrigin,
                        dx = origin ? event.clientX - origin.x : Infinity,
                        dy = origin ? event.clientY - origin.y : Infinity,
                        wasActionTap = !cancelled &&
                            dx * dx + dy * dy < TOUCH_DEAD_ZONE * TOUCH_DEAD_ZONE;
                    self.actionPointerId = null;
                    self.actionOrigin = null;
                    consume(event);
                    if(wasActionTap && self.canMove() && typeof onTap === 'function') {
                        onTap(event);
                    }
                }
            }
            surface.addEventListener('pointerup', function(event) { release(event, false); });
            surface.addEventListener('pointercancel', function(event) { release(event, true); });
            surface.addEventListener('lostpointercapture', function(event) {
                if(event.pointerId === self.pointerId ||
                   event.pointerId === self.actionPointerId) {
                    release(event, true);
                }
            });

            if(!surface.setPointerCapture && window.addEventListener) {
                window.addEventListener('pointermove', function(event) {
                    if(event.pointerId === self.pointerId) { updateFromPointer(event); }
                });
                window.addEventListener('pointerup', function(event) { release(event, false); });
                window.addEventListener('pointercancel', function(event) { release(event, true); });
            }
        },

        // Richtung von der Figur zum gehaltenen Finger; direkt auf der Figur: stehen bleiben.
        holdDirection: function() {
            var game = this.game, renderer = game.renderer, camera = renderer.camera, player = game.player!,
                rect = this.touchSurface!.getBoundingClientRect(),
                zoom = renderer.scale * rect.width / renderer.getWidth(),
                dx = this.holdPoint.x - (rect.left + (player.x + 8 - camera.x) * zoom),
                dy = this.holdPoint.y - (rect.top + (player.y + 8 - camera.y) * zoom);
            if(Math.abs(dx) < 10 * zoom && Math.abs(dy) < 10 * zoom) { return null; }
            return eightWay(dx, dy);
        },

        releaseJoystick: function() {
            if(this.holdTimer && (window as Partial<Window>).clearTimeout) { window.clearTimeout(this.holdTimer); }
            this.holdTimer = null;
            this.holding = false;
            if(this.pointerId !== null && this.autoRunActive &&
               this.game.player && this.game.player.isMoving()) {
                this.game.player.stop();
            }
            this.pointerId = null;
            this.touchDirection = null;
            this.touchOrigin = null;
            this.touchDragged = false;
            this.actionPointerId = null;
            this.actionOrigin = null;
            this.autoRunActive = false;
            if(this.joystick) { this.joystick.classList.remove('is-active'); }
            if(this.thumb) { this.thumb.style.transform = 'translate(0px, 0px)'; }
        },

        reset: function(stopMotion) {
            if(stopMotion && this.autoRunActive && this.game.player &&
               this.game.player.isMoving()) {
                this.game.player.stop();
            }
            this.pressed.length = 0;
            this.releaseJoystick();
            this.autoRunActive = false;
        },

        currentDirection: function() {
            if(this.touchDirection) { return this.touchDirection; }
            return combine(this.pressed);
        },

        extendRun: function(direction) {
            var player = this.game.player!, map = this.game.map!, path = player.path;
            if(!this.autoRunActive || !path || path.length < 2 || player.step < path.length - 2 ||
               player.interrupted || player.newDestination) { return; }
            var last = path[path.length - 1]!, before = path[path.length - 2]!,
                x = last[0] + direction[0], y = last[1] + direction[1];
            if(last[0] - before[0] !== direction[0] || last[1] - before[1] !== direction[1] ||
               map.isOutOfBounds(x, y) || map.isColliding(x, y) ||
               (map.isDoor && map.isDoor(last[0], last[1])) ||
               (map.isPlateau && map.isPlateau(x, y) !== Boolean(player.isOnPlateau)) ||
               (direction[0] && direction[1] && !canStep(this.game, last[0], last[1], direction))) { return; }
            path.push([x, y]);
        },

        update: function() {
            if(!this.canMove()) {
                this.reset();
                return;
            }
            if(isEditable(document.activeElement)) {
                this.reset();
                return;
            }
            if(this.holding) {
                var next = this.holdDirection(), old = this.touchDirection;
                if(old && (!next || old[0] !== next[0] || old[1] !== next[1]) && this.autoRunActive && this.game.player!.isMoving()) {
                    this.game.player!.stop();
                    this.autoRunActive = false;
                }
                this.touchDirection = next;
            }
            var direction = this.currentDirection(),
                game = this.game,
                player = game.player!;
            if(!direction || (this.settleUntil && !this.touchDirection && Date.now() < this.settleUntil)) { return; }
            if(player.isMoving()) {
                this.extendRun(direction);
                return;
            }
            if(direction[0] && direction[1]) {
                var steps: [number, number][] = [[player.gridX, player.gridY]], at = steps[0]!;
                while(steps.length <= RUN_TILES && canStep(game, at[0], at[1], direction)) {
                    at = [at[0] + direction[0], at[1] + direction[1]];
                    steps.push(at);
                    if(game.map!.isDoor && game.map!.isDoor(at[0], at[1])) { break; }
                }
                if(steps.length > 1) {
                    var walker = player as Player & {isAttacking?(): boolean; disengage?(): void; followingMode?: boolean;
                        target?: unknown; destination?: unknown; followPath(path: [number, number][]): void};
                    if(walker.isAttacking && walker.isAttacking()) { walker.disengage!(); }
                    else if(walker.followingMode) { walker.followingMode = false; walker.target = null; }
                    walker.destination = {gridX: at[0], gridY: at[1]};
                    this.autoRunActive = true;
                    walker.followPath(steps);
                    return;
                }
                // Ecke im Weg: an der Wand entlang in eine der beiden Richtungen.
                direction = canStep(game, player.gridX, player.gridY, [direction[0], 0]) ? [direction[0], 0] : [0, direction[1]];
            }
            var map = game.map!,
                x0 = player.gridX,
                y0 = player.gridY,
                furthest = 0,
                i, x, y, n, path, straight;

            for(i = 1; i <= RUN_TILES; i += 1) {
                x = x0 + direction[0] * i;
                y = y0 + direction[1] * i;
                if(map.isOutOfBounds(x, y) || map.isColliding(x, y) ||
                   (map.isPlateau && (player.isOnPlateau ?
                       !map.isPlateau(x, y) : map.isPlateau(x, y)))) {
                    break;
                }
                furthest = i;
                if(map.isDoor && map.isDoor(x, y)) { break; }
            }
            if(!furthest && game.bumpInto) { game.bumpInto(x0 + direction[0], y0 + direction[1]); }
            for(n = furthest; n >= 1; n -= 1) {
                x = x0 + direction[0] * n;
                y = y0 + direction[1] * n;
                path = game.findPath(player, x, y);
                straight = path && path.length === n + 1;
                for(i = 1; straight && i <= n; i += 1) {
                    if(path[i]![0] !== x0 + direction[0] * i ||
                       path[i]![1] !== y0 + direction[1] * i) {
                        straight = false;
                    }
                }
                if(straight) {
                    this.autoRunActive = true;
                    game.makePlayerGoTo(x, y);
                    return;
                }
            }
        }
    });

export default Controls;
