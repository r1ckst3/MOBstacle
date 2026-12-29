import Class from './lib/class.js';
import type Animation from './animation.js';
import type {Sprite, SpriteVariant} from './sprite.js';

export interface GridPos {gridX: number; gridY: number}
export type EditorData = import('../../shared/js/protocol.js').SpawnEditorData;

export interface Entity {
    id: number;
    kind: number;
    name: string;
    sprite: Sprite;
    normalSprite: Sprite;
    hurtSprite: SpriteVariant | undefined;
    flipSpriteX: boolean;
    flipSpriteY: boolean;
    animations: Record<string, Animation> | null;
    currentAnimation: Animation | null;
    shadowOffsetY: number;
    /** Spielzeit, bis zu der die Figur unsichtbar ist (Unsichtbarkeitstrank). */
    unseenUntil?: number;
    /** Skelettkoenig (kingfx.ts): seine Haltung, die Lage seiner Beute, gerade in der Faust gezeichnet. */
    act?: import('./kingfx.js').KingAct | null;
    caught?: import('./kingfx.js').Caught | null;
    flung?: import('./kingfx.js').Flung | null;
    guard?: import('./kingfx.js').Guard | null;
    clang?: number;
    /** Beschworenes Skelett (hexfx.ts): blaeuliches Hologramm, anfangs noch im Aufbau. */
    hologram?: boolean;
    rise?: import('./hexfx.js').Rise | null;
    lifted?: boolean;
    x: number;
    y: number;
    gridX: number;
    gridY: number;
    isLoaded: boolean;
    isHighlighted: boolean;
    visible: boolean;
    isFading: boolean;
    startFadingTime: number;
    fadingAlpha?: number;
    editorData?: EditorData | null;
    blinking?: ReturnType<typeof setInterval>;
    ready_func?: () => void;

    setName(name: string): void;
    setPosition(x: number, y: number): void;
    setGridPosition(x: number, y: number): void;
    setSprite(sprite: Sprite): void;
    getSprite(): Sprite;
    getSpriteName(): string;
    getAnimationByName(name: string): Animation | null;
    setAnimation(name: string, speed: number, count?: number, onEndCount?: () => void): void;
    idle(orientation?: number): void;
    hasShadow(): boolean;
    ready(f: () => void): void;
    clean(): void;
    stopBlinking(): void;
    log_error(message: string): void;
    setHighlight(value: boolean): void;
    setVisible(value: boolean): void;
    isVisible(): boolean;
    toggleVisibility(): void;
    getDistanceToEntity(entity: GridPos): number;
    isCloseTo(entity: GridPos | null | undefined): boolean;
    isAdjacent(entity: GridPos | null | undefined): boolean;
    isAdjacentNonDiagonal(entity: GridPos): boolean;
    isDiagonallyAdjacent(entity: GridPos): boolean;
    forEachAdjacentNonDiagonalPosition(callback: (x: number, y: number, orientation: number) => void): void;
    fadeIn(currentTime: number): void;
    blink(speed: number, callback?: () => void): void;
}

    var Entity = Class.extend<Entity, [id: number, kind: number]>({
        init: function(id, kind) {
            var self = this;

            this.id = id;
            this.kind = kind;

            this.sprite = null!;    // bis setSprite
            this.flipSpriteX = false;
            this.flipSpriteY = false;
            this.animations = null;
            this.currentAnimation = null;
            this.shadowOffsetY = 0;

            this.setGridPosition(0, 0);

            this.isLoaded = false;
            this.isHighlighted = false;
            this.visible = true;
            this.isFading = false;
        },

        setName: function(name) {
            this.name = name;
        },

        setPosition: function(x, y) {
            this.x = x;
            this.y = y;
        },

        setGridPosition: function(x, y) {
            this.gridX = x;
            this.gridY = y;

            this.setPosition(x * 16, y * 16);
        },

        setSprite: function(sprite) {
            if(!sprite) {
                console.error(this.id + " : sprite is null", new Error().stack);
                throw "Error";
            }

            if(this.sprite && this.sprite.name === sprite.name) {
                return;
            }

            this.sprite = sprite;
            this.normalSprite = this.sprite;

            if(Types.isMob(this.kind) || Types.isPlayer(this.kind)) {
                this.hurtSprite = sprite.getHurtSprite();   // vorher createHurtSprite
            }

            this.animations = sprite.createAnimations();

            this.isLoaded = true;
            if(this.ready_func) {
                this.ready_func();
            }
        },

        getSprite: function() {
            return this.sprite;
        },

        getSpriteName: function() {
            var id=this.editorData && this.editorData.spriteId;
            if((Types.isNpc(this.kind)||Types.isMob(this.kind)) && /^[a-f0-9]{32}$/.test(id||'') &&
                typeof window!=='undefined' && window.MobstaclePublishedSprites &&
                Object.prototype.hasOwnProperty.call(window.MobstaclePublishedSprites,'custom_'+id))return 'custom_'+id;
            return Types.getKindAsString(this.kind);
        },

        getAnimationByName: function(name) {
            var animation = null;

            if(name in this.animations!) {
                animation = this.animations![name]!;
            }
            else {
                console.error("No animation called "+ name);
            }
            return animation;
        },

        setAnimation: function(name, speed, count, onEndCount) {
            var self = this;

            if(this.isLoaded) {
                if(this.currentAnimation && this.currentAnimation.name === name) {
                    return;
                }

                var s = this.sprite,
                    a = this.getAnimationByName(name);

                if(a) {
                    this.currentAnimation = a;
                    if(name.slice(0, 3) === "atk") {
                        this.currentAnimation.reset();
                    }
                    this.currentAnimation.setSpeed(s.custom && s.animationData[name] && s.animationData[name].fps ? 1000/s.animationData[name].fps : speed);
                    this.currentAnimation.setCount(count ? count : 0, onEndCount || function() {
                        self.idle();
                    });
                }
            }
            else {
                this.log_error("Not ready for animation");
            }
        },

        hasShadow: function() {
            return false;
        },

        ready: function(f) {
            this.ready_func = f;
        },

        clean: function() {
            this.stopBlinking();
        },

        log_error: function(message) {
            console.error("["+this.id+"] " + message);
        },

        setHighlight: function(value) {
            if(value === true) {
                // ohne Silhouette (Start in schmalem Fenster) bleibt die Figur, wie sie ist
                var silhouette = this.sprite && this.sprite.silhouetteSprite;
                if(!silhouette) { return; }
                this.sprite = silhouette as Sprite;    // kein ganzes Sprite, nur zum Zeichnen
                this.isHighlighted = true;
            }
            else {
                this.sprite = this.normalSprite;
                this.isHighlighted = false;
            }
        },

        setVisible: function(value) {
            this.visible = value;
        },

        isVisible: function() {
            return this.visible;
        },

        toggleVisibility: function() {
            if(this.visible) {
                this.setVisible(false);
            } else {
                this.setVisible(true);
            }
        },

        getDistanceToEntity: function(entity) {
            var distX = Math.abs(entity.gridX - this.gridX);
            var distY = Math.abs(entity.gridY - this.gridY);

            return (distX > distY) ? distX : distY;
        },

        isCloseTo: function(entity) {
            var dx, dy, d, close = false;
            if(entity) {
                dx = Math.abs(entity.gridX - this.gridX);
                dy = Math.abs(entity.gridY - this.gridY);

                if(dx < 30 && dy < 14) {
                    close = true;
                }
            }
            return close;
        },

        isAdjacent: function(entity) {
            var adjacent = false;

            if(entity) {
                adjacent = this.getDistanceToEntity(entity) > 1 ? false : true;
            }
            return adjacent;
        },

        isAdjacentNonDiagonal: function(entity) {
            var result = false;

            if(this.isAdjacent(entity) && !(this.gridX !== entity.gridX && this.gridY !== entity.gridY)) {
                result = true;
            }

            return result;
        },

        isDiagonallyAdjacent: function(entity) {
            return this.isAdjacent(entity) && !this.isAdjacentNonDiagonal(entity);
        },

        forEachAdjacentNonDiagonalPosition: function(callback) {
            callback(this.gridX - 1, this.gridY, Types.Orientations.LEFT);
            callback(this.gridX, this.gridY - 1, Types.Orientations.UP);
            callback(this.gridX + 1, this.gridY, Types.Orientations.RIGHT);
            callback(this.gridX, this.gridY + 1, Types.Orientations.DOWN);
        },

        fadeIn: function(currentTime) {
            this.isFading = true;
            this.startFadingTime = currentTime;
        },

        blink: function(speed, callback) {
            var self = this;

            if(this.blinking) { clearInterval(this.blinking); }
            this.blinking = setInterval(function() {
                self.toggleVisibility();
            }, speed);
        },

        stopBlinking: function() {
            if(this.blinking) {
                clearInterval(this.blinking);
            }
            this.setVisible(true);
        },

    });

export default Entity;
