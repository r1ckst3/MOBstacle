'use strict';
// Gebuendeltes Speichern: wer noch Ungeschriebenes hat, meldet sich hier an.
// Aufgerufen beim Beenden des Prozesses und bevor der Weltwechsel die Dateien wegraeumt.
const writers: (() => void)[] = [];

function register(write: () => void): void { writers.push(write); }
function all(): void { writers.forEach(function(write) { write(); }); }

// 'exit' kommt bei jedem process.exit(), also auch nach SIGTERM/SIGINT und beim Absturz-Neustart.
process.on('exit', all);

const api = {register, all};
module.exports = api;
export type Api = typeof api;
