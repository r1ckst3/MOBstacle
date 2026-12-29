'use strict';

import type {CodedError, ObjectiveOptions, StoryState, Update} from '../types/story.cts';

var normalizeStoryProgress = (require('./progress-store.cts') as import('./progress-store.cts').Api).normalizeStoryProgress;

function missionError(code: string, message: string) {
    var error = new Error(message) as CodedError;
    error.code = code;
    return error;
}

function findStoryState(states: StoryState[] | null | undefined, storyId: string): StoryState | null {
    if(!Array.isArray(states)) { return null; }
    return states.find(function(state) {
        return state && state.storyId === storyId;
    }) || null;
}

function upsertStoryState(states: StoryState[] | null | undefined, nextState: StoryState) {
    var result = Array.isArray(states) ? states.slice() : [],
        normalized = normalizeStoryProgress(nextState),
        index;

    if(!normalized.storyId) { return result; }
    index = result.findIndex(function(state) {
        return state && state.storyId === normalized.storyId;
    });
    if(index >= 0) { result[index] = normalized; }
    else { result.push(normalized); }
    return result;
}

async function startMission(options?: ObjectiveOptions) {
    options = options || {};

    var runtime = options.runtime,
        progressStore = options.progressStore || null,
        characterId = Number(options.characterId) || 0,
        storyId = String(options.storyId || '').trim(),
        missionId = String(options.missionId || '').trim(),
        current = findStoryState(options.states, storyId),
        missionEntry,
        state,
        now;

    if(!runtime || typeof runtime.getMission !== 'function') {
        throw missionError('STORY_RUNTIME_UNAVAILABLE', 'Story Runtime unavailable.');
    }
    if(!storyId || !missionId) {
        throw missionError('INVALID_MISSION', 'Story and mission are required.');
    }

    missionEntry = runtime.getMission(storyId, missionId);
    if(!missionEntry || !missionEntry.mission) {
        throw missionError('MISSION_NOT_FOUND', 'Published mission not found.');
    }

    if(current && current.activeMissionId && current.activeMissionId !== missionId) {
        throw missionError('MISSION_ALREADY_ACTIVE', 'This story already has an active mission.');
    }

    if(current && current.activeMissionId === missionId) {
        return {
            changed: false,
            mission: missionEntry,
            state: normalizeStoryProgress(current)
        };
    }

    if(current && (current as {pendingChoiceMissionId?: string}).pendingChoiceMissionId) {
        throw missionError('MISSION_ALREADY_ACTIVE', 'This story is waiting for a choice.');
    }

    now = new Date().toISOString();
    state = normalizeStoryProgress({
        version: 1,
        storyId: storyId,
        activeMissionId: missionId,
        objectiveProgress: 0,
        completedMissionIds: current && current.completedMissionIds || [],
        flags: current && current.flags || {},
        startedAt: now,
        updatedAt: now
    });

    if(progressStore) {
        if(!characterId) {
            throw missionError('CHARACTER_REQUIRED', 'An authenticated character is required to save a mission.');
        }
        if(typeof progressStore.save !== 'function') {
            throw missionError('STORY_PROGRESS_UNAVAILABLE', 'Story Runtime persistence unavailable.');
        }
        state = await progressStore.save(characterId, storyId, state);
    }

    return {
        changed: true,
        mission: missionEntry,
        state: state
    };
}

async function progressTalkObjectives(options?: ObjectiveOptions) {
    options = options || {};

    var runtime = options.runtime,
        progressStore = options.progressStore || null,
        characterId = Number(options.characterId) || 0,
        targetProfileId = String(options.targetProfileId || '').trim(),
        states = Array.isArray(options.states) ? options.states : [],
        updates: Update[] = [],
        i;

    if(!runtime || typeof runtime.getMission !== 'function') {
        throw missionError('STORY_RUNTIME_UNAVAILABLE', 'Story Runtime unavailable.');
    }
    if(!targetProfileId) {
        return {changed: false, updates: []};
    }

    for(i = 0; i < states.length; i += 1) {
        var current = normalizeStoryProgress(states[i]),
            missionEntry,
            objective,
            objectiveTarget,
            amount,
            currentProgress,
            state;

        if(!current.storyId || !current.activeMissionId) { continue; }

        missionEntry = runtime.getMission(current.storyId, current.activeMissionId);
        if(!missionEntry || !missionEntry.mission) { continue; }

        objective = missionEntry.mission.objective || {};
        objectiveTarget = String(objective.target || '').trim();
        if(objective.type !== 'talk' || !objectiveTarget || objectiveTarget !== targetProfileId) { continue; }

        amount = Number(objective.amount || 1);
        if(!Number.isFinite(amount) || amount < 1) { amount = 1; }
        amount = Math.min(Math.floor(amount), 100000);
        currentProgress = Math.max(0, Math.floor(Number(current.objectiveProgress) || 0));
        if(currentProgress >= amount) { continue; }

        state = normalizeStoryProgress({
            version: current.version,
            storyId: current.storyId,
            activeMissionId: current.activeMissionId,
            objectiveProgress: Math.min(amount, currentProgress + 1),
            completedMissionIds: current.completedMissionIds,
            flags: current.flags,
            startedAt: current.startedAt,
            updatedAt: new Date().toISOString()
        });

        if(progressStore) {
            if(!characterId) {
                throw missionError('CHARACTER_REQUIRED', 'An authenticated character is required to save mission progress.');
            }
            if(typeof progressStore.save !== 'function') {
                throw missionError('STORY_PROGRESS_UNAVAILABLE', 'Story Runtime persistence unavailable.');
            }
            state = await progressStore.save(characterId, current.storyId, state);
        }

        updates.push({
            mission: missionEntry,
            state: state,
            objectiveAmount: amount,
            objectiveComplete: state.objectiveProgress >= amount
        });
    }

    return {
        changed: updates.length > 0,
        updates: updates
    };
}

async function progressKillObjectives(options?: ObjectiveOptions) {
    options = options || {};

    var runtime = options.runtime,
        progressStore = options.progressStore || null,
        characterId = Number(options.characterId) || 0,
        targetId = String(options.targetId || '').trim(),
        states = Array.isArray(options.states) ? options.states : [],
        updates: Update[] = [],
        i;

    if(!runtime || typeof runtime.getMission !== 'function') {
        throw missionError('STORY_RUNTIME_UNAVAILABLE', 'Story Runtime unavailable.');
    }
    if(!targetId) {
        return {changed: false, updates: []};
    }

    for(i = 0; i < states.length; i += 1) {
        var current = normalizeStoryProgress(states[i]),
            missionEntry,
            objective,
            objectiveTarget,
            amount,
            currentProgress,
            state;

        if(!current.storyId || !current.activeMissionId) { continue; }

        missionEntry = runtime.getMission(current.storyId, current.activeMissionId);
        if(!missionEntry || !missionEntry.mission) { continue; }

        objective = missionEntry.mission.objective || {};
        objectiveTarget = String(objective.target || '').trim();
        if(objective.type !== 'kill' || !objectiveTarget || objectiveTarget !== targetId) { continue; }

        amount = Number(objective.amount || 1);
        if(!Number.isFinite(amount) || amount < 1) { amount = 1; }
        amount = Math.min(Math.floor(amount), 100000);
        currentProgress = Math.max(0, Math.floor(Number(current.objectiveProgress) || 0));
        if(currentProgress >= amount) { continue; }

        state = normalizeStoryProgress({
            version: current.version,
            storyId: current.storyId,
            activeMissionId: current.activeMissionId,
            objectiveProgress: Math.min(amount, currentProgress + 1),
            completedMissionIds: current.completedMissionIds,
            flags: current.flags,
            startedAt: current.startedAt,
            updatedAt: new Date().toISOString()
        });

        if(progressStore) {
            if(!characterId) {
                throw missionError('CHARACTER_REQUIRED', 'An authenticated character is required to save mission progress.');
            }
            if(typeof progressStore.save !== 'function') {
                throw missionError('STORY_PROGRESS_UNAVAILABLE', 'Story Runtime persistence unavailable.');
            }
            state = await progressStore.save(characterId, current.storyId, state);
        }

        updates.push({
            mission: missionEntry,
            state: state,
            objectiveAmount: amount,
            objectiveComplete: state.objectiveProgress >= amount
        });
    }

    return {
        changed: updates.length > 0,
        updates: updates
    };
}

async function progressCollectObjectives(options?: ObjectiveOptions) {
    options = options || {};

    var runtime = options.runtime,
        progressStore = options.progressStore || null,
        characterId = Number(options.characterId) || 0,
        targetKind = String(options.targetKind || '').trim(),
        states = Array.isArray(options.states) ? options.states : [],
        updates: Update[] = [],
        i;

    if(!runtime || typeof runtime.getMission !== 'function') {
        throw missionError('STORY_RUNTIME_UNAVAILABLE', 'Story Runtime unavailable.');
    }
    if(!targetKind) {
        return {changed: false, updates: []};
    }

    for(i = 0; i < states.length; i += 1) {
        var current = normalizeStoryProgress(states[i]),
            missionEntry,
            objective,
            objectiveTarget,
            amount,
            currentProgress,
            state;

        if(!current.storyId || !current.activeMissionId) { continue; }

        missionEntry = runtime.getMission(current.storyId, current.activeMissionId);
        if(!missionEntry || !missionEntry.mission) { continue; }

        objective = missionEntry.mission.objective || {};
        objectiveTarget = String(objective.target || '').trim();
        if(objective.type !== 'collect' || !objectiveTarget || objectiveTarget !== targetKind) { continue; }

        amount = Number(objective.amount || 1);
        if(!Number.isFinite(amount) || amount < 1) { amount = 1; }
        amount = Math.min(Math.floor(amount), 100000);
        currentProgress = Math.max(0, Math.floor(Number(current.objectiveProgress) || 0));
        if(currentProgress >= amount) { continue; }

        state = normalizeStoryProgress({
            version: current.version,
            storyId: current.storyId,
            activeMissionId: current.activeMissionId,
            objectiveProgress: Math.min(amount, currentProgress + 1),
            completedMissionIds: current.completedMissionIds,
            flags: current.flags,
            startedAt: current.startedAt,
            updatedAt: new Date().toISOString()
        });

        if(progressStore) {
            if(!characterId) {
                throw missionError('CHARACTER_REQUIRED', 'An authenticated character is required to save mission progress.');
            }
            if(typeof progressStore.save !== 'function') {
                throw missionError('STORY_PROGRESS_UNAVAILABLE', 'Story Runtime persistence unavailable.');
            }
            state = await progressStore.save(characterId, current.storyId, state);
        }

        updates.push({
            mission: missionEntry,
            state: state,
            objectiveAmount: amount,
            objectiveComplete: state.objectiveProgress >= amount
        });
    }

    return {
        changed: updates.length > 0,
        updates: updates
    };
}

exports.startMission = startMission;
exports.progressTalkObjectives = progressTalkObjectives;
exports.progressKillObjectives = progressKillObjectives;
exports.progressCollectObjectives = progressCollectObjectives;
exports.findStoryState = findStoryState;
exports.upsertStoryState = upsertStoryState;

export type Api = {
    startMission: typeof startMission;
    progressTalkObjectives: typeof progressTalkObjectives;
    progressKillObjectives: typeof progressKillObjectives;
    progressCollectObjectives: typeof progressCollectObjectives;
    findStoryState: typeof findStoryState;
    upsertStoryState: typeof upsertStoryState;
};
