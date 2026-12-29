// Damit `typeof import('.../gametypes')` die Typen aus gametypes.cts findet.
import type {Api} from './gametypes.cts';
declare const Types: Api;
export = Types;
