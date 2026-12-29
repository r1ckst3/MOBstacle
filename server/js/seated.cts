// Spieltische (Schach, Memory, Black Jack): ein Spieler sitzt immer nur an einem.
import type {Player} from '../types/game.cts';

const seated = (player: Player) => !!(player.chess || player.memory || player.blackjack || player.poker);

const api = {seated};
module.exports = api;
export type Api = typeof api;
