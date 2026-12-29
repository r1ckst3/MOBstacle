'use strict';

import type {StoryEntity, StoryPlayer, WorldClass, WorldPrototype} from '../types/story.cts';
declare const log: {error(message: string): void} | undefined;
type Attacker = (StoryPlayer & StoryEntity) | null | undefined;

var MissionService = require('./mission-service.cts') as import('./mission-service.cts').Api,
    StorySync = require('./story-sync.cts') as import('./story-sync.cts').Api,
    StoryVisitProgress = require('./visit-progress.cts') as import('./visit-progress.cts').Api,
    StoryInteractProgress = require('./interact-progress.cts') as import('./interact-progress.cts').Api,
    StoryCompletionDialogue = require('./completion-dialogue.cts') as import('./completion-dialogue.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

function resolveMobTarget(mob: StoryEntity) {
    var profileId;

    if(!mob) { return ''; }
    profileId = mob.editorData ? String(mob.editorData.id || '').trim() : '';
    if(profileId) { return profileId; }
    if(mob.kind == null) { return ''; }
    return String(Types.getKindAsString(mob.kind) || '').trim();
}

function progressKill(attacker: Attacker, mob: StoryEntity) {
    var targetId = resolveMobTarget(mob);

    if(!attacker || attacker.type !== 'player' || !targetId || typeof attacker.queueStoryOperation !== 'function') {
        return Promise.resolve({changed: false, updates: []});
    }

    return attacker.queueStoryOperation(function() {
        return MissionService.progressKillObjectives({
            runtime: attacker.storyRuntime,
            progressStore: attacker.storyProgress,
            characterId: attacker.characterId,
            targetId: targetId,
            states: attacker.storyState
        }).then(function(result) {
            (result.updates || []).forEach(function(update) {
                attacker.storyState = MissionService.upsertStoryState(attacker.storyState, update.state);
            });
            return result;
        });
    });
}

function attach(WorldServer: WorldClass) {
    var prototype: WorldPrototype,
        original: NonNullable<WorldPrototype['handleHurtEntity']>;

    if(!WorldServer || !WorldServer.prototype) { return false; }
    StorySync.attach(WorldServer);
    StoryVisitProgress.attach(WorldServer);
    StoryInteractProgress.attach(WorldServer);
    StoryCompletionDialogue.attach(WorldServer);
    prototype = WorldServer.prototype;
    if(prototype.__storyKillProgressAttached) { return true; }
    if(typeof prototype.handleHurtEntity !== 'function') { return false; }

    original = prototype.handleHurtEntity;
    prototype.handleHurtEntity = function(entity, attacker, damage) {
        if(entity && entity.type === 'mob' && entity.hitPoints <= 0 && attacker && attacker.type === 'player') {
            progressKill(attacker, entity).catch(function(error: Error) {
                if(typeof log !== 'undefined' && log && typeof log.error === 'function') {
                    log.error('Story kill progress failed for ' + (attacker.name || attacker.id) + ': ' + (error && error.message ? error.message : error));
                }
            });
        }
        return original.call(this, entity, attacker, damage);
    };
    prototype.__storyKillProgressAttached = true;
    return true;
}

exports.resolveMobTarget = resolveMobTarget;
exports.progressKill = progressKill;
exports.attach = attach;

export type Api = {
    resolveMobTarget: typeof resolveMobTarget;
    progressKill: typeof progressKill;
    attach: typeof attach;
};
