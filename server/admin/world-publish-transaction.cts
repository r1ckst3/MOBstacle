'use strict';

import type {CodedError} from '../types/admin.cts';
type Entry = {dest: string; content: string | Buffer};
type FileRecord = {dest: string; backup: string; existed: boolean};
type Options = {revision?: unknown; afterReplace?: (index: number, dest: string) => void; validate?: (entries: Entry[]) => void};

var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    crypto = require('crypto') as typeof import('crypto');

function replaceAtomic(dest: string, content: string | Buffer) {
    var tmp = dest + '.world-stage-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
    fs.mkdirSync(path.dirname(dest), {recursive:true, mode:0o700});
    try {
        fs.writeFileSync(tmp, content, {mode:0o600});
        fs.renameSync(tmp, dest);
    } finally {
        if(fs.existsSync(tmp)) { fs.unlinkSync(tmp); }
    }
}

function recover(versionsDir: string) {
    if(!versionsDir) { return false; }
    var journal = path.join(versionsDir, 'publish-recovery.json');
    if(!fs.existsSync(journal)) { return false; }
    var state = JSON.parse(fs.readFileSync(journal, 'utf8'));
    if(!state || !Array.isArray(state.files) || typeof state.releaseId !== 'string' ||
       !/^[a-zA-Z0-9_-]+$/.test(state.releaseId)) {
        throw new Error('Invalid world recovery journal.');
    }
    var dir = path.join(versionsDir, 'releases', state.releaseId);
    state.files.forEach(function(file: {dest: string; snapshot: string; existed?: boolean; backup: string} ) {
        if(!file || typeof file.dest !== 'string' || !path.isAbsolute(file.dest) ||
           !/^[0-9]+\.backup$/.test(file.backup)) {
            throw new Error('Invalid entry in the world recovery journal.');
        }
        if(file.existed) {
            var backup = path.join(dir, file.backup);
            if(!fs.existsSync(backup)) { throw new Error('A backup needed for world recovery was not found.'); }
            replaceAtomic(file.dest, fs.readFileSync(backup));
        } else if(fs.existsSync(file.dest)) { fs.unlinkSync(file.dest); }
    });
    var orphan = path.join(dir, 'manifest.json');
    if(fs.existsSync(orphan)) { fs.unlinkSync(orphan); }
    fs.unlinkSync(journal);
    return true;
}

function publish(entries: Entry[], versionsDir: string, options?: Options) {
    options = options || {};
    if(!versionsDir || !Array.isArray(entries) || !entries.length) {
        throw new Error('Invalid publication bundle.');
    }
    recover(versionsDir);
    var id = new Date().toISOString().replace(/[^0-9A-Za-z]/g, '-') + '-' + crypto.randomBytes(4).toString('hex'),
        dir = path.join(versionsDir, 'releases', id),
        journal = path.join(versionsDir, 'publish-recovery.json'),
        records: FileRecord[] = [],
        staged: string[] = [],
        prepared = false;
    fs.mkdirSync(dir, {recursive:true, mode:0o700});
    try {
        entries.forEach(function(entry, i) {
            if(!entry || typeof entry.dest !== 'string' || !path.isAbsolute(entry.dest) ||
               !(Buffer.isBuffer(entry.content) || typeof entry.content === 'string')) {
                throw new Error('Invalid publication file.');
            }
            var backup = i + '.backup',
                existed = fs.existsSync(entry.dest),
                temp = entry.dest + '.world-stage-' + id;
            fs.mkdirSync(path.dirname(entry.dest), {recursive:true, mode:0o700});
            if(existed) { fs.copyFileSync(entry.dest, path.join(dir, backup)); }
            fs.writeFileSync(temp, entry.content, {mode:0o600});
            staged.push(temp);
            records.push({dest:entry.dest,backup:backup,existed:existed});
        });
        replaceAtomic(journal, JSON.stringify({releaseId:id,files:records}) + '\n');
        prepared = true;
        entries.forEach(function(entry, i) {
            fs.renameSync(staged[i]!, entry.dest);
            if(typeof options.afterReplace === 'function') { options.afterReplace(i, entry.dest); }
        });
        var publishedFiles = entries.map(function(entry,i) {
            var filename = i + '.release';
            fs.writeFileSync(path.join(dir,filename),entry.content,{mode:0o600});
            return {dest:entry.dest,snapshot:filename};
        });
        fs.writeFileSync(path.join(dir,'manifest.json'), JSON.stringify({
            id:id,createdAt:new Date().toISOString(),files:records,
            publishedFiles:publishedFiles,revision:options.revision||null
        },null,2)+'\n',{mode:0o600});
        fs.unlinkSync(journal);
        return {id:id};
    } catch(caught) {
        var error = caught as CodedError;
        if(prepared) {
            try { recover(versionsDir); }
            catch(recoveryError) {
                error.recoveryError = recoveryError;
            }
        }
        throw error;
    } finally {
        staged.forEach(function(temp) {
            if(fs.existsSync(temp)) { fs.unlinkSync(temp); }
        });
    }
}

function restore(versionId: unknown,versionsDir: string,destinations: string[],options?: Options) {
    options=options||{};
    if(typeof versionId !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(versionId)) {
        throw new Error('Invalid world version.');
    }
    recover(versionsDir);
    var folder=path.join(versionsDir,'releases',versionId),
        manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));
    if(manifest.id!==versionId || !Array.isArray(manifest.publishedFiles)) {
        throw new Error('This version has no complete snapshot to restore.');
    }
    var entries=destinations.map(function(dest: string) {
        var item=manifest.publishedFiles.find(function(file: {dest: string; snapshot: string; existed?: boolean; backup: string} ){return file && file.dest===dest;});
        if(!item || typeof item.snapshot!=='string' || !/^\d+\.release$/.test(item.snapshot)) {
            throw new Error('Missing or unsafe file in the version snapshot.');
        }
        return {dest:dest,content:fs.readFileSync(path.join(folder,item.snapshot))};
    });
    if(typeof options.validate==='function') { options.validate(entries); }
    return publish(entries,versionsDir,{revision:options.revision || manifest.revision});
}

function list(versionsDir: string) {
    if(!versionsDir) { return []; }
    recover(versionsDir);
    var dir = path.join(versionsDir, 'releases');
    if(!fs.existsSync(dir)) { return []; }
    return fs.readdirSync(dir).sort().reverse().slice(0,100).flatMap(function(id: string) {
        if(!/^[a-zA-Z0-9_-]+$/.test(id)) { return []; }
        var file = path.join(dir,id,'manifest.json');
        if(!fs.existsSync(file)) { return []; }
        try {
            var m = JSON.parse(fs.readFileSync(file,'utf8'));
            return [{id:id,createdAt:m.createdAt,revision:m.revision,restorable:Array.isArray(m.publishedFiles) && m.publishedFiles.length >= 2 && m.publishedFiles.every(function(f: {snapshot: string}) { return f && /^\d+\.release$/.test(f.snapshot) && fs.existsSync(path.join(dir,id,f.snapshot)); })}];
        } catch(ignore) { return []; }
    });
}

const api = {publish:publish,recover:recover,list:list,restore:restore};
module.exports = api;
export type Api = typeof api;
