// Uebersetzt client/js/**/*.ts in gleichnamige .js-Dateien daneben (ES-Module, mit Sourcemap).
// Kein Buendeln: die Seite laedt dieselben Pfade wie bei den handgeschriebenen Modulen.
import {readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as esbuild from 'esbuild';

// --minify (Docker-Image): verkleinert nur client/js. --root=<Ordner>: eine Kopie bauen statt das Repo.
const minify = process.argv.includes('--minify');
const base = process.argv.find(arg => arg.startsWith('--root='))?.slice('--root='.length) ||
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.join(base, 'client', 'js');
const entryPoints = readdirSync(root, {recursive: true, encoding: 'utf8'})
    .filter(name => name.endsWith('.ts') && !name.endsWith('.d.ts'))
    .map(name => path.join(root, name));

// Dateien ohne import/export laedt die Seite als klassische Skripte: ohne Modulformat bleiben ihre
// obersten Namen (Detect, isInt ...) auch beim Verkleinern erhalten. keepNames: Function.name wie bisher.
const isModule = (file: string) => /^\s*(?:import|export)\b/m.test(readFileSync(file, 'utf8'));
for(const [files, format] of [[entryPoints.filter(isModule), 'esm'], [entryPoints.filter(file => !isModule(file)), undefined]] as const) {
    await esbuild.build({
        entryPoints: [...files],
        outdir: root,
        outbase: root,
        format,
        minify,
        keepNames: minify,
        target: 'es2022',
        charset: 'utf8',
        sourcemap: true,
        tsconfigRaw: {compilerOptions: {useDefineForClassFields: false}},
        logLevel: 'warning'
    });
}
console.log('Client: ' + entryPoints.length + ' TypeScript-Module uebersetzt.');

// Alle Figurenbeschreibungen in einer Datei: eine Anfrage statt rund hundert.
const sprites = path.join(root, '..', 'sprites');
const all = Object.fromEntries(readdirSync(sprites).filter(name => name.endsWith('.json')).sort()
    .map(name => [name.slice(0, -'.json'.length), JSON.parse(readFileSync(path.join(sprites, name), 'utf8'))]));
writeFileSync(path.join(root, '..', 'sprites-all.json'), JSON.stringify(all));

// Admin- und Einrichtungsseite: ebenso klassische Skripte (ohne import/export), ein Skript je Datei.
for(const dir of ['admin/public', 'setup/public']) {
    const pages = path.join(base, 'server', dir);
    const sources = readdirSync(pages).filter(name => name.endsWith('.ts') && !name.endsWith('.d.ts'));
    await esbuild.build({
        entryPoints: sources.map(name => path.join(pages, name)),
        outdir: pages,
        outbase: pages,
        format: 'esm',
        target: 'es2022',
        charset: 'utf8',
        sourcemap: 'inline',
        tsconfigRaw: {compilerOptions: {useDefineForClassFields: false}},
        logLevel: 'warning'
    });
    console.log(dir + ': ' + sources.length + ' TypeScript-Skripte uebersetzt.');
}

// shared/js/*.cts: Node ersetzt nur die Typen durch Leerzeichen. Die .js laedt der Browser als klassisches
// Skript und Node per require(). Nicht esbuild: es haelt `export type` fuer ES-Modul und ersetzt `this`.
const shared = path.join(base, 'shared', 'js');
const sharedSources = readdirSync(shared).filter(name => name.endsWith('.cts') && !name.endsWith('.d.cts'));

for (const name of sharedSources) {
    const source = readFileSync(path.join(shared, name), 'utf8');
    writeFileSync(path.join(shared, name.slice(0, -'.cts'.length) + '.js'), stripTypeScriptTypes(source));
}
console.log('Shared: ' + sharedSources.length + ' TypeScript-Module uebersetzt.');
