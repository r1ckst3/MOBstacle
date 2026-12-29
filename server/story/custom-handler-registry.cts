'use strict';

import type {CustomHandler} from '../types/story.cts';
type Kind = 'objective' | 'reward';
type State = {[kind in Kind]: Map<string, CustomHandler>};

var HANDLER_KINDS = Object.freeze<Kind[]>(['objective', 'reward']),
    RESERVED_IDS = Object.freeze(['__proto__', 'constructor', 'prototype']),
    PRIVATE = new WeakMap<object, State>();

function normalizeKind(value: unknown) {
    var kind = String(value == null ? '' : value).trim();
    return HANDLER_KINDS.indexOf(kind as Kind) >= 0 ? kind as Kind : null;
}

function parseHandlerId(value: unknown) {
    if(typeof value !== 'string') { return null; }
    var id = value.trim();
    if(!id || id.length > 120 || !/^[A-Za-z0-9_-]+$/.test(id)) { return null; }
    if(RESERVED_IDS.indexOf(id.toLowerCase()) >= 0) { return null; }
    return id;
}

function buildState(definitions: unknown) {
    definitions = definitions == null ? {} : definitions;
    if(!definitions || typeof definitions !== 'object' || Array.isArray(definitions)) {
        throw new Error('Custom handler definitions must be an object.');
    }

    Object.keys(definitions).forEach(function(kind) {
        if(!normalizeKind(kind)) {
            throw new Error('Unknown custom handler kind: ' + kind);
        }
    });

    var state: State = {
        objective: new Map(),
        reward: new Map()
    };

    HANDLER_KINDS.forEach(function(kind) {
        var group = (definitions as {[key: string]: unknown})[kind];
        if(group == null) { return; }
        if(!group || typeof group !== 'object' || Array.isArray(group)) {
            throw new Error('Custom handler group must be an object: ' + kind);
        }

        Object.keys(group).forEach(function(rawId) {
            var id = parseHandlerId(rawId),
                handler = (group as {[key: string]: unknown})[rawId];
            if(!id || id !== rawId) {
                throw new Error('Invalid custom handler id: ' + rawId);
            }
            if(typeof handler !== 'function') {
                throw new Error('Custom handler must be a function: ' + kind + '/' + id);
            }
            state[kind].set(id, handler as CustomHandler);
        });
    });

    return state;
}

class CustomHandlerRegistry {
    constructor(definitions: unknown) {
        PRIVATE.set(this, buildState(definitions));
        Object.freeze(this);
    }

    resolve(kind: string, id: unknown) {
        var normalizedKind = normalizeKind(kind),
            normalizedId = parseHandlerId(id),
            state = PRIVATE.get(this);
        if(!normalizedKind || !normalizedId || !state) { return null; }
        return state[normalizedKind].get(normalizedId) || null;
    }

    has(kind: string, id: unknown) {
        return this.resolve(kind, id) !== null;
    }

    list(kind: string) {
        var normalizedKind = normalizeKind(kind),
            state = PRIVATE.get(this);
        if(!normalizedKind || !state) { return []; }
        return Array.from(state[normalizedKind].keys()).sort();
    }

    snapshot() {
        return {
            objective: this.list('objective'),
            reward: this.list('reward')
        };
    }
}

exports.CustomHandlerRegistry = CustomHandlerRegistry;
exports.HANDLER_KINDS = HANDLER_KINDS;
exports.parseHandlerId = parseHandlerId;
exports.normalizeKind = normalizeKind;

export type Api = {
    CustomHandlerRegistry: typeof CustomHandlerRegistry;
    HANDLER_KINDS: typeof HANDLER_KINDS;
    parseHandlerId: typeof parseHandlerId;
    normalizeKind: typeof normalizeKind;
};
