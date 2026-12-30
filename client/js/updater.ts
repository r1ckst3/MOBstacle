import Class from './lib/class.js';
import Character from './character.js';
import Timer from './timer.js';
import type Transition from './transition.js';
import type Animation from './animation.js';
import type {Flame} from './flame.js';
import type {Entity as EntityType} from './entity.js';
import type {Character as CharacterType} from './character.js';

interface Box {x: number; y: number; w: number; h: number}
type Entity = EntityType & {movement?: Transition; flame?: Flame | null; isDying?: boolean};
type Moving = CharacterType & {stepCarry: number};
interface AnimatedTile {
    index: number;
    x: number;
    y: number;
    animate(time: number): boolean;
}
interface Camera {
    x: number;
    y: number;
    gridX: number;
    gridY: number;
    gridW: number;
    gridH: number;
    setPosition(x: number, y: number): void;
    getCenteredPosition?(player: CharacterType): {x: number; y: number};
}
// Was der Updater vom Spiel braucht.
export interface UpdaterGame {
    currentTime: number;
    started?: boolean;
    player?: (CharacterType & {isDead: boolean}) | null;
    camera: Camera;
    currentZoning?: (Transition & {endValue: number}) | null;
    zoningOrientation: number;
    sparksAnimation?: Animation | null;
    targetAnimation?: Animation | null;
    renderer: {
        mobile: boolean;
        tablet: boolean;
        renderStaticCanvases(): void;
    };
    bubbleManager: {update(time: number): void};
    infoManager: {update(time: number): void};
    forEachEntity(callback: (entity: Entity) => void): void;
    forEachAnimatedTile(callback: (tile: AnimatedTile) => void): void;
    onCharacterUpdate(character: CharacterType): void;
    guard(step: () => void): void;
    initAnimatedTiles(): void;
    assignBubbles?(): void;
    endZoning(): void;
}

export interface Updater {
    game: UpdaterGame;
    playerAggroTimer: Timer;
    update(): void;
    updateCharacters(): void;
    updatePlayerAggro(): void;
    updateEntityFading(entity: Entity): void;
    updateTransitions(): void;
    updateCameraFollow(): boolean;
    updateCameraView(x: number, y: number): boolean;
    updateZoning(): void;
    updateCharacter(c: Moving): void;
    updateAnimations(): void;
    updateFlames(): void;
    updateAnimatedTiles(): void;
    updateChatBubbles(): void;
    updateInfos(): void;
}

    var Updater = Class.extend<Updater, [game: UpdaterGame]>({
        init: function(game) {
            this.game = game;
            this.playerAggroTimer = new Timer(1000);
        },

        update: function() {
            this.updateCharacters();
            this.updatePlayerAggro();
            this.updateTransitions();
            this.updateAnimations();
            this.updateFlames();
            this.updateAnimatedTiles();
            this.updateChatBubbles();
            this.updateInfos();
        },

        updateCharacters: function() {
            var self = this;

            this.game.forEachEntity(function(entity) {
                var isCharacter = entity instanceof Character;

                if(entity.isLoaded) {
                    // eine kaputte Figur haelt die anderen nicht auf
                    self.game.guard(function() {
                        if(isCharacter) {
                            self.updateCharacter(entity as Moving);
                            self.game.onCharacterUpdate(entity as Moving);
                        }
                        self.updateEntityFading(entity);
                    });
                }
            });
        },

        updatePlayerAggro: function() {
            var t = this.game.currentTime,
                player = this.game.player;

            if(player && !player.isMoving() && !player.isAttacking()  && this.playerAggroTimer.isOver(t)) {
                player.checkAggro();
            }
        },

        updateEntityFading: function(entity) {
            if(entity && entity.isFading) {
                var duration = 1000,
                    t = this.game.currentTime,
                    dt = t - entity.startFadingTime;

                // ohne Startzeit (Beitritt vor dem ersten Takt) waere dt NaN und das Einblenden endlos
                if(!(dt <= duration)) {
                    entity.isFading = false;
                    entity.fadingAlpha = 1;     // fertig eingeblendet
                } else {
                    entity.fadingAlpha = dt / duration;
                }
            }
        },

        updateTransitions: function() {
            var self = this,
                m: Transition | null | undefined = null,
                z = this.game.currentZoning;

            this.game.forEachEntity(function(entity) {
                m = entity.movement;
                if(m) {
                    if(m.inProgress) {
                        m.step(self.game.currentTime);
                    }
                }
            });

            if(z) {
                if(z.inProgress) {
                    z.step(this.game.currentTime);
                }
            }
        },

        updateCameraFollow: function() {
            var g = this.game,
                player = g.player,
                c = g.camera;
            if(!g.started || !player || player.isDead || !c ||
               typeof c.getCenteredPosition !== 'function') { return false; }
            var next = c.getCenteredPosition(player);
            return this.updateCameraView(next.x, next.y);
        },

        updateCameraView: function(x, y) {
            var g = this.game,
                c = g.camera;
            if(c.x === x && c.y === y) { return false; }
            var previousGridX = c.gridX,
                previousGridY = c.gridY;
            c.setPosition(x, y);
            if(c.gridX !== previousGridX || c.gridY !== previousGridY) {
                g.initAnimatedTiles();
            }
            g.renderer.renderStaticCanvases();
            if(g.assignBubbles) { g.assignBubbles(); }
            return true;
        },

        updateZoning: function() {
            var self = this,
                g = this.game,
                c = g.camera,
                z = g.currentZoning,
                s = 3,
                ts = 16,
                speed = 500;

            if(z && z.inProgress === false) {
                var orientation = this.game.zoningOrientation,
                    startValue = 0, endValue = 0, offset = 0,
                    updateFunc: ((value: number) => void) | null = null,
                    endFunc: (() => void) | null = null;

                if(orientation === Types.Orientations.LEFT || orientation === Types.Orientations.RIGHT) {
                    offset = (c.gridW - 2) * ts;
                    startValue = (orientation === Types.Orientations.LEFT) ? c.x - ts : c.x + ts;
                    endValue = (orientation === Types.Orientations.LEFT) ? c.x - offset : c.x + offset;
                    updateFunc = function(x: number) {
                        self.updateCameraView(x, c.y);
                    }
                    endFunc = function() {
                        c.setPosition(z!.endValue, c.y);
                        g.endZoning();
                    }
                } else if(orientation === Types.Orientations.UP || orientation === Types.Orientations.DOWN) {
                    offset = (c.gridH - 2) * ts;
                    startValue = (orientation === Types.Orientations.UP) ? c.y - ts : c.y + ts;
                    endValue = (orientation === Types.Orientations.UP) ? c.y - offset : c.y + offset;
                    updateFunc = function(y: number) {
                        self.updateCameraView(c.x, y);
                    }
                    endFunc = function() {
                        c.setPosition(c.x, z!.endValue);
                        g.endZoning();
                    }
                }

                z.start(this.game.currentTime, updateFunc, endFunc, startValue, endValue, speed);
            }
        },

        updateCharacter: function(c) {
            var self = this;

            if(c.isMoving() && c.movement.inProgress === false) {
                // Die eigene Figur nie schneller als der Server erlaubt, sonst setzt er sie zurueck.
                var duration = c !== this.game.player && c.getStepDuration ? c.getStepDuration() : c.moveSpeed,
                    now = this.game.currentTime,
                    late = now - c.stepCarry,
                    start = late >= 0 && late < 50 ? c.stepCarry : now,
                    horizontal = c.orientation === Types.Orientations.LEFT || c.orientation === Types.Orientations.RIGHT,
                    sign = c.orientation === Types.Orientations.LEFT || c.orientation === Types.Orientations.UP ? -1 : 1,
                    axis: 'x' | 'y' = horizontal ? 'x' : 'y',
                    to = c.path && c.path[c.step], from = c.path && c.path[c.step - 1];

                if(to && from && to[0] !== from[0] && to[1] !== from[1]) {
                    var x0 = c.x, y0 = c.y, stepX = to[0] - from[0], stepY = to[1] - from[1];
                    duration *= Math.SQRT2;
                    c.movement.start(start,
                        function(value) {
                            c.x = x0 + stepX * value;
                            c.y = y0 + stepY * value;
                            c.hasMoved();
                        },
                        function() {
                            c.x = x0 + stepX * 16;
                            c.y = y0 + stepY * 16;
                            c.stepCarry = c.movement.startTime + duration;
                            c.hasMoved();
                            c.nextStep();
                        },
                        0, 16, duration);
                    return;
                }

                c.movement.start(start,
                                 function(value) {
                                    c[axis] = value;
                                    c.hasMoved();
                                 },
                                 function() {
                                    c[axis] = c.movement.endValue;
                                    c.stepCarry = c.movement.startTime + duration;
                                    c.hasMoved();
                                    c.nextStep();
                                 },
                                 c[axis],
                                 c[axis] + sign * 16,
                                 duration);
            }
        },

        updateAnimations: function() {
            var t = this.game.currentTime;

            this.game.forEachEntity(function(entity) {
                var anim = entity.currentAnimation;

                if(anim) {
                    anim.update(t);
                }
            });

            var sparks = this.game.sparksAnimation;
            if(sparks) {
                sparks.update(t);
            }

            var target = this.game.targetAnimation;
            if(target) {
                target.update(t);
            }
        },

        updateFlames: function() {
            var t = this.game.currentTime;

            this.game.forEachEntity(function(entity) {
                var flame = entity.flame;

                if(!flame) { return; }
                if(entity.isDying) {
                    flame.extinguish(t);
                }
                if(flame.isOver(t)) {
                    entity.flame = null;
                } else {
                    flame.update(t);
                }
            });
        },

        updateAnimatedTiles: function() {
            var self = this,
                t = this.game.currentTime;

            this.game.forEachAnimatedTile(function (tile) {
                tile.animate(t);
            });
        },

        updateChatBubbles: function() {
            var t = this.game.currentTime;

            this.game.bubbleManager.update(t);
        },

        updateInfos: function() {
            var t = this.game.currentTime;

            this.game.infoManager.update(t);
        }
    });

export default Updater;
