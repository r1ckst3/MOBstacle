'use strict';
// Ladezeit: JS und Daten unter /v/<Stand>/ darf der Browser dauerhaft behalten (relative Importe erben den Pfad),
// das CSS kommt als eine Datei, die Module laedt die Seite vorab. index.html im Projekt bleibt unveraendert.
const fs = require('node:fs') as typeof import('node:fs'),
    path = require('node:path') as typeof import('node:path'),
    crypto = require('node:crypto') as typeof import('node:crypto');

export type Assets = {
    version: string;
    /** index.html mit versionierten Adressen */
    page(html: string): string;
    /** alle Stylesheets der Seite in ihrer Reihenfolge */
    css(): Buffer;
};
export type Api = {create(clientRoot: string, sharedRoot: string): Assets};

const STYLE = /[ \t]*<link rel="stylesheet" href="(css\/[\w-]+\.css)(?:\?[^"]*)?"[^>]*>\r?\n/g;
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"'?]+\.js)["']/g;

function files(dir: string): string[] {
    return fs.readdirSync(dir, {recursive: true, encoding: 'utf8'}).map(name => path.join(dir, name))
        .filter(file => /\.(?:js|json|css)$/.test(file)).sort();
}

// Alle Module, die die Seite nach dem Start braucht (auch die spaeter nachgeladenen).
function modules(clientRoot: string, entry: string): string[] {
    const seen = new Set<string>(), open = [path.join(clientRoot, entry)];
    while(open.length) {
        const file = open.pop()!;
        if(seen.has(file) || !fs.existsSync(file)) { continue; }
        seen.add(file);
        for(const match of fs.readFileSync(file, 'utf8').matchAll(IMPORT)) {
            open.push(path.resolve(path.dirname(file), match[1]!));
        }
    }
    return [...seen].map(file => path.relative(clientRoot, file).split(path.sep).join('/')).sort();
}

function create(clientRoot: string, sharedRoot: string): Assets {
    const hash = crypto.createHash('sha256');
    for(const file of [...files(path.join(clientRoot, 'js')), ...files(path.join(clientRoot, 'css')),
        ...files(path.join(clientRoot, 'sprites')), ...files(path.join(sharedRoot, 'js'))]) {
        hash.update(path.basename(file)).update(fs.readFileSync(file));
    }
    const version = hash.digest('hex').slice(0, 12);
    let sheets: string[] = [];

    function page(html: string): string {
        sheets = [...html.matchAll(STYLE)].map(match => match[1]!);
        let first = true;
        const preload = modules(clientRoot, 'js/home.js')
            .map(name => '        <link rel="modulepreload" href="v/' + version + '/' + name + '">\n').join('');
        return html.replace(STYLE, () => {
            if(!first) { return ''; }
            first = false;
            return '        <link rel="stylesheet" href="css/all.css?v=' + version + '">\n';
        }).replace(/(<script[^>]* src=")(\/?)(js|shared\/js)\/([\w./-]+?)(?:\?[^"]*)?(")/g,
            (_match, open, _slash, dir, name, close) => open + 'v/' + version + '/' + dir + '/' + name + close)
            .replace('</head>', () => preload + '    </head>');
    }

    function css(): Buffer {
        if(!sheets.length) { page(fs.readFileSync(path.join(clientRoot, 'index.html'), 'utf8')); }
        return Buffer.from(sheets.map(name => fs.readFileSync(path.join(clientRoot, name), 'utf8')).join('\n'));
    }

    return {version: version, page: page, css: css};
}

module.exports = {create: create};
