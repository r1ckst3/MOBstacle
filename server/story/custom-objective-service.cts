'use strict';

import type {CodedError, MissionEntry, Objective, ObjectiveOptions, StoryPlayer, StoryState, Update} from '../types/story.cts';
type Copy = {ok: boolean; value?: unknown};
type Event = {type: string; data: unknown};
type Failure = {storyId?: string; missionId?: string; handlerId?: string | null; reason?: string};

var MissionService = require('./mission-service.cts') as import('./mission-service.cts').Api,
    normalizeStoryProgress = (require('./progress-store.cts') as import('./progress-store.cts').Api).normalizeStoryProgress,
    parseHandlerId = (require('./custom-handler-registry.cts') as import('./custom-handler-registry.cts').Api).parseHandlerId;

var MAX_PROGRESS = 100000,
    MAX_EVENT_DEPTH = 4,
    MAX_EVENT_KEYS = 32,
    MAX_EVENT_ARRAY = 32,
    MAX_EVENT_STRING = 500,
    MAX_EVENT_NODES = 200,
    RESERVED_KEYS = Object.freeze(['__proto__', 'constructor', 'prototype']);

function customError(code: string, message: string) {
    var error = new Error(message) as CodedError;
    error.code = code;
    return error;
}

function isPlainObject(value: unknown): value is {[key: string]: unknown} {
    if(!value || typeof value !== 'object' || Array.isArray(value)) { return false; }
    var proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

function safeDataKey(value: unknown) {
    if(typeof value !== 'string' || !value || value.length > 80) { return false; }
    if(!/^[A-Za-z0-9_-]+$/.test(value)) { return false; }
    return RESERVED_KEYS.indexOf(value.toLowerCase()) === -1;
}

function copyDataOnly(value: unknown, depth?: number, budget?: {nodes: number}): Copy {
    depth = depth || 0;
    budget = budget || {nodes: 0};
    budget.nodes += 1;
    if(budget.nodes > MAX_EVENT_NODES || depth > MAX_EVENT_DEPTH) { return {ok: false}; }

    if(value === null || typeof value === 'boolean') {
        return {ok: true, value: value};
    }
    if(typeof value === 'number') {
        return Number.isFinite(value) ? {ok: true, value: value} : {ok: false};
    }
    if(typeof value === 'string') {
        return value.length <= MAX_EVENT_STRING ? {ok: true, value: value} : {ok: false};
    }
    if(Array.isArray(value)) {
        if(value.length > MAX_EVENT_ARRAY) { return {ok: false}; }
        var array: unknown[] = [];
        for(var i = 0; i < value.length; i += 1) {
            var item = copyDataOnly(value[i], depth + 1, budget);
            if(!item.ok) { return {ok: false}; }
            array.push(item.value);
        }
        return {ok: true, value: array};
    }
    if(isPlainObject(value)) {
        var keys = Object.keys(value), object: {[key: string]: unknown} = {};
        if(keys.length > MAX_EVENT_KEYS) { return {ok: false}; }
        for(var j = 0; j < keys.length; j += 1) {
            var key = keys[j]!;
            if(!safeDataKey(key)) { return {ok: false}; }
            var child = copyDataOnly(value[key], depth + 1, budget);
            if(!child.ok) { return {ok: false}; }
            object[key] = child.value;
        }
        return {ok: true, value: object};
    }
    return {ok: false};
}

function deepFreeze<T>(value: T): T {
    if(!value || typeof value !== 'object' || Object.isFrozen(value)) { return value; }
    Object.keys(value).forEach(function(key) {
        deepFreeze((value as {[key: string]: unknown})[key]);
    });
    return Object.freeze(value);
}

function buildEvent(eventType: string, eventData: unknown) {
    var type = parseHandlerId(eventType),
        copied;
    if(!type) { return null; }
    if(eventData == null) { eventData = {}; }
    if(!isPlainObject(eventData)) { return null; }
    copied = copyDataOnly(eventData, 0, {nodes: 0});
    if(!copied.ok) { return null; }
    return deepFreeze({type: type, data: copied.value});
}

function normalizeObjectiveAmount(objective: Objective) {
    var amount = Number(objective && objective.amount || 1);
    if(!Number.isFinite(amount) || amount < 1) { amount = 1; }
    return Math.min(Math.floor(amount), MAX_PROGRESS);
}

function normalizeHandlerResult(value: unknown): {valid: true; progress: number; reason?: undefined} | {valid: false; reason: string} {
    if(value && typeof (value as PromiseLike<unknown>).then === 'function') {
        try {
            Promise.resolve(value).catch(function() { return null; });
        } catch(ignoreAsyncResult) {}
        return {valid: false, reason: 'async_result'};
    }
    if(!isPlainObject(value)) {
        return {valid: false, reason: 'invalid_result'};
    }
    var keys = Object.keys(value);
    if(keys.length !== 1 || keys[0] !== 'progress') {
        return {valid: false, reason: 'invalid_result'};
    }
    var progress = value.progress;
    if(typeof progress !== 'number' || !Number.isInteger(progress) || progress < 0 || progress > MAX_PROGRESS) {
        return {valid: false, reason: 'invalid_progress'};
    }
    return {valid: true, progress: progress};
}

function buildHandlerContext(current: StoryState, missionEntry: MissionEntry, objective: Objective, event: Event) {
    var flags = copyDataOnly(current.flags || {}, 0, {nodes: 0}),
        amount = normalizeObjectiveAmount(objective);
    if(!flags.ok) { flags = {ok: true, value: {}}; }

    return deepFreeze({
        version: 1,
        event: {type: event.type, data: event.data},
        story: {id: current.storyId},
        mission: {id: current.activeMissionId, chapterId: String(missionEntry.chapterId || '')},
        objective: {handlerId: String(objective.target || ''), amount: amount},
        progress: {
            current: Math.max(0, Math.floor(Number(current.objectiveProgress) || 0)),
            required: amount
        },
        flags: flags.value
    });
}

async function progressCustomObjectives(options?: ObjectiveOptions) {
    options = options || {};

    var runtime = options.runtime,
        progressStore = options.progressStore || null,
        characterId = Number(options.characterId) || 0,
        states = Array.isArray(options.states) ? options.states : [],
        event = buildEvent(options.eventType!, options.eventData),
        updates: (Update & {handlerId: string | null; eventType: string})[] = [],
        failures: Failure[] = [],
        i;

    if(!runtime || typeof runtime.getMission !== 'function' || typeof runtime.resolveCustomHandler !== 'function') {
        throw customError('STORY_RUNTIME_UNAVAILABLE', 'Custom Story Runtime unavailable.');
    }
    if(!event) {
        return {changed: false, updates: [], failures: [{reason: 'invalid_event'}]};
    }

    for(i = 0; i < states.length; i += 1) {
        var current = normalizeStoryProgress(states[i]),
            missionEntry,
            objective,
            handlerId,
            handler,
            context,
            rawResult,
            result,
            currentProgress,
            amount,
            nextProgress,
            state;

        if(!current.storyId || !current.activeMissionId) { continue; }
        missionEntry = runtime.getMission(current.storyId, current.activeMissionId);
        if(!missionEntry || !missionEntry.mission) { continue; }

        objective = missionEntry.mission.objective || {};
        if(objective.type !== 'custom') { continue; }

        handlerId = parseHandlerId(objective.target);
        handler = handlerId ? runtime.resolveCustomHandler('objective', handlerId) : null;
        if(!handler) {
            failures.push({
                storyId: current.storyId,
                missionId: current.activeMissionId,
                handlerId: handlerId,
                reason: handlerId ? 'missing_handler' : 'invalid_handler_id'
            });
            continue;
        }

        context = buildHandlerContext(current, missionEntry, objective, event);
        try {
            rawResult = handler(context);
        } catch(error) {
            failures.push({
                storyId: current.storyId,
                missionId: current.activeMissionId,
                handlerId: handlerId,
                reason: 'handler_error'
            });
            continue;
        }

        result = normalizeHandlerResult(rawResult);
        if(!result.valid) {
            failures.push({
                storyId: current.storyId,
                missionId: current.activeMissionId,
                handlerId: handlerId,
                reason: result.reason
            });
            continue;
        }

        amount = normalizeObjectiveAmount(objective);
        currentProgress = Math.max(0, Math.floor(Number(current.objectiveProgress) || 0));
        nextProgress = Math.min(amount, result.progress);
        if(nextProgress <= currentProgress) { continue; }

        state = normalizeStoryProgress({
            version: current.version,
            storyId: current.storyId,
            activeMissionId: current.activeMissionId,
            objectiveProgress: nextProgress,
            completedMissionIds: current.completedMissionIds,
            flags: current.flags,
            startedAt: current.startedAt,
            updatedAt: new Date().toISOString()
        });

        if(progressStore) {
            if(!characterId) {
                throw customError('CHARACTER_REQUIRED', 'An authenticated character is required to save a custom objective.');
            }
            if(typeof progressStore.save !== 'function') {
                throw customError('STORY_PROGRESS_UNAVAILABLE', 'Story Runtime persistence unavailable.');
            }
            state = await progressStore.save(characterId, current.storyId, state);
        }

        updates.push({
            mission: missionEntry,
            state: state,
            handlerId: handlerId,
            eventType: event.type,
            objectiveAmount: amount,
            objectiveComplete: state.objectiveProgress >= amount
        });
    }

    return {changed: updates.length > 0, updates: updates, failures: failures};
}

function queuePlayerCustomObjective(player: StoryPlayer, eventType: string, eventData: unknown) {
    if(!player || typeof player.queueStoryOperation !== 'function') {
        return Promise.reject(customError('PLAYER_STORY_QUEUE_UNAVAILABLE', 'The Story Runtime queue of the player is unavailable.'));
    }

    return player.queueStoryOperation(function() {
        return progressCustomObjectives({
            runtime: player.storyRuntime,
            progressStore: player.storyProgress,
            characterId: player.characterId,
            states: player.storyState,
            eventType: eventType,
            eventData: eventData
        }).then(function(result) {
            (result.updates || []).forEach(function(update) {
                player.storyState = MissionService.upsertStoryState(player.storyState, update.state);
            });
            return result;
        });
    });
}

exports.MAX_PROGRESS = MAX_PROGRESS;
exports.buildEvent = buildEvent;
exports.copyDataOnly = copyDataOnly;
exports.deepFreeze = deepFreeze;
exports.normalizeHandlerResult = normalizeHandlerResult;
exports.progressCustomObjectives = progressCustomObjectives;
exports.queuePlayerCustomObjective = queuePlayerCustomObjective;

export type Api = {
    MAX_PROGRESS: typeof MAX_PROGRESS;
    buildEvent: typeof buildEvent;
    copyDataOnly: typeof copyDataOnly;
    deepFreeze: typeof deepFreeze;
    normalizeHandlerResult: typeof normalizeHandlerResult;
    progressCustomObjectives: typeof progressCustomObjectives;
    queuePlayerCustomObjective: typeof queuePlayerCustomObjective;
};
