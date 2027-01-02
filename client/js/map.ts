import Class from './lib/class.js';
import Area from './area.js';

import type {ClientMapData, Point as Pos} from '../../shared/js/mapdata.js';

// Ohne tcx/tcy in der Karte (Tore der erzeugten Raeume) fehlt der Kamerapunkt; er wird nicht mehr gebraucht.
export interface Door extends Pos {orientation: number; cameraX: number | undefined; cameraY: number | undefined; portal: boolean}
export type Checkpoint = Area & {id: number};
// maps/world_client.json bzw. die Antwort des Workers (dort mit fertigen Gittern). Wird nicht geprueft.
export interface MapData extends ClientMapData {
    grid?: number[][];
    plateauGrid?: number[][];
}
type Loaded<K extends keyof MapData> = NonNullable<MapData[K]>;
interface MapGame {
    renderer: {mobile: boolean; tablet: boolean; invalidateTerrainCache?: () => void};
}

export interface GameMap extends Pick<MapData, 'width' | 'height' | 'tilesize' | 'data' | 'collisions' | 'high' | 'animated'> {
    // Fehlt in der Datei: null (dragon, outdoor, voyage: Vorgabe).
    dayNight: Loaded<'dayNight'> | null;
    cave: Loaded<'cave'> | null;
    dark?: Loaded<'dark'> | null;
    lit?: Loaded<'lit'> | null;
    witch: Loaded<'witch'> | null;
    furniture: Loaded<'furniture'> | null;
    saloon?: Loaded<'saloon'> | null;
    arena?: Loaded<'arena'> | null;
    dock: Loaded<'dock'> | null;
    coast: Loaded<'coast'> | null;
    sheepPen: Loaded<'sheepPen'> | null;
    homes: Loaded<'homes'>;
    clinic: Loaded<'clinic'> | null;
    dragon: Pos;
    outdoor: number;
    game: MapGame;
    isLoaded: boolean;
    tilesetsLoaded: boolean;
    mapLoaded: boolean;
    tilesetCount: number;
    tileset?: HTMLImageElement;
    grid?: number[][];
    plateauGrid?: number[][];
    blocking: number[];
    plateau: number[];
    musicAreas: Loaded<'musicAreas'>;
    voyage: number;
    doors: Record<string, Door>;
    checkpoints: Checkpoint[];
    ready_func?: () => void;

    _checkReady(): void;
    _loadMap(useWorker: boolean): void;
    _initTilesets(): void;
    _initMap(map: MapData): void;
    _getDoors(map: MapData): Record<string, Door>;
    _loadTileset(filepath: string): HTMLImageElement;
    ready(f: () => void): void;
    tileIndexToGridPosition(tileNum: number): Pos;
    GridPositionToTileIndex(x: number, y: number): number;
    isColliding(x: number, y: number): boolean;
    isPlateau(x: number, y: number): boolean;
    _generateCollisionGrid(): void;
    _generatePlateauGrid(): void;
    isOutOfBounds(x: number, y: number): boolean;
    isHighTile(id: number): boolean;
    isAnimatedTile(id: number): boolean;
    getTileAnimationLength(id: number): number;
    getTileAnimationDelay(id: number): number;
    isDoor(x: number, y: number): boolean;
    getDoorDestination(x: number, y: number): Door | undefined;
    _getCheckpoints(map: MapData): Checkpoint[];
    getCurrentCheckpoint(entity: {gridX: number; gridY: number}): Checkpoint | undefined;
}

    var Map = Class.extend<GameMap, [game: MapGame]>({
        init: function(game) {
            this.game = game;
            this.data = [];
            this.isLoaded = false;
            this.tilesetsLoaded = false;
            this.mapLoaded = false;

            var useWorker = !(this.game.renderer.mobile || this.game.renderer.tablet);

            this._loadMap(useWorker);
            this._initTilesets();
        },

        _checkReady: function() {
            if(this.tilesetsLoaded && this.mapLoaded) {
                var layout = typeof window !== 'undefined' &&
                    window.MobstacleSunnysideLayout;
                if(layout && layout.active(this) && this.grid) {
                    layout.solidCells(this).forEach(function(this: GameMap, cell) {
                        if(this.grid![cell.y] && this.grid![cell.y]![cell.x] !== undefined)
                            this.grid![cell.y]![cell.x] = 1;
                    }, this);
                }
                this.isLoaded = true;
                if(this.ready_func) {
                    this.ready_func();
                }
            }
        },

        _loadMap: function(useWorker) {
            var self = this,
                filepath = "maps/world_client.json";

            if(useWorker) {
                var worker = new Worker('js/mapworker.js');
                worker.postMessage(1);

                worker.onmessage = function(event) {
                    var map = event.data as MapData;
                    self._initMap(map);
                    self.grid = map.grid;
                    self.plateauGrid = map.plateauGrid;
                    self.mapLoaded = true;
                    self._checkReady();
                };
            } else {
                fetch(filepath).then(function(response) {
                    if(!response.ok) { throw new Error('HTTP ' + response.status); }
                    return response.json();
                }).then(function(data) {
                    self._initMap(data);
                    self._generateCollisionGrid();
                    self._generatePlateauGrid();
                    self.mapLoaded = true;
                    self._checkReady();
                }).catch(function(error) {
                    console.error('Could not load the map: ' + (error as Error).message);
                });
            }
        },

        _initTilesets: function() {
            this.tilesetCount = 1;
            this.tileset = this._loadTileset('img/1/tilesheet.png?v=kerzen-1');
        },

        _initMap: function(map) {
            this.width = map.width;
            this.height = map.height;
            this.dayNight = map.dayNight || null;
            this.tilesize = map.tilesize;
            this.data = map.data;
            if(this.game.renderer && this.game.renderer.invalidateTerrainCache) {
                this.game.renderer.invalidateTerrainCache();
            }
            this.blocking = map.blocking || [];
            this.plateau = map.plateau || [];
            this.musicAreas = map.musicAreas || [];
            this.collisions = map.collisions;
            this.high = map.high;
            this.animated = map.animated;

            this.cave = map.cave || null;
            this.dark = map.dark || null;
            this.lit = map.lit || null;
            this.witch = map.witch || null;
            this.homes = map.homes || [];
            this.furniture = map.furniture || null;
            this.saloon = map.saloon || null;
            this.arena = map.arena || null;
            this.clinic = map.clinic || null;
            this.dock = map.dock || null;
            this.coast = map.coast || null;
            this.sheepPen = map.sheepPen || null;
            this.voyage = map.voyage || 1;
            this.dragon = map.dragon || {x: 71, y: 21};
            this.outdoor = map.outdoor || 314;
            this.doors = this._getDoors(map);
            this.checkpoints = this._getCheckpoints(map);
        },

        _getDoors: function(map) {
            var doors: Record<string, Door> = {},
                self = this;

            map.doors?.forEach(function(door) {
                var o: number;

                switch(door.to) {
                    case 'u': o = Types.Orientations.UP;
                        break;
                    case 'd': o = Types.Orientations.DOWN;
                        break;
                    case 'l': o = Types.Orientations.LEFT;
                        break;
                    case 'r': o = Types.Orientations.RIGHT;
                        break;
                    default : o = Types.Orientations.DOWN;
                }

                doors[self.GridPositionToTileIndex(door.x, door.y)] = {
                    x: door.tx,
                    y: door.ty,
                    orientation: o,
                    cameraX: door.tcx,
                    cameraY: door.tcy,
                    portal: door.p === 1,
                };
            });

            return doors;
        },

        _loadTileset: function(filepath) {
            var self = this;
            var tileset = new Image();

            tileset.src = filepath;

            tileset.onload = function() {
                if(tileset.width % self.tilesize > 0) {     // Kartendaten koennen noch fehlen
                    throw Error("Tileset size should be a multiple of "+ self.tilesize);
                }

                self.tilesetCount -= 1;
                if(self.tilesetCount === 0) {
                    self.tilesetsLoaded = true;
                    self._checkReady();
                }
            };

            return tileset;
        },

        ready: function(f) {
            this.ready_func = f;
        },

        tileIndexToGridPosition: function(tileNum) {
            var x = 0,
                y = 0;

            var getX = function(num: number, w: number) {
                if(num == 0) {
                    return 0;
                }
                return (num % w == 0) ? w - 1 : (num % w) - 1;
            }

            tileNum -= 1;
            x = getX(tileNum + 1, this.width);
            y = Math.floor(tileNum / this.width);

            return { x: x, y: y };
        },

        GridPositionToTileIndex: function(x, y) {
            return (y * this.width) + x + 1;
        },

        isColliding: function(x, y) {
            if(this.isOutOfBounds(x, y) || !this.grid) {
                return false;
            }
            return (this.grid[y]![x] === 1);
        },

        isPlateau: function(x, y) {
            if(this.isOutOfBounds(x, y) || !this.plateauGrid) {
                return false;
            }
            return (this.plateauGrid[y]![x] === 1);
        },

        _generateCollisionGrid: function() {
            var tileIndex = 0,
                self = this;

            this.grid = [];
            for(var	j, i = 0; i < this.height; i++) {
                this.grid[i] = [];
                for(j = 0; j < this.width; j++) {
                    this.grid[i]![j] = 0;
                }
            }

            this.collisions?.forEach(function(tileIndex) {
                var pos = self.tileIndexToGridPosition(tileIndex+1);
                self.grid![pos.y]![pos.x] = 1;
            });

            this.blocking?.forEach(function(tileIndex) {
                var pos = self.tileIndexToGridPosition(tileIndex+1);
                if(self.grid![pos.y] !== undefined) {
                    self.grid![pos.y]![pos.x] = 1;
                }
            });
        },

        _generatePlateauGrid: function() {
            var tileIndex = 0;

            this.plateauGrid = [];
            for(var	j, i = 0; i < this.height; i++) {
                this.plateauGrid[i] = [];
                for(j = 0; j < this.width; j++) {
                    if(this.plateau?.includes(tileIndex)) {
                        this.plateauGrid[i]![j] = 1;
                    } else {
                        this.plateauGrid[i]![j] = 0;
                    }
                    tileIndex += 1;
                }
            }
        },

        isOutOfBounds: function(x, y) {
            return isInt(x) && isInt(y) && (x < 0 || x >= this.width || y < 0 || y >= this.height);
        },

        isHighTile: function(id) {
            return (this.high || []).indexOf(id+1) >= 0;
        },

        isAnimatedTile: function(id) {
            return id+1 in this.animated;
        },

        getTileAnimationLength: function(id) {
            return this.animated[id+1]!.l;
        },

        getTileAnimationDelay: function(id) {
            var animProperties = this.animated[id+1]!;
            if(animProperties.d) {
                return animProperties.d;
            } else {
                return 100;
            }
        },

        isDoor: function(x, y) {
            return this.doors[this.GridPositionToTileIndex(x, y)] !== undefined;
        },

        getDoorDestination: function(x, y) {
            return this.doors[this.GridPositionToTileIndex(x, y)];
        },

        _getCheckpoints: function(map) {
            var checkpoints: Checkpoint[] = [];
            map.checkpoints?.forEach(function(cp) {
                var area = new Area(cp.x, cp.y, cp.w, cp.h) as Checkpoint;
                area.id = cp.id;
                checkpoints.push(area);
            });
            return checkpoints;
        },

        getCurrentCheckpoint: function(entity) {
            return this.checkpoints?.find(function(checkpoint) {
                return checkpoint.contains(entity);
            });
        }
    });

export default Map;
