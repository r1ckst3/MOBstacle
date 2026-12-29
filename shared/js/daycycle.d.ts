// Damit `typeof import('.../daycycle')` die Typen aus daycycle.cts findet.
import type {Api} from './daycycle.cts';
declare const DayCycle: Api;
export = DayCycle;
