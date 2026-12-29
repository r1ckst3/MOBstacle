'use strict';

import type {Chapter, CustomHandler, Mission, MissionEntry, Reward, Story} from '../types/story.cts';
type Entry = {story: Story; chapters: Map<string, Chapter>; missions: Map<string, MissionEntry>};
type Diagnostic = {level: string; storyId: string; missionId: string | null; code: string; target: unknown; message: string};
type Store = {getPublishedStories(): Story[]};
type Registry = import('./custom-handler-registry.cts').Api['CustomHandlerRegistry']['prototype'];

var CustomHandlers = require('./custom-handler-registry.cts') as import('./custom-handler-registry.cts').Api,
    CustomHandlerRegistry = CustomHandlers.CustomHandlerRegistry,
    parseHandlerId = CustomHandlers.parseHandlerId,
    ChoiceService = require('./choice-service.cts') as import('./choice-service.cts').Api;

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
}

function byOrder(a: {order?: number} | null, b: {order?: number} | null) {
    return Number(a && a.order || 0) - Number(b && b.order || 0);
}

class StoryRuntime {
    declare store: Store;
    declare customHandlers: Registry;
    declare stories: Map<string, Entry>;
    declare diagnostics: Diagnostic[];

    constructor(store: Store, options?: {customHandlers?: unknown}) {
        if(!store || typeof store.getPublishedStories !== 'function') {
            throw new Error('StoryRuntime requires a story store with getPublishedStories().');
        }
        options = options || {};
        if(options.customHandlers != null && !(options.customHandlers instanceof CustomHandlerRegistry)) {
            throw new Error('StoryRuntime customHandlers must be a CustomHandlerRegistry.');
        }
        this.store = store;
        this.customHandlers = (options.customHandlers as Registry | undefined) || new (CustomHandlerRegistry as new () => Registry)();
        this.stories = new Map();
        this.diagnostics = [];
        this.reload();
    }

    reload() {
        var self = this,
            published = this.store.getPublishedStories();

        this.stories = new Map();
        this.diagnostics = [];

        published.forEach(function(rawStory) {
            if(!rawStory || rawStory.status !== 'published' || !rawStory.id) { return; }

            var story: Story = clone(rawStory),
                chapters = Array.isArray(story.chapters) ? story.chapters.slice().sort(byOrder) : [],
                chapterIndex = new Map<string, Chapter>(),
                missionIndex = new Map<string, MissionEntry>();

            chapters.forEach(function(chapter) {
                if(!chapter || !chapter.id) { return; }
                if(chapterIndex.has(chapter.id)) {
                    self._warn(story.id, 'duplicate_chapter', chapter.id, 'Duplicate chapter ignored.');
                    return;
                }
                chapterIndex.set(chapter.id, chapter);

                var missions = Array.isArray(chapter.missions) ? chapter.missions.slice().sort(byOrder) : [];
                chapter.missions = missions;
                missions.forEach(function(mission) {
                    if(!mission || !mission.id) { return; }
                    if(missionIndex.has(mission.id)) {
                        self._warn(story.id, 'duplicate_mission', mission.id, 'Duplicate mission ignored in the index.');
                        return;
                    }
                    missionIndex.set(mission.id, {storyId: story.id, chapterId: chapter.id, mission: mission});
                });
            });

            story.chapters = chapters;
            self.stories.set(story.id, {
                story: story,
                chapters: chapterIndex,
                missions: missionIndex
            });
        });

        this.stories.forEach(function(entry, storyId) {
            var story = entry.story;
            if(story.entryMissionId && !entry.missions.has(story.entryMissionId)) {
                self._warn(storyId, 'missing_entry_mission', story.entryMissionId, 'The entry mission does not exist in this story.');
            }

            entry.missions.forEach(function(missionEntry) {
                var mission = missionEntry.mission;
                if(mission.nextMissionId === mission.id) {
                    self._warn(storyId, 'self_next_mission', mission.nextMissionId, 'The next mission points to the mission itself.', mission.id);
                } else if(mission.nextMissionId && !entry.missions.has(mission.nextMissionId)) {
                    self._warn(storyId, 'missing_next_mission', mission.nextMissionId, 'The next mission does not exist in this story.', mission.id);
                }
                (Array.isArray(mission.choices) ? mission.choices : []).forEach(function(choice) {
                    var target = String(choice && choice.nextMissionId || '').trim(),
                        condition = ChoiceService.parseCondition(choice && choice.condition);
                    if(target === mission.id) {
                        self._warn(storyId, 'self_choice_mission', target, 'A choice points to its own mission.', mission.id);
                    } else if(target && !entry.missions.has(target)) {
                        self._warn(storyId, 'missing_choice_mission', target, 'A choice target does not exist in this story.', mission.id);
                    }
                    if(!target) {
                        self._warn(storyId, 'missing_choice_target', '', 'A published choice has no target mission.', mission.id);
                    }
                    if(!condition.valid) {
                        self._warn(storyId, 'invalid_choice_condition', choice && choice.condition, 'Invalid or unsafe choice condition.', mission.id);
                    }
                });

                if(mission.objective && mission.objective.type === 'custom') {
                    self._checkCustomHandler(storyId, mission.id, 'objective', mission.objective.target);
                }
                (Array.isArray(mission.rewards) ? mission.rewards : []).forEach(function(reward) {
                    if(reward && reward.type === 'custom') {
                        self._checkCustomHandler(storyId, mission.id, 'reward', reward.value);
                    }
                });
            });
        });

        return this.snapshot();
    }

    _warn(storyId: string, code: string, target: unknown, message: string, missionId?: string | null) {
        this.diagnostics.push({
            level: 'warning',
            storyId: storyId,
            missionId: missionId || null,
            code: code,
            target: target || null,
            message: message
        });
    }

    _checkCustomHandler(storyId: string, missionId: string, kind: string, rawId: unknown) {
        var id = parseHandlerId(rawId),
            label = kind === 'objective' ? 'objective' : 'reward';
        if(!id) {
            this._warn(storyId, 'invalid_custom_' + kind + '_handler', rawId, 'Invalid custom handler ID for ' + label + '.', missionId);
            return;
        }
        if(!this.customHandlers.has(kind, id)) {
            this._warn(storyId, 'missing_custom_' + kind + '_handler', id, 'Custom handler not registered on the server for ' + label + '.', missionId);
        }
    }

    resolveCustomHandler(kind: string, id: unknown) {
        return this.customHandlers.resolve(kind, id);
    }

    hasCustomHandler(kind: string, id: unknown) {
        return this.customHandlers.has(kind, id);
    }

    listCustomHandlers(kind: string) {
        return this.customHandlers.list(kind);
    }

    getStory(storyId: string) {
        var entry = this.stories.get(String(storyId || ''));
        return entry ? clone(entry.story) : null;
    }

    getChapter(storyId: string, chapterId: string) {
        var entry = this.stories.get(String(storyId || '')),
            chapter = entry && entry.chapters.get(String(chapterId || ''));
        return chapter ? clone(chapter) : null;
    }

    getMission(storyId: string, missionId?: string | null) {
        var entry = this.stories.get(String(storyId || '')),
            missionEntry = entry && entry.missions.get(String(missionId || ''));
        return missionEntry ? clone(missionEntry) : null;
    }

    getEntryMission(storyId: string) {
        var story = this.getStory(storyId);
        if(!story || !story.entryMissionId) { return null; }
        return this.getMission(storyId, story.entryMissionId);
    }

    listStories() {
        var result: object[] = [];
        this.stories.forEach(function(entry) {
            result.push({
                id: entry.story.id,
                title: entry.story.title,
                description: entry.story.description || '',
                entryMissionId: entry.story.entryMissionId || '',
                chapterCount: entry.chapters.size,
                missionCount: entry.missions.size,
                publishedAt: entry.story.publishedAt || null
            });
        });
        return result;
    }

    getDiagnostics() {
        return clone(this.diagnostics);
    }

    snapshot() {
        return {
            stories: this.listStories(),
            diagnostics: this.getDiagnostics()
        };
    }
}

exports.StoryRuntime = StoryRuntime;

export type Api = {
    StoryRuntime: typeof StoryRuntime;
};
