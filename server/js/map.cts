
import type {ClassOf, MapClass, MapFile} from '../types/entities.cts';
import type {Point} from '../types/game.cts';
declare const log: {error(message: string): void};
var cls = require('./lib/class.cts') as import('./lib/class.cts').Api,
    fs = require('fs') as typeof import('fs'),
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    SunnysideLayout = require('../../shared/js/sunnyside-layout') as {solidCells(map: object): Point[]},
    Checkpoint = require('./checkpoint.cts') as import('./checkpoint.cts').Api,
    SpawnSafety = require('./spawn-safety.cts') as import('./spawn-safety.cts').Api,
    MobBudget = require('./mob-budget.cts') as import('./mob-budget.cts').Api,
    DayCycle = require('../../shared/js/daycycle') as typeof import('../../shared/js/daycycle');

const Map_ = cls.Class.extend<MapClass>({
    init: function(filepath) {
        var self = this;
        this.isLoaded = false;

        fs.readFile(filepath, 'utf8', function(err: Error | null, file: string) {
            var json: MapFile;
            if(err) {
                log.error('Could not read map file ' + filepath + ': ' + err.message);
                return;
            }
            try {
                json = JSON.parse(file);
            } catch(parseError) {
                log.error('Could not parse map file ' + filepath + ': ' + (parseError as Error).message);
                return;
            }
            self.initMap(json);
        });
    },

    initMap: function(map) {
        this.width = map.width;
        this.height = map.height;
        this.collisions = Array.isArray(map.collisions) ? map.collisions : [];
        this.blocking = Array.isArray(map.blocking) ? map.blocking : [];
        if(!Array.isArray(map.blocking)) {
            try {
                var mirror: import('../../shared/js/mapdata').ClientMapData = JSON.parse(fs.readFileSync(
                    (require('path') as typeof import('path')).join(__dirname, '../../client/maps/world_client.json'),
                    'utf8'));
                var sameCollisions = Array.isArray(mirror.collisions) &&
                    mirror.collisions.length === this.collisions.length &&
                    this.collisions.every(function(tile, index) {
                        return mirror.collisions[index] === tile;
                    });
                if(mirror.width === this.width && mirror.height === this.height &&
                   (mirror.editorRevision || null) === (map.editorRevision || null) &&
                   sameCollisions && Array.isArray(mirror.blocking)) {
                    this.blocking = mirror.blocking;
                }
            } catch(error) {
            }
        }
        this.mobAreas = map.roamingAreas;
        this.spawnSafeRadius = SpawnSafety.normalizeRadius(map.spawnSafeRadius);
        this.maxNearbyMobs = MobBudget.normalizeLimit(map.maxNearbyMobs);
        this.dayNight = DayCycle.normalize(map.dayNight);
        this.chestAreas = map.chestAreas;
        this.staticChests = map.staticChests;
        this.staticEntities = map.staticEntities;
        this.editorMetadata = map.editorMetadata || {};
        this.editorProfiles = map.editorProfiles || {npcs: {}, mobs: {}};
        this.editorRevision = map.editorRevision || null;
        this.isLoaded = true;

        this.zoneWidth = 28;
        this.zoneHeight = 12;
        this.groupWidth = Math.ceil(this.width / this.zoneWidth);
        this.groupHeight = Math.ceil(this.height / this.zoneHeight);

        this.doors = map.doors || [];
        this.cave = map.cave || null;
        this.dock = map.dock || null;
        this.witch = map.witch || null;
        this.homes = map.homes || [];
        this.arena = map.arena || null;
        this.sheepPen = map.sheepPen || null;
        this.stretch = map.stretch || null;
        this.initConnectedGroups(this.doors);
        this.initCheckpoints(map.checkpoints);

        if(this.ready_func) {
            this.ready_func();
        }
    },

    ready: function(f) {
        this.ready_func = f;
    },

    tileIndexToGridPosition: function(tileNum) {
        var x = 0, y = 0;
        var getX = function(num: number, w: number) {
            if(num === 0) { return 0; }
            return (num % w === 0) ? w - 1 : (num % w) - 1;
        };
        tileNum -= 1;
        x = getX(tileNum + 1, this.width);
        y = Math.floor(tileNum / this.width);
        return { x: x, y: y };
    },

    GridPositionToTileIndex: function(x, y) {
        return (y * this.width) + x + 1;
    },

    generateCollisionGrid: function() {
        this.grid = [];
        if(this.isLoaded) {
            var tileIndex = 0, j, i,
                blocked = new Set((this.collisions || []).concat(this.blocking || []));
            for(i = 0; i < this.height; i += 1) {
                this.grid[i] = [];
                for(j = 0; j < this.width; j += 1) {
                    this.grid[i]![j] = blocked.has(tileIndex) ? 1 : 0;
                    tileIndex += 1;
                }
            }
            SunnysideLayout.solidCells(this).forEach(function(this: import('../types/entities.cts').MapClass, cell: Point) {
                if(this.grid[cell.y] && this.grid[cell.y]![cell.x] !== undefined)
                    this.grid[cell.y]![cell.x] = 1;
            }, this);
        }
    },

    isOutOfBounds: function(x, y) {
        return x <= 0 || x >= this.width || y <= 0 || y >= this.height;
    },

    isColliding: function(x, y) {
        if(this.isOutOfBounds(x, y)) { return false; }
        return this.grid[y]![x] === 1;
    },

    GroupIdToGroupPosition: function(id) {
        var posArray = id.split('-');
        return pos(parseInt(posArray[0]!, 10), parseInt(posArray[1]!, 10));
    },

    forEachGroup: function(callback) {
        var width = this.groupWidth, height = this.groupHeight, x, y;
        for(x = 0; x < width; x += 1) {
            for(y = 0; y < height; y += 1) {
                callback(x + '-' + y);
            }
        }
    },

    getGroupIdFromPosition: function(x, y) {
        var w = this.zoneWidth, h = this.zoneHeight,
            gx = Math.floor((x - 1) / w), gy = Math.floor((y - 1) / h);
        return gx + '-' + gy;
    },

    getAdjacentGroupPositions: function(id) {
        this.adjacentGroups = this.adjacentGroups || {};
        if(this.adjacentGroups[id]) { return this.adjacentGroups[id]; }
        var self = this,
            position = this.GroupIdToGroupPosition(id),
            x = position.x,
            y = position.y,
            list: Point[] = [];

        for(var dy = -2; dy <= 2; dy += 1) {
            for(var dx = -2; dx <= 2; dx += 1) {
                list.push(pos(x + dx, y + dy));
            }
        }

        (this.connectedGroups[id] || []).forEach(function(connectedPosition: Point) {
            if(!list.some(function(groupPos: Point) { return equalPositions(groupPos, connectedPosition); })) {
                list.push(connectedPosition);
            }
        });

        this.adjacentGroups[id] = list.filter(function(groupPos: Point) {
            return groupPos.x >= 0 && groupPos.y >= 0 && groupPos.x < self.groupWidth && groupPos.y < self.groupHeight;
        });
        return this.adjacentGroups[id];
    },

    forEachAdjacentGroup: function(groupId, callback) {
        if(groupId) {
            this.getAdjacentGroupPositions(groupId).forEach(function(position: Point) {
                callback(position.x + '-' + position.y);
            });
        }
    },

    initConnectedGroups: function(doors) {
        var self = this;
        this.connectedGroups = {};
        this.adjacentGroups = {};
        (doors || []).forEach(function(door: MapFile['doors'][number]) {
            var groupId = self.getGroupIdFromPosition(door.x, door.y),
                connectedGroupId = self.getGroupIdFromPosition(door.tx, door.ty),
                connectedPosition = self.GroupIdToGroupPosition(connectedGroupId);
            if(groupId in self.connectedGroups) {
                self.connectedGroups[groupId]!.push(connectedPosition);
            } else {
                self.connectedGroups[groupId] = [connectedPosition];
            }
        });
    },

    initCheckpoints: function(cpList) {
        var self = this;
        this.checkpoints = {};
        this.checkpointList = [];
        this.startingAreas = [];
        this.startingCheckpointRects = [];
        (cpList || []).forEach(function(cp: MapFile['checkpoints'][number]) {
            var checkpoint = new Checkpoint(cp.id, cp.x, cp.y, cp.w, cp.h);
            self.checkpoints[checkpoint.id] = checkpoint;
            self.checkpointList.push(checkpoint);
            if(cp.s === 1) {
                self.startingAreas.push(checkpoint);
                self.startingCheckpointRects.push({x:cp.x, y:cp.y, w:cp.w, h:cp.h, s:1});
            }
        });
    },

    canTeleportFrom: function(x, y, targetX, targetY) {
        return (this.doors || []).some(function(door) {
            return door.x === x && door.y === y && door.tx === targetX && door.ty === targetY;
        });
    },

    isProtectedSpawnTile: function(x, y) {
        return SpawnSafety.isSafeStartingTile(this.startingCheckpointRects, x, y, this.spawnSafeRadius);
    },

    getCheckpoint: function(id) {
        return this.checkpoints[id];
    },

    getVisitLocationIdsAt: function(x, y) {
        var locationIds: string[] = [];
        (this.checkpointList || []).forEach(function(checkpoint: import('../types/entities.cts').CheckpointClass) {
            var locationId;
            if(!checkpoint || typeof checkpoint.containsPosition !== 'function' || !checkpoint.containsPosition(x, y)) { return; }
            locationId = typeof checkpoint.getVisitLocationId === 'function' ? checkpoint.getVisitLocationId() : '';
            if(locationId && !locationIds.includes(locationId)) {
                locationIds.push(locationId);
            }
        });
        return locationIds.sort();
    },

    getRandomStartingPosition: function() {
        var nbAreas = this.startingAreas.length,
            i = Utils.randomInt(0, nbAreas - 1),
            area = this.startingAreas[i];
        return area!.getRandomPosition();
    }
});

module.exports = Map_;
export type Api = ClassOf<MapClass>;

var pos = function(x: number, y: number) { return { x: x, y: y }; };
var equalPositions = function(pos1: Point, pos2: Point) { return pos1.x === pos2.x && pos1.y === pos2.y; };
