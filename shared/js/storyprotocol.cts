export type Api = import('./protocol').StoryMessageIds;
type Root = {StoryProtocol?: Api};

declare var define: {(dependencies: string[], factory: () => Api): void; amd?: unknown};
declare var module: {exports: unknown};

(function(root: Root, factory: () => Api) {
    if(typeof define === 'function' && define.amd) {
        define([], factory);
    } else if(typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.StoryProtocol = factory();
    }
}(this as unknown as Root, function(): Api {
    return Object.freeze({
        STORY_STATE: 30,
        STORY_CHOICE_SELECT: 31
    });
}));
