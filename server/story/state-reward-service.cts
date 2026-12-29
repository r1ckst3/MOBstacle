'use strict';

import type {CodedError, Reward, StoryState} from '../types/story.cts';
type FlagReward = {valid: boolean; rewardIndex: number; key: string | null; status: string; reason: string | null};

var StoryProgress = require('./progress-store.cts') as import('./progress-store.cts').Api;

function rewardError(code: string, message: string) {
    var error = new Error(message) as CodedError;
    error.code = code;
    return error;
}

function resolveStoryFlagReward(reward: Reward, rewardIndex: number) {
    if(!reward || reward.type !== 'story_flag') { return null; }

    var key = StoryProgress.strictId(reward.value, 120);
    if(!key) {
        return {
            valid: false,
            rewardIndex: rewardIndex,
            key: null,
            status: 'invalid',
            reason: 'invalid_story_flag'
        };
    }

    return {
        valid: true,
        rewardIndex: rewardIndex,
        key: key,
        status: 'granted',
        reason: null
    };
}

function applyStoryFlagRewards(state: StoryState, rewards: Reward[]) {
    var normalized = StoryProgress.normalizeStoryProgress(state, state && state.storyId),
        flags = Object.assign({}, normalized.flags),
        count = Object.keys(flags).length,
        descriptors = (Array.isArray(rewards) ? rewards : []).map(function(reward, index) {
            return resolveStoryFlagReward(reward, index);
        }).filter(function(result) {
            return result !== null;
        }),
        results: (FlagReward & {changed: boolean; alreadySet: boolean})[] = [];

    (descriptors as FlagReward[]).forEach(function(descriptor) {
        var alreadySet;

        if(!descriptor.valid) {
            results.push(Object.assign({changed: false, alreadySet: false}, descriptor));
            return;
        }

        alreadySet = Object.prototype.hasOwnProperty.call(flags, descriptor.key!) && flags[descriptor.key!] === true;
        if(!Object.prototype.hasOwnProperty.call(flags, descriptor.key!)) {
            if(count >= StoryProgress.MAX_FLAGS) {
                throw rewardError('STORY_FLAG_LIMIT', 'The story reached the limit of persistent flags.');
            }
            count += 1;
        }

        flags[descriptor.key!] = true;
        results.push(Object.assign({
            changed: !alreadySet,
            alreadySet: alreadySet
        }, descriptor));
    });

    normalized.flags = StoryProgress.normalizeFlags(flags);
    return {
        state: normalized,
        storyFlagRewards: results
    };
}

function applyStateRewards(state: StoryState, rewards: Reward[]) {
    return applyStoryFlagRewards(state, rewards);
}

exports.resolveStoryFlagReward = resolveStoryFlagReward;
exports.applyStoryFlagRewards = applyStoryFlagRewards;
exports.applyStateRewards = applyStateRewards;

export type Api = {
    resolveStoryFlagReward: typeof resolveStoryFlagReward;
    applyStoryFlagRewards: typeof applyStoryFlagRewards;
    applyStateRewards: typeof applyStateRewards;
};
