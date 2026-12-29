'use strict';
// Der Saloon: eines der Wohnhaeuser wird zur Bar mit Theke, Klavier und Black-Jack-Tisch.
// Hier stehen Grundriss und Bildausschnitte (client/img/common/saloon.png, siehe tools/make-saloon.cts).
import type {Furniture} from '../../shared/js/mapdata';

type Cell = [x: number, y: number];
type Item = [name: string, x: number, y: number];

// Haustuer (Reihenfolge wie in homes.cts), die zur Bar wird: weder Schach- noch Memorystube.
const HOUSE = 7;

const SHEET = {w: 488, h: 32};
const SPRITES: Furniture['sprites'] = {
    floor: [0, 0, 16, 16], bottles: [16, 0, 16, 24], counter: [32, 0, 16, 24], barstool: [48, 0, 16, 16],
    piano: [64, 0, 32, 32], pianist: [96, 0, 16, 24], pianist2: [112, 0, 16, 24], bjtable: [128, 0, 48, 24],
    dealer: [176, 0, 16, 24], dealer2: [192, 0, 16, 24], bj_seat: [208, 0, 16, 16], poster: [224, 0, 16, 16],
    sign: [240, 0, 48, 18], batwing: [288, 0, 24, 14], lantern: [240, 20, 8, 12],
    pk_table: [312, 0, 48, 24], pk_seat: [360, 0, 16, 16],
    barkeeper: [376, 0, 16, 24], barkeeper2: [392, 0, 16, 24], pk_dealer: [408, 0, 16, 24], pk_dealer2: [424, 0, 16, 24],
    guest_left: [440, 0, 16, 24], guest_left2: [456, 0, 16, 24], guest_right: [472, 0, 16, 24]
};

// Innenraum 13 x 10; Mittelspalte (Ausgang) und unterste Zeile bleiben frei.
// [12, 8] und das Feld links davon bleiben frei (dort kommt die Kellertreppe hin).
const W = 13, H = 10;
const ITEMS: Item[] = [
    ['window', 5, -1], ['window', 7, -1], ['poster', 11, -1],
    ['bottles', 0, 0], ['bottles', 1, 0], ['bottles', 2, 0], ['bottles', 3, 0], ['piano', 9, 0], ['barrel', 12, 0], ['barkeeper', 1, 0],
    ['counter', 0, 1], ['counter', 1, 1], ['counter', 2, 1], ['counter', 3, 1], ['pianist', 9, 1], ['barrel', 12, 1],
    ['barstool', 0, 2], ['barstool', 2, 2],
    ['dealer', 9, 3],
    ['bj_seat', 7, 4], ['bjtable', 8, 4], ['bj_seat', 11, 4],
    ['chair_left', 1, 4], ['table_candle', 2, 4], ['chair_right', 3, 4], ['guest_left', 1, 4], ['guest_right', 3, 4], ['bj_seat', 8, 5], ['bj_seat', 10, 5],
    // Pokertisch mit fuenf Stuehlen, dahinter in der Mitte der Kartengeber
    ['pk_dealer', 3, 6],
    ['pk_seat', 2, 6], ['pk_seat', 4, 6], ['pk_seat', 1, 7], ['pk_table', 2, 7], ['pk_seat', 5, 7], ['pk_seat', 3, 8],
    ['plant', 12, 3]
];
const PLAN: {w: number; h: number; items: Item[]; seat: Cell} = {w: W, h: H, items: ITEMS, seat: [9, 3]};

// Breite der Moebel in Feldern (sonst eins)
const WIDTH: {[name: string]: number} = {piano: 2, pianist: 2, bjtable: 3, pk_table: 3};

// Felder, die ein Moebel des Saloons sperrt
function footprint(name: string, x: number, y: number): Cell[] {
    return Array.from({length: WIDTH[name] || 1}, (_, i): Cell => [x + i, y]);
}

const api = {HOUSE, SHEET, SPRITES, PLAN, footprint};
module.exports = api;
export type Api = typeof api;
