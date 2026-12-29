const damageInfoColors = {
    received: {fill: "rgb(255, 50, 50)", stroke: "rgb(255, 180, 180)"},
    inflicted: {fill: "white", stroke: "#373737"},
    healed: {fill: "rgb(80, 255, 80)", stroke: "rgb(50, 120, 50)"}
};
type InfoType = keyof typeof damageInfoColors;

class DamageInfo {
    id: string;
    value: number | string;
    x: number;
    y: number;
    opacity = 1.0;
    lastTime = 0;
    speed = 100;
    fillColor: string;
    strokeColor: string;
    declare destroy_callback: ((id: string) => void) | undefined;

    constructor(id: string, value: number | string, x: number, y: number, type: InfoType) {
        this.id = id;
        this.value = value;
        this.x = x;
        this.y = y;
        this.fillColor = damageInfoColors[type].fill;
        this.strokeColor = damageInfoColors[type].stroke;
    }

    isTimeToAnimate(time: number): boolean {
        return (time - this.lastTime) > this.speed;
    }

    update(time: number): void {
        if(this.isTimeToAnimate(time)) {
            this.lastTime = time;
            this.tick();
        }
    }

    tick(): void {
        this.y -= 1;
        this.opacity -= 0.07;
        if(this.opacity < 0) {
            this.destroy();
        }
    }

    onDestroy(callback: (id: string) => void): void {
        this.destroy_callback = callback;
    }

    destroy(): void {
        if(this.destroy_callback) {
            this.destroy_callback(this.id);
        }
    }
}

export default class InfoManager {
    game: {currentTime: number};
    infos: Record<string, DamageInfo> = {};
    destroyQueue: string[] = [];

    constructor(game: {currentTime: number}) {
        this.game = game;
    }

    addDamageInfo(value: number | string, x: number, y: number, type: InfoType): void {
        const time = this.game.currentTime,
            id = time + "" + Math.abs(Number(value)) + "" + x + "" + y,
            info = new DamageInfo(id, value, x, y, type);

        info.onDestroy(destroyed => {
            this.destroyQueue.push(destroyed);
        });
        this.infos[id] = info;
    }

    forEachInfo(callback: (info: DamageInfo) => void): void {
        for(const id in this.infos) {
            callback(this.infos[id]!);
        }
    }

    update(time: number): void {
        this.forEachInfo(info => {
            info.update(time);
        });

        this.destroyQueue.forEach(id => {
            delete this.infos[id];
        });
        this.destroyQueue = [];
    }
}
