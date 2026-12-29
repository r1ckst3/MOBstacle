export default class AnimatedTile {
    startId: number;
    id: number;
    length: number;
    speed: number;
    index: number;
    lastTime = 0;

    constructor(id: number, length: number, speed: number, index: number) {
        this.startId = id;
        this.id = id;
        this.length = length;
        this.speed = speed;
        this.index = index;
    }

    tick(): void {
        if((this.id - this.startId) < this.length - 1) {
            this.id += 1;
        } else {
            this.id = this.startId;
        }
    }

    animate(time: number): boolean {
        if((time - this.lastTime) > this.speed) {
            this.tick();
            this.lastTime = time;
            return true;
        } else {
            return false;
        }
    }
}
