'use strict';
// Schachregeln ohne Spielbezug. Felder 0..63: a1 = 0, h1 = 7, a8 = 56. Grossbuchstaben sind weiss, '.' ist leer.
type Color = 'w' | 'b';
type Position = {board: string[]; turn: Color; castle: string; ep: number; half: number};
type Move = {from: number; to: number; promo?: string};
type Outcome = {winner: Color | null; reason: 'mate' | 'stalemate' | 'repetition' | 'fifty' | 'material'};

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const;
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
const DIAGONAL = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
const STRAIGHT = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

const name = (i: number) => 'abcdefgh'[i % 8]! + (Math.floor(i / 8) + 1);
const square = (text: string) => 'abcdefgh'.indexOf(text[0]!) + (Number(text[1]) - 1) * 8;
const colorOf = (piece: string): Color | null => piece === '.' ? null : piece === piece.toUpperCase() ? 'w' : 'b';
const other = (color: Color): Color => color === 'w' ? 'b' : 'w';
// Zielfeld um (dx, dy) versetzt oder -1 ausserhalb des Bretts
const step = (from: number, dx: number, dy: number) => {
    const x = from % 8 + dx, y = Math.floor(from / 8) + dy;
    return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x;
};

function fromFen(fen: string): Position {
    const [placement, turn, castle, ep, half] = fen.split(' ');
    const board: string[] = [];
    placement!.split('/').reverse().forEach(rank => {
        for(const char of rank) {
            if(char >= '1' && char <= '8') { for(let n = 0; n < Number(char); n += 1) { board.push('.'); } }
            else { board.push(char); }
        }
    });
    return {board, turn: turn === 'b' ? 'b' : 'w', castle: castle === '-' ? '' : castle || '', ep: !ep || ep === '-' ? -1 : square(ep), half: Number(half) || 0};
}

function attacked(board: string[], target: number, by: Color): boolean {
    const own = (piece: string) => by === 'w' ? piece : piece.toLowerCase();
    const at = (i: number, piece: string) => i >= 0 && board[i] === own(piece);
    const down = by === 'w' ? -1 : 1;
    if(at(step(target, -1, down), 'P') || at(step(target, 1, down), 'P')) { return true; }
    if(KNIGHT.some(([dx, dy]) => at(step(target, dx, dy), 'N')) || KING.some(([dx, dy]) => at(step(target, dx, dy), 'K'))) { return true; }
    for(const [lines, piece] of [[DIAGONAL, 'B'], [STRAIGHT, 'R']] as const) {
        for(const [dx, dy] of lines) {
            let i = step(target, dx, dy);
            while(i >= 0 && board[i] === '.') { i = step(i, dx, dy); }
            if(at(i, piece) || at(i, 'Q')) { return true; }
        }
    }
    return false;
}

const inCheck = (position: Position, color: Color = position.turn) =>
    attacked(position.board, position.board.indexOf(color === 'w' ? 'K' : 'k'), other(color));

// Alle Zuege nach Gangart, noch ohne Pruefung auf das eigene Schach.
function pseudoMoves(position: Position): Move[] {
    const {board, turn, castle, ep} = position, moves: Move[] = [];
    const free = (i: number) => i >= 0 && colorOf(board[i]!) !== turn;
    for(let from = 0; from < 64; from += 1) {
        if(colorOf(board[from]!) !== turn) { continue; }
        const kind = board[from]!.toUpperCase();
        if(kind === 'P') {
            const up = turn === 'w' ? 1 : -1, rank = Math.floor(from / 8);
            const push = (to: number) => {
                if(to >= 56 || to < 8) { for(const promo of ['q', 'r', 'b', 'n']) { moves.push({from, to, promo}); } }
                else { moves.push({from, to}); }
            };
            const one = step(from, 0, up);
            if(one >= 0 && board[one] === '.') {
                push(one);
                if(rank === (turn === 'w' ? 1 : 6) && board[one + 8 * up] === '.') { push(one + 8 * up); }
            }
            for(const dx of [-1, 1]) {
                const to = step(from, dx, up);
                if(to >= 0 && (colorOf(board[to]!) === other(turn) || to === ep)) { push(to); }
            }
        } else if(kind === 'N' || kind === 'K') {
            for(const [dx, dy] of kind === 'N' ? KNIGHT : KING) {
                const to = step(from, dx, dy);
                if(free(to)) { moves.push({from, to}); }
            }
        } else {
            const lines = kind === 'B' ? DIAGONAL : kind === 'R' ? STRAIGHT : [...DIAGONAL, ...STRAIGHT];
            for(const [dx, dy] of lines) {
                for(let to = step(from, dx, dy); free(to); to = step(to, dx, dy)) {
                    moves.push({from, to});
                    if(board[to] !== '.') { break; }
                }
            }
        }
    }
    // Rochade: Koenig und Turm unbewegt, Weg frei, Koenig steht nicht im Schach und zieht durch keines.
    const home = turn === 'w' ? 4 : 60, enemy = other(turn);
    const rook = turn === 'w' ? 'R' : 'r', king = turn === 'w' ? 'K' : 'k';
    if(board[home] === king && !attacked(board, home, enemy)) {
        if(castle.includes(turn === 'w' ? 'K' : 'k') && board[home + 3] === rook && board[home + 1] === '.' && board[home + 2] === '.' &&
           !attacked(board, home + 1, enemy) && !attacked(board, home + 2, enemy)) { moves.push({from: home, to: home + 2}); }
        if(castle.includes(turn === 'w' ? 'Q' : 'q') && board[home - 4] === rook && board[home - 1] === '.' && board[home - 2] === '.' && board[home - 3] === '.' &&
           !attacked(board, home - 1, enemy) && !attacked(board, home - 2, enemy)) { moves.push({from: home, to: home - 2}); }
    }
    return moves;
}

// Zug ausfuehren (er muss zu den Gangarten passen); das Ergebnis ist eine neue Stellung.
function apply(position: Position, move: Move): Position {
    const board = position.board.slice(), piece = board[move.from]!, kind = piece.toUpperCase();
    const capture = board[move.to] !== '.';
    board[move.to] = move.promo ? (position.turn === 'w' ? move.promo.toUpperCase() : move.promo) : piece;
    board[move.from] = '.';
    let ep = -1;
    if(kind === 'P') {
        if(move.to === position.ep) { board[move.to + (position.turn === 'w' ? -8 : 8)] = '.'; }
        if(Math.abs(move.to - move.from) === 16) { ep = (move.to + move.from) / 2; }
    }
    if(kind === 'K' && Math.abs(move.to - move.from) === 2) {
        const short = move.to > move.from, corner = short ? move.from + 3 : move.from - 4;
        board[short ? move.from + 1 : move.from - 1] = board[corner]!;
        board[corner] = '.';
    }
    // Rochaderecht erlischt, sobald Koenig oder Turm ihr Feld verlassen oder der Turm geschlagen wird.
    let castle = position.castle;
    for(const [field, rights] of [[4, 'KQ'], [60, 'kq'], [0, 'Q'], [7, 'K'], [56, 'q'], [63, 'k']] as const) {
        if(move.from === field || move.to === field) { for(const right of rights) { castle = castle.replace(right, ''); } }
    }
    return {board, turn: other(position.turn), castle, ep, half: kind === 'P' || capture ? 0 : position.half + 1};
}

const legalMoves = (position: Position) => pseudoMoves(position).filter(move => !inCheck(apply(position, move), position.turn));

// Stellungsschluessel fuer die dreifache Wiederholung: en passant zaehlt nur, wenn man dort wirklich schlagen darf.
function key(position: Position): string {
    const ep = position.ep >= 0 && legalMoves(position).some(m => m.to === position.ep && position.board[m.from]!.toUpperCase() === 'P') ? position.ep : -1;
    return position.board.join('') + position.turn + position.castle + ep;
}

const shade = (i: number) => (i % 8 + Math.floor(i / 8)) % 2;
const pieces = (position: Position, color: Color) => position.board
    .map((piece, i) => ({kind: piece.toUpperCase(), color: colorOf(piece), shade: shade(i)}))
    .filter(p => p.color === color && p.kind !== 'K');

// Mit diesem Material kann niemand mehr mattsetzen: Koenig allein, ein Springer oder gleichfarbige Laeufer.
function deadMaterial(position: Position): boolean {
    const rest = pieces(position, 'w').concat(pieces(position, 'b'));
    return rest.length === 0 || (rest.length === 1 && (rest[0]!.kind === 'N' || rest[0]!.kind === 'B')) ||
        rest.every(p => p.kind === 'B' && p.shade === rest[0]!.shade);
}

// Zeit abgelaufen: kann `color` mit irgendeiner Zugfolge noch mattsetzen?
function canMate(position: Position, color: Color): boolean {
    const own = pieces(position, color), enemy = pieces(position, other(color));
    if(deadMaterial(position) || own.length === 0) { return false; }
    // Eine einzelne Leichtfigur braucht gegnerisches Material, das dem Koenig den Weg verstellt.
    if(own.length === 1 && (own[0]!.kind === 'N' || own[0]!.kind === 'B')) { return enemy.length > 0; }
    return true;
}

// Ende nach den Brettregeln; `seen` = wie oft die aktuelle Stellung schon da war (diese mitgezaehlt).
function outcome(position: Position, seen: number): Outcome | null {
    if(!legalMoves(position).length) {
        return inCheck(position) ? {winner: other(position.turn), reason: 'mate'} : {winner: null, reason: 'stalemate'};
    }
    if(deadMaterial(position)) { return {winner: null, reason: 'material'}; }
    if(seen >= 3) { return {winner: null, reason: 'repetition'}; }
    if(position.half >= 100) { return {winner: null, reason: 'fifty'}; }
    return null;
}

// "e2e4", bei Umwandlung "e7e8q"
const notation = (move: Move) => name(move.from) + name(move.to) + (move.promo || '');

function perft(position: Position, depth: number): number {
    if(depth === 0) { return 1; }
    const moves = legalMoves(position);
    return depth === 1 ? moves.length : moves.reduce((sum, move) => sum + perft(apply(position, move), depth - 1), 0);
}

const api = {START, fromFen, apply, legalMoves, inCheck, key, outcome, canMate, deadMaterial, notation, square, name, other, perft};
module.exports = api;
export type Api = typeof api;
export type {Color, Position, Move, Outcome};
