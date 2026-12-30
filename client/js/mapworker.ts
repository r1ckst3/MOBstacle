// Web Worker (klassisch): laedt world_client.json (auch eine im Welteditor veroeffentlichte) und rechnet die Gitter.
var mapData: import('../../shared/js/mapdata.js').ClientMapData & {
    plateau: number[];
    grid: number[][];
    plateauGrid: number[][];
};

onmessage = function () {
    fetch('../maps/world_client.json').then(function(response) {
        if(!response.ok) { throw new Error('HTTP ' + response.status); }
        return response.json();
    }).then(function(data) {
        mapData = data;
        generateCollisionGrid();
        generatePlateauGrid();

        postMessage(mapData);
    }).catch(function(error) {
        console.error('Could not load the map: ' + (error as Error).message);
    });
};

function generateCollisionGrid() {
    var tileIndex = 0;

    mapData.grid = [];
    for(var	j, i = 0; i < mapData.height; i++) {
        mapData.grid[i] = [];
        for(j = 0; j < mapData.width; j++) {
            mapData.grid[i]![j] = 0;
        }
    }

    mapData.collisions?.forEach(function(tileIndex) {
        var pos = tileIndexToGridPosition(tileIndex+1);
        mapData.grid[pos.y]![pos.x] = 1;
    });

    mapData.blocking?.forEach(function(tileIndex) {
        var pos = tileIndexToGridPosition(tileIndex+1);
        if(mapData.grid[pos.y] !== undefined) {
            mapData.grid[pos.y]![pos.x] = 1;
        }
    });
}

function generatePlateauGrid() {
    var tileIndex = 0, plateau = new Set(mapData.plateau);

    mapData.plateauGrid = [];
    for(var	j, i = 0; i < mapData.height; i++) {
        mapData.plateauGrid[i] = [];
        for(j = 0; j < mapData.width; j++) {
            if(plateau.has(tileIndex)) {
                mapData.plateauGrid[i]![j] = 1;
            } else {
                mapData.plateauGrid[i]![j] = 0;
            }
            tileIndex += 1;
        }
    }
}

function tileIndexToGridPosition(tileNum: number) {
    var x = 0,
        y = 0;

    var getX = function(num: number, w: number) {
        if(num == 0) {
            return 0;
        }
        return (num % w == 0) ? w - 1 : (num % w) - 1;
    }

    tileNum -= 1;
    x = getX(tileNum + 1, mapData.width);
    y = Math.floor(tileNum / mapData.width);

    return { x: x, y: y };
}
