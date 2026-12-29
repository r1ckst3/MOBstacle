// Damit `typeof import('.../storyprotocol')` die Typen aus storyprotocol.cts findet.
import type {Api} from './storyprotocol.cts';
declare const StoryProtocol: Api;
export = StoryProtocol;
