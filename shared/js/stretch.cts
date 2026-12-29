// Nord-Sued-Streckung der Karte (tools/map/stretch.js): Koordinaten zwischen Originalhoehe und heutiger
// Karte umrechnen. stretch = {split, base, total, bands: [{at, rows}]}, Stuecke von oben nach unten; at[x] ist
// je Spalte die Originalzeile, vor der 'rows' neue Zeilen liegen. Innenraeume (x >= split) bleiben stehen; alles ab Zeile 'base'
// (Hoehle, Stuben) rutscht geschlossen nach unten.
'use strict';

export type Stretch = {split: number; base: number; total: number; bands: {rows: number; at: number[]}[]};
type Spot = {x: number; y: number};
export type Api = {
    y(stretch: Stretch | null | undefined, x: number, row: number): number;
    original(stretch: Stretch | null | undefined, x: number, row: number): number;
    point(stretch: Stretch | null | undefined, spot: Spot): Spot;
};

declare var module: {exports: unknown};

// Originalzeile -> heutige Zeile
function y(stretch: Stretch | null | undefined, x: number, row: number): number {
    if(!stretch) { return row; }
    if(row >= stretch.base) { return row + stretch.total; }
    if(x >= stretch.split) { return row; }
    return stretch.bands.reduce(function(sum, band) { return band.at[x]! <= row ? sum + band.rows : sum; }, row);
}

// heutige Zeile -> Originalzeile; eine neue Zeile zaehlt zur Zeile darueber
function original(stretch: Stretch | null | undefined, x: number, row: number): number {
    if(!stretch) { return row; }
    if(row >= stretch.base + stretch.total) { return row - stretch.total; }
    if(x >= stretch.split) { return row; }
    var added = 0;
    for(var i = 0; i < stretch.bands.length; i += 1) {
        var band = stretch.bands[i]!;
        if(row < band.at[x]! + added) { break; }
        if(row < band.at[x]! + added + band.rows) { return band.at[x]! - 1; }
        added += band.rows;
    }
    return row - added;
}

function point(stretch: Stretch | null | undefined, spot: Spot): Spot { return {x: spot.x, y: y(stretch, spot.x, spot.y)}; }

module.exports = {y: y, original: original, point: point};
