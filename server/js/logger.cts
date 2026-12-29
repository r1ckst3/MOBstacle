'use strict';

const LEVELS = {error: 0, info: 1, debug: 2};
type Level = keyof typeof LEVELS;

class Logger {
    level: number;

    constructor(level?: string) {
        this.level = LEVELS[level as Level] === undefined ? LEVELS.info : LEVELS[level as Level];
    }

    write(level: Level, message: unknown): void {
        if(LEVELS[level] <= this.level) {
            process.stdout.write('[' + new Date().toISOString() + '] ' + level.toUpperCase() + ' ' + message + '\n');
        }
    }

    error(message: unknown): void { this.write('error', message); }
    info(message: unknown): void { this.write('info', message); }
    debug(message: unknown): void { this.write('debug', message); }
}

module.exports = Logger;
export type Api = typeof Logger;
