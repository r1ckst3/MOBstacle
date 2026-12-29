// Damit `typeof import('.../stretch')` die Typen aus stretch.cts findet.
import type {Api} from './stretch.cts';
declare const Stretch: Api;
export = Stretch;
