export default class Area {
    x: number;
    y: number;
    width: number;
    height: number;

    constructor(x: number, y: number, width: number, height: number) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
    }

    contains(entity: {gridX: number; gridY: number} | null | undefined): boolean {
        if(entity) {
            return entity.gridX >= this.x
                && entity.gridY >= this.y
                && entity.gridX < this.x + this.width
                && entity.gridY < this.y + this.height;
        } else {
            return false;
        }
    }
}
