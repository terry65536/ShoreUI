// SPDX-License-Identifier: MIT
// A project is a data file, never source code. Imported values are checked
// before allocation. The compact demo receives a separate, allowlisted scene.
const originalSizes=profiles.map(group=>group.map(pair=>pair.slice()));
const projectKinds=['temperature','humidity','voltage'];
const screenGroup=v=>v.round?3:v.w===v.h?2:v.w>v.h?0:1;
const screenKey=v=>[v.w,v.h,+v.round].join('/');
const projectScreen=([s,i])=>({w:profiles[s][i][0],h:profiles[s][i][1],round:s===3});
const bytesLimit=65536;
let projectName='我的潮间',projectUndo=null;
let projectPalette=null;
// Remember the inactive coast's layout even while another view is mounted.
let projectLargeTouch=false;
const colorHex=c=>c.toString(16).padStart(6,'0').toUpperCase();
const validPalette=v=>Array.isArray(v)&&v.length===4&&
  [0,1,2,3].every(i=>Number.isInteger(v[i])&&v[i]>=0&&v[i]<=0xffffff);
const paletteFields=p=>p?{palette:p.slice()}:{};
function paintPalette(el,colors){
 el.replaceChildren(...(colors||[]).map(c=>{
   const chip=document.createElement('i');
   chip.style.background='#'+colorHex(c);
   return chip;
 }));
 el.title=(colors||[]).map(c=>'#'+colorHex(c)).join(' · ');
}
function paletteBar(colors){
 projectPalette=colors?colors.slice():null;
 $('themes').hidden=!!projectPalette;
 $('activePalette').hidden=!projectPalette;
 paintPalette($('swatches'),projectPalette);
}
// Changing the overlay never replaces the LVGL instance, history or touch map.
function changePalette(colors){
 if(active!==null){active=null;e.cancel()}
 setDevicePalette(e,colors);
 paletteBar(colors);
 seq=-1;previous='';render();
}
function paletteCode(colors,kind,object,indent='    '){
 if(!colors)return [];
 return [indent+'const shore_palette_t palette = { '+colors.map(c=>'0x'+colorHex(c)).join(', ')+' };',
         indent+'shore_'+kind+'_palette('+object+', &palette);'];
}

function validName(name){
 if(typeof name!=='string'||!name.trim()||name.length>40||/[\u0000-\u001f\u007f]/.test(name))
    throw Error('方案名称需为 1 至 40 个字符。');
 return name.trim();
}
function projectCheck(doc){
 function need(test,where){if(!test)throw Error(where+'不符合方案格式。')}
 function fields(v,keys,where){
   need(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&
     keys.every(k=>Object.prototype.hasOwnProperty.call(v,k)),where);
 }
 const integer=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
 const bit=v=>typeof v==='boolean';
 const theme=v=>integer(v,0,2);
 function size(v){
   fields(v,['w','h','round'],'屏幕参数');
   need(integer(v.w,128,1024)&&integer(v.h,128,1024)&&bit(v.round)&&(!v.round||v.w===v.h)&&
     v.w*v.h<=655360&&Math.max(v.w,v.h)*10<=Math.min(v.w,v.h)*28,'屏幕尺寸');
 }
 need(doc&&doc.format==='shoreui.project'&&[1,2,3,4].includes(doc.version),'文件类型或版本');
 const keys=['format','version','name','view','screen','custom','comparison','coast','light','meter','panel'];
 if(doc.version===2||(doc.version>=3&&Object.hasOwn(doc,'palette'))){
    keys.push('palette');
    need(validPalette(doc.palette),'方案配色');
 }
 fields(doc,keys,'文件结构');
 validName(doc.name);
 need(['coast','meter','light'].includes(doc.view),'主屏视图');
 size(doc.screen);
 need(Array.isArray(doc.custom)&&doc.custom.length<=256,'自定义屏幕列表');
 const seen=new Set();
 for(const item of doc.custom){
   size(item);
   need(!seen.has(screenKey(item)),'重复的自定义尺寸');
   seen.add(screenKey(item));
 }
 if(doc.comparison!==null){
   need(Array.isArray(doc.comparison)&&doc.comparison.length===3,'多屏组合');
   doc.comparison.forEach(size);
 }
 for(const v of [doc.screen,...(doc.comparison||[])]){
   if(!originalSizes[screenGroup(v)].some(([x,y])=>v.w===x&&v.h===y))seen.add(screenKey(v));
 }
 need(seen.size<=256,'自定义屏幕数量');
 const c=doc.coast,l=doc.light,m=doc.meter;
 const coastKeys=['minute','speed','bay','playing','theme','panorama','still','phase','fraction','idle','hidden'];
 const coastLarge=doc.version===3||(doc.version===4&&c&&Object.hasOwn(c,'largeTouch'));
 if(coastLarge)coastKeys.push('largeTouch');
 fields(c,coastKeys,'海岸设置');
 if(coastLarge)need(c.largeTouch===true,'海岸大触区设置');
 need(integer(c.minute,0,1439)&&[1,60,300,900].includes(c.speed)&&integer(c.bay,0,2)&&
    theme(c.theme)&&bit(c.playing)&&bit(c.panorama)&&bit(c.still),'海岸参数');
 need(integer(c.phase,0,4294967295)&&integer(c.fraction,0,59999)&&integer(c.idle,0,3000)&&
   bit(c.hidden)&&(!(c.idle||c.hidden)||(c.panorama&&c.playing)),'海岸动画进度');
 fields(l,['level','kelvin','on','theme',...(doc.version===4?['largeTouch']:[])],'灯光设置');
 if(doc.version===4)need(l.largeTouch===true,'灯光大触区设置');
 need(integer(l.level,1,100)&&integer(l.kelvin,2700,6500)&&l.kelvin%100===0&&bit(l.on)&&theme(l.theme),'亮度或色温');
 fields(m,['theme','kind','histories'],'传感器设置');
 need(theme(m.theme)&&projectKinds.includes(m.kind),'传感器类型或配色');
 fields(m.histories,projectKinds,'传感器列表');
 sensors.forEach(sensor=>{
   const s=m.histories[sensor.id],label=sensor.name+'记录';
   fields(s,['first','step','data','selected','detail'],label);
   need(integer(s.first,0,1439)&&integer(s.step,1,15)&&bit(s.detail)&&
      Array.isArray(s.data)&&integer(s.data.length,1,96)&&integer(s.selected,0,s.data.length-1),label);
   need(s.data.every(v=>v===null||integer(v,sensor.low,sensor.high)),sensor.name+'读数');
 });
 if(doc.panel!==null){
    fields(doc.panel,['w','h','rot','x','y','rows','round','bgr','invert','native','test'],'面板设置');
    panelGeometry(doc.panel);
 }
 return doc;
}
function parseProject(text){
 if(typeof text!=='string'||text.length>bytesLimit||new TextEncoder().encode(text).length>bytesLimit)
   throw Error('文件超过 64 KiB。');
 let parsed;
 try{parsed=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('请载入完整的 ShoreUI 方案 JSON。')}
 const p=projectCheck(parsed);
 p.name=validName(p.name);
 return p;
}
function readProject(name=projectName){
 const custom=[];
 profiles.forEach((group,i)=>group.slice(originalSizes[i].length).forEach(([w,h])=>custom.push({w,h,round:i===3})));
 const series={};
 histories.forEach((s,i)=>{
   series[sensors[i].id]={first:s.first,step:s.step,data:s.data.slice(),selected:s.selected,detail:!!s.detail};
 });
 return {format:'shoreui.project',version:light.largeTouch?4:projectLargeTouch?3:projectPalette?2:1,name:validName(name),...paletteFields(projectPalette),
   view:lightMode?'light':meterMode?'meter':'coast',screen:{w,h,round:shape===3},custom,
   comparison:pinnedScreens?pinnedScreens.map(projectScreen):null,
   coast:{minute:e.get(0),speed:e.get(1),bay:e.get(2),playing:coastPlaying,
     theme:e.get(5),panorama:!!e.get(6),still:!!e.get(7),phase:e.scene_clock(0)>>>0,
     fraction:e.scene_clock(1),idle:e.scene_clock(2),hidden:!e.get(10),
     ...(projectLargeTouch?{largeTouch:true}:{})},
   light:{level:light.level,kelvin:light.kelvin,on:!!light.on,theme:light.theme,
     ...(light.largeTouch?{largeTouch:true}:{})},
   meter:{theme:meterVisited?meterTheme:e.get(5),kind:sensors[kind].id,histories:series},panel:panelAccess.read()};
}
function sceneFor(p){
 const {view,screen,name}=p,base={view,screen,name,...paletteFields(p.palette)};
 if(view==='meter'){
    const {kind,theme,histories}=p.meter;
    const {first,step,data,selected,detail}=histories[kind];
    return {...base,state:{kind:projectKinds.indexOf(kind),theme,first,step,data,selected,detail}};
 }
 return {...base,state:view==='light'?p.light:p.coast};
}
function prepareProject(p){
 const device=bootDevice(engine,sceneFor(p),p.coast);
 return {doc:p,device};
}
function holdProject(){
 return {doc:readProject(),device:{api:e,address:ptr},sources:histories.map(s=>s.source),
   visited:meterVisited,draft:$('readingInput').value};
}
function installProject({doc:p,device,sources,visited=true,draft=''}){
 // Reuse the exact instance shown in the preview. A rejected file never
 // calls this path. The prior instance stays alive for one-step undo.
 const sizes=originalSizes.map(group=>group.slice());
 function register(v){
    const s=screenGroup(v),group=sizes[s];
    let i=group.findIndex(([x,y])=>x===v.w&&y===v.h);
    if(i<0)i=group.push([v.w,v.h])-1;
    return [s,i];
 }
 p.custom.forEach(register);
 const [s,i]=register(p.screen);
 const pins=p.comparison?p.comparison.map(register):null;
 const data=ctx.createImageData(p.screen.w,p.screen.h);
 e=device.api;ptr=device.address;img=data;w=p.screen.w;h=p.screen.h;shape=s;
 profiles.splice(0,profiles.length,...sizes);
 pinnedScreens=pins;
 coastPlaying=p.coast.playing;
 projectLargeTouch=p.coast.largeTouch===true;
 syncLayoutChoice();
 light={...p.light,on:+p.light.on};
 meterTheme=p.meter.theme;meterVisited=visited;kind=projectKinds.indexOf(p.meter.kind);
 histories.splice(0,histories.length,...sensors.map((sensor,j)=>{
   const record=p.meter.histories[sensor.id];
   return {...record,data:record.data.slice(),source:sources?sources[j]:'本地方案'};
 }));
 csvTicket++;active=null;
 meterMode=p.view==='meter';lightMode=p.view==='light';
 document.body.classList.toggle('meter',meterMode);
 document.body.classList.toggle('lamp',lightMode);
 $('meterTab').setAttribute('aria-pressed',meterMode);
 $('lightTab').setAttribute('aria-pressed',lightMode);
 $('readingInput').value=draft;$('meterError').textContent='';
 $('sourceLabel').textContent='虚构潮汐 · 仅供演示';
 [...$('shapes').children].forEach((b,j)=>b.setAttribute('aria-pressed',j===s));
 $('resolution').replaceChildren(...profiles[s].map(([x,y])=>new Option(x+' × '+y+' px')));
 $('resolution').selectedIndex=i;
 canvas.width=w;canvas.height=h;
 $('device').classList.toggle('circle',s===3);
 $('dimensions').textContent=w+' × '+h+' px';
 panelAccess.write(p.panel);
 projectName=p.name;
 paletteBar(p.palette);
 $('projectOpen').title='本地方案 · '+p.name;
 previous='';lastBay=-1;seq=-1;last=0;
 resize();render();
}
function bytes64(bytes){
 let parts=[];
 for(let i=0;i<bytes.length;i+=8192)parts.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
 return btoa(parts.join(''));
}
function playerHtml(p,scene=sceneFor(p)){
 const data=bytes64(new TextEncoder().encode(JSON.stringify(scene)));
 // Supply a constant template; never clone an editor DOM containing data
 // from other projects, file inputs, edited histories or the undo buffer.
 const license=bytes64(new TextEncoder().encode($('legal').textContent));
 return playerSource.replace('__PLAYER_SEED__',data).replace('__PLAYER_LEGAL__',license).replace('__PLAYER_WASM__',bytes64(projectBytes));
}
function downloadProject(name,content,type){
 const url=URL.createObjectURL(new Blob([content],{type}));
 const anchor=document.createElement('a');
 anchor.download=name;anchor.href=url;
 anchor.click();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function initProjects(){
 const dialog=$('projects'),file=$('projectFile'),name=$('projectName');
 let pending=null,ticket=0,undoing=false;
 function notice(text,error=false){
    $('projectNotice').textContent=text;
    $('projectNotice').classList.toggle('bad',error);
 }
 function describe(p,device){
    const scene=sceneFor(p),screen=p.screen,c=$('projectFrame');
    c.width=screen.w;c.height=screen.h;
    c.classList.toggle('round',screen.round);
    c.style.setProperty('--ratio',screen.w/screen.h);
    blitDevice(c,device);
    $('projectSize').textContent=screenCaption(screen);
    $('projectView').textContent=sceneName(scene);
    $('projectValue').textContent=sceneValue(scene,device.api);
    $('projectBadge').textContent=pending?(undoing?'撤销预览':'待载入'):'当前主屏';
    $('projectColorBar').hidden=!p.palette;
    $('projectRestore').hidden=!!pending;
    paintPalette($('projectColors'),p.palette);
    const values=Object.values(p.meter.histories).flatMap(v=>v.data);
    const items=['3 类传感器，共 '+values.length+' 条，含 '+values.filter(v=>v===null).length+' 条缺测'];
    if(p.coast.largeTouch)items.unshift('海岸大触区');
    if(p.light.largeTouch)items.unshift('灯光大触区');
    if(p.custom.length)items.push(p.custom.length+' 个自定义尺寸');
    if(p.comparison)items.push('已记住三屏组合');
    if(p.panel)items.push('含 ST7789 配置');
    $('projectSummary').textContent=items.join(' · ');
    $('projectScope').textContent=scene.view==='meter'?'HTML · 含当前'+sensors[scene.state.kind].name+'的全部 '+scene.state.data.length+' 条记录':'HTML · 仅含当前视图，不含传感器记录';
    $('projectExports').hidden=!!pending;
    $('deskScope').textContent='可选三项总览 · 导出 HTML 或 C 头文件';
    $('projectConfirm').hidden=!pending;
    $('projectUndo').hidden=!!pending||!projectUndo;
    name.value=p.name;name.readOnly=!!pending;
    $('projectApply').textContent=undoing?'确认撤销':'应用方案';
    $('projectWarning').textContent=undoing?'撤销将放弃上次载入后的修改。需要保留时，请先取消并保存当前方案。':
        '将替换当前页面的设置与三类读数，重置模拟校准。载入后可在这里撤销一次。';
    notice(pending?'预览中，主屏尚未改变。':'文件仅保存到本机。演示可直接离线打开。');
 }
 function current(){
    ticket++;pending=null;undoing=false;
    describe(readProject(),{api:e,address:ptr});
 }
 $('projectOpen').onclick=()=>{
    if(active!==null){active=null;e.cancel();render()}
    current();dialog.showModal();dialog.scrollTop=0;
 };
 $('projectClose').onclick=()=>dialog.close();
 dialog.onclose=()=>{
   if(dialog.open)return;
   ticket++;pending=null;file.value='';$('projectFrame').width=0;last=0;
 };
 $('projectLoad').onclick=()=>{file.value='';file.click()};
 file.onchange=async()=>{
   const chosen=file.files[0];
   if(!chosen||!dialog.open)return;
   current();
   const n=++ticket;
   notice('正在检查文件…');
   try{
     if(chosen.size>bytesLimit)throw Error('文件超过 64 KiB。');
     const body=await chosen.text();
     if(n!==ticket||!dialog.open)return;
     const next=prepareProject(parseProject(body));
     pending=next;
     describe(next.doc,next.device);
   }catch(err){
     if(n!==ticket||!dialog.open)return;
     current();notice('载入失败，'+err.message+' 主屏未变。',true);
   }
 };
 $('projectCancel').onclick=current;
 $('projectUndo').onclick=()=>{
   if(!projectUndo)return;
   ticket++;undoing=true;pending=projectUndo;
   describe(pending.doc,pending.device);
 };
 $('projectApply').onclick=()=>{
   if(!pending)return;
   const old=holdProject();
   try{
     installProject(pending);
     projectUndo=undoing?null:old;
     pending=null;dialog.close();
   }catch(err){
     installProject(old);
     current();notice('未能切换方案，'+err.message,true);
   }
 };
 function save(player){
   if(pending)return;
   ticket++;
   try{
      const p=projectCheck(readProject(name.value));
      const data=player?playerHtml(p):JSON.stringify(p,null,2)+'\n';
      if(!player&&new TextEncoder().encode(data).length>bytesLimit)throw Error('文件超过 64 KiB。');
      const title=p.name.replace(/[\\/:*?"<>|]/g,'_');
      downloadProject('ShoreUI-'+title+(player?'.html':'.shore.json'),data,
          (player?'text/html':'application/json')+';charset=utf-8');
      projectName=p.name;name.value=p.name;
      $('projectOpen').title='本地方案 · '+p.name;
      notice(player?'已生成演示文件，双击下载的 HTML 即可操作。':'已生成方案文件，稍后可用「载入 JSON」恢复。');
   }catch(err){notice(err.message,true)}
 }
 $('projectDesk').onclick=()=>{
    if(pending)return;
    ticket++;
    try{openDesk(projectCheck(readProject(name.value)))}catch(err){notice(err.message,true)}
 };
 function updatePalette(colors){
    changePalette(colors);
    if(!dialog.open)return;
    const draft=name.value;
    current();name.value=draft;
    dialog.scrollTop=0;
    notice(colors?'已应用到本页。保存方案后可保留配色。':'已恢复各视图原有的内置配色。');
 }
 $('projectRestore').onclick=$('restorePalette').onclick=()=>updatePalette(null);
 function openControl(isPicker,studio=false,timer=false,filter=false){
    if(pending||active!==null)return;
    ticket++;
    const d=$('rulerDialog'),frame=$('rulerFrame');
    const common={screen:[w,h,+(shape===3)],theme:e.get(5)};
    const initial=timer?{...common,seconds:1500,...(projectPalette?{palette:projectPalette}:{})}:studio?{embedded:true,colors:projectPalette||[0x171932,0xf4f3ff,0xa49dff,0xffb882],screens:[[0,...common.screen],[1,320,170,0],[2,240,240,1]]}:
       isPicker?{...common,hsv:[1720,704,918],slots:[0xff886b,0xffd07e,0x50e5cf,0xb19dff]}:
       {...common,mode:0,lo:160,hi:320,step:5,value:235,decimals:1};
    frame.title=filter?'触摸滤波实验室':timer?'专注倒计时':studio?'主题工坊':isPicker?'触摸取色盘':'触摸刻度尺';
    d.setAttribute('aria-label',frame.title);
    const prefix=filter?'__FILTER_':timer?'__COUNTDOWN_':studio?'__PALETTE_':isPicker?'__PICKER_':'__RULER_';
    const seed=filter?{...common,...(projectPalette?{palette:projectPalette}:{})}:initial;
    frame.srcdoc=(filter?filterSource:timer?countdownSource:studio?paletteSource:isPicker?pickerSource:rulerSource).replace(prefix+'INIT__',JSON.stringify(seed))
       .replace(prefix+'BYTES__',bytes64(projectBytes)).replace(prefix+'LEGAL__',bytes64(new TextEncoder().encode($('legal').textContent)));
    $('closeRuler').onclick=()=>d.close();
    // A sandboxed srcdoc has an opaque origin. Accept only the live studio
    // window and four checked numbers. No project data goes into the frame.
    function receive(ev){
       if(!d.open||pending||ev.source!==frame.contentWindow||
          ev.data?.type!=='shore-apply-palette'||!validPalette(ev.data.colors))return;
       updatePalette(ev.data.colors);
       d.close();
    }
    if(studio)window.addEventListener('message',receive);
    d.onclose=()=>{
       window.removeEventListener('message',receive);
       if(!d.open)frame.removeAttribute('srcdoc');
    };
    d.showModal();
 };
 $('projectRuler').onclick=()=>openControl(false);
 $('projectCountdown').onclick=()=>openControl(false,false,true);
 $('projectFilter').onclick=()=>openControl(false,false,false,true);
 $('projectPicker').onclick=()=>openControl(true);
 $('projectPalette').onclick=$('quickPalette').onclick=$('editPalette').onclick=()=>openControl(false,true);
 $('projectSave').onclick=()=>save(false);
 $('projectDemo').onclick=()=>save(true);
}
