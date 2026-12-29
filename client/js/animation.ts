export default class Animation {
    name: string;
    start: number;
    length: number;
    row: number;
    width: number;
    height: number;
    lastTime = 0;
    currentFrame: {index: number; x: number; y: number};
    // Erst nach setSpeed/setCount gesetzt.
    declare speed: number;
    declare count: number | undefined;
    declare endcount_callback: (() => void) | undefined;

    constructor(name: string, length: number, row: number, width: number, height: number, start?: number) {
        this.name = name;
        this.start = start || 0;
        this.length = length;
        this.row = row;
        this.width = width;
        this.height = height;
        this.currentFrame = {index: 0, x: this.width * this.start, y: this.row * this.height};
    }

    tick(): void {
        let i = this.currentFrame.index;

        i = (i < this.length - 1) ? i + 1 : 0;

        if(this.count !== undefined && this.count > 0) {
            if(i === 0) {
                this.count -= 1;
                if(this.count === 0) {
                    this.currentFrame.index = 0;
                    this.endcount_callback!();
                    return;
                }
            }
        }

        this.currentFrame.x = this.width * (this.start + i);
        this.currentFrame.y = this.height * this.row;
        this.currentFrame.index = i;
    }

    setSpeed(speed: number): void {
        this.speed = speed;
    }

    setCount(count: number, onEndCount: () => void): void {
        this.count = count;
        this.endcount_callback = onEndCount;
    }

    isTimeToAnimate(time: number): boolean {
        return (time - this.lastTime) > this.speed;
    }

    update(time: number): boolean {
        if(this.lastTime === 0 && this.name.slice(0, 3) === "atk") {
            this.lastTime = time;
        }

        if(this.isTimeToAnimate(time)) {
            this.lastTime = time;
            this.tick();
            return true;
        } else {
            return false;
        }
    }

    reset(): void {
        this.lastTime = 0;
        this.currentFrame = {index: 0, x: this.width * this.start, y: this.row * this.height};
    }
}
