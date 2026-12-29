'use strict';

import type {CodedError, DialogueLine, ItemRewardStoreLike, ItemResult, MissionEntry, ObjectiveOptions, StoryEntity, StoryPlayer, StoryState, WorldClass, WorldPrototype, Objective} from '../types/story.cts';
declare const log: {error(message: string): void} | undefined;
type Candidate = {mission: MissionEntry; state: StoryState; dialogue: DialogueLine[]; objectiveAmount: number};
type Completion = {nextMission?: MissionEntry | null};

var MissionCompletion = require('./mission-completion.cts') as import('./mission-completion.cts').Api,
    MissionService = require('./mission-service.cts') as import('./mission-service.cts').Api,
    ItemRewardModule = require('./item-reward-store.cts') as import('./item-reward-store.cts').Api,
    StoryItemRewardStore = ItemRewardModule.StoryItemRewardStore,
    Utils = require('../js/utils.cts') as import('../js/utils.cts').Api,
    normalizeStoryProgress = (require('./progress-store.cts') as import('./progress-store.cts').Api).normalizeStoryProgress,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

function completionError(code: string, message: string) {
    var error = new Error(message) as CodedError;
    error.code = code;
    return error;
}

function resolveGiverProfileId(npc: StoryEntity) {
    if(!npc || npc.type !== 'npc' || !npc.editorData) { return ''; }
    return String(npc.editorData.id || '').trim();
}

function normalizeObjectiveAmount(objective: Objective) {
    return MissionCompletion.normalizeObjectiveAmount(objective);
}

function findCompletableMission(options?: ObjectiveOptions) {
    options = options || {};

    var runtime = options.runtime,
        giverProfileId = String(options.giverProfileId || '').trim(),
        states = Array.isArray(options.states) ? options.states : [],
        candidates: Candidate[] = [];

    if(!runtime || typeof runtime.getMission !== 'function') {
        throw completionError('STORY_RUNTIME_UNAVAILABLE', 'Story Runtime unavailable.');
    }
    if(!giverProfileId) { return null; }

    states.forEach(function(rawState) {
        var current = normalizeStoryProgress(rawState),
            missionEntry,
            mission,
            objective,
            amount,
            currentProgress,
            giverNpc;

        if(!current.storyId || !current.activeMissionId) { return; }
        missionEntry = runtime!.getMission(current.storyId, current.activeMissionId);
        if(!missionEntry || !missionEntry.mission) { return; }

        mission = missionEntry.mission;
        giverNpc = String(mission.giverNpc || '').trim();
        if(!giverNpc || giverNpc !== giverProfileId) { return; }

        objective = mission.objective || {};
        amount = normalizeObjectiveAmount(objective);
        currentProgress = Math.max(0, Math.floor(Number(current.objectiveProgress) || 0));
        if(currentProgress < amount) { return; }

        candidates.push({
            mission: missionEntry,
            state: current,
            dialogue: Array.isArray(mission.completionDialogue) ? mission.completionDialogue : [],
            objectiveAmount: amount
        });
    });

    candidates.sort(function(a, b) {
        var aKey = String(a.state.storyId || '') + '\u0000' + String(a.state.activeMissionId || ''),
            bKey = String(b.state.storyId || '') + '\u0000' + String(b.state.activeMissionId || '');
        return aKey < bKey ? -1 : (aKey > bKey ? 1 : 0);
    });

    return candidates[0] || null;
}

function findCompletionDialogue(options?: ObjectiveOptions) {
    var result = findCompletableMission(options),
        dialogue;

    if(!result) { return null; }
    dialogue = Array.isArray(result.dialogue) ? result.dialogue : [];
    if(!dialogue.length) { return null; }
    return result;
}

function sanitizeDialogue(dialogue?: DialogueLine[]) {
    return (Array.isArray(dialogue) ? dialogue : []).slice(0, 100).map(function(line) {
        return Utils.sanitize(line && line.text || '').slice(0, 2000);
    }).filter(function(text) {
        return text;
    });
}

function resolveNextMissionIntro(completion: Completion | null) {
    var mission = completion && completion.nextMission && completion.nextMission.mission;
    if(!mission) { return []; }
    return sanitizeDialogue(mission.introDialogue);
}

function createItemRewardStore(player: StoryPlayer) {
    var postgres = player && player.storyProgress && player.storyProgress.postgres;
    return postgres ? new StoryItemRewardStore({postgres: postgres}) : null;
}

function loadStoryInventory(player: StoryPlayer) {
    var store: ReturnType<typeof createItemRewardStore>;
    if(!player) { return Promise.resolve({inventory: ItemRewardModule.normalizeInventory(null), materialized: [], invalid: []}); }
    if(!player.storyInventory) {
        player.storyInventory = ItemRewardModule.normalizeInventory(null);
    }
    if(!player.characterId || typeof player.queueStoryOperation !== 'function') {
        return Promise.resolve({inventory: player.storyInventory, materialized: [], invalid: []});
    }

    store = createItemRewardStore(player);
    if(!store) {
        return Promise.resolve({inventory: player.storyInventory, materialized: [], invalid: []});
    }

    player.storyInventoryReady = player.queueStoryOperation(function() {
        return store!.materializePending(player.characterId!).then(function(result) {
            player.storyInventory = result.inventory;
            return result;
        });
    });
    return player.storyInventoryReady;
}

function applyGrantedItemRewards(player: StoryPlayer, itemRewards: ItemResult[]) {
    var applied: number[] = [];
    if(!player || !Array.isArray(itemRewards)) { return applied; }

    itemRewards.forEach(function(reward) {
        var kind = Number(reward && reward.itemKind),
            kindName = Number.isInteger(kind) ? Types.getKindAsString(kind) : '',
            equipMessage;

        if(!reward || !reward.changed || reward.status !== 'granted' || reward.category !== 'equipment' || reward.delivery !== 'equipment') { return; }
        if(!kindName || (reward.slot !== 'weapon' && reward.slot !== 'armor')) { return; }
        if(typeof player.equipItem !== 'function' || typeof player.equip !== 'function') { return; }

        player.equipItem({kind: kind});
        // equipItem legt nichts Schlechteres an; dann auch nichts anzeigen
        if((reward.slot === 'weapon' ? player.weapon : player.armor) !== undefined &&
            (reward.slot === 'weapon' ? player.weapon : player.armor) !== kind) { return; }
        equipMessage = player.equip(kind);
        if(player.send && equipMessage && typeof equipMessage.serialize === 'function') {
            player.send(equipMessage.serialize());
        }
        if(player.broadcast) {
            player.broadcast(equipMessage);
        }
        applied.push(kind);
    });
    return applied;
}

function queueCompletionDialogue(player: StoryPlayer, npc: StoryEntity) {
    var giverProfileId = resolveGiverProfileId(npc),
        sourceNpcId = npc && npc.id;

    if(!player || player.type !== 'player' || !giverProfileId || sourceNpcId == null || typeof player.queueStoryOperation !== 'function') {
        return Promise.resolve({sent: false, result: null, lines: []});
    }

    return player.queueStoryOperation(function() {
        var result = findCompletionDialogue({
                runtime: player.storyRuntime,
                giverProfileId: giverProfileId,
                states: player.storyState
            }),
            lines;

        if(!result) {
            return {sent: false, result: null, lines: []};
        }

        lines = sanitizeDialogue(result.dialogue);
        if(!lines.length) {
            return {sent: false, result: result, lines: []};
        }

        player.send([Types.Messages.STORY_DIALOGUE, sourceNpcId!, lines]);
        return {sent: true, result: result, lines: lines};
    });
}

// Gold je Auftrag nach Umfang des Ziels: 15 bis 100.
function rewardGold(player: StoryPlayer, amount: number) {
    var gold = Math.min(100, 10 + 5 * Math.max(1, Math.floor(amount) || 1));
    if((require('../js/gold.cts') as import('../js/gold.cts').Api).add(player, gold)) {
        player.send([Types.Messages.ANNOUNCEMENT, 'Auftrag erledigt! Du erhältst ' + gold + ' Gold.']);
    }
}

function queueMissionCompletion(player: StoryPlayer, npc: StoryEntity) {
    var giverProfileId = resolveGiverProfileId(npc),
        sourceNpcId = npc && npc.id;

    if(!player || player.type !== 'player' || !giverProfileId || sourceNpcId == null || typeof player.queueStoryOperation !== 'function') {
        return Promise.resolve({completed: false, sent: false, result: null, lines: [], nextLines: [], appliedItems: []});
    }

    return player.queueStoryOperation(async function() {
        var candidate = findCompletableMission({
                runtime: player.storyRuntime,
                giverProfileId: giverProfileId,
                states: player.storyState
            }),
            completion,
            lines,
            nextLines,
            appliedItems;

        if(!candidate) {
            return {completed: false, sent: false, result: null, lines: [], nextLines: [], appliedItems: []};
        }

        completion = await MissionCompletion.completeMission({
            runtime: player.storyRuntime,
            progressStore: player.storyProgress,
            itemRewardStore: createItemRewardStore(player) as ItemRewardStoreLike | null,
            characterId: player.characterId,
            storyId: candidate.state.storyId,
            missionId: candidate.state.activeMissionId,
            giverProfileId: giverProfileId,
            states: player.storyState
        });

        if(!completion.changed) {
            return {completed: false, sent: false, result: completion, lines: [], nextLines: [], appliedItems: []};
        }

        player.storyState = MissionService.upsertStoryState(player.storyState, completion.state!);
        if(completion.inventory) {
            player.storyInventory = completion.inventory;
        }
        appliedItems = applyGrantedItemRewards(player, completion.itemRewards || []);
        rewardGold(player, candidate.objectiveAmount);
        lines = sanitizeDialogue(candidate.dialogue);
        nextLines = resolveNextMissionIntro(completion);

        if(lines.length) {
            player.send([Types.Messages.STORY_DIALOGUE, sourceNpcId!, lines]);
        }
        if(nextLines.length) {
            player.send([Types.Messages.STORY_DIALOGUE, sourceNpcId!, nextLines]);
        }

        return {
            completed: true,
            sent: lines.length > 0 || nextLines.length > 0,
            result: completion,
            lines: lines,
            nextLines: nextLines,
            appliedItems: appliedItems
        };
    });
}

function isNpcLinkedMissionCompleted(player: StoryPlayer, npc: StoryEntity) {
    var storyId = npc && npc.editorData ? String(npc.editorData.storyId || '').trim() : '',
        missionId = npc && npc.editorData ? String(npc.editorData.missionId || '').trim() : '',
        state;

    if(!player || !storyId || !missionId) { return false; }
    state = MissionService.findStoryState(player.storyState, storyId);
    if(!state) { return false; }
    state = normalizeStoryProgress(state);
    return state.completedMissionIds.indexOf(missionId) >= 0;
}

function invokeOriginalNpcInteraction(player: StoryPlayer, original: StoryPlayer['npcinteract_callback'], npc: StoryEntity) {
    var previousNpcId;

    if(!original) { return; }
    previousNpcId = player.storyInteractionNpcId;
    player.storyInteractionNpcId = npc && npc.id != null ? npc.id : previousNpcId;
    try {
        original(npc);
    } finally {
        player.storyInteractionNpcId = previousNpcId;
    }
}

function logProgressError(player: StoryPlayer, error: Error) {
    if(typeof log !== 'undefined' && log && typeof log.error === 'function') {
        log.error('Story mission completion failed for ' + ((player && (player.name || player.id)) || 'player') + ': ' + (error && error.message ? error.message : error));
    }
}

function wrapNpcInteraction(player: StoryPlayer) {
    var original: StoryPlayer['npcinteract_callback'];

    if(!player || player.__storyCompletionDialogueWrapped || typeof player.onNpcInteract !== 'function') { return false; }
    original = player.npcinteract_callback;
    player.onNpcInteract(function(npc: StoryEntity) {
        queueMissionCompletion(player, npc).then(function(result) {
            if(result && result.completed) { return; }
            if(isNpcLinkedMissionCompleted(player, npc)) { return; }
            invokeOriginalNpcInteraction(player, original, npc);
        }).catch(function(error: Error) {
            logProgressError(player, error);
            invokeOriginalNpcInteraction(player, original, npc);
        });
    });
    player.__storyCompletionDialogueWrapped = true;
    return true;
}

function attach(WorldServer: WorldClass) {
    var prototype: WorldPrototype,
        originalOnPlayerEnter: NonNullable<WorldPrototype['onPlayerEnter']>;

    if(!WorldServer || !WorldServer.prototype) { return false; }
    prototype = WorldServer.prototype;
    if(prototype.__storyCompletionDialogueAttached) { return true; }
    if(typeof prototype.onPlayerEnter !== 'function') { return false; }

    originalOnPlayerEnter = prototype.onPlayerEnter;
    prototype.onPlayerEnter = function(callback) {
        return originalOnPlayerEnter.call(this, function(player) {
            callback(player);
            loadStoryInventory(player).catch(function(error: Error) {
                logProgressError(player, error);
            });
            wrapNpcInteraction(player);
        });
    };
    prototype.__storyCompletionDialogueAttached = true;
    return true;
}

exports.resolveGiverProfileId = resolveGiverProfileId;
exports.normalizeObjectiveAmount = normalizeObjectiveAmount;
exports.findCompletableMission = findCompletableMission;
exports.findCompletionDialogue = findCompletionDialogue;
exports.sanitizeDialogue = sanitizeDialogue;
exports.resolveNextMissionIntro = resolveNextMissionIntro;
exports.createItemRewardStore = createItemRewardStore;
exports.loadStoryInventory = loadStoryInventory;
exports.applyGrantedItemRewards = applyGrantedItemRewards;
exports.queueCompletionDialogue = queueCompletionDialogue;
exports.queueMissionCompletion = queueMissionCompletion;
exports.isNpcLinkedMissionCompleted = isNpcLinkedMissionCompleted;
exports.wrapNpcInteraction = wrapNpcInteraction;
exports.attach = attach;

export type Api = {
    resolveGiverProfileId: typeof resolveGiverProfileId;
    normalizeObjectiveAmount: typeof normalizeObjectiveAmount;
    findCompletableMission: typeof findCompletableMission;
    findCompletionDialogue: typeof findCompletionDialogue;
    sanitizeDialogue: typeof sanitizeDialogue;
    resolveNextMissionIntro: typeof resolveNextMissionIntro;
    createItemRewardStore: typeof createItemRewardStore;
    loadStoryInventory: typeof loadStoryInventory;
    applyGrantedItemRewards: typeof applyGrantedItemRewards;
    queueCompletionDialogue: typeof queueCompletionDialogue;
    queueMissionCompletion: typeof queueMissionCompletion;
    isNpcLinkedMissionCompleted: typeof isNpcLinkedMissionCompleted;
    wrapNpcInteraction: typeof wrapNpcInteraction;
    attach: typeof attach;
};
