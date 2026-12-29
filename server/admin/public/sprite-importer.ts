// Sprite-Eintraege wie von /admin/api/sprites (behauptet, nicht geprueft).
interface Anim{row:number;start:number;length:number;fps:number;flipX:boolean}
interface SpriteRecord{id:string;label:string;width:number;height:number;frameWidth:number;frameHeight:number;frames:number;published?:boolean;animations?:{[name:string]:Anim};offsetX?:number;offsetY?:number}
const $=<T extends HTMLElement=HTMLInputElement>(id:string)=>document.getElementById(id) as T,sheet=$<HTMLCanvasElement>('sheet'),ctx=sheet.getContext('2d')!,
      thumb=$<HTMLCanvasElement>('framePreview'),tctx=thumb.getContext('2d')!;
let file:File|null=null,img:HTMLImageElement|null=null,objectUrl:string|null=null,scale=1,columns=0,rows=0,frameW=32,frameH=32;
let selectedImport:SpriteRecord|null=null,animationMap:{[name:string]:Anim}={},playing=false,animationTimer:number|null=null;
ctx.imageSmoothingEnabled=false;tctx.imageSmoothingEnabled=false;
function status(message:string){$('message').textContent=message}
function geometry(){
  if(!img)return null;
  frameW=+$('frameWidth').value;frameH=+$('frameHeight').value;
  if(!Number.isSafeInteger(frameW)||!Number.isSafeInteger(frameH)||frameW<1||frameH<1||
     frameW>1024||frameH>1024||img.naturalWidth%frameW||img.naturalHeight%frameH){
     $('submit').disabled=true;$('dimensions').textContent='Invalid frame: set width/height to exact divisors of the image.';return null;
  }
  columns=img.naturalWidth/frameW;rows=img.naturalHeight/frameH;
  if(columns*rows>4096){$('submit').disabled=true;status('Limit of 4096 frames exceeded.');return null}
  $('submit').disabled=!file;
  $('dimensions').textContent=img.naturalWidth+' × '+img.naturalHeight+' px · '+columns+' columns × '+rows+' rows · '+columns*rows+' frames';
  return {frameW,frameH,columns,rows};
}
function previewFrame(column:number,row:number,flip=false){
  if(!img)return;
  thumb.width=frameW;thumb.height=frameH;
  tctx.imageSmoothingEnabled=false;
  tctx.clearRect(0,0,thumb.width,thumb.height);
  tctx.save();if(flip){tctx.translate(frameW,0);tctx.scale(-1,1)}
  tctx.drawImage(img,column*frameW,row*frameH,frameW,frameH,0,0,frameW,frameH);tctx.restore();
  $('frameInfo').textContent='Frame '+(row*columns+column)+' · column '+column+' · row '+row+' ('+frameW+' × '+frameH+' px)';
}
function redraw(){
  if(!img||!geometry())return;
  scale=Math.min(1,800/img.naturalWidth,440/img.naturalHeight);
  sheet.width=Math.max(1,Math.round(img.naturalWidth*scale));
  sheet.height=Math.max(1,Math.round(img.naturalHeight*scale));
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(img,0,0,sheet.width,sheet.height);
  ctx.strokeStyle='rgba(248,208,117,.65)';
  ctx.lineWidth=1;
  for(let x=1;x<columns;x++){let px=Math.round(x*frameW*scale)+.5;ctx.beginPath();ctx.moveTo(px,0);ctx.lineTo(px,sheet.height);ctx.stroke()}
  for(let y=1;y<rows;y++){let py=Math.round(y*frameH*scale)+.5;ctx.beginPath();ctx.moveTo(0,py);ctx.lineTo(sheet.width,py);ctx.stroke()}
  previewFrame(0,0);
}
function openFile(nextFile?:File|null){stopAnimation();selectedImport=null;animationMap={};renderAnimations();$('animSave').disabled=true;
  if(objectUrl)URL.revokeObjectURL(objectUrl);
  img=null;file=null;$('submit').disabled=true;
  if(!nextFile)return;
  if(nextFile.size>2*1024*1024||!nextFile.size){status('File empty or larger than 2 MiB.');return}
  file=nextFile;
  objectUrl=URL.createObjectURL(file);
  const nextImg=new Image();
  nextImg.onload=()=>{
    if(img&&img!==nextImg)return;
    img=nextImg;redraw();status('Image loaded locally. Check the frames before importing.');
  };
  nextImg.onerror=()=>{img=null;$('submit').disabled=true;status('The browser could not open this PNG.')};
  nextImg.src=objectUrl;
}
$('spriteFile').onchange=()=>{const selected=$('spriteFile').files![0];if(selected&&!$('spriteLabel').value)$('spriteLabel').value=selected.name.replace(/\.png$/i,'').slice(0,80);openFile(selected)};
$('frameWidth').oninput=redraw;$('frameHeight').oninput=redraw;
sheet.onclick=e=>{if(!img||!geometry())return;const rect=sheet.getBoundingClientRect(),x=Math.floor((e.clientX-rect.left)*sheet.width/rect.width/scale/frameW),y=Math.floor((e.clientY-rect.top)*sheet.height/rect.height/scale/frameH);previewFrame(Math.min(columns-1,Math.max(0,x)),Math.min(rows-1,Math.max(0,y)))};
async function api<T=unknown>(url:string,options?:RequestInit):Promise<T>{
  const response=await fetch(url,options);if(response.status===401){location.href='/admin/login';throw Error('Session expired')}
  const data=await response.json();if(!response.ok)throw Error(data.error||'Operation failed.');return data as T;
}

function animationName(){
  return $('animAction').value==='death'?'death':$('animAction').value+'_'+$('animDirection').value;
}
function renderAnimations(){
  $('animList').replaceChildren();
  const names=Object.keys(animationMap).sort();
  if(!names.length){$('animList').textContent='Configure idle_down and other animations.';return}
  names.forEach(name=>{
    const a=animationMap[name]!,row=document.createElement('div');
    row.textContent=name+' · row '+a.row+' · column '+a.start+' · '+a.length+' frames · '+a.fps+' FPS'+(a.flipX?' · flip':'');
    $('animList').append(row);
  });
}
function chooseAnimation(){
  const a=animationMap[animationName()];
  if(!a)return;
  $('animRow').value=a.row as unknown as string;$('animStart').value=a.start as unknown as string;$('animLength').value=a.length as unknown as string;
  $('animFps').value=a.fps as unknown as string;$('animFlip').checked=a.flipX;
  previewFrame(a.start,a.row,a.flipX);
}
function stopAnimation(){
  playing=false;if(animationTimer!==null){clearTimeout(animationTimer);animationTimer=null}
  $('animPlay').textContent='Play preview';
}
function animateStep(frame=0){
  if(!playing||!img)return;
  const a=animationMap[animationName()]||animationMap.idle_down;
  if(!a){stopAnimation();return}
  previewFrame(a.start+frame%a.length,a.row,a.flipX);
  animationTimer=setTimeout(()=>animateStep((frame+1)%a.length),1000/a.fps);
}
function assignAnimation(){
  if(!selectedImport||!geometry()){status('Select an imported sprite and check the frames.');return}
  const name=animationName(),values=['animRow','animStart','animLength','animFps'].map(id=>Number($(id).value));
  const [row,start,length,fps]=values as [number,number,number,number];
  if(!values.every(Number.isSafeInteger)||row<0||row>=rows||start<0||
     length<1||start+length>columns||fps<1||fps>60){
      $('animStatus').textContent='Invalid animation: row, column and length must fit the PNG; FPS between 1 and 60.';
      return;
  }
  animationMap[name]={row,start,length,fps,flipX:$('animFlip').checked};
  renderAnimations();previewFrame(start,row,$('animFlip').checked);
  $('animStatus').textContent='Local change; use Save animations to store it on the server.';
}
async function selectImportedSprite(record:SpriteRecord){
  stopAnimation();selectedImport=record;file=null;$('submit').disabled=true;
  $('frameWidth').value=record.frameWidth as unknown as string;$('frameHeight').value=record.frameHeight as unknown as string;
  $('offsetX').value=(record.offsetX??-Math.floor((record.frameWidth-16)/2)) as unknown as string;
  $('offsetY').value=(record.offsetY??-Math.floor((record.frameHeight-16)/2)) as unknown as string;
  animationMap=JSON.parse(JSON.stringify(record.animations||{}));
  renderAnimations();
  if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;
  const loaded=new Image();
  loaded.onload=()=>{if(selectedImport!==record)return;img=loaded;redraw();chooseAnimation()};
  loaded.onerror=()=>{if(selectedImport===record)$('animStatus').textContent='Could not load the private image.'};
  img=null;loaded.src='/admin/api/sprites/image?id='+encodeURIComponent(record.id);
  $('animSave').disabled=!!record.published;$('animPlay').disabled=false;
  $('publishSprite').disabled=!!record.published||!record.animations?.idle_down;
  $('animStatus').textContent=record.published?'Sprite published — use a new import to change animations.':'Private sprite — configure idle_down and publish explicitly.';
  $('animStatus').textContent=record.published?'Sprite published and available to profiles.':'Editing '+record.label+' · still private.';
}
$('animAction').onchange=()=>{stopAnimation();if($('animAction').value==='death')$('animDirection').value='down';chooseAnimation()};
$('animDirection').onchange=()=>{stopAnimation();chooseAnimation()};
$('animAdd').onclick=()=>{stopAnimation();assignAnimation()};
$('animRemove').onclick=()=>{stopAnimation();delete animationMap[animationName()];renderAnimations()};
$('animPlay').onclick=()=>{if(playing){stopAnimation();return}if(!selectedImport||!img)return;playing=true;$('animPlay').textContent='Stop preview';animateStep(0)};
$('animSave').onclick=async()=>{
  if(!selectedImport){$('animStatus').textContent='Select an imported PNG.';return}
  $('animSave').disabled=true;stopAnimation();
  try {
    const updated=await api<SpriteRecord>('/admin/api/sprites/animations',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({id:selectedImport.id,animations:animationMap,
        offsetX:Number($('offsetX').value),offsetY:Number($('offsetY').value)})
    });
    selectedImport=updated;animationMap=JSON.parse(JSON.stringify(updated.animations||{}));
    $('publishSprite').disabled=!updated.animations?.idle_down;
    $('animStatus').textContent='Animations saved. Sprite still private, not published to the game.';
    await refresh();
  }catch(e){$('animStatus').textContent=(e as Error).message}
  finally{$('animSave').disabled=selectedImport?.published===true}
};

async function refresh(){
  try{
    const data=await api<{sprites:SpriteRecord[]}>('/admin/api/sprites');
    $('list').replaceChildren();
    if(!data.sprites.length){$('list').textContent='No PNG imported.';return}
    for(const sprite of data.sprites){
      const item=document.createElement('div'),preview=document.createElement('img'),name=document.createElement('div'),strong=document.createElement('strong'),small=document.createElement('small');
      item.className='item';preview.alt='Private preview of '+sprite.label;
      preview.src='/admin/api/sprites/image?id='+encodeURIComponent(sprite.id);
      strong.textContent=sprite.label;
      small.textContent=sprite.width+'×'+sprite.height+' · frame '+sprite.frameWidth+'×'+sprite.frameHeight+' · '+sprite.frames+' frames · '+(sprite.published?'published':'private');
      name.append(strong,small);item.append(preview,name);item.style.cursor='pointer';
      item.tabIndex=0;item.setAttribute('role','button');item.setAttribute('aria-label','Edit animations of '+sprite.label);
      item.onclick=()=>selectImportedSprite(sprite);item.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectImportedSprite(sprite)}};
      $('list').append(item);
    }
  }catch(error){$('list').textContent=(error as Error).message}
}

$('publishSprite').onclick=async()=>{
  if(!selectedImport||!selectedImport.animations?.idle_down)return;
  if(!confirm('Publish this art to players? The configuration can no longer change; native sprites are not replaced.'))return;
  $('publishSprite').disabled=true;stopAnimation();
  try{
    const published=await api<SpriteRecord>('/admin/api/sprites/publish',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({id:selectedImport.id})
    });
    selectedImport=published;
    $('animSave').disabled=true;
    $('animStatus').textContent='Published safely. Select this sprite in the World Editor profiles and publish the world.';
    await refresh();
  }catch(error){$('animStatus').textContent=(error as Error).message;$('publishSprite').disabled=false}
};

$('refresh').onclick=refresh;
$('form').onsubmit=async e=>{
  e.preventDefault();if(!file||!geometry())return;
  $('submit').disabled=true;
  try{
    status('Validating and saving on the server...');
    const base64=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');
      reader.onerror=()=>reject(Error('Could not read the file.'));
      reader.readAsDataURL(file!);
    });
    const created=await api<SpriteRecord>('/admin/api/sprites',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({pngBase64:base64,label:$('spriteLabel').value,frameWidth:frameW,frameHeight:frameH})});
    status('Imported: '+created.label+' ('+created.frames+' frames). Private file, not yet published to the game.');
    await refresh();
    await selectImportedSprite(created);
  }catch(error){status((error as Error).message)}
  finally{$('submit').disabled=!geometry()}
};
refresh();
