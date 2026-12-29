// Typen der Verwaltung. Nur Typen, zur Laufzeit nie geladen.
// Alles hier kommt als JSON aus Dateien oder dem Admin-Editor und wird durch die Typen nicht geprüft.
import type {Story} from './story.cts';

export type CodedError = Error & {statusCode?: number; code?: string; details?: unknown; recoveryError?: unknown};

export type RefError = {code: string; path: string; message: string};

export type WorldState = {
    npcs?: {id: string; name?: string; enabled?: boolean; storyId?: string; missionId?: string; completionMissionId?: string}[];
    mobs?: {id: string; name?: string; baseKind?: string; enabled?: boolean}[];
    map?: {checkpoints?: {id?: number | string | null}[]};
};

export type StoryStoreLike = {
    list?(): {id: string; title?: string; status?: string}[];
    get?(id: string): Story | null;
};
