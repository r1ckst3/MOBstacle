/**
 * A* (A-Star) algorithm for a path finder
 * @author  Andrea Giammarchi
 * @license Mit Style License
 *
 * Nach TypeScript uebertragen; nur die hier benutzte Variante (vier Richtungen, Manhattan-Abstand).
 * Wege wie im Original, auch in den Eigenheiten: das Startfeld kann ein zweites Mal aufgenommen werden,
 * bei gleichem Wert gewinnt der aelteste offene Knoten, ein Knoten wird nie nachtraeglich verbessert.
 */
type Position = [number, number];

interface Node {
    x: number;
    y: number;
    f: number;
    g: number;
    v: number;
    order: number;
    parent?: Node;
}

// Binaerer Heap: kleinstes f zuerst, bei Gleichstand der aeltere Knoten.
function before(a: Node, b: Node): boolean {
    return a.f < b.f || (a.f === b.f && a.order < b.order);
}

function push(heap: Node[], node: Node): void {
    let i = heap.length;
    while(i > 0) {
        const up = (i - 1) >> 1;
        if(!before(node, heap[up]!)) { break; }
        heap[i] = heap[up]!;
        i = up;
    }
    heap[i] = node;
}

function pop(heap: Node[]): Node {
    const first = heap[0]!, last = heap.pop()!;
    if(heap.length) {
        let i = 0;
        for(let child = 1; child < heap.length; child = 2 * i + 1) {
            if(child + 1 < heap.length && before(heap[child + 1]!, heap[child]!)) { child += 1; }
            if(!before(heap[child]!, last)) { break; }
            heap[i] = heap[child]!;
            i = child;
        }
        heap[i] = last;
    }
    return first;
}

// Reihenfolge entscheidet bei Gleichstand: oben, rechts, unten, links.
function successors(x: number, y: number, grid: number[][], rows: number, cols: number): Position[] {
    const result: Position[] = [];
    if(y - 1 > -1 && !grid[y - 1]![x]) { result.push([x, y - 1]); }
    if(x + 1 < cols && !grid[y]![x + 1]) { result.push([x + 1, y]); }
    if(y + 1 < rows && !grid[y + 1]![x]) { result.push([x, y + 1]); }
    if(x - 1 > -1 && !grid[y]![x - 1]) { result.push([x - 1, y]); }
    return result;
}

function distance(a: {x: number; y: number}, b: {x: number; y: number}): number {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Weg von start nach end als Liste von [x, y]; leer, wenn es keinen gibt. grid[y][x] != 0 ist blockiert. */
export default function AStar(grid: number[][], start: Position, end: Position): Position[] {
    const cols = grid[0]!.length,
        rows = grid.length,
        target = {x: end[0], y: end[1], v: end[0] + end[1] * cols},
        seen = new Set<number>(),
        open: Node[] = [{x: start[0], y: start[1], f: 0, g: 0, v: start[0] + start[1] * cols, order: 0}];
    let order = 0;

    // Ein belegtes Ziel ist nie erreichbar; sonst wuerde erst die ganze Karte abgesucht.
    if((start[0] !== end[0] || start[1] !== end[1]) && grid[end[1]]?.[end[0]] !== 0) { return []; }

    do {
        const current = pop(open);

        if(current.v === target.v) {
            const path: Position[] = [];
            for(let node: Node | undefined = current; node; node = node.parent) {
                path.push([node.x, node.y]);
            }
            return path.reverse();
        }

        for(const [x, y] of successors(current.x, current.y, grid, rows, cols)) {
            const v = x + y * cols;
            if(!seen.has(v)) {
                const g = current.g + distance({x, y}, current);
                push(open, {x, y, g, f: g + distance({x, y}, target), v, order: ++order, parent: current});
                seen.add(v);
            }
        }
    } while(open.length);

    return [];
}
