import Entity from './entity.js';
import Transition from './transition.js';
import Timer from './timer.js';
import type {Entity as EntityType, GridPos} from './entity.js';
import type {Sprite} from './sprite.js';

export type Point = [number, number];

export interface Character extends EntityType {
    nextGridX: number;
    nextGridY: number;
    orientation: number;
    slant?: number;
    diagonalSteps?: boolean;
    atkSpeed: number;
    moveSpeed: number;
    walkSpeed: number;
    idleSpeed: number;
    attackCooldown: Timer;
    movement: Transition;
    path: Point[] | null;
    step: number;
    destination?: GridPos;
    newDestination: {x: number; y: number} | null;
    interrupted?: boolean;
    target: EntityType | null;
    unconfirmedTarget: Character | null;
    attackers: Record<string, Character>;
    hitPoints: number;
    maxHitPoints: number;
    isDead: boolean;
    attackingMode: boolean;
    followingMode: boolean;
    hurting?: ReturnType<typeof setTimeout>;
    request_path_callback?: (x: number, y: number) => Point[];
    start_pathing_callback?: (path: Point[]) => void;
    stop_pathing_callback?: (x: number, y: number) => void;
    before_step_callback?: () => void;
    step_callback?: () => void;
    aggro_callback?: (character: Character) => void;
    checkaggro_callback?: () => void;
    death_callback?: () => void;
    hasmoved_callback?: (character: Character) => void;

    forEachAttacker(callback: (attacker: Character) => void): void;
    disengage(): void;
    setMaxHitPoints(hp: number): void;
    setDefaultAnimation(): void;
    hasWeapon(): boolean;
    animate(animation: string, speed: number, count?: number, onEndCount?: () => void): void;
    turnTo(orientation: number): void;
    setOrientation(orientation: number | undefined): void;
    hit(orientation?: number): void;
    walk(orientation?: number): void;
    moveTo_(x: number, y: number, callback?: () => void): void;
    requestPathfindingTo(x: number, y: number): Point[];
    onRequestPath(callback: (x: number, y: number) => Point[]): void;
    onStartPathing(callback: (path: Point[]) => void): void;
    onStopPathing(callback: (x: number, y: number) => void): void;
    followPath(path: Point[]): void;
    followStep(x: number, y: number): boolean;
    getStepDuration(): number;
    continueTo(x: number, y: number): void;
    updateMovement(): void;
    updatePositionOnGrid(): void;
    nextStep(): void;
    onBeforeStep(callback: () => void): void;
    onStep(callback: () => void): void;
    isMoving(): boolean;
    hasNextStep(): boolean;
    hasChangedItsPath(): boolean;
    isNear(character: GridPos, distance: number): boolean;
    onAggro(callback: (character: Character) => void): void;
    onCheckAggro(callback: () => void): void;
    checkAggro(): void;
    aggro(character: Character): void;
    onDeath(callback: () => void): void;
    faceTarget(): void;
    lookAtTarget(): void;
    go(x: number, y: number): void;
    follow(entity: GridPos | null | undefined): void;
    stop(): void;
    engage(character: EntityType): void;
    isAttacking(): boolean;
    swinging?: boolean;
    swing(): boolean;
    getOrientationTo(character: GridPos): number;
    isAttackedBy(character: {id: number}): boolean;
    addAttacker(character: Character): void;
    removeAttacker(character: {id: number}): void;
    setTarget(character: EntityType): void;
    removeTarget(): void;
    hasTarget(): boolean;
    waitToAttack(character: Character): void;
    isWaitingToAttack(character: Character): boolean;
    canAttack(time: number): boolean;
    canReachTarget(): boolean;
    die(): void;
    onHasMoved(callback: (character: Character) => void): void;
    hasMoved(): void;
    hurt(): void;
    stopHurting(): void;
    setAttackRate(rate: number): void;
}

    var Character = Entity.extend<Character, [id: number, kind: number]>({
        init: function(id, kind) {
            var self = this;

            this._super(id, kind);

            this.nextGridX = -1;
            this.nextGridY = -1;
            this.orientation = Types.Orientations.DOWN;
            this.diagonalSteps = true;

            this.atkSpeed = 50;
            this.moveSpeed = 120;
            this.walkSpeed = 100;
            this.idleSpeed = 450;
            this.setAttackRate(800);

            this.movement = new Transition();
            this.path = null;
            this.newDestination = null;
            this.target = null;
            this.unconfirmedTarget = null;
            this.attackers = {};

            this.hitPoints = 0;
            this.maxHitPoints = 0;

            this.isDead = false;
            this.attackingMode = false;
            this.followingMode = false;
        },

        clean: function() {
            this.forEachAttacker(function(attacker) {
                attacker.disengage();
                attacker.idle();
            });
        },

        setMaxHitPoints: function(hp) {
            this.maxHitPoints = hp;
            this.hitPoints = hp;
        },

        setDefaultAnimation: function() {
            this.idle();
        },

        hasWeapon: function() {
            return false;
        },

        hasShadow: function() {
            return true;
        },
        animate: function(animation, speed, count, onEndCount) {
            var oriented = ['atk', 'walk', 'idle'],
                o = this.orientation,
                requested = animation,
                direction;

            // Ein Schlag per Knopf laeuft zu Ende, auch waehrend die Figur geht.
            if(this.swinging && (animation === 'walk' || animation === 'idle') &&
               this.currentAnimation && this.currentAnimation.name.slice(0, 3) === 'atk') {
                return;
            }

            if(!(this.currentAnimation && this.currentAnimation.name === "death")) {
                this.flipSpriteX = false;
                this.flipSpriteY = false;

                if(oriented.indexOf(animation) >= 0) {
                    var authoredLeft = o === Types.Orientations.LEFT &&
                        this.sprite && this.sprite.custom && this.animations &&
                        this.animations[animation + "_left"];
                    direction = authoredLeft ? "left" :
                        (o === Types.Orientations.LEFT ? "right" : Types.getOrientationAsString(o));
                    var slanted = this.slant ? animation + (this.slant > 0 ? "_downright" : "_upright") : '';
                    if(slanted && this.animations && this.animations[slanted]) {
                        animation = slanted;
                        this.flipSpriteX = o === Types.Orientations.LEFT;
                    } else {
                        animation += "_" + direction;
                        this.flipSpriteX = (o === Types.Orientations.LEFT && !authoredLeft);
                    }
                }

                if(this.animations && !this.animations[animation]) {
                    if(direction && this.animations["idle_" + direction]) {
                        animation = "idle_" + direction;
                    } else if(this.animations.idle_down) {
                        animation = "idle_down";
                    } else if(this.animations[requested]) {
                        animation = requested;
                    } else {
                        animation = Object.keys(this.animations!)[0]!;
                    }
                }

                var customAnimation = this.sprite && this.sprite.custom &&
                    this.sprite.animationData && this.sprite.animationData[animation];
                if(customAnimation && customAnimation.flipX === true) {
                    this.flipSpriteX = !this.flipSpriteX;
                }
                this.setAnimation(animation, speed, count, onEndCount);
            }
        },

        turnTo: function(orientation) {
            this.orientation = orientation;
            this.slant = 0;
            this.idle();
        },

        setOrientation: function(orientation) {
            if(orientation) {
                this.orientation = orientation;
                this.slant = 0;
            }
        },

        idle: function(orientation) {
            this.setOrientation(orientation);
            this.animate("idle", this.idleSpeed);
        },

        hit: function(orientation) {
            this.swinging = false;
            this.setOrientation(orientation);
            this.animate("atk", this.atkSpeed, 1);
        },

        // Schlag ins Leere oder im Laufen: nur das Bild, der Kampf bleibt wie er ist.
        swing: function() {
            var self = this;
            if(this.currentAnimation && this.currentAnimation.name.slice(0, 3) === 'atk') { return false; }
            this.swinging = false;
            this.animate("atk", this.atkSpeed, 1, function() {
                self.swinging = false;
                if(self.isMoving()) { self.walk(); } else { self.idle(); }
            });
            this.swinging = true;
            return true;
        },

        walk: function(orientation) {
            this.setOrientation(orientation);
            this.animate("walk", this.walkSpeed);
        },

        moveTo_: function(x, y, callback) {
            this.destination = { gridX: x, gridY: y };

            if(this.isMoving()) {
                this.continueTo(x, y);
            }
            else {
                var path = this.requestPathfindingTo(x, y);

                this.followPath(path);
            }
        },

        requestPathfindingTo: function(x, y) {
            if(this.request_path_callback) {
                return this.request_path_callback(x, y);
            } else {
                console.error(this.id + " couldn't request pathfinding to "+x+", "+y);
                return [];
            }
        },

        onRequestPath: function(callback) {
            this.request_path_callback = callback;
        },

        onStartPathing: function(callback) {
            this.start_pathing_callback = callback;
        },

        onStopPathing: function(callback) {
            this.stop_pathing_callback = callback;
        },

        followPath: function(path) {
            if(path.length > 1) {
                this.path = path;
                this.step = 0;

                if(this.followingMode) {
                    path.pop();
                }

                if(this.start_pathing_callback) {
                    this.start_pathing_callback(path);
                }
                this.nextStep();
            }
        },

        followStep: function(x, y) {
            var last = this.isMoving() ? this.path![this.path!.length - 1]! : [this.gridX, this.gridY] as Point,
                dx = Math.abs(last[0] - x), dy = Math.abs(last[1] - y),
                distance = this.diagonalSteps ? Math.max(dx, dy) : dx + dy;

            if(distance > 1 || this.newDestination) {
                return false;
            }
            this.destination = { gridX: x, gridY: y };
            this.followingMode = false;
            this.interrupted = false;
            if(distance === 1) {
                if(this.isMoving()) {
                    this.path!.push([x, y]);
                } else {
                    this.followPath([last, [x, y]]);
                }
            }
            return true;
        },

        getStepDuration: function() {
            var behind = this.path ? this.path.length - 1 - this.step : 0;

            return this.moveSpeed * (behind > 2 ? 0.5 : behind > 1 ? 0.7 : behind > 0 ? 0.9 : 1);
        },

        continueTo: function(x, y) {
            this.newDestination = { x: x, y: y };
        },

        updateMovement: function() {
            var p = this.path!,
                i = this.step;

            if(p[i]![0] !== p[i-1]![0] && p[i]![1] !== p[i-1]![1]) {
                this.orientation = p[i]![0] < p[i-1]![0] ? Types.Orientations.LEFT : Types.Orientations.RIGHT;
                this.slant = p[i]![1] < p[i-1]![1] ? -1 : 1;
                this.walk();
                return;
            }
            if(p[i]![0] < p[i-1]![0]) {
                this.walk(Types.Orientations.LEFT);
            }
            if(p[i]![0] > p[i-1]![0]) {
                this.walk(Types.Orientations.RIGHT);
            }
            if(p[i]![1] < p[i-1]![1]) {
                this.walk(Types.Orientations.UP);
            }
            if(p[i]![1] > p[i-1]![1]) {
                this.walk(Types.Orientations.DOWN);
            }
        },

        updatePositionOnGrid: function() {
            this.setGridPosition(this.path![this.step]![0], this.path![this.step]![1]);
        },

        nextStep: function() {
            var stop = false,
                x, y, path;

            if(this.isMoving()) {
                if(this.before_step_callback) {
                    this.before_step_callback();
                }

                this.updatePositionOnGrid();
                this.checkAggro();

                if(this.interrupted) {
                    stop = true;
                    this.interrupted = false;
                }
                else {
                    if(this.hasNextStep()) {
                        this.nextGridX = this.path![this.step+1]![0];
                        this.nextGridY = this.path![this.step+1]![1];
                    }

                    if(this.step_callback) {
                        this.step_callback();
                    }

                    if(this.hasChangedItsPath()) {
                        x = this.newDestination!.x;
                        y = this.newDestination!.y;
                        path = this.requestPathfindingTo(x, y);

                        this.newDestination = null;
                        if(path.length < 2) {
                            stop = true;
                        }
                        else {
                            this.followPath(path);
                        }
                    }
                    else if(this.hasNextStep()) {
                        this.step += 1;
                        this.updateMovement();
                    }
                    else {
                        stop = true;
                    }
                }

                if(stop) {
                    this.path = null;
                    this.idle();

                    if(this.stop_pathing_callback) {
                        this.stop_pathing_callback(this.gridX, this.gridY);
                    }
                }
            }
        },

        onBeforeStep: function(callback) {
            this.before_step_callback = callback;
        },

        onStep: function(callback) {
            this.step_callback = callback;
        },

        isMoving: function() {
            return !(this.path === null);
        },

        hasNextStep: function() {
            return (this.path!.length - 1 > this.step);
        },

        hasChangedItsPath: function() {
            return !(this.newDestination === null);
        },

        isNear: function(character, distance) {
            var dx, dy, near = false;

            dx = Math.abs(this.gridX - character.gridX);
            dy = Math.abs(this.gridY - character.gridY);

            if(dx <= distance && dy <= distance) {
                near = true;
            }
            return near;
        },

        onAggro: function(callback) {
            this.aggro_callback = callback;
        },

        onCheckAggro: function(callback) {
            this.checkaggro_callback = callback;
        },

        checkAggro: function() {
            if(this.checkaggro_callback) {
                this.checkaggro_callback();
            }
        },

        aggro: function(character) {
            if(this.aggro_callback) {
                this.aggro_callback(character);
            }
        },

        onDeath: function(callback) {
            this.death_callback = callback;
        },

        faceTarget: function() {
            if(!this.isMoving() && this.isAdjacent(this.target)) {
                this.lookAtTarget();
            }
        },

        lookAtTarget: function() {
            if(this.target) {
                this.turnTo(this.getOrientationTo(this.target));
            }
        },

        go: function(x, y) {
            if(this.isAttacking()) {
                this.disengage();
            }
            else if(this.followingMode) {
                this.followingMode = false;
                this.target = null;
            }
            this.moveTo_(x, y);
        },

        follow: function(entity) {
            if(entity) {
                this.followingMode = true;
                this.moveTo_(entity.gridX, entity.gridY);
            }
        },

        stop: function() {
            if(this.isMoving()) {
                this.interrupted = true;
            }
        },

        engage: function(character) {
            this.attackingMode = true;
            this.followingMode = false;
            this.setTarget(character);
        },

        disengage: function() {
            this.attackingMode = false;
            this.followingMode = false;
            this.removeTarget();
        },

        isAttacking: function() {
            return this.attackingMode;
        },

        getOrientationTo: function(character) {
            if(this.gridX < character.gridX) {
                return Types.Orientations.RIGHT;
            } else if(this.gridX > character.gridX) {
                return Types.Orientations.LEFT;
            } else if(this.gridY > character.gridY) {
                return Types.Orientations.UP;
            } else {
                return Types.Orientations.DOWN;
            }
        },

        isAttackedBy: function(character) {
            return (character.id in this.attackers);
        },

        addAttacker: function(character) {
            if(!this.isAttackedBy(character)) {
                this.attackers[character.id] = character;
            } else {
                console.error(this.id + " is already attacked by " + character.id);
            }
        },

        removeAttacker: function(character) {
            if(this.isAttackedBy(character)) {
                delete this.attackers[character.id];
            } else {
                console.error(this.id + " is not attacked by " + character.id);
            }
        },

        forEachAttacker: function(callback) {
            // for-in: der Aufrufer darf dabei Angreifer entfernen
            for(const id in this.attackers) {
                callback(this.attackers[id]!);
            }
        },

        setTarget: function(character) {
            if(this.target !== character) {
                if(this.hasTarget()) {
                    this.removeTarget();
                }
                this.unconfirmedTarget = null;
                this.target = character;
            }
        },

        removeTarget: function() {
            var self = this;

            if(this.target) {
                if(this.target instanceof Character) {
                    this.target.removeAttacker(this);
                }
                this.target = null;
            }
        },

        hasTarget: function() {
            return !(this.target === null);
        },

        waitToAttack: function(character) {
            this.unconfirmedTarget = character;
        },

        isWaitingToAttack: function(character) {
            return (this.unconfirmedTarget === character);
        },

        canAttack: function(time) {
            if(this.canReachTarget() && this.attackCooldown.isOver(time)) {
                return true;
            }
            return false;
        },

        canReachTarget: function() {
            if(this.hasTarget() && this.isAdjacentNonDiagonal(this.target!)) {
                return true;
            }
            return false;
        },

        die: function() {
            this.removeTarget();
            this.isDead = true;

            if(this.death_callback) {
                this.death_callback();
            }
        },

        onHasMoved: function(callback) {
            this.hasmoved_callback = callback;
        },

        hasMoved: function() {
            if(this.hasmoved_callback) {
                this.hasmoved_callback(this);
            }
        },

        hurt: function() {
            var self = this;

            this.stopHurting();
            if(!this.hurtSprite) { return; }
            this.sprite = this.hurtSprite as Sprite;    // nur zum Zeichnen; echtes Bild: normalSprite
            this.hurting = setTimeout(this.stopHurting.bind(this), 75);
        },

        stopHurting: function() {
            this.sprite = this.normalSprite;
            clearTimeout(this.hurting);
        },

        setAttackRate: function(rate) {
            this.attackCooldown = new Timer(rate);
        }
    });

export default Character;
