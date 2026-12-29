'use strict';

import type {RefError, StoryStoreLike, WorldState} from '../types/admin.cts';
import type {Chapter, Mission, Story} from '../types/story.cts';
type Runtime = {hasCustomHandler?(kind: string, id: unknown): boolean};
type Dict<T> = {[key: string]: T};

var ChoiceService = require('../story/choice-service.cts') as import('../story/choice-service.cts').Api,
    ItemRewards = require('../story/item-reward-store.cts') as import('../story/item-reward-store.cts').Api,
    StateRewards = require('../story/state-reward-service.cts') as import('../story/state-reward-service.cts').Api,
    AchievementCatalog = (require('../persistence/account-progress.cts') as import('../persistence/account-progress.cts').Api).ACHIEVEMENT_IDS,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

function indexById<T extends {id?: unknown}>(list: T[] | undefined) {
    var out: Dict<T> = Object.create(null);
    (Array.isArray(list) ? list : []).forEach(function(item) {
        if(item && item.id) { out[String(item.id)] = item; }
    });
    return out;
}

function missionIndex(story: Story | null) {
    var out: Dict<Mission> = Object.create(null), duplicates: string[] = [];
    (story && story.chapters || []).forEach(function(chapter: Chapter) {
        (chapter.missions || []).forEach(function(mission: Mission) {
            if(out[mission.id]) { duplicates.push(mission.id); }
            else { out[mission.id] = mission; }
        });
    });
    return {items: out, duplicates: duplicates};
}

function checkpointIds(worldState: WorldState | null) {
    var out: Dict<boolean> = Object.create(null), map: NonNullable<WorldState['map']> = worldState && worldState.map || {};
    (Array.isArray(map.checkpoints) ? map.checkpoints : []).forEach(function(checkpoint) {
        if(checkpoint && checkpoint.id != null) { out['checkpoint:' + String(checkpoint.id)] = true; }
    });
    return out;
}

function add(errors: RefError[], code: string, path: string, message: string) {
    errors.push({code: code, path: path, message: message});
}

function validateStoryReferences(story: Story | null, worldState: WorldState | null, options?: {storyRuntime?: Runtime | null}) {
    options = options || {};
    var errors: RefError[] = [],
        npcs = indexById(worldState ? worldState.npcs : undefined),
        mobs = indexById(worldState ? worldState.mobs : undefined),
        checkpoints = checkpointIds(worldState),
        missions = missionIndex(story),
        runtime = options.storyRuntime || null;

    if(!story || !story.id) {
        add(errors, 'invalid_story', 'story', 'Invalid story.');
        return {ok: false, errors: errors};
    }
    if(!story.entryMissionId || !missions.items[story.entryMissionId]) {
        add(errors, 'invalid_entry_mission', 'entryMissionId', 'The entry mission must point to an existing mission of this story.');
    }
    missions.duplicates.forEach(function(id) {
        add(errors, 'duplicate_mission_id', 'mission:' + id, 'Mission IDs must be unique within the story.');
    });

    Object.keys(missions.items).forEach(function(missionId) {
        var mission = missions.items[missionId]!,
            prefix = 'mission:' + missionId,
            objective: NonNullable<Mission['objective']> = mission.objective || {},
            giver;

        if(!mission.giverNpc || !npcs[mission.giverNpc]) {
            add(errors, 'invalid_giver_npc', prefix + '.giverNpc', 'The NPC giving the mission must exist in the World Editor.');
        } else {
            giver = npcs[mission.giverNpc]!;
            if(String(giver.storyId || '').trim() !== story.id || String(giver.missionId || '').trim() !== missionId) {
                add(errors, 'invalid_giver_story_link', prefix + '.giverNpc', 'The NPC giving the mission must be linked to this same storyId/missionId in the World Editor.');
            }
        }

        if(mission.nextMissionId) {
            if(mission.nextMissionId === missionId) {
                add(errors, 'self_next_mission', prefix + '.nextMissionId', 'The next mission cannot be the mission itself.');
            } else if(!missions.items[mission.nextMissionId]) {
                add(errors, 'missing_next_mission', prefix + '.nextMissionId', 'The next mission does not exist in this story.');
            }
        }

        (mission.choices || []).forEach(function(choice, index) {
            var choicePath = prefix + '.choices[' + index + ']';
            if(!choice.nextMissionId || !missions.items[choice.nextMissionId]) {
                add(errors, 'missing_choice_mission', choicePath + '.nextMissionId', 'The choice target does not exist in this story.');
            } else if(choice.nextMissionId === missionId) {
                add(errors, 'self_choice_mission', choicePath + '.nextMissionId', 'A choice cannot point to its own mission.');
            }
            if(!ChoiceService.parseCondition(choice.condition).valid) {
                add(errors, 'invalid_choice_condition', choicePath + '.condition', 'Invalid condition. Use only flag:, completed:, ! and &&.');
            }
        });

        if(objective.type === 'talk' && (!objective.target || !npcs[objective.target])) {
            add(errors, 'invalid_talk_npc', prefix + '.objective.target', 'A talk objective must point to an existing NPC profile of the World Editor.');
        }
        if(objective.type === 'kill' && (!objective.target || !mobs[objective.target])) {
            add(errors, 'invalid_kill_mob', prefix + '.objective.target', 'A kill objective must point to an existing mob profile of the World Editor.');
        }
        if(objective.type === 'collect') {
            var kind = Types.getKindFromString(String(objective.target || '').toLowerCase());
            if(!kind || !Types.isItem(kind)) {
                add(errors, 'invalid_collect_item', prefix + '.objective.target', 'A collect objective must point to a canonical game item.');
            }
        }
        if(objective.type === 'visit' && (!objective.locationId || !checkpoints[objective.locationId])) {
            add(errors, 'invalid_visit_checkpoint', prefix + '.objective.locationId', 'A visit objective must point to an existing World Editor checkpoint (checkpoint:ID).');
        }
        if(objective.type === 'interact' && objective.target) {
            var npcMatch = String(objective.target).match(/^npc:([A-Za-z0-9_-]{1,120})$/);
            if(npcMatch && !npcs[npcMatch[1]!]) {
                add(errors, 'invalid_interact_npc', prefix + '.objective.target', 'The NPC used in interact does not exist in the World Editor.');
            } else if(!npcMatch && !/^chest:-?\d+:-?\d+$/.test(String(objective.target))) {
                add(errors, 'invalid_interact_target', prefix + '.objective.target', 'Interact accepts npc:ID or chest:X:Y.');
            }
        }
        if(objective.type === 'custom' && runtime && typeof runtime.hasCustomHandler === 'function' && !runtime.hasCustomHandler('objective', objective.target)) {
            add(errors, 'missing_custom_objective_handler', prefix + '.objective.target', 'The custom objective handler is not registered on the server.');
        }

        (mission.rewards || []).forEach(function(reward, index) {
            var rewardPath = prefix + '.rewards[' + index + ']';
            if(reward.type === 'item') {
                var resolved = ItemRewards.resolveItemReward(reward, index);
                if(!resolved || !resolved.valid) { add(errors, 'invalid_item_reward', rewardPath, 'Invalid or undeliverable item reward.'); }
            } else if(reward.type === 'achievement') {
                var achievementId = Number(reward.value);
                if(!Number.isInteger(achievementId) || AchievementCatalog.indexOf(achievementId) < 0) {
                    add(errors, 'invalid_achievement_reward', rewardPath, 'Invalid achievement ID.');
                }
            } else if(reward.type === 'story_flag') {
                var flag = StateRewards.resolveStoryFlagReward(reward, index);
                if(!flag || !flag.valid) { add(errors, 'invalid_story_flag_reward', rewardPath, 'Invalid story flag key.'); }
            } else if(reward.type === 'custom' && runtime && typeof runtime.hasCustomHandler === 'function' && !runtime.hasCustomHandler('reward', reward.value)) {
                add(errors, 'missing_custom_reward_handler', rewardPath, 'The custom reward handler is not registered on the server.');
            }
        });
    });

    return {ok: errors.length === 0, errors: errors};
}

function validateWorldStoryReferences(worldState: WorldState | null, stories: Story[]) {
    var errors: RefError[] = [], storyIndex: Dict<Dict<Mission>> = Object.create(null);
    (Array.isArray(stories) ? stories : []).forEach(function(story) {
        storyIndex[story.id] = missionIndex(story).items;
    });
    (worldState && worldState.npcs || []).forEach(function(npc: NonNullable<WorldState['npcs']>[number]) {
        if(!npc || npc.enabled === false) { return; }
        var storyId = String(npc.storyId || '').trim(), missionId = String(npc.missionId || '').trim(), completionId = String(npc.completionMissionId || '').trim();
        if(!storyId && !missionId && !completionId) { return; }
        if(!storyId || !storyIndex[storyId]) {
            add(errors, 'invalid_npc_story', 'npc:' + npc.id + '.storyId', 'The NPC references a story that does not exist.');
            return;
        }
        if(!missionId || !storyIndex[storyId]![missionId]) {
            add(errors, 'invalid_npc_mission', 'npc:' + npc.id + '.missionId', 'The NPC references a mission that does not exist in that story.');
        }
        if(completionId && !storyIndex[storyId]![completionId]) {
            add(errors, 'invalid_npc_completion_mission', 'npc:' + npc.id + '.completionMissionId', 'The completion mission of the NPC does not exist in that story.');
        }
    });
    return {ok: errors.length === 0, errors: errors};
}

function buildReferenceCatalog(storyStore: StoryStoreLike | null, worldState: WorldState | null) {
    var stories: object[] = [], npcs: object[] = [], mobs: object[] = [], checkpoints: {id: string; label: string}[] = [];
    if(storyStore && typeof storyStore.list === 'function' && typeof storyStore.get === 'function') {
        storyStore.list().forEach(function(summary: {id: string; title?: string; status?: string}) {
            var full = storyStore.get!(summary.id), missions: object[] = [];
            (full && full.chapters || []).forEach(function(chapter: Chapter) {
                (chapter.missions || []).forEach(function(mission: Mission) {
                    missions.push({id: mission.id, title: mission.title, chapterId: chapter.id, chapterTitle: chapter.title});
                });
            });
            stories.push({id: summary.id, title: summary.title, status: summary.status, missions: missions});
        });
    }
    (worldState && worldState.npcs || []).forEach(function(npc: NonNullable<WorldState['npcs']>[number]) { npcs.push({id: npc.id, name: npc.name, enabled: npc.enabled !== false}); });
    (worldState && worldState.mobs || []).forEach(function(mob: NonNullable<WorldState['mobs']>[number]) { mobs.push({id: mob.id, name: mob.name, baseKind: mob.baseKind, enabled: mob.enabled !== false}); });
    ((worldState && worldState.map && worldState.map.checkpoints) || []).forEach(function(cp: {id?: unknown}) {
        if(cp && cp.id != null) { checkpoints.push({id: 'checkpoint:' + String(cp.id), label: 'Checkpoint ' + String(cp.id)}); }
    });
    return {stories: stories, npcs: npcs, mobs: mobs, checkpoints: checkpoints};
}

exports.validateStoryReferences = validateStoryReferences;
exports.validateWorldStoryReferences = validateWorldStoryReferences;
exports.buildReferenceCatalog = buildReferenceCatalog;

export type Api = {
    validateStoryReferences: typeof validateStoryReferences;
    validateWorldStoryReferences: typeof validateWorldStoryReferences;
    buildReferenceCatalog: typeof buildReferenceCatalog;
};
