'use strict';

import type {CodedError} from '../types/admin.cts';
type Image = {width: number; height: number; bitDepth: number; colorType: number};
type Frames = {frameWidth: number; frameHeight: number; columns: number; rows: number; frames: number};
type Animation = {row: number; start: number; length: number; fps: number; flipX: boolean};
type Animations = {[name: string]: Animation};
type Config = {animations?: unknown; offsetX?: unknown; offsetY?: unknown};
type SpriteRecord = Frames & {id: string; label: string; width: number; height: number; bytes: number; createdAt: string; updatedAt?: string; publishedAt?: string; draftOnly: boolean; published: boolean; animations?: Animations; offsetX?: number; offsetY?: number};
type Payload = {pngBase64?: unknown; frameWidth?: unknown; frameHeight?: unknown; label?: unknown};

const fs=require('fs') as typeof import('fs'),path=require('path') as typeof import('path'),crypto=require('crypto') as typeof import('crypto'),zlib=require('zlib') as typeof import('zlib');

const MAX_UPLOAD=2*1024*1024,MAX_PIXELS=4*1024*1024,MAX_DIM=4096,
      SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]),
      SAFE_CHUNKS=new Set(['IHDR','PLTE','IDAT','IEND','tRNS','gAMA','sRGB','pHYs']);
function invalid(message: string) {const error=new Error(message) as CodedError;error.statusCode=422;error.code='SPRITE_IMPORT_INVALID';return error;}
function crc32(buffer: Buffer,start: number,end: number) {
    let crc=0xffffffff;
    for(let i=start;i<end;i++){
        crc^=buffer[i]!;
        for(let j=0;j<8;j++)crc=(crc&1)?(0xedb88320^(crc>>>1)):(crc>>>1);
    }
    return (crc^0xffffffff)>>>0;
}
function readPng(buffer: Buffer): Image {
    if(!Buffer.isBuffer(buffer)||buffer.length<57||buffer.length>MAX_UPLOAD||
       !buffer.subarray(0,8).equals(SIGNATURE))throw invalid('Invalid PNG file or larger than 2 MiB.');
    let offset=8,width=0,height=0,bitDepth=0,colorType=0,
        sawIdat=false,sawEnd=false,sawPalette=false,afterIdat=false,
        expectedBytes=0,chunks=0;
    const idat: Buffer[]=[];
    while(offset<buffer.length) {
        if(buffer.length-offset<12||++chunks>256)throw invalid('Invalid PNG structure.');
        const length=buffer.readUInt32BE(offset),start=offset+8,end=start+length,
              type=buffer.toString('ascii',offset+4,offset+8);
        if(length>MAX_UPLOAD||end+4>buffer.length||!SAFE_CHUNKS.has(type))throw invalid('Invalid or unsupported PNG chunk.');
        if(crc32(buffer,offset+4,end)!==buffer.readUInt32BE(end))throw invalid('PNG CRC check failed.');
        if(chunks===1&&type!=='IHDR')throw invalid('PNG without IHDR header.');
        if(type==='IHDR'){
            if(chunks!==1||length!==13)throw invalid('Invalid PNG header.');
            width=buffer.readUInt32BE(start);height=buffer.readUInt32BE(start+4);
            bitDepth=buffer[start+8]!;colorType=buffer[start+9]!;
            if(!width||!height||width>MAX_DIM||height>MAX_DIM||width*height>MAX_PIXELS)
                throw invalid('The image dimensions exceed the limit of 4 megapixels.');
            if(buffer[start+10]!==0||buffer[start+11]!==0||buffer[start+12]!==0)
                throw invalid('Only non-interlaced PNG is allowed.');
            if(!((colorType===2||colorType===6||colorType===0||colorType===4)&&bitDepth===8||
                  colorType===3&&[1,2,4,8].includes(bitDepth)))
                throw invalid('Unsupported pixel format: use 8-bit RGB/RGBA or indexed PNG.');
        }else if(type==='PLTE'){
            if(sawIdat||sawPalette||length<3||length>768||length%3!==0)throw invalid('Invalid PNG palette.');
            sawPalette=true;
        }else if(type==='IDAT'){
            if(afterIdat||sawEnd||!width)throw invalid('PNG image data out of order.');
            sawIdat=true;idat.push(buffer.subarray(start,end));
        }else if(type==='IEND'){
            if(length!==0||!sawIdat||end+4!==buffer.length)throw invalid('Invalid PNG ending.');
            sawEnd=true;
        }else{
            if(sawIdat)afterIdat=true;
            if(type==='tRNS'&&!sawPalette&&colorType===3)throw invalid('Indexed transparency without a palette.');
        }
        offset=end+4;
        if(sawEnd)break;
    }
    if(!sawEnd||(colorType===3&&!sawPalette))throw invalid('Incomplete PNG or missing indexed palette.');
    const bitsPerPixel=colorType===6?32:colorType===2?24:colorType===4?16:colorType===0?8:bitDepth;
    const stride=Math.ceil(width*bitsPerPixel/8);
    expectedBytes=(stride+1)*height;
    if(expectedBytes>24*1024*1024)throw invalid('Decompressed PNG is too large.');
    let pixels: Buffer;
    try {pixels=zlib.inflateSync(Buffer.concat(idat),{maxOutputLength:expectedBytes+1});}
    catch(ignore) {throw invalid('Invalid or excessive compressed PNG data.');}
    if(pixels.length!==expectedBytes)throw invalid('Inconsistent PNG pixel data size.');
    for(let row=0;row<height;row++)if(pixels[row*(stride+1)]!>4)throw invalid('Invalid PNG row filter.');
    return {width,height,bitDepth,colorType};
}
function parseUploadBase64(input: unknown) {
    if(typeof input!=='string'||input.length>Math.ceil(MAX_UPLOAD*4/3)+16||
       input.length<32||input.length%4!==0||
       !/^[A-Za-z0-9+/]+={0,2}$/.test(input))throw invalid('Send a valid base64-encoded PNG.');
    const bytes=Buffer.from(input,'base64');
    if(bytes.length>MAX_UPLOAD||bytes.toString('base64')!==input)throw invalid('Invalid or oversized base64 payload.');
    return bytes;
}
function validateFrames(image: Image,frameWidth: unknown,frameHeight: unknown): Frames {
    if(typeof frameWidth!=='number'||typeof frameHeight!=='number'||!Number.isSafeInteger(frameWidth)||!Number.isSafeInteger(frameHeight)||
       frameWidth<1||frameHeight<1||frameWidth>1024||frameHeight>1024||
       frameWidth>image.width||frameHeight>image.height||
       image.width%frameWidth!==0||image.height%frameHeight!==0)
        throw invalid('The frames must divide the PNG width and height exactly.');
    const columns=image.width/frameWidth,rows=image.height/frameHeight;
    if(columns*rows>4096)throw invalid('The spritesheet exceeds 4096 frames.');
    return {frameWidth,frameHeight,columns,rows,frames:columns*rows};
}

const ANIMATION_NAMES=new Set(['idle_down','idle_up','idle_left','idle_right',
    'walk_down','walk_up','walk_left','walk_right',
    'atk_down','atk_up','atk_left','atk_right','death']);
function validateAnimations(record: SpriteRecord,config: Config): {animations: Animations; offsetX: number; offsetY: number} {
    if(!config||typeof config!=='object'||Array.isArray(config)||
       !config.animations||typeof config.animations!=='object'||Array.isArray(config.animations))
        throw invalid('Configure at least the idle_down animation.');
    const source=config.animations as {[name: string]: unknown};
    const names=Object.keys(source);
    if(!names.length||names.length>13||!names.includes('idle_down')||
       names.some(name=>!ANIMATION_NAMES.has(name)))
        throw invalid('Invalid animation names or idle_down missing.');
    const animations: Animations=Object.create(null);
    names.forEach(name=>{
        const entry=source[name] as Animation;
        if(!entry||typeof entry!=='object'||Array.isArray(entry)||
           ![entry.row,entry.start,entry.length,entry.fps].every(Number.isSafeInteger)||
           entry.row<0||entry.row>=record.rows||entry.start<0||
           entry.length<1||entry.length>record.columns||
           entry.start+entry.length>record.columns||
           entry.fps<1||entry.fps>60||
           (entry.flipX!==undefined&&typeof entry.flipX!=='boolean'))
            throw invalid('Invalid frames, row, duration or direction: '+name);
        animations[name]={row:entry.row,start:entry.start,length:entry.length,
                          fps:entry.fps,flipX:entry.flipX===true};
    });
    const offsetX=(config.offsetX==null?-Math.floor((record.frameWidth-16)/2):config.offsetX) as number,
          offsetY=(config.offsetY==null?-Math.floor((record.frameHeight-16)/2):config.offsetY) as number;
    if(!Number.isSafeInteger(offsetX)||!Number.isSafeInteger(offsetY)||
       Math.abs(offsetX)>2048||Math.abs(offsetY)>2048)
        throw invalid('Invalid sprite offsets.');
    return {animations,offsetX,offsetY};
}

class SpriteImportStore {
    declare directory: string;
    declare published: Map<string, Buffer>;
    constructor(directory: string){if(typeof directory!=='string'||!path.isAbsolute(directory))throw new Error('A private sprite directory is required.');this.directory=directory;this.published=new Map();}
    import(payload: Payload){
        if(!payload||typeof payload!=='object')throw invalid('Import data missing.');
        const bytes=parseUploadBase64(payload.pngBase64),image=readPng(bytes),
              frames=validateFrames(image,payload.frameWidth,payload.frameHeight),
              label=String(payload.label||'Imported sprite').trim();
        if(!label||label.length>80||/[\u0000-\u001f<>]/.test(label))throw invalid('Invalid sprite name.');
        const id=crypto.createHash('sha256').update(bytes).update(':')
            .update(String(frames.frameWidth)).update('x').update(String(frames.frameHeight))
            .digest('hex').slice(0,32);
        const imageFile=path.join(this.directory,id+'.png'),
              metadataFile=path.join(this.directory,id+'.json');
        fs.mkdirSync(this.directory,{recursive:true,mode:0o700});
        if(fs.existsSync(metadataFile))return this.get(id);
        try {
            fs.writeFileSync(imageFile,bytes,{flag:'wx',mode:0o600});
        }catch(error){if((error as CodedError).code!=='EEXIST')throw error;}
        const record=Object.assign({
            id,label,width:image.width,height:image.height,bytes:bytes.length,
            createdAt:new Date().toISOString(),draftOnly:true,published:false
        },frames);
        try {fs.writeFileSync(metadataFile,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});}
        catch(error){if((error as CodedError).code!=='EEXIST')throw error;}
        return this.get(id);
    }
    get(id: string){
        if(typeof id!=='string'||!/^[0-9a-f]{32}$/.test(id))throw invalid('Invalid sprite ID.');
        const record=JSON.parse(fs.readFileSync(path.join(this.directory,id+'.json'),'utf8'));
        if(!record||record.id!==id)throw invalid('Invalid sprite metadata.');
        return record;
    }
    configure(id: string,config: Config){
        const original=this.get(id);
        if(original.published)throw invalid('A published sprite cannot change: import a new version to change animations.');
        const validated=validateAnimations(original,config);
        const bytes=this.image(id),dimensions=readPng(bytes);
        if(dimensions.width!==original.width||dimensions.height!==original.height)
            throw invalid('The PNG differs from the originally imported geometry.');
        const record=Object.assign({},original,validated,{
            draftOnly:true,published:false,updatedAt:new Date().toISOString()
        });
        const dest=path.join(this.directory,id+'.json'),
              temporary=path.join(this.directory,id+'.stage-'+crypto.randomBytes(6).toString('hex'));
        try {
            fs.writeFileSync(temporary,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
            fs.renameSync(temporary,dest);
        }finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
        return this.get(id);
    }
    publish(id: string){
        const record=this.get(id);
        if(record.published)return record;
        if(!record.animations)throw invalid('Configure the animations before publishing.');
        const data=validateAnimations(record,{
            animations:record.animations,offsetX:record.offsetX,offsetY:record.offsetY
        });
        const image=this.image(id),dimensions=readPng(image);
        if(dimensions.width!==record.width||dimensions.height!==record.height)
            throw invalid('The private PNG does not match the sprite geometry.');
        const next=Object.assign({},record,data,{published:true,draftOnly:false,publishedAt:new Date().toISOString()});
        const target=path.join(this.directory,id+'.json'),
              temporary=path.join(this.directory,id+'.publish-'+crypto.randomBytes(6).toString('hex'));
        try{
            fs.writeFileSync(temporary,JSON.stringify(next,null,2)+'\n',{flag:'wx',mode:0o600});
            fs.renameSync(temporary,target);
        }finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
        return this.get(id);
    }
    // Ohne Anmeldung abrufbar: die Pruefung (CRC, Entpacken) wuerde bei jedem Abruf das Spiel anhalten.
    // Veroeffentlichte Sprites sind unveraenderlich, die ID ist der Inhalts-Hash.
    publishedImage(id: string){
        const record=this.get(id);
        if(record.published!==true)throw invalid('Sprite not published.');
        let bytes=this.published.get(id);
        if(!bytes){
            bytes=this.image(id);
            let total=bytes.length;
            this.published.forEach(entry=>{total+=entry.length;});
            if(total>32*1024*1024)this.published.clear();
            this.published.set(id,bytes);
        }
        return bytes;
    }
    publicCatalog(){
        const sprites: {[name: string]: unknown}=Object.create(null);
        this.list().filter((r: SpriteRecord)=>r.published===true).forEach((r: SpriteRecord)=>{
            try{
                validateAnimations(r,{animations:r.animations,offsetX:r.offsetX,offsetY:r.offsetY});
                const mapped: Animations=Object.create(null),animations=r.animations!,base=animations.idle_down;
                for(const name of ['idle','walk','atk']){
                    for(const direction of ['down','up','right']){
                        const key=name+'_'+direction;
                        mapped[key]=Object.assign({},animations[key]||animations['idle_'+direction]||base);
                    }
                }
                for(const action of ['idle','walk','atk']) {
                    const left=action+'_left';
                    if(animations[left])mapped[left]=Object.assign({},animations[left]);
                }
                mapped.death=Object.assign({},animations.death||base);
                const name='custom_'+r.id;
                sprites[name]={id:name,custom:true,pngId:r.id,path:'/game/sprites/'+r.id+'.png',
                    width:r.frameWidth,height:r.frameHeight,offset_x:r.offsetX,offset_y:r.offsetY,
                    animations:mapped};
            }catch(ignore){}
        });
        return sprites;
    }
    image(id: string){
        this.get(id);
        const buffer=fs.readFileSync(path.join(this.directory,id+'.png'));
        readPng(buffer);
        return buffer;
    }
    list(){
        if(!fs.existsSync(this.directory))return [];
        return fs.readdirSync(this.directory).filter((name: string)=>/^[0-9a-f]{32}\.json$/.test(name))
           .slice(0,200).flatMap((name: string)=>{try{return [this.get(name.slice(0,32))]}catch(ignore){return []}})
           .sort((a: SpriteRecord,b: SpriteRecord)=>b.createdAt.localeCompare(a.createdAt));
    }
}
const api={SpriteImportStore,readPng,validateFrames,parseUploadBase64,validateAnimations,MAX_UPLOAD};
module.exports=api;
export type Api = typeof api;
