type DayConfig = {enabled: boolean; dayMinutes: number; nightMinutes: number};
type Phase = 'day' | 'dusk' | 'night' | 'dawn';
export type Api = {
    normalize(value: unknown): DayConfig;
    phase(when: number, value?: unknown): Phase;
    clock(when: number, value?: unknown): number;
    isPeriodActive(period: string | null | undefined, when: number, config?: unknown): boolean;
    darkness(when: number, value?: unknown): number;
    fog(when: number): number;
    sight(range: number, when: number, config?: unknown, thickness?: number, dark?: number): number;
};
type Root = {BQDayCycle?: Api};

declare var define: {(factory: () => Api): void; amd?: unknown};
declare var module: {exports: unknown};

(function(root: Root, factory: () => Api) {
    if(typeof define === 'function' && define.amd) {
        define(factory);
    } else if(typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BQDayCycle = factory();
    }
}(this as unknown as Root, function(): Api {
    'use strict';
    var DEFAULTS = {enabled:true, dayMinutes:20, nightMinutes:10};
    function normalize(value: unknown): DayConfig {
        var config = (value && typeof value === 'object' ? value : {}) as {[key in keyof DayConfig]?: unknown};
        return {
            enabled: config.enabled !== false,
            dayMinutes: Number.isInteger(config.dayMinutes) && (config.dayMinutes as number) >= 5 && (config.dayMinutes as number) <= 60 ? config.dayMinutes as number : DEFAULTS.dayMinutes,
            nightMinutes: Number.isInteger(config.nightMinutes) && (config.nightMinutes as number) >= 5 && (config.nightMinutes as number) <= 30 ? config.nightMinutes as number : DEFAULTS.nightMinutes
        };
    }
    function phase(when: number, value?: unknown): Phase {
        var config = normalize(value), elapsed: number;
        if(!config.enabled) { return 'day'; }
        var dayMs = config.dayMinutes * 60000,
            nightMs = config.nightMinutes * 60000,
            total = dayMs + nightMs;
        elapsed = ((Number(when) || 0) % total + total) % total;
        if(elapsed >= dayMs) { return elapsed >= total - 60000 ? 'dawn' : 'night'; }
        return elapsed >= dayMs - 60000 ? 'dusk' : 'day';
    }
    // Uhrzeit (0 bis 24) fuer die Wanduhren: der Spieltag laeuft von 6 bis 18 Uhr, die Nacht von 18 bis 6.
    function clock(when: number, value?: unknown) {
        var config = normalize(value);
        if(!config.enabled) { return 12; }
        var dayMs = config.dayMinutes * 60000,
            nightMs = config.nightMinutes * 60000,
            total = dayMs + nightMs,
            elapsed = ((Number(when) || 0) % total + total) % total;
        return elapsed < dayMs ? 6 + 12 * elapsed / dayMs : (18 + 12 * (elapsed - dayMs) / nightMs) % 24;
    }
    function isPeriodActive(period: string | null | undefined, when: number, config?: unknown) {
        if(!period || period === 'always') return true;
        var current = phase(when, config);
        return period === 'night' ? current === 'night' : current !== 'night';
    }
    // 0 = Tag, 1 = tiefe Nacht; in den Daemmerungsminuten weich dazwischen.
    function darkness(when: number, value?: unknown) {
        var config = normalize(value),
            dayMs = config.dayMinutes * 60000,
            total = dayMs + config.nightMinutes * 60000,
            t = (Number(when) || 0) % total;
        if(!config.enabled || t < dayMs - 60000) { return 0; }
        if(t < dayMs) { return (t - (dayMs - 60000)) / 60000; }
        return t > total - 60000 ? (total - t) / 60000 : 1;
    }
    // Nebel aus der Uhrzeit, fuer Server und alle Spieler gleich: etwa jeder zehnte 6-Minuten-Block,
    // je eine Minute Ein- und Ausblenden.
    var FOG_SLOT = 360000, FOG_FADE = 60000, FOG_SHARE = 0.1, TORCH_TILES = 4;
    function fog(when: number) {
        var slot = Math.floor(when / FOG_SLOT), inside = when - slot * FOG_SLOT,
            t = (slot + 0x2f6e2b1) | 0;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        if(((t ^ (t >>> 14)) >>> 0) / 4294967296 >= FOG_SHARE) { return 0; }
        return Math.max(0, Math.min(1, inside / FOG_FADE, (FOG_SLOT - inside) / FOG_FADE));
    }
    // Sichtweite eines Monsters in Feldern: tags im Nebel etwa ein Drittel kuerzer, nachts hoechstens Fackelschein.
    function sight(range: number, when: number, config?: unknown, thickness?: number, dark?: number) {
        var f = thickness === undefined ? fog(when) : thickness;
        if(!(f > 0)) { return range; }
        var d = dark === undefined ? darkness(when, config) : dark;
        return Math.max(1, Math.min(Math.round(range * (1 - 0.35 * f)), Math.round(range - Math.max(0, range - TORCH_TILES) * f * d)));
    }
    return {normalize:normalize, phase:phase, clock:clock, isPeriodActive:isPeriodActive, darkness:darkness, fog:fog, sight:sight};
}));
