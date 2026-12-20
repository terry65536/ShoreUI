// SPDX-License-Identifier: MIT
const $=id=>document.getElementById(id);
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const text=s=>new TextDecoder().decode(decode(s));
const seed=JSON.parse(text('__ATLAS_SEED__'));
const kinds=['横屏','竖屏','方屏','圆屏'],tags=['wide','tall','square','round'];
const pageSize=36;
const all=[];
let api,scene,chosen=-1,offset=0,items=[],epoch=0,ready=false,packing=false;
let selected=0,zoom=false,raw=null;
const work=document.createElement('canvas');
const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const dimensions=d=>d.w+' × '+d.h;
const fileStem=d=>tags[d.group]+'-'+d.w+'x'+d.h;
const countBytes=n=>n.toLocaleString('en-US')+' B';
function notice(message,bad=false){
    $('problem').hidden=!bad;
    if(bad)$('problem').textContent=message;
    else $('status').textContent=message;
}
function fail(err){
    packing=ready=false;
    controls();
    notice(err.message||'未能完成本次处理，请重新选择屏型。',true);
}
function controls(){
    $('reachOpen').disabled=packing;
    $('sheet').disabled=$('zip').disabled=!ready||packing;
    $('cancel').hidden=!packing;
    $('grid').inert=packing;
    $('progress').classList.toggle('complete',ready&&!packing);
}
function download(name,blob){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),8000);
}
function png(canvas){
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG 编码失败。')),'image/png'));
}
function makeScreens(){
    const seen=new Set();
    for(let index=0;index<Math.max(...seed.sizes.map(g=>g.length));index++){
       seed.sizes.forEach((sizes,group)=>{
          if(index>=sizes.length)return;
          const [w,h]=sizes[index],round=group===3;
          const key=[w,h,+round].join('/');
          if(seen.has(key))return;
          seen.add(key);all.push({w,h,round,index,group,custom:index>=seed.defaults[group]});
       });
    }
    const ref=seed.scenes[0].screen;
    if(ref){
        const i=all.findIndex(d=>d.w===ref.w&&d.h===ref.h&&d.round===ref.round);
        if(i>=0){all[i].reference=true;all.unshift(...all.splice(i,1))}
    }
}
function currentScene(){
    const base=seed.scenes[$('view').selectedIndex];
    const value=$('theme').value;
    const copy={...base,state:{...base.state}};
    if(value!=='original'){
       delete copy.palette;
       copy.state.theme=Number(value);
    }
    return copy;
}
function renderFrame(d,canvas,copyRaw=false){
    const device=mountDevice(api,{...scene,screen:d});
    if(scene.editTime&&scene.field){
        api.wheel_key(1);api.redraw();api.take_regions();
    }
    const {w,h}=d;
    canvas.width=w;canvas.height=h;
    const c=canvas.getContext('2d'),image=c.createImageData(w,h);
    const pixels=new Uint16Array(api.memory.buffer,device.address,w*h);
    rgb565Pixels(image,pixels);
    // Use pixel centres for the physical aperture. Do not alter the
    // rectangular transport buffer when making a transparent circular PNG.
    if(d.round){
        const data=image.data;
        for(let y=0;y<h;y++){
            const dy=2*y+1-h;
            for(let x=0;x<w;x++){
                const dx=2*x+1-w;
                if(dx*dx+dy*dy>w*w)data.fill(0,(y*w+x)*4,(y*w+x+1)*4);
            }
        }
    }
    c.putImageData(image,0,0);
    if(copyRaw)raw=pixels.slice();
}
function makeTile(d,i){
    const tile=document.createElement('button');
    tile.className='tile';tile.disabled=true;
    tile.setAttribute('aria-label',screenCaption(d)+'，查看原图和触摸热区');
    tile.innerHTML='<span class="pad"></span><span class="meta"><i></i><b></b><small></small></span>';
    tile.querySelector('b').textContent=dimensions(d);
    tile.querySelector('i').className='s'+d.group;
    tile.querySelector('small').textContent=kinds[d.group];
    if(d.reference||d.custom){
        const label=document.createElement('span');
        label.className='ref';label.textContent=d.reference?'当前':'自定义';
        tile.querySelector('small').before(label);
    }
    tile.onclick=()=>inspect(i);
    return tile;
}
function thumbnail(d,tile){
    renderFrame(d,work);
    const preview=document.createElement('canvas');
    const scale=Math.min(660/d.w,440/d.h);
    preview.width=Math.round(d.w*scale);preview.height=Math.round(d.h*scale);
    preview.style.setProperty('--ratio',d.w/d.h);
    preview.classList.toggle('round',d.round);
    const c=preview.getContext('2d');
    c.imageSmoothingEnabled=scale<1;
    c.imageSmoothingQuality='high';
    c.drawImage(work,0,0,preview.width,preview.height);
    tile.querySelector('.pad').append(preview);
    tile.disabled=false;
    if($('detail').open&&$('grid').children[selected+1]===tile)$('nextTile').disabled=false;
}
function matches(d,id){
    return id===-1||d.group===id||id===4&&d.custom;
}
function filters(){
    for(const [i,title] of ['全部',...kinds,'自定义'].entries()){
        const id=i-1,n=all.filter(d=>matches(d,id)).length;
        if(!n)continue;
        const button=document.createElement('button');
        button.dataset.id=id;
        button.innerHTML=title+'<span>'+n+'</span>';
        button.onclick=()=>{chosen=id;offset=0;start()};
        $('filters').append(button);
    }
}
function start(){
    if($('detail').open)$('detail').close();
    const ticket=++epoch;
    ready=packing=false;controls();
    const list=all.filter(d=>matches(d,chosen));
    items=list.slice(offset,offset+pageSize);
    scene=currentScene();
    $('title').textContent=scene.title+(!scene.editTime&&scene.state.largeTouch?' · 大触区':'');
    $('context').textContent='';
    $('pages').hidden=list.length<=pageSize;
    $('page').textContent=(offset+1)+' – '+(offset+items.length)+' / '+list.length;
    $('previous').disabled=offset===0;
    $('next').disabled=offset+items.length===list.length;
    for(const b of $('filters').children)b.setAttribute('aria-pressed',Number(b.dataset.id)===chosen);
    const cards=items.map(makeTile);
    $('grid').replaceChildren(...cards);
    $('progress').style.width='0%';
    notice('正在绘制 '+items.length+' 屏');
    window.scrollTo(0,0);
    async function render(){
        for(let i=0;i<items.length;i++){
           if(i%2===0)await nextPaint();
           if(ticket!==epoch)return;
           thumbnail(items[i],cards[i]);
           if(i===0)$('context').textContent=scene.editTime?wheelTime(scene.state.minute):sceneValue(scene,api);
           $('progress').style.width=(100*(i+1)/items.length)+'%';
           notice('已绘制 '+(i+1)+' / '+items.length+' 屏');
        }
        ready=true;controls();
        notice('本页 '+items.length+' 屏 · 点开查看原图和触摸热区');
    }
    render().catch(err=>{if(ticket===epoch)fail(err)});
}
function changeView(){
    const sc=seed.scenes[$('view').selectedIndex];
    $('reachOpen').hidden=!['coast','light'].includes(sc.view)||!!sc.editTime;
    const preset=['深海','浅沙','纯黑'];
    $('theme').replaceChildren(new Option(sc.palette?'方案配色':'原配色 · '+preset[sc.state.theme],'original'));
    preset.forEach((label,i)=>{
        if(sc.palette||i!==sc.state.theme)$('theme').add(new Option(label,String(i)));
    });
    $('theme').hidden=sc.view==='coast'&&sc.state.panorama&&!sc.editTime;
    start();
}
function resize(){
    if(!$('detail').open)return;
    const c=$('native'),stage=$('stage');
    const factor=zoom?1:Math.min((stage.clientWidth-38)/c.width,(stage.clientHeight-38)/c.height);
    c.style.width=Math.max(1,Math.floor(c.width*factor))+'px';
    c.style.height=Math.max(1,Math.floor(c.height*factor))+'px';
    c.style.imageRendering=factor<1?'auto':'pixelated';
    stage.scrollTop=stage.scrollLeft=0;
    $('zoom').setAttribute('aria-pressed',zoom);
    $('zoom').textContent=zoom?'适应窗口':'原大 1:1';
}
function inspect(i){
    if(packing||!items[i]||$('grid').children[i].disabled)return;
    releaseTargets();
    selected=i;
    const d=items[i];
    renderFrame(d,$('native'),true);
    $('sizeTitle').textContent=screenCaption(d);
    $('bytes').textContent=countBytes(2*d.w*d.h);
    $('rows').textContent=countBytes(2*d.w*24);
    $('native').setAttribute('aria-label',screenCaption(d)+' '+scene.title);
    $('prevTile').disabled=i===0;
    $('nextTile').disabled=i===items.length-1||$('grid').children[i+1].disabled;
    $('detailNote').textContent='BIN 按行从左上角开始，无文件头。'+(d.round?'PNG 圆外透明，BIN 保留完整方形帧。':'')+
       (seed.source?'切换只应用尺寸。':'')+(seed.calibrated&&!d.reference?'换屏会重置模拟触摸校准。':'');
    if(!$('detail').open){zoom=false;$('detail').showModal()}
    if(!$('zones').hidden)showMap(d);
    resize();
}
function binary(){
    const little=$('endian').value==='le',bytes=new Uint8Array(raw.length*2);
    const view=new DataView(bytes.buffer);
    raw.forEach((v,i)=>view.setUint16(i*2,v,little));
    download(fileStem(items[selected])+'-rgb565-'+(little?'le':'be')+'.bin',new Blob([bytes],{type:'application/octet-stream'}));
}

// Stored ZIP entries: PNGs are already compressed. Names are generated
// from numeric dimensions and a fixed ASCII shape name, never user input.
const table=Uint32Array.from({length:256},(_,i)=>{
    let c=i;
    for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xedb88320:c>>>1;
    return c>>>0;
});
function zipStore(){
    let offset=0,central=0;
    const bodies=[],directory=[],encoder=new TextEncoder();
    function add(path,data){
        const name=encoder.encode(path);
        let crc=0xffffffff;
        for(let i=0;i<data.length;i++)crc=(crc>>>8)^table[(crc^data[i])&255];
        crc=(crc^0xffffffff)>>>0;
        const head=new Uint8Array(30+name.length),a=new DataView(head.buffer);
        a.setUint32(0,0x04034b50,true);
        a.setUint16(4,20,true);
        a.setUint16(12,33,true); // 1980-01-01, deterministic DOS date
        a.setUint32(14,crc,true);
        a.setUint32(18,data.length,true);a.setUint32(22,data.length,true);
        a.setUint16(26,name.length,true);head.set(name,30);
        const entry=new Uint8Array(46+name.length),b=new DataView(entry.buffer);
        b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);
        entry.set(head.subarray(4,30),6);
        b.setUint32(42,offset,true);entry.set(name,46);
        bodies.push(head,data);directory.push(entry);
        offset+=head.length+data.length;central+=entry.length;
    }
    function finish(){
        const tail=new Uint8Array(22),v=new DataView(tail.buffer);
        v.setUint32(0,0x06054b50,true);
        v.setUint16(8,directory.length,true);v.setUint16(10,directory.length,true);
        v.setUint32(12,central,true);v.setUint32(16,offset,true);
        return new Blob([...bodies,...directory,tail],{type:'application/zip'});
    }
    return {add,finish};
}
async function bundle(ticket){
    const zip=zipStore();
    const rows=['file,shape,width_px,height_px,rgb565_frame_bytes,rgb565_24_rows_bytes'];
    for(const [i,d] of items.entries()){
        await nextPaint();
        if(ticket!==epoch)return;
        renderFrame(d,work);
        const name=fileStem(d)+'.png';
        const blob=await png(work);
        if(ticket!==epoch)return;
        zip.add(name,new Uint8Array(await blob.arrayBuffer()));
        if(ticket!==epoch)return;
        rows.push([name,tags[d.group],d.w,d.h,d.w*d.h*2,d.w*48].join(','));
        notice('打包中 '+(i+1)+' / '+items.length);
        $('progress').style.width=(100*(i+1)/items.length)+'%';
    }
    zip.add('screens.csv',new TextEncoder().encode(rows.join('\r\n')+'\r\n'));
    download('ShoreUI-'+items.length+'-screens.zip',zip.finish());
}
async function sheet(ticket){
    const cols=Math.min(5,Math.ceil(Math.sqrt(items.length*0.68)));
    const rows=Math.ceil(items.length/cols),sw=360,sh=314,gap=18,margin=36;
    const c=document.createElement('canvas');
    c.width=Math.max(780,cols*sw+(cols-1)*gap+2*margin);
    c.height=132+rows*(sh+gap)+38;
    const g=c.getContext('2d');
    const label=(str,x,y,px,color,weight=500,right=false)=>{
        g.font=weight+' '+px+'px "Segoe UI","Microsoft YaHei UI",sans-serif';
        g.textAlign=right?'right':'left';g.fillStyle=color;g.fillText(str,x,y);
    };
    const box=(x,y,w,h,r,color)=>{
        g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=color;g.fill();
    };
    box(0,0,c.width,c.height,0,'#0d2130');
    label('ShoreUI',margin,57,32,'#6de6ce',720);
    label('屏型总览',margin+154,56,23,'#f2f8fb',600);
    label(scene.title+'   /   '+$('context').textContent,margin,98,20,'#adcad8');
    label(items.length+' 屏   ·   RGB565',c.width-margin,57,22,'#f2f8fb',600,true);
    label($('theme').hidden?'全景时钟':$('theme').selectedOptions[0].text,c.width-margin,98,18,'#adcad8',500,true);
    const left=(c.width-cols*sw-(cols-1)*gap)/2;
    for(const [i,d] of items.entries()){
        if(i%3===0)await nextPaint();
        if(ticket!==epoch)return;
        const x=left+(i%cols)*(sw+gap),y=132+Math.floor(i/cols)*(sh+gap);
        box(x,y,sw,sh,18,'#193548');
        const k=Math.min(314/d.w,222/d.h),w=Math.round(d.w*k),h=Math.round(d.h*k);
        const px=Math.round(x+(sw-w)/2),py=Math.round(y+(sh-h-45)/2);
        renderFrame(d,work);
        box(px-6,py-6,w+12,h+12,d.round?w:11,'#071723');
        g.imageSmoothingEnabled=k<1;g.imageSmoothingQuality='high';
        g.drawImage(work,px,py,w,h);
        label(dimensions(d),x+20,y+sh-19,19,'#eef6fb',600);
        label(kinds[d.group],x+sw-20,y+sh-19,17,'#b8d6df',500,true);
        $('progress').style.width=(100*(i+1)/items.length)+'%';
    }
    label('ShoreUI    /    LVGL 9.6',margin,c.height-20,15,'#9ab8c4');
    const data=await png(c);
    c.width=c.height=0;
    if(ticket===epoch)download('ShoreUI-atlas-'+items.length+'.png',data);
}
async function exportPage(make){
    if(!ready||packing)return;
    const ticket=++epoch;
    packing=true;controls();
    $('cancel').textContent=make===bundle?'停止打包':'停止导出';
    notice(make===bundle?'准备打包…':'生成总图…');
    $('progress').style.width='0%';
    try{
        await make(ticket);
        if(ticket===epoch)notice('已生成 '+items.length+' 屏'+(make===bundle?'压缩包':'总图'));
    }catch(err){
        if(ticket===epoch)notice('导出失败，'+err.message,true);
    }finally{
        if(ticket===epoch){packing=false;controls()}
    }
}
function init(){
    initScale();
    initTargets();
    $('close').hidden=$('use').hidden=!seed.source;
    $('close').onclick=()=>parent.postMessage({type:'atlas-close'},'*');
    $('use').textContent=seed.source==='lab'?'用于第 1 屏':'用于主屏';
    $('use').onclick=()=>{
        const {group,index}=items[selected];
        if(seed.source)parent.postMessage({type:'atlas-select',group,index},'*');
    };
    $('legal').onclick=()=>{
        $('license').querySelector('pre').textContent=text('__ATLAS_LEGAL__');
        $('license').showModal();
    };
    $('done').onclick=()=>$('license').close();
    $('previous').onclick=()=>{offset-=pageSize;start()};
    $('next').onclick=()=>{offset+=pageSize;start()};
    $('prevTile').onclick=()=>inspect(selected-1);
    $('nextTile').onclick=()=>inspect(selected+1);
    $('return').onclick=()=>$('detail').close();
    $('detail').onclose=()=>{
        if(!$('detail').open){releaseTargets();setTargets(false);raw=null;$('native').width=0}
    };
    document.addEventListener('keydown',ev=>{
        if($('scale').open)return;
        if($('detail').open){
           if(ev.target.tagName!=='SELECT'&&['ArrowLeft','ArrowRight'].includes(ev.key)){
              ev.preventDefault();$(ev.key==='ArrowLeft'?'prevTile':'nextTile').click();
           }
        }else if(ev.key==='Escape'&&!$('license').open&&seed.source){
           ev.preventDefault();$('close').click();
        }
    });
    $('zoom').onclick=()=>{zoom=!zoom;resize()};
    window.addEventListener('resize',resize);
    $('binary').onclick=binary;
    $('png').onclick=async()=>{
        const name=fileStem(items[selected])+'.png';
        try{download(name,await png($('native')))}
        catch(err){$('detailNote').textContent=err.message}
    };
    $('zip').onclick=()=>exportPage(bundle);
    $('sheet').onclick=()=>exportPage(sheet);
    $('cancel').onclick=()=>{
        epoch++;packing=false;controls();notice('导出已停止');
    };
    makeScreens();filters();
    seed.scenes.forEach((s,i)=>$('view').add(new Option(s.title,String(i))));
    if(seed.lamp)$('view').selectedIndex=seed.scenes.findIndex(s=>s.view==='light');
    $('view').hidden=seed.scenes.length===1;
    $('view').onchange=changeView;$('theme').onchange=start;
    const engine=new WebAssembly.Module(decode('__ATLAS_WASM__'));
    api=new WebAssembly.Instance(engine,{}).exports;
    api._initialize();
    changeView();
    initReach(engine);
}
try{init()}catch(err){fail(err)}
