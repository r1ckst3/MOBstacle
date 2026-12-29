interface Viewer {
    mobile?: boolean;
    tilesize?: number;
    getCameraGrid?(): {width: number; height: number} | null;
}
interface Tracked {
    x?: number;
    y?: number;
    gridX: number;
    gridY: number;
}

export default class Camera {
    renderer: Viewer;
    x = 0;
    y = 0;
    gridX = 0;
    gridY = 0;
    offset = 0.5;
    gridW = 0;
    gridH = 0;

    constructor(renderer: Viewer) {
        this.renderer = renderer;
        this.rescale();
    }

    rescale(): void {
        const factor = this.renderer.mobile ? 1 : 2;

        const grid = this.renderer.getCameraGrid ? this.renderer.getCameraGrid() : null;
        this.gridW = grid ? grid.width : 15 * factor;
        this.gridH = grid ? grid.height : 7 * factor;
    }

    setPosition(x: number, y: number): void {
        this.x = x;
        this.y = y;

        this.gridX = Math.floor(x / 16);
        this.gridY = Math.floor(y / 16);
    }

    setGridPosition(x: number, y: number): void {
        this.gridX = x;
        this.gridY = y;

        this.x = this.gridX * 16;
        this.y = this.gridY * 16;
    }

    getCenteredPosition(entity: Tracked): {x: number; y: number} {
        const ts = (this.renderer && this.renderer.tilesize) || 16,
            px = Number.isFinite(entity.x) ? entity.x! : entity.gridX * ts,
            py = Number.isFinite(entity.y) ? entity.y! : entity.gridY * ts;
        const centred = {
            x: Math.round(px + ts / 2 - this.gridW * ts / 2),
            y: Math.round(py + ts / 2 - this.gridH * ts / 2)
        };
        // Kellerarena: passt der Raum ins Bild, steht die Kamera auf ihm, damit der ganze Ring zu sehen ist
        const room = (this.renderer as {game?: {map?: {arena?: {room: {x: number; y: number; w: number; h: number}} | null} | null} | null} | undefined)?.game?.map?.arena?.room;
        if(room && entity.gridX >= room.x && entity.gridX < room.x + room.w && entity.gridY >= room.y && entity.gridY <= room.y + room.h) {
            if(room.w <= this.gridW) { centred.x = Math.round((room.x + room.w / 2 - this.gridW / 2) * ts); }
            if(room.h <= this.gridH) { centred.y = Math.round((room.y + room.h / 2 - this.gridH / 2) * ts); }
        }
        return centred;
    }

    lookAt(entity: Tracked): void {
        const position = this.getCenteredPosition(entity);
        this.setPosition(position.x, position.y);
    }

    getVisibleTileBounds(extra?: number): {left: number; top: number; right: number; bottom: number} {
        const ts = (this.renderer && this.renderer.tilesize) || 16,
            margin = Math.max(0, Math.floor(Number(extra) || 0));
        return {
            left: Math.floor(this.x / ts) - margin,
            top: Math.floor(this.y / ts) - margin,
            right: Math.ceil((this.x + this.gridW * ts) / ts) + margin,
            bottom: Math.ceil((this.y + this.gridH * ts) / ts) + margin
        };
    }

    forEachVisiblePosition(callback: (x: number, y: number) => void, extra?: number): void {
        const bounds = this.getVisibleTileBounds(extra);
        for(let y = bounds.top; y < bounds.bottom; y += 1) {
            for(let x = bounds.left; x < bounds.right; x += 1) {
                callback(x, y);
            }
        }
    }

    isVisible(entity: {gridX: number; gridY: number}): boolean {
        return this.isVisiblePosition(entity.gridX, entity.gridY);
    }

    isVisiblePosition(x: number, y: number): boolean {
        const bounds = this.getVisibleTileBounds(0);
        return x >= bounds.left && x < bounds.right &&
               y >= bounds.top && y < bounds.bottom;
    }

    focusEntity(entity: Tracked): void {
        this.lookAt(entity);
    }
}
