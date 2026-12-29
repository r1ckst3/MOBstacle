type UtilsApi = {
    sanitize(string: unknown): string;
    random(range: number): number;
    randomInt(min: number, max: number): number;
    clamp(min: number, max: number, value: number): number;
    randomOrientation(): number;
    distanceTo(x: number, y: number, x2: number, y2: number): number;
};
var Utils = {} as UtilsApi,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

module.exports = Utils;
export type Api = typeof Utils;

// Steuer- und unsichtbare Richtungszeichen und Markup entfernen.
Utils.sanitize = function(string: unknown) {
    return String(string).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').replace(/<[^>]*>/g, '');
};

Utils.random = function(range: number) {
    return Math.floor(Math.random() * range);
};

Utils.randomInt = function(min: number, max: number) {
    return min + Math.floor(Math.random() * (max - min + 1));
};

Utils.clamp = function(min: number, max: number, value: number) {
    if(value < min) {
        return min;
    } else if(value > max) {
        return max;
    } else {
        return value;
    }
};

Utils.randomOrientation = function() {
    var o!: number, r = Utils.random(4);

    if(r === 0)
        o = Types.Orientations.LEFT;
    if(r === 1)
        o = Types.Orientations.RIGHT;
    if(r === 2)
        o = Types.Orientations.UP;
    if(r === 3)
        o = Types.Orientations.DOWN;

    return o;
};

Utils.distanceTo = function(x, y, x2, y2) {
    var distX = Math.abs(x - x2);
    var distY = Math.abs(y - y2);

    return (distX > distY) ? distX : distY;
};
