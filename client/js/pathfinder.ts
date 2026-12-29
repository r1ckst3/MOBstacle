import AStar from './astar.js';

interface Walker {
    gridX: number;
    gridY: number;
}
interface Obstacle extends Walker {
    nextGridX: number;
    nextGridY: number;
    isMoving(): boolean;
}
type Grid = number[][];
type Path = [number, number][];

export default class Pathfinder {
    width: number;
    height: number;
    grid: Grid | null = null;
    blankGrid: Grid = [];
    ignored: Obstacle[] = [];
    openedTiles: {x: number; y: number; value: number}[] = [];

    constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        this.initBlankGrid_();
    }

    initBlankGrid_(): void {
        for(let i = 0; i < this.height; i += 1) {
            const row: number[] = [];
            for(let j = 0; j < this.width; j += 1) {
                row[j] = 0;
            }
            this.blankGrid[i] = row;
        }
    }

    findPath(grid: Grid, entity: Walker, x: number, y: number, findIncomplete?: boolean): Path {
        const start: [number, number] = [entity.gridX, entity.gridY],
            end: [number, number] = [x, y];
        let path: Path;

        this.grid = grid;
        this.openIgnoredTiles_();
        path = AStar(this.grid, start, end);

        if(path.length === 0 && findIncomplete === true) {
            path = this.findIncompletePath_(start, end);
        }

        return path;
    }

    findIncompletePath_(start: [number, number], end: [number, number]): Path {
        let incomplete: Path = [];
        const perfect = AStar(this.blankGrid, start, end);

        for(let i = perfect.length - 1; i > 0; i -= 1) {
            const [x, y] = perfect[i]!;

            if(this.grid![y]![x] === 0) {
                incomplete = AStar(this.grid!, start, [x, y]);
                break;
            }
        }
        return incomplete;
    }

    ignoreEntity(entity: Obstacle | null | undefined): void {
        if(entity) {
            this.ignored.push(entity);
        }
    }

    openIgnoredTiles_(): void {
        this.ignored.forEach(entity => {
            const x = entity.isMoving() ? entity.nextGridX : entity.gridX,
                y = entity.isMoving() ? entity.nextGridY : entity.gridY;

            if(x >= 0 && y >= 0) {
                const row = this.grid![y]!;
                this.openedTiles.push({x: x, y: y, value: row[x]!});
                row[x] = 0;
            }
        });
    }

    clearIgnoreList(): void {
        let tile;
        while((tile = this.openedTiles.pop())) {
            this.grid![tile.y]![tile.x] = tile.value;
        }
        this.ignored = [];
    }
}
