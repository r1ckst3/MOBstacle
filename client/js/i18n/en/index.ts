// Englische Texte nach Bereich. Schluessel: der deutsche (bei Konten: portugiesische) Quelltext.
import screens from './screens.js';
import game from './game.js';
import talk from './talk.js';
import quests from './quests.js';
import tables from './tables.js';

export const parts = {screens, game, talk, quests, tables};

const all: Record<string, string> = Object.assign({}, screens, game, talk, quests, tables);
export default all;
