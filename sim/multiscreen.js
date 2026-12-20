// SPDX-License-Identifier: MIT
// Each display owns an LVGL instance. Only the pressed display receives
// coordinates. Its logical selection is then applied to the other layouts.
let lab=null, pinnedScreens=null;
function pinLabel(){
 const same=!!pinnedScreens&&pinnedScreens.every((spec,i)=>labKey(spec)===labKey(lab.screens[i].spec));
 $('labPin').setAttribute('aria-pressed',same);
 $('labPin').textContent=same?'取消记忆':'记住尺寸';
 $('labPin').title=same?'下次按主屏自动搭配':'下次预览沿用这三个尺寸，并随本地方案保存';
}
const labShapes=['横屏','竖屏','方屏','圆屏'];
const labGroups=[
 [[0,0],[1,3],[3,0]],
 [[0,1],[1,1],[2,1]],
 [[3,1],[3,3],[3,0]]
];
const labKey=([s,i])=>s+'-'+i;
const labSize=([s,i])=>profiles[s][i];
const labName=spec=>labShapes[spec[0]]+'  '+labSize(spec).join(' × ');
const labMain=()=>lightMode?readLight(e):meterMode?
 {index:e.meter_info(1),detail:e.meter_info(9),theme:meterTheme}:
 {minute:e.get(0),speed:e.get(1),bay:e.get(2),playing:0,theme:e.get(5),panorama:e.get(6),still:e.get(7)};
function labRead(api){
 if(lab.lamp)return readLight(api);
 return lab.series?{...lab.state,index:api.meter_info(1),detail:api.meter_info(9)}:
  {minute:api.get(0),speed:api.get(1),bay:api.get(2),playing:api.get(3),
   theme:api.get(5),panorama:api.get(6),still:api.get(7),
   draft:api.wheel_info(0),field:api.wheel_info(9)};
}
function labApply(api,s){
 if(lab.lamp){writeLight(api,s);return}
 if(lab.series){
   if(api.meter_info(1)!==s.index)api.meter_pick(s.index);
   if(api.meter_info(9)!==s.detail)api.meter_detail(s.detail);
 }else{
   if(api.get(5)!==s.theme||api.get(6)!==s.panorama||api.get(7)!==s.still)
      api.style(s.theme,s.panorama,s.still);
   api.set(s.minute,s.speed,s.bay,s.playing);
   if(s.draft>=0){
      if(api.wheel_info(0)<0)api.wheel_open();
      if(api.wheel_info(0)!==s.draft)api.wheel_set(s.draft);
      if(api.wheel_info(9)!==s.field)api.wheel_key(s.field?1:0);
   }else if(api.wheel_info(0)>=0)api.wheel_key(5);
 }
}
function labFit(){
 if(!lab)return;
 for(const {stage,canvas:c,spec} of lab.screens){
   const [x,y]=labSize(spec);
   const scale=Math.min((stage.clientWidth-30)/x,(stage.clientHeight-48)/y,3);
   c.style.width=Math.max(1,Math.round(x*scale))+'px';
   c.style.height=Math.max(1,Math.round(y*scale))+'px';
   c.style.imageRendering=scale>=1?'pixelated':'auto';
 }
}
function labMount(specs){
 labCancel();
 // Reboot together, including unchanged slots. A new LVGL scene starts
 // at phase zero, so all waves remain aligned after changing display size.
 for(const [i,p] of lab.screens.entries()){
    const spec=p.spec=specs[i], [x,y]=labSize(spec),{canvas:c,api}=p,round=spec[0]===3;
    p.select.value=labKey(spec);
    p.ptr=api.boot(x,y,round);
    if(!p.ptr)throw Error('无法初始化 '+labName(spec));
    if(!lab.series&&!lab.lamp&&projectLargeTouch)enableLargeTouch(api);
    c.width=x;c.height=y;c.classList.toggle('round',round);
    c.setAttribute('aria-label',labName(spec)+' 模拟触屏');
    p.image=p.ctx.createImageData(x,y);p.frame=-1;
    if(lab.series){
       const {first,step,data}=lab.series;
       new Int16Array(api.memory.buffer,api.meter_data(),data.length).set(data.map(v=>v===null?MISSING:v));
       if(!api.meter_slots(lab.quantity,lab.state.theme,first,step,data.length))
         throw Error('读取曲线失败，请关闭预览后重试');
    }
    if(projectPalette){
       if(lab.lamp)writeLight(api,lab.state);
       setDevicePalette(api,projectPalette);
    }
 }
 [...$('labSets').children].forEach((b,i)=>b.setAttribute('aria-pressed',labGroups[i].every((g,j)=>labKey(g)===labKey(specs[j]))));
 $('labDeck').style.setProperty('--cols',specs.map(([s])=>'minmax(0,'+[1.26,.82,1,1][s]+'fr)').join(' '));
 pinLabel();labFit();labDraw();
}
function labStatus(s){
 if(s.draft>=0)return s.field?'分钟':'小时';
 if(lab.lamp)return (s.on?'已开':'已关')+'  ·  '+s.kelvin+' K';
 if(!lab.series)return $('bay').options[s.bay].text+'  ·  '+s.speed+'×';
 const v=lab.series.data[s.index],k=lab.quantity;
 return sensors[k].name+'  '+(v===null?'缺测':valueText(v,k)+' '+sensors[k].unit)+'  ·  '+(s.index+1)+' / '+lab.series.data.length;
}
function labDraw(leader=null){
 if(leader)lab.state=labRead(leader.api);
 const s=lab.state,series=lab.series;
 for(const p of lab.screens){
    const {api,ctx,canvas:c,ptr,image}=p;
    if(p!==leader)labApply(api,s);
    const frame=api.redraw();
    api.take_regions();
    if(frame===p.frame)continue;
    p.frame=frame;
    image565(image,new Uint16Array(api.memory.buffer,ptr,c.width*c.height));
    ctx.putImageData(image,0,0);
    if(lab.lamp){
       p.meta.textContent='暖光 '+api.light_info(3)+'  ·  冷光 '+api.light_info(4);
    }else if(series){
       const first=api.meter_info(10),count=api.meter_info(11);
       p.meta.textContent=(s.detail?'精读 ':'全程 ')+meterTime(timeAt(series,first))+' – '+meterTime(timeAt(series,first+count-1))+' · '+count+' 点';
    }else{
       p.meta.textContent=(projectLargeTouch?'大触区  ·  ':'RGB565  ·  ')+(c.width*c.height*2/1024).toFixed(1)+' KiB / 帧';
    }
 }
 const editing=s.draft>=0;
 const index=lab.lamp?s.level:series?s.index:editing?s.draft:s.minute;
 const time=lab.lamp?index+'%':meterTime(series?timeAt(series,index):index);
 const sig=[time,index,s.detail,s.panorama,s.playing,s.speed,s.bay,s.theme,s.kelvin,s.on,editing,s.field].join();
 if(sig===lab.signature)return;
 lab.signature=sig;
 $('labTime').textContent=time;
 $('labSeek').value=index;
 $('labSeek').setAttribute('aria-valuetext',time+' '+labStatus(s));
 $('labValue').textContent=editing?'调时 · '+(s.field?'分钟':'小时')+' · 任一屏确认或取消':labStatus(s);
 for(const id of ['labView','labPlay','labSeek'])$(id).disabled=editing;
 $('labTheme').selectedIndex=projectPalette?3:s.theme;
 $('labTheme').disabled=editing||!!s.panorama||!!projectPalette;
 if(lab.lamp){
   $('labView').textContent=s.on?'关灯':'开灯';
   $('labView').setAttribute('aria-pressed',!!s.on);
   $('labBack').disabled=index===1;
   $('labNext').disabled=index===100;
   return;
 }
 $('labView').textContent=series?(s.detail?'查看全程':'精读曲线'):(s.panorama?'潮汐仪表':'全景时钟');
 $('labView').setAttribute('aria-pressed',!!(s.detail||s.panorama));
 $('labBack').disabled=editing||!!series&&!index;
 $('labNext').disabled=editing||!!series&&index===series.data.length-1;
 $('labPlay').setAttribute('aria-label',s.playing?'暂停三屏':'播放三屏');
 $('labPlay').querySelector('use').setAttribute('href',s.playing?'#i-pause':'#i-play');
}
function labCancel(){
 if(!lab||!lab.finger)return;
 const {slot,id}=lab.finger;
 lab.finger=null;
 slot.api.cancel();
 slot.box.classList.remove('isTouching');
 if(slot.canvas.hasPointerCapture(id))slot.canvas.releasePointerCapture(id);
 labDraw(slot);
}
function labTouch(slot,ev,down){
 const r=slot.canvas.getBoundingClientRect();
 const coord=(u,n)=>Math.max(0,Math.min(n-1,Math.floor(u*n)));
 slot.api.touch(coord((ev.clientX-r.left)/r.width,slot.canvas.width),
                coord((ev.clientY-r.top)/r.height,slot.canvas.height),down);
 labDraw(slot);
}
function labTick(ms){
 if(!lab.finger&&!lab.state.playing)return;
 const leader=lab.finger?lab.finger.slot:lab.screens[0];
 for(const p of lab.screens)p.api.tick(ms);
 labDraw(leader);
}
function labWake(){
 // Panorama controls have their own idle timers. Start a shared idle
 // period after the native display has handled a wake-only contact.
 const s=lab.state;
 if(!s.panorama||!s.playing||s.draft>=0)return;
 for(const {api} of lab.screens){
    api.set(s.minute,s.speed,s.bay,0);
    api.set(s.minute,s.speed,s.bay,1);
 }
 labDraw();
}
function labSlot(i){
 const api=new WebAssembly.Instance(engine,{}).exports;
 api._initialize();
 const box=document.createElement('div');
 box.className='labSlot';
 box.innerHTML='<div class="line"><b></b><select></select></div><div class="labStage"><canvas tabindex="0"></canvas></div><span class="labMeta"></span>';
 box.querySelector('b').textContent=two(i+1);
 const select=box.querySelector('select'),c=box.querySelector('canvas'),stage=c.parentElement;
 select.setAttribute('aria-label','第 '+(i+1)+' 屏规格');
 profiles.forEach((sizes,s)=>{
   const group=document.createElement('optgroup');
   group.label=labShapes[s];
   sizes.forEach((_,j)=>group.append(new Option(labName([s,j]),labKey([s,j]))));
   select.append(group);
 });
 const p={box,select,api,canvas:c,stage,ctx:c.getContext('2d',{alpha:false}),meta:box.querySelector('.labMeta')};
 select.onchange=()=>labMount(lab.screens.map(q=>q===p?select.value.split('-').map(Number):q.spec));
 c.onpointerdown=ev=>{
   if(lab.finger||ev.button!==0)return;
   ev.preventDefault();c.focus({preventScroll:true});
   c.setPointerCapture(ev.pointerId);
   lab.finger={slot:p,id:ev.pointerId};
   box.classList.add('isTouching');
   labTouch(p,ev,1);
   if(api.get(10))labWake();
 };
 const current=ev=>lab&&lab.finger&&lab.finger.slot===p&&lab.finger.id===ev.pointerId;
 c.onpointermove=ev=>{if(current(ev))labTouch(p,ev,1)};
 c.onpointerup=ev=>{
   if(!current(ev))return;
   lab.finger=null;box.classList.remove('isTouching');
   labTouch(p,ev,0);labWake();
 };
 c.onpointercancel=c.onlostpointercapture=ev=>{if(current(ev))labCancel()};
 c.oncontextmenu=ev=>ev.preventDefault();
 c.onkeydown=ev=>{
   if(api.wheel_info(0)>=0){
      const k=wheelKeys.indexOf(ev.key);
      if(k>=0){ev.preventDefault();labCancel();api.wheel_key(k);labDraw(p)}
      return;
   }
   if(ev.key==='ArrowLeft'||ev.key==='ArrowRight')labStep(ev.key==='ArrowLeft'?-1:1);
   else if(lab.lamp&&(ev.key==='ArrowUp'||ev.key==='ArrowDown')){
      labCancel();
      lab.state.kelvin=Math.max(2700,Math.min(6500,lab.state.kelvin+(ev.key==='ArrowUp'?100:-100)));
      labDraw();
   }
   else if(lab.lamp&&ev.key===' ')$('labView').click();
   else if(ev.key===' '&&!lab.series)$('labPlay').click();
   else if(ev.key==='Enter')$('labView').click();
   else return;
   ev.preventDefault();
 };
 $('labDeck').append(box);
 lab.observer.observe(stage);
 return p;
}

function labLocate(n){
 labCancel();
 if(lab.lamp)lab.state.level=Math.max(1,Math.min(100,n));
 else if(lab.series)lab.state.index=Math.min(lab.series.data.length-1,Math.max(0,n));
 else{lab.state.minute=(n+1440)%1440;lab.state.playing=0}
 labDraw();
}
function labStep(delta){
 labLocate((lab.lamp?lab.state.level:lab.series?lab.state.index:lab.state.minute)+delta);
}
function labSheet(){
 labCancel();
 const sheet=document.createElement('canvas'),k=sheet.getContext('2d');
 const gap=42,margin=36,heights=lab.screens.map(p=>p.canvas.height);
 const widths=lab.screens.map(p=>Math.max(160,p.canvas.width));
 const maxH=Math.max(...heights);
 sheet.width=margin*2+widths.reduce((a,b)=>a+b)+gap*2;
 sheet.height=96+maxH+94;
 const W=sheet.width,H=sheet.height;
 const bg=k.createLinearGradient(0,0,W,H);
 bg.addColorStop(0,'#102c3b');bg.addColorStop(1,'#091725');
 k.fillStyle=bg;k.fillRect(0,0,W,H);
 function text(t,x,y,size,color,bold=false,align='left'){
   k.font=(bold?'600 ':'400 ')+size+'px "Segoe UI","Microsoft YaHei UI",sans-serif';
   k.fillStyle=color;k.textAlign=align;k.fillText(t,x,y);
 }
 // The mark and type sit outside the native LVGL pixels.
 k.fillStyle='#ffaf74';k.beginPath();k.arc(margin+19,31,6,0,Math.PI*2);k.fill();
 k.lineWidth=2.6;k.lineCap='round';k.strokeStyle='#70ebd3';
 for(const y of [38,44]){
    k.beginPath();k.moveTo(margin,y);k.bezierCurveTo(margin+11,y-9,margin+15,y+7,margin+27,y-2);k.stroke();
 }
 text('ShoreUI',margin+39,44,23,'#f0f8f9',true);
 const s=lab.state;
 const caption=lab.lamp?'灯光调节':lab.series?(s.detail?'精读曲线':'传感器仪表'):s.draft>=0?'滚轮调时':(s.panorama?'全景时钟':'潮汐仪表');
 text(caption,margin+148,43,14,'#b1c7d3');
 text(labStatus(s),W-margin-83,43,14,'#c5d8de',true,'right');
 text($('labTime').textContent,W-margin,44,21,'#80ead3',true,'right');
 k.fillStyle='#30515e';k.fillRect(margin,67,W-2*margin,1);
 let left=margin;
 lab.screens.forEach(({canvas:c,spec},i)=>{
   const x=left+Math.floor((widths[i]-c.width)/2),y=96+Math.floor((maxH-c.height)/2);
   const cx=left+widths[i]/2;
   k.save();
   k.beginPath();
   if(spec[0]===3)k.arc(x+c.width/2,y+c.height/2,c.width/2,0,Math.PI*2);
   else k.rect(x,y,c.width,c.height);
   k.lineWidth=9;k.strokeStyle='#34515e';k.stroke();
   k.lineWidth=6;k.strokeStyle='#060f1b';k.stroke();
   k.clip();k.drawImage(c,x,y);k.restore();
   text(labName(spec),cx,H-51,15,'#ecf5f8',true,'center');
   text(lab.screens[i].meta.textContent,cx,H-28,12,'#a1bdc9',false,'center');
   left+=widths[i]+gap;
 });
 return sheet;
}
function labExport(){
 const sheet=labSheet(),link=$('download');
 $('shotTitle').textContent='三屏对照图';
 $('shotNote').textContent='各屏按原始像素排列，圆屏已裁成圆形。可右键或长按图片保存。';
 link.href=$('shot').src=sheet.toDataURL('image/png');
 link.download='ShoreUI-'+(lab.lamp?'light-'+lab.state.kelvin+'K':lab.series?sensors[lab.quantity].id:'coast')+'-'+$('labTime').textContent.replace(/[:%]/g,'')+'-3screens.png';
 link.textContent='下载 PNG · '+sheet.width+' × '+sheet.height;
 $('snapshot').showModal();
}
function labDispose(){
 if(!lab)return;
 lab.observer.disconnect();
 lab=null;
 $('labDeck').replaceChildren();
 last=0;
}
function labOpen(){
 if(active!==null){active=null;e.cancel();render()}
 if(lab)labDispose();
 const series=meterMode?{...currentSeries(),data:currentSeries().data.slice()}:null;
 lab={series,lamp:lightMode,quantity:kind,state:labMain(),finger:null,screens:[],observer:new ResizeObserver(labFit)};
 $('labError').hidden=true;
 $('lab').classList.remove('unavailable');
 $('labExport').disabled=false;
 $('labPlay').hidden=!!series||lab.lamp;
 $('labSeek').min=lab.lamp?1:0;
 $('labSeek').max=lab.lamp?100:series?series.data.length-1:1439;
 $('labSeek').setAttribute('aria-label',lab.lamp?'三屏亮度':'三屏同步定位');
 $('labTip').textContent=lab.lamp?'拖动任一屏的亮度环或色温条，点电源键同步开关。关闭后保留主屏设置。':series?'拖动任一曲线同步选点，长按切换精读。关闭后保留主屏读数。':
   '长按倍速调时，三屏同步。点勾确认，点叉取消。关闭预览后保留主屏设置。';
 $('lab').showModal();
 $('lab').scrollTop=0;
 try{
   lab.screens=[0,1,2].map(labSlot);
   // Keep the selected panel first, including user-defined sizes.
   const main=[shape,$('resolution').selectedIndex];
   labMount(pinnedScreens||[main,...labGroups[0].filter(([s])=>s!==shape)].slice(0,3));
 }catch(err){
   labDispose();
   $('labError').textContent='多屏预览无法启动。'+err.message;
   $('lab').classList.add('unavailable');
   $('labError').hidden=false;
   $('labExport').disabled=true;
 }
}
function initMultiscreen(){
 $('labPin').onclick=()=>{
   if(!lab)return;
   pinnedScreens=$('labPin').getAttribute('aria-pressed')==='true'?null:lab.screens.map(p=>p.spec.slice());
   pinLabel();
 };
 $('labOpen').onclick=labOpen;
 $('labClose').onclick=()=>$('lab').close();
 $('lab').onclose=()=>{if(!$('lab').open)labDispose()};
 window.addEventListener('blur',labCancel);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)labCancel()});
 [...$('labSets').children].forEach((b,i)=>b.onclick=()=>{if(lab)labMount(labGroups[i])});
 $('labRestore').onclick=()=>{
   if(!lab)return;
   labCancel();lab.state=labMain();labMount(lab.screens.map(p=>p.spec));
 };
 $('labTheme').onchange=ev=>{
   if(!lab)return;
   const theme=ev.target.selectedIndex;
   labCancel();lab.state.theme=theme;
   if(lab.series)for(const {api} of lab.screens)api.meter_style(theme);
   labDraw();
 };
 $('labView').onclick=()=>{
   if(!lab)return;
   labCancel();
   const key=lab.lamp?'on':lab.series?'detail':'panorama';
   lab.state[key]^=1;labDraw();
 };
 $('labPlay').onclick=()=>{
   if(!lab||lab.series||lab.lamp)return;
   labCancel();lab.state.playing^=1;labDraw();
 };
 $('labBack').onclick=()=>{if(lab)labStep(-1)};
 $('labNext').onclick=()=>{if(lab)labStep(1)};
 $('labSeek').oninput=ev=>{if(lab)labLocate(+ev.target.value)};
 $('labExport').onclick=labExport;
}
