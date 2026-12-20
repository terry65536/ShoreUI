// SPDX-License-Identifier: MIT
// Keep the logical address window in sync with main/shore_display.h.
// X and Y are driver offsets after the swap. They are never touch offsets.
function panelGeometry(v){
 const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
 if(!integer(v.w,128,240)||!integer(v.h,128,320))
   throw Error('原生宽度需为 128 至 240，高度需为 128 至 320 的整数。');
 if(![0,90,180,270].includes(v.rot))throw Error('请选择四个旋转方向之一。');
 for(const key of ['round','bgr','invert','native','test'])
   if(typeof v[key]!=='boolean')throw Error('选项格式有误。');
 if(v.round&&v.w!==v.h)throw Error('圆形可视区需要相同的宽度和高度。');
 const swap=v.rot===90||v.rot===270,width=swap?v.h:v.w,height=swap?v.w:v.h;
 const mx=(swap?320:240)-width,my=(swap?240:320)-height;
 if(!integer(v.x,0,mx)||!integer(v.y,0,my))
   throw Error('显示窗口越界。X 可填 0 至 '+mx+'，Y 可填 0 至 '+my+' 的整数。');
 if(!integer(v.rows,4,48)||v.rows%2)throw Error('缓冲行数需为 4 至 48 之间的偶数。');
 return {...v,width,height,mx,my,bytes:4*width*v.rows};
}
function panelHeader(values){
 const v=panelGeometry(values);
 const flags={W:v.w,H:v.h,ROT:v.rot,X:v.x,Y:v.y,ROWS:v.rows,ROUND:+v.round,
   BGR:+v.bgr,INVERT:+v.invert,TOUCH_NATIVE:+v.native,TEST:+v.test};
 return ['// SPDX-License-Identifier: MIT','#pragma once',
   '// ShoreUI ST7789. Save as examples/esp32s3/main/shore_display_local.h.',
   '// Enable SHORE_DISPLAY_PROFILE in menuconfig. Wiring is unchanged.',
   '// Logical '+v.width+' x '+v.height+' px, two RGB565 buffers: '+v.bytes+' bytes.',
   '// X and Y are post-rotation gaps. Check them against your display module.',
   '#define SHORE_LCD_FORMAT 1',
   ...Object.entries(flags).map(([k,n])=>'#define SHORE_LCD_'+k+' '+n),''].join('\n');
}
// Read constants only. Never include, execute or re-export arbitrary source.
function parsePanelHeader(text){
 if(text.length>4096)throw Error('配置超过 4 KiB。');
 const names=['FORMAT','W','H','ROT','X','Y','ROWS','ROUND','BGR','INVERT','TOUCH_NATIVE','TEST'];
 const flags=new Map();
 for(const [i,line] of text.replace(/^\uFEFF/,'').split(/\r\n?|\n/).entries()){
    const s=line.trim();
    if(!s||s.startsWith('//')||s==='#pragma once')continue;
    const match=/^#define\s+SHORE_LCD_([A-Z_]+)\s+(0|[1-9]\d{0,3})$/.exec(s);
    if(!match||!names.includes(match[1])||flags.has(match[1]))
        throw Error('第 '+(i+1)+' 行的参数格式有误或重复。');
    flags.set(match[1],Number(match[2]));
 }
 if(flags.size!==names.length||flags.get('FORMAT')!==1)
    throw Error('需要完整的 ShoreUI ST7789 第 1 版配置。');
 function bit(k){
    if(flags.get(k)>1)throw Error(k+' 仅接受 0 或 1。');
    return flags.get(k)===1;
 }
 const v={w:flags.get('W'),h:flags.get('H'),rot:flags.get('ROT'),x:flags.get('X'),
    y:flags.get('Y'),rows:flags.get('ROWS'),round:bit('ROUND'),bgr:bit('BGR'),
    invert:bit('INVERT'),native:bit('TOUCH_NATIVE'),test:bit('TEST')};
 panelGeometry(v);
 return v;
}
function panelInitial(width,height,round){
 const landscape=width>height;
 const w=landscape?height:width,h=landscape?width:height;
 const fits=w>=128&&w<=240&&h>=128&&h<=320&&(!round||w===h);
 return {w:fits?w:240,h:fits?h:320,rot:fits&&!landscape?0:90,round:fits&&round,fits};
}
function initPanel(){
 const dialog=$('panelDialog'),c=$('panelFace'),size=$('panelSize'),turn=$('panelTurn');
 const x=$('panelX'),y=$('panelY'),width=$('panelW'),height=$('panelH'),rows=$('panelRows');
 const round=$('panelRound'),reset=$('panelReset'),apply=$('panelApply'),download=$('panelExport');
 let mod=null,addr=0,frame=null,key='',finger=null,valid=null,lastSource='',ticket=0;
 const values=()=>({w:width.valueAsNumber,h:height.valueAsNumber,rot:Number(turn.value),
    x:x.valueAsNumber,y:y.valueAsNumber,rows:rows.valueAsNumber,round:round.checked,
    bgr:$('panelBgr').value==='1',invert:$('panelInvert').checked,
    native:$('panelNative').checked,test:$('panelTest').checked});
 function loadPanel(v){
    size.value=v.w+'x'+v.h;if(!size.value)size.value='custom';
    $('panelCustom').hidden=size.value!=='custom';
    width.value=v.w;height.value=v.h;
    turn.value=String(v.rot);x.value=v.x;y.value=v.y;rows.value=v.rows;
    round.disabled=v.w!==v.h;round.checked=v.round;
    $('panelBgr').value=v.bgr?'1':'0';
    $('panelInvert').checked=v.invert;
    $('panelNative').checked=v.native;
    $('panelTest').checked=v.test;
 }
 function renderCard(){
    if(!frame||!valid||!mod)return;
    mod.redraw();mod.take_regions();
    image565(frame,new Uint16Array(mod.memory.buffer,addr,c.width*c.height));
    c.getContext('2d').putImageData(frame,0,0);
    const mask=mod.card_get(0);
    const n=[1,2,4,8,16].filter(b=>mask&b).length;
    $('panelHits').textContent=n===5?'5 / 5 已点亮':n+' / 5';
    $('panelHits').classList.toggle('done',n===5);
    $('panelPoint').textContent=mod.card_get(1)<0?'X —   Y —':'X '+mod.card_get(1)+'   Y '+mod.card_get(2);
 }
 function stopFinger(){
    if(finger!==null){finger=null;mod.cancel();renderCard()}
 }
 function update(center=false){
    ticket++;
    $('panelNotice').textContent='';
    stopFinger();
    const v=values();
    const swap=v.rot===90||v.rot===270;
    if(center){
       const dx=240-v.w,dy=320-v.h;
       x.value=Math.max(0,Math.floor((swap?dy:dx)/2));
       y.value=Math.max(0,Math.floor((swap?dx:dy)/2));
       v.x=x.valueAsNumber;v.y=y.valueAsNumber;
    }
    let g;
    try{
       g=panelGeometry(v);
       const spec=[g.width,g.height,g.rot,g.round,g.rows,g.x,g.y].join(',');
       if(key!==spec){
          if(!mod){mod=new WebAssembly.Instance(engine,{}).exports;mod._initialize()}
          const ptr=mod.card_boot(g.width,g.height,g.round,g.rows);
          if(!ptr)throw Error('无法创建预览，请缩小画面后重试。');
          addr=ptr;key=spec;c.width=g.width;c.height=g.height;
          c.style.setProperty('--aspect',g.width/g.height);
          c.classList.toggle('disc',g.round);
          frame=c.getContext('2d').createImageData(g.width,g.height);
       }
    }catch(err){
       valid=null;key='';
       $('panelError').textContent=err.message;
       $('panelData').hidden=true;
       c.hidden=true;reset.disabled=download.disabled=apply.disabled=true;
       $('panelHits').textContent='— / 5';$('panelPoint').textContent='请检查参数';
       return;
    }
    x.max=g.mx;y.max=g.my;
    valid=g;c.hidden=false;$('panelData').hidden=false;
    $('panelError').textContent='';
    reset.disabled=download.disabled=apply.disabled=false;
    $('panelPixels').textContent=g.width+' × '+g.height;
    $('panelMem').textContent=g.bytes.toLocaleString('en-US')+' B';
    $('panelWindow').textContent='X '+g.x+'–'+(g.x+g.width-1)+'   Y '+g.y+'–'+(g.y+g.height-1);
    $('panelOutput').textContent=g.test?'验屏专用固件 · 不启动原界面':'沿用海岸或仪表启动设置';
    renderCard();
 }
 function selectSize(){
    $('panelCustom').hidden=size.value!=='custom';
    if(size.value!=='custom'){
       const [a,b]=size.value.split('x');
       width.value=a;height.value=b;
    }
    if(width.value!==height.value)round.checked=false;
    round.disabled=width.value!==height.value;
    update(true);
 }
 $('panelOpen').onclick=()=>{
    const source=[w,h,shape].join(',');
    const v=panelInitial(w,h,shape===3);
    if(lastSource!==source){
       width.value=v.w;height.value=v.h;turn.value=String(v.rot);
       size.value=v.w+'x'+v.h;if(!size.value)size.value='custom';
       $('panelCustom').hidden=size.value!=='custom';
       round.disabled=v.w!==v.h;round.checked=v.round;
       lastSource=source;
       update(true);
    }else update();
    $('panelIntro').textContent=!v.fits&&valid?
      '主预览为 '+w+' × '+h+'，超出本工具范围。下方为独立的 ST7789 面板配置。':v.fits?
      '主预览为 '+w+' × '+h+'。更改尺寸或方向后会重新估算居中偏移，请依模组资料校正。':
      '当前 '+w+' × '+h+' 超出本工具范围。默认用 320 × 240 演示，可改选尺寸或载入配置。';
    dialog.showModal();
 };
 $('panelClose').onclick=()=>dialog.close();
 dialog.onclose=()=>{ticket++;stopFinger();mod=null;frame=null;key='';valid=null};
 const file=$('panelFile'),notice=$('panelNotice');
 $('panelImport').onclick=()=>{file.value='';file.click()};
 file.onchange=async()=>{
    const f=file.files[0];if(!f)return;
    const current=++ticket;
    try{
       if(f.size>4096)throw Error('配置文件超过 4 KiB。');
       const v=parsePanelHeader(await f.text());
       if(current!==ticket||!dialog.open)return;
       loadPanel(v);
       key='';update();
       notice.classList.remove('failed');
       notice.textContent='已载入配置，原有偏移已保留。';
    }catch(err){
       if(current!==ticket||!dialog.open)return;
       notice.classList.add('failed');
       notice.textContent='无法载入，'+err.message+' 当前设置未变。';
    }
 };
 size.onchange=selectSize;turn.onchange=()=>update(true);
 for(const field of [width,height])field.oninput=selectSize;
 for(const field of [x,y,rows])field.oninput=()=>update();
 for(const name of ['panelBgr','panelRound','panelNative','panelTest','panelInvert'])
    $(name).onchange=()=>update();
 $('panelCenter').onclick=()=>update(true);
 reset.onclick=()=>{stopFinger();mod.card_clear();renderCard()};
 apply.onclick=()=>{
    if(!valid)return;
    const {width:a,height:b,round:r}=valid;
    const group=r?3:a===b?2:a>b?0:1;
    let i=profiles[group].findIndex(([u,v])=>a===u&&b===v);
    if(i<0)i=profiles[group].push([a,b])-1;
    lastSource=[a,b,group].join(',');
    dialog.close();choose(group,i);
 };
 download.onclick=()=>{
    if(!valid)return;
    const blob=new Blob([panelHeader(values())],{type:'text/plain;charset=utf-8'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);link.download='shore_display_local.h';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1400);
 };
 function pointer(ev,down){
    const b=c.getBoundingClientRect();
    const px=Math.floor((ev.clientX-b.left)*c.width/b.width);
    const py=Math.floor((ev.clientY-b.top)*c.height/b.height);
    if(px<0||py<0||px>=c.width||py>=c.height||
       (valid.round&&(2*px-c.width)**2+(2*py-c.height)**2>c.width**2)){stopFinger();return}
    mod.touch(px,py,down);renderCard();
 }
 c.onpointerdown=ev=>{
    if(!valid||finger!==null||ev.button!==0)return;
    ev.preventDefault();finger=ev.pointerId;c.setPointerCapture(finger);pointer(ev,1);
 };
 c.onpointermove=ev=>{if(finger===ev.pointerId)pointer(ev,1)};
 c.onpointerup=ev=>{if(finger===ev.pointerId){pointer(ev,0);finger=null}};
 c.onpointercancel=c.onlostpointercapture=ev=>{if(finger===ev.pointerId)stopFinger()};
 c.oncontextmenu=ev=>ev.preventDefault();
 window.addEventListener('blur',stopFinger);
 return {
   read(){
     if(lastSource!==[w,h,shape].join(','))return null;
     try{const v=values();panelGeometry(v);return v}catch{return null}
   },
   write(v){
     ticket++;
     key='';lastSource=v?[w,h,shape].join(','):'';
     if(v)loadPanel(v);
     else{
       rows.value=rows.defaultValue;
       $('panelBgr').selectedIndex=0;
       for(const id of ['panelInvert','panelNative','panelTest'])$(id).checked=$(id).defaultChecked;
     }
   }
 };
}
