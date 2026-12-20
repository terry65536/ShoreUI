// SPDX-License-Identifier: MIT
// IDs are the byte values in shore_targets.h. Never infer targets from pixels.
const zoneKinds=[
 ['none','空白区域',0],
 ['bay','切换海湾',0x4ed9d0],['play','播放暂停',0xffba58],['speed','倍速与调时',0xee8eae],
 ['scene','海岸画面',0x659bff],['stats','下次极值',0xd1a2ff],['wake','唤醒界面',0x5cdec6],
 ['tide','潮汐曲线',0x52ddaf],['power','灯光开关',0xffba58],['brightness','亮度环',0x4ed9d0],
 ['kelvin','调节色温',0x78a4ff],['night','夜间',0xd1a2ff],['read','阅读',0xee8eae],
 ['day','日间',0xbde572],['previous','上一条',0xffba58],['overview','返回总览',0xd1a2ff],
 ['next','下一条',0xee8eae],['graph','读数曲线',0x4ed9d0],['latest','最新读数',0x78a4ff],
 ['hour','小时列',0x4ed9d0],['minute','分钟列',0x78a4ff],['cancel','取消',0xee8eae],
 ['accept','确认',0xffba58]
];
function readTargets(engine,d){
    const {w,h,round}=d,map=new Uint8Array(w*h);
    for(let y=0;y<h;y++){
        const p=engine.target_row(y);
        if(!p)throw Error('当前画面没有可读的热区。');
        map.set(new Uint8Array(engine.memory.buffer,p,w),y*w);
        if(round){
            const dy=2*y+1-h;
            for(let x=0;x<w;x++){
                const dx=2*x+1-w;
                if(dx*dx+dy*dy>w*w)map[y*w+x]=0;
            }
        }
    }
    return {map,w,h,round,zones:measureTargets(map,w,h)};
}
// Largest axis-aligned solid square by ID. One DP row, including a
// separate upper-left value so adjacent actions never share a square.
function measureTargets(map,w,h){
    const edge=new Uint16Array(w),found=[];
    // Break equal-size ties by distance from the area's centroid.
    // Long sliders should suggest a point near the middle of their travel.
    for(let i=0;i<map.length;i++){
        const id=map[i];
        if(!id)continue;
        const z=found[id]??={id,area:0,size:0,cx:0,cy:0};
        z.area++;z.cx+=i%w;z.cy+=Math.floor(i/w);
    }
    for(const z of found)if(z){z.cx/=z.area;z.cy/=z.area}
    for(let y=0;y<h;y++){
        let diagonal=0;
        for(let x=0;x<w;x++){
            const i=y*w+x,id=map[i],up=edge[x];
            let size=0;
            if(id){
                const z=found[id];
                size=1;
                if(x&&y&&map[i-1]===id&&map[i-w]===id&&map[i-w-1]===id)
                    size+=Math.min(diagonal,edge[x-1],up);
                if(size>=z.size){
                    const half=(size-1)/2,dist=(x-half-z.cx)**2+(y-half-z.cy)**2;
                    if(size>z.size||dist<z.dist){
                        z.size=size;z.x=x-size+1;z.y=y-size+1;z.dist=dist;
                    }
                }
            }
            edge[x]=size;diagonal=up;
        }
    }
    return found.filter(Boolean);
}
let targetData=null,highlight=0,probe=null,exportId=0,writing=false;
function paintTargets(){
    const {w,h,map,zones}=targetData,overlay=$('overlay');
    const c=overlay.getContext('2d'),im=c.createImageData(w,h),buf=im.data;
    for(let i=0;i<map.length;i++){
        const id=map[i],x=i%w,y=Math.floor(i/w),j=i*4;
        if(!id)continue;
        const rgb=zoneKinds[id][2];
        const edge=!x||!y||x===w-1||y===h-1||id!==map[i-1]||id!==map[i+1]||
            id!==map[i-w]||id!==map[i+w];
        buf[j]=rgb>>16;buf[j+1]=rgb>>8&255;buf[j+2]=rgb&255;
        buf[j+3]=highlight&&highlight!==id?20:edge?248:highlight?113:76;
    }
    c.putImageData(im,0,0);
    const z=zones.find(z=>z.id===highlight);
    const line=Math.max(1,w/320);
    if(z){
        c.save();c.lineWidth=line;
        c.strokeStyle='#0d2130';
        const box=()=>c.strokeRect(z.x+line/2,z.y+line/2,z.size-line,z.size-line);
        box();c.setLineDash([4*line,3*line]);c.strokeStyle='#fff';box();c.restore();
    }
    if(probe){
        const {x,y}=probe;
        c.save();c.lineWidth=line*2.6;c.strokeStyle='#092030';
        c.beginPath();c.arc(x+.5,y+.5,line*4.2,0,Math.PI*2);c.stroke();
        c.lineWidth=line*1.4;c.strokeStyle='#fff';c.stroke();c.restore();
    }
    const limit=Number($('threshold').value);
    let small=0;
    for(const [k,b] of Array.from($('zoneList').children).entries()){
        const part=zones[k],warn=part.size<limit;
        if(warn)small++;
        b.setAttribute('aria-pressed',part.id===highlight);
        b.classList.toggle('warn',warn);
        b.lastChild.textContent=(warn?'偏小 · ':'')+part.size+' px';
        b.lastChild.dataset.short=part.size+' px';
    }
    $('zoneRead').textContent=probe?
        zoneKinds[highlight][1]+' · ('+probe.x+', '+probe.y+')'+(z?' · '+z.area.toLocaleString('en-US')+' px²':''):
        zones.length+' 个热区 · '+small+' 个偏小。点图查看坐标。';
}
function showMap(d){
    const overlay=$('overlay'),list=$('zoneList');
    targetData=readTargets(api,d);
    overlay.width=d.w;overlay.height=d.h;
    list.replaceChildren();
    for(const z of targetData.zones){
        const b=document.createElement('button'),t=document.createElement('span');
        const [,name,rgb]=zoneKinds[z.id];
        b.dataset.zone=z.id;
        b.style.setProperty('--swatch','#'+rgb.toString(16).padStart(6,'0'));
        b.textContent=name;b.append(t);
        b.onclick=()=>{
            highlight=z.id;
            const k=Math.floor((z.size-1)/2);
            probe={x:z.x+k,y:z.y+k};paintTargets();
        };
        list.append(b);
    }
    paintTargets();
}
function setTargets(on){
    $('zones').hidden=$('overlay').hidden=!on;
    $('showTargets').setAttribute('aria-pressed',on);
    $('detail').classList.toggle('mapping',on);
}
function stopCsv(){
    exportId++;writing=false;
    $('zoneCsv').querySelector('span').textContent='导出本页热区 CSV';
    $('threshold').disabled=false;
}
function releaseTargets(){
    stopCsv();highlight=0;probe=targetData=null;
    $('overlay').width=0;
}
async function targetsCsv(){
    if(writing){stopCsv();return}
    const id=++exportId,limit=Number($('threshold').value);
    const rows=['shape,width_px,height_px,target_id,target,area_px2,square_x,square_y,side_px,threshold_px,below_threshold'];
    const scratch=document.createElement('canvas');
    writing=true;$('threshold').disabled=true;
    try{
        for(const [i,d] of items.entries()){
            $('zoneCsv').querySelector('span').textContent='停止导出 · '+(i+1)+' / '+items.length;
            await nextPaint();
            if(id!==exportId||!$('detail').open)return;
            renderFrame(d,scratch);
            for(const z of readTargets(api,d).zones){
                rows.push([tags[d.group],d.w,d.h,z.id,zoneKinds[z.id][0],z.area,z.x,z.y,z.size,limit,+(z.size<limit)].join(','));
            }
        }
        download('ShoreUI-targets-'+items.length+'.csv',new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
    }catch(err){
        if(id===exportId)$('zoneRead').textContent=err.message;
    }finally{
        scratch.width=0;
        if(id===exportId)stopCsv();
    }
}
function initTargets(){
    $('zoneScale').onclick=()=>{
        if(!targetData)return;
        showScale(items[selected],[{label:scene.title,data:targetData,canvas:$('native')}],highlight);
    };
    $('showTargets').onclick=()=>{
        const on=$('zones').hidden;
        setTargets(on);
        if(on)inspect(selected);
        else {releaseTargets();resize()}
    };
    $('zoneCsv').onclick=targetsCsv;
    $('threshold').onchange=paintTargets;
    $('allZones').onclick=()=>{highlight=0;probe=null;paintTargets()};
    $('overlay').onclick=e=>{
        if(!targetData)return;
        const {map,w,h,round}=targetData,r=e.currentTarget.getBoundingClientRect();
        const x=Math.floor((e.clientX-r.left)*w/r.width),y=Math.floor((e.clientY-r.top)*h/r.height);
        if(x<0||x>=w||y<0||y>=h)return;
        if(round&&(2*x+1-w)**2+(2*y+1-h)**2>w*w){
            highlight=0;probe=null;paintTargets();$('zoneRead').textContent='圆屏显示范围以外';return;
        }
        highlight=map[y*w+x];probe={x,y};paintTargets();
    };
}
