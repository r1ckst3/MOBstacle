'use strict';
// Die Browserkarte, die gerade gespielt wird: eine veroeffentlichte aus dem Welt-Editor geht vor der taeglich
// gebauten (gleiche Regel wie resolvePublishedMap in main.cts und resolveStaticFile in ws.cts).
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path');

function file() {
    var root = path.join(__dirname, '../..'),
        configDir = process.env.BROWSERQUEST_CONFIG_DIR || path.join(root, 'var', 'config'),
        published = path.join(configDir, 'world_client_published.json');
    return fs.existsSync(path.join(configDir, 'world_server_published.json')) && fs.existsSync(published) ? published :
        path.join(root, 'client', 'maps', 'world_client.json');
}

const api = {file: file};
module.exports = api;
export type Api = typeof api;
