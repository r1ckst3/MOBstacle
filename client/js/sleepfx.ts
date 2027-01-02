// Geschlossene Augen fuer Schlafende: ueber die offenen Augen des Bildes "idle_down" gemalt.
// Angaben in Pixeln des 24x24-Bildes.
type Rect = [color: string, x: number, y: number, w: number, h: number];

// heller als die Pupillen, sonst wirken die Lider in Spielgroesse wie offene Augen
const LID = '#b56e48';
const eyes = (skin: string): Rect[] => [[skin, 9, 8, 2, 2], [skin, 13, 8, 2, 2], [LID, 9, 9, 2, 1], [LID, 13, 9, 2, 1]];

export const CLOSED: Record<string, Rect[]> = {
    villager: eyes('#faa676'),
    priest: eyes('#faa676'),
    villagegirl: eyes('#fcb992'),
    scientist: eyes('#faa676'),
    coder: eyes('#faa676'),
    // Die Sonnenbrille liegt nachts auf dem Nachttisch.
    agent: [['#faa676', 8, 8, 8, 3], [LID, 9, 9, 2, 1], [LID, 13, 9, 2, 1]]
};

/** left/top/unit: Lage und Pixelgroesse, mit der das Bild gerade gezeichnet wurde. */
export function closeEyes(context: CanvasRenderingContext2D, sprite: string, left: number, top: number, unit: number): void {
    for(const [color, x, y, w, h] of CLOSED[sprite] || []) {
        context.fillStyle = color;
        context.fillRect(left + x * unit, top + y * unit, w * unit, h * unit);
    }
}
