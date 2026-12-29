// Die eingerichtete Stube im Dorf. Server: require(), Browser: window.MobstacleSunnysideLayout.
(function(root: {MobstacleSunnysideLayout?: unknown} | null) {
    'use strict';
    type Point = {x: number; y: number};
    type Furniture = Point & {kind: string; solid: boolean};
    // Server: Liste der Tueren. Browser: Verzeichnis nach Feldnummer.
    type LayoutMap = {width: number; height: number; doors?: Point[] | {[tile: number]: unknown}};

    var house = {
        id: 'village-house-01',
        outside: {x: 51, y: 205, tx: 154, ty: 143},
        inside: {x: 154, y: 143, tx: 51, ty: 205},
        bounds: {left: 150, right: 158, top: 135, bottom: 142},
        furniture: [
            {x: 152, y: 138, kind: 'bed', solid: true},
            {x: 156, y: 139, kind: 'cabinet', solid: true},
            {x: 155, y: 138, kind: 'table', solid: false},
            {x: 151, y: 141, kind: 'table', solid: false}
        ] as Furniture[]
    };
    function matchesDoor(doors: LayoutMap['doors'], d: Point, width: number) {
        if(Array.isArray(doors)) return doors.some(function(v) {
            return v.x === d.x && v.y === d.y;
        });
        if(!doors) return false;
        var link = doors[d.y * width + d.x + 1];
        return !!link;
    }
    function active(map: LayoutMap | null | undefined) {
        return !!map && map.width === 172 && map.height >= 314 &&
            matchesDoor(map.doors, house.inside, map.width);
    }
    function inHouse(x: number, y: number) {
        return x >= house.bounds.left && x <= house.bounds.right &&
               y >= house.bounds.top && y <= house.bounds.bottom;
    }
    function furnitureAt(x: number, y: number) {
        return house.furniture.find(function(f) { return f.x === x && f.y === y; }) || null;
    }
    function solidCells(map: LayoutMap | null | undefined) {
        return active(map) ? house.furniture.filter(function(f) { return f.solid; }) : [];
    }
    var layout = {house: house, active: active, inHouse: inHouse, furnitureAt: furnitureAt, solidCells: solidCells};
    if(typeof module === 'object' && module.exports) module.exports = layout;
    if(root) root.MobstacleSunnysideLayout = layout;
})(typeof window !== 'undefined' ? window as unknown as {MobstacleSunnysideLayout?: unknown} : null);
