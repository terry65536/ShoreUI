// SPDX-License-Identifier: MIT
// Physical estimates use the active display area and square pixels. The
// per-size inputs live in this window only. No CSS pixel-to-mm assumption.
const scaleSettings=new Map();
let scaleView=null,scaleReference=6;
function panelNumber(value){
    const raw=value.trim().replace(',','.');
    return /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(raw)?Number(raw):NaN;
}
function scaleFactor(screen,unit){
    if(unit==='mm')return 1;
    return 25.4*(screen.round?1:screen.w/Math.hypot(screen.w,screen.h));
}
function panelScale(d,width,goal){
    const pitch=width/d.w,diagonal=Math.hypot(d.w,d.h)*pitch;
    // Only allow for floating-point error at exact pixel boundaries.
    const required=Math.ceil(goal/pitch-1e-10);
    return {width,height:pitch*d.h,pitch,goal,required,ppi:25.4/pitch,
        inches:(d.round?width:diagonal)/25.4};
}
function scaleStats(data,s){
    const smallest=Math.min(...data.zones.map(z=>z.size));
    return {smallest,matched:data.zones.filter(z=>z.size>=s.required).length,
        minimum:s.goal*data.w/smallest};
}
function minimumText(data,s){
    // A lower bound should never be rounded down to a smaller panel.
    return (Math.ceil(scaleStats(data,s).minimum*100-1e-8)/100).toFixed(2)+' mm';
}
function measureCsv(d,parts,s,example){
    const rows=['shape,width_px,height_px,example,width_mm,height_mm,ppi,view,target_id,target,square_x,square_y,side_px,side_mm,threshold_mm,required_px,below_threshold'];
    for(const [i,part] of parts.entries()){
        for(const z of part.data.zones){
            rows.push([tags[d.group],d.w,d.h,+example,s.width.toFixed(6),s.height.toFixed(6),s.ppi.toFixed(6),
                parts.length===1?'current':i?'large':'standard',z.id,zoneKinds[z.id][0],z.x,z.y,z.size,
                (z.size*s.pitch).toFixed(6),s.goal,s.required,+(z.size<s.required)].join(','));
        }
    }
    return rows.join('\r\n')+'\r\n';
}
// Keep physical units in the root viewBox. The graphic contains only
// trusted labels, numeric geometry and local PNGs, never saved project text.
function measureSvg(d,parts,s,id,example){
    const W=s.width,H=s.height,n=parts.length;
    const stacked=n===2&&W>72;
    const width=Math.max(180,W+24),step=H+27;
    const rows=parts[0].data.zones;
    const tableY=47+step*(stacked?2:1),height=tableY+8*rows.length+43;
    const round=x=>Number(x.toFixed(6));
    const safe=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const navy='#112e40',teal='#006e60',muted='#466274';
    const text=(x,y,t,size=3.7,color=navy,weight=500,anchor='start')=>
        '<text x="'+round(x)+'" y="'+round(y)+'" font-size="'+size+'" text-anchor="'+anchor+'" font-weight="'+weight+'" fill="'+color+'">'+safe(t)+'</text>';
    const rule=y=>'<path d="M10 '+round(y)+' H'+round(width-10)+'" stroke="#d4e3e7" stroke-width=".3"/>';
    const out=['<svg xmlns="http://www.w3.org/2000/svg" width="'+round(width)+'mm" height="'+round(height)+'mm" viewBox="0 0 '+round(width)+' '+round(height)+'" font-family="Segoe UI,Microsoft YaHei,sans-serif">',
        '<title>ShoreUI · 触区实物尺寸</title><rect width="100%" height="100%" fill="#fff"/>',
        text(10,14,'ShoreUI',6,teal,750),text(39,14,'触区实物尺寸',5,navy,650),
        text(width-10,14,screenCaption(d)+' px',4,navy,600,'end'),
        text(10,23,(example?'示例尺寸  ·  ':'')+W.toFixed(2)+' × '+H.toFixed(2)+' mm   /   '+s.ppi.toFixed(1)+' PPI   /   参考边长 '+s.goal+' mm',3.6,muted),
        rule(28)];
    for(const [i,p] of parts.entries()){
        const cx=stacked?width/2:(i+.5)*width/n;
        const x=cx-W/2,y=42+(stacked?i*step:0);
        const z=p.data.zones.find(z=>z.id===id),clip='active'+i;
        const mask=d.round?'<circle cx="'+round(cx)+'" cy="'+round(y+H/2)+'" r="'+round(W/2)+'"/>':
            '<rect x="'+round(x)+'" y="'+round(y)+'" width="'+round(W)+'" height="'+round(H)+'"/>';
        out.push(text(cx,y-5,p.label,4.2,navy,650,'middle'),
            '<defs><clipPath id="'+clip+'">'+mask+'</clipPath></defs>',
            '<image x="'+round(x)+'" y="'+round(y)+'" width="'+round(W)+'" height="'+round(H)+'" preserveAspectRatio="none" clip-path="url(#'+clip+')" href="'+p.canvas.toDataURL('image/png')+'"/>');
        if(z){
            const side=round(z.size*s.pitch);
            const rect='<rect class="hit" x="'+round(x+z.x*s.pitch)+'" y="'+round(y+z.y*s.pitch)+'" width="'+side+'" height="'+side+'" fill="none"';
            out.push(rect+' stroke="#071c29" stroke-width=".45"/>',rect+' stroke="white" stroke-width=".28" stroke-dasharray=".95 .54"/>',
                text(cx,y+H+6,zoneKinds[id][1]+'   '+(z.size*s.pitch).toFixed(2)+' mm',3.5,teal,600,'middle'));
        }
        out.push(text(cx,y+H+13,scaleStats(p.data,s).matched+' / '+p.data.zones.length+' 达到参考值   ·   最小'+(d.round?'直径':'宽度')+' '+minimumText(p.data,s),3.25,muted,500,'middle'));
    }
    const col=i=>width-10-43*(n-1-i);
    out.push(rule(tableY-6),text(10,tableY,'最大内接正方形',3.6,muted,600));
    parts.forEach((p,i)=>out.push(text(col(i),tableY,p.label,3.6,muted,600,'end')));
    for(const [i,row] of rows.entries()){
        const y=tableY+8*(i+1);
        if(row.id===id)out.push('<rect x="8" y="'+round(y-5.4)+'" width="'+round(width-16)+'" height="7.5" rx="1" fill="#e6f6f1"/>');
        out.push(text(10,y,zoneKinds[row.id][1]));
        parts.forEach((p,j)=>{
            const z=p.data.zones.find(z=>z.id===row.id);
            if(z)out.push(text(col(j),y,z.size+' px  /  '+(z.size*s.pitch).toFixed(2)+' mm',3.6,z.size<s.required?'#ae4706':teal,600,'end'));
        });
    }
    const y=round(height-24);
    out.push(rule(height-35),'<path id="ruler50" d="M10 '+y+' h50" stroke="'+navy+'" stroke-width=".32"/>');
    for(let i=0;i<=50;i++)out.push('<path d="M'+(10+i)+' '+y+' v-'+(i%10===0?4:i%5===0?3:1.6)+'" stroke="'+navy+'" stroke-width=".22"/>');
    out.push(text(10,y+5,'0',3.1),text(60,y+5,'50 mm',3.1,navy,600,'end'),
        text(72,y,'打印比例 100%  ·  用直尺核对左侧标尺',3.9,teal,600),
        text(10,height-9,'按有效显示区与方形像素估算。橙色数字低于参考值。请在实际面板上复核。',3.5,muted),'</svg>');
    return out.join('\n');
}

function chooseScale(id){
    const v=scaleView;
    if(!v||!v.metrics)return;
    v.id=id;
    for(const button of $('scaleRows').children)button.setAttribute('aria-pressed',+button.dataset.id===id);
    for(const p of v.parts){
        const {w,h,zones}=p.data,z=zones.find(z=>z.id===id);
        const c=p.preview.getContext('2d');
        c.clearRect(0,0,w,h);c.drawImage(p.canvas,0,0);
        if(!z)continue;
        const line=Math.max(1,Math.min(w,h)/165);
        c.save();
        c.fillStyle='#00182675';
        c.beginPath();c.rect(0,0,w,h);c.rect(z.x,z.y,z.size,z.size);c.fill('evenodd');
        const box=()=>c.strokeRect(z.x,z.y,z.size,z.size);
        c.lineWidth=1.8*line;c.strokeStyle='#091927';box();
        c.lineWidth=line;c.strokeStyle='white';c.setLineDash([3*line,2*line]);box();
        c.restore();
        const mm=z.size*v.metrics.pitch;
        p.output.textContent=zoneKinds[id][1]+' · '+z.size+' px';
        p.value.textContent=mm.toFixed(2)+' mm';
        p.value.classList.toggle('low',z.size<v.metrics.required);
        p.preview.setAttribute('aria-label',p.label+'，'+p.output.textContent+'，'+p.value.textContent);
    }
}
function makeScaleCard(p){
    const {w,h,round,map}=p.data;
    const card=document.createElement('section'),top=document.createElement('div'),pad=document.createElement('div');
    const foot=document.createElement('div'),name=document.createElement('strong');
    card.className='physicalCard';top.className=foot.className='row';pad.className='physicalPad';
    p.preview=document.createElement('canvas');
    p.preview.width=w;p.preview.height=h;
    p.preview.style.aspectRatio=w+'/'+h;
    p.preview.style.setProperty('--image-width',Math.round(1000*w/h)/10+'cqh');
    if(round)p.preview.style.borderRadius='50%';
    p.preview.onclick=ev=>{
        const r=p.preview.getBoundingClientRect();
        const x=Math.floor((ev.clientX-r.left)*w/r.width),y=Math.floor((ev.clientY-r.top)*h/r.height);
        if(x>=0&&y>=0&&x<w&&y<h&&map[y*w+x])chooseScale(map[y*w+x]);
    };
    name.textContent=p.label;
    p.count=document.createElement('span');
    p.value=document.createElement('b');p.output=document.createElement('span');
    top.append(name,p.count);pad.append(p.preview);foot.append(p.output,p.value);
    card.append(top,pad,foot);return card;
}
function scaleLine(parent,values,tag='div'){
    const row=document.createElement(tag);
    row.className='measureLine';
    for(const value of values){
        const cell=document.createElement('span');cell.textContent=value;row.append(cell);
    }
    parent.append(row);return row;
}
function updateScale(){
    const v=scaleView;
    if(!v)return;
    const {d,parts,width,example}=v,goal=panelNumber($('scaleGoal').value);
    const validWidth=width>=5&&width<=400,validGoal=goal>=1&&goal<=30;
    const ok=validWidth&&validGoal;
    $('scaleSpan').setAttribute('aria-invalid',!validWidth);
    $('scaleGoal').setAttribute('aria-invalid',!validGoal);
    $('scaleCsv').disabled=$('scaleSvg').disabled=$('scaleResults').hidden=!ok;
    $('scaleFacts').classList.toggle('invalid',!ok);
    if(!ok){
        v.metrics=null;
        $('scaleDensity').textContent='请检查输入';
        $('scaleTip').textContent=!validWidth?'换算后的有效'+(d.round?'直径':'宽度')+'须在 5 至 400 mm 之间。':'参考边长须在 1 至 30 mm 之间。';
        return;
    }
    const s=v.metrics=panelScale(d,width,goal);
    scaleSettings.set(fileStem(d),{width,example,unit:$('scaleUnit').value});
    scaleReference=goal;
    $('scaleDensity').textContent=s.width.toFixed(2)+' × '+s.height.toFixed(2)+' mm   ·   '+s.ppi.toFixed(1)+' PPI';
    $('scaleTip').textContent=(example?'示例尺寸，请按面板修改。':'按方形像素估算。')+'每边至少 '+s.required+' px';
    const rows=$('scaleRows');
    rows.replaceChildren();
    for(const z of parts[0].data.zones){
        const matches=parts.map(p=>p.data.zones.find(q=>q.id===z.id));
        const b=scaleLine(rows,[zoneKinds[z.id][1],...matches.map(q=>q?(q.size*s.pitch).toFixed(2):'—')],'button');
        b.dataset.id=z.id;b.onclick=()=>chooseScale(z.id);
        matches.forEach((q,j)=>{
            if(!q)return;
            const cell=b.children[j+1],small=q.size<s.required;
            cell.classList.toggle('low',small);
            cell.setAttribute('aria-label',parts[j].label+' '+cell.textContent+' 毫米'+(small?'，低于参考值':'，达到参考值'));
        });
    }
    const limits=[];
    for(const p of parts){
        const {matched}=scaleStats(p.data,s);
        p.count.textContent=matched+' / '+p.data.zones.length+' 达到参考值';
        limits.push(p.label+'至少需要 '+minimumText(p.data,s));
    }
    $('scaleConclusion').textContent='要让所有触区边长达到 '+goal+' mm，'+limits.join('，')+'（有效显示'+(d.round?'直径':'宽度')+'）。';
    chooseScale(v.id);
}
function spanText(width,d,unit){
    return String(+((width/scaleFactor(d,unit)).toFixed(6)));
}
function showScale(d,parts,id){
    const unit=$('scaleUnit');
    const settings=scaleSettings.get(fileStem(d))||{width:d.round?32:48,unit:'mm',example:true};
    if(!parts[0].data.zones.length)return;
    if(!parts[0].data.zones.some(z=>z.id===id))id=parts[0].data.zones[0].id;
    scaleView={d,parts,id,...settings};
    $('scaleCaption').textContent=screenCaption(d)+' px';
    unit.replaceChildren(new Option('mm','mm'),new Option(d.round?'英寸':'对角线英寸','in'));
    unit.value=settings.unit;
    $('scaleLabel').textContent=d.round?'有效显示直径':unit.value==='mm'?'有效显示宽度':'有效显示对角线';
    $('scaleSpan').value=spanText(settings.width,d,unit.value);
    $('scaleGoal').value=String(scaleReference);
    $('scale').classList.toggle('single',parts.length===1);
    $('scale').classList.toggle('roundPanel',d.round);
    $('scaleCards').replaceChildren(...parts.map(makeScaleCard));
    $('scaleColumns').replaceChildren();
    scaleLine($('scaleColumns'),['点选查看',...parts.map(p=>p.label)]);
    updateScale();
    $('scale').showModal();
    $('scale').scrollTop=0;
}
function initScale(){
    const dialog=$('scale'),input=$('scaleSpan'),unit=$('scaleUnit');
    $('scaleClose').onclick=()=>dialog.close();
    dialog.onclose=()=>{
        if(dialog.open)return;
        $('scaleCards').replaceChildren();$('scaleRows').replaceChildren();scaleView=null;
    };
    input.oninput=()=>{
        scaleView.width=panelNumber(input.value)*scaleFactor(scaleView.d,unit.value);
        scaleView.example=false;updateScale();
    };
    unit.onchange=()=>{
        const {width,d}=scaleView;
        $('scaleLabel').textContent=d.round?'有效显示直径':unit.value==='mm'?'有效显示宽度':'有效显示对角线';
        // Reformat the input only. Repeated switches never round the geometry.
        input.value=Number.isFinite(width)?spanText(width,d,unit.value):'';
        updateScale();
    };
    $('scaleGoal').oninput=updateScale;
    function save(svg){
        if(!scaleView?.metrics||!dialog.open)return;
        const {d,parts,id,metrics:s,example}=scaleView;
        const name='ShoreUI-'+fileStem(d)+(parts.length===1?'-zones':'-layouts');
        if(svg)download(name+'-1to1.svg',new Blob([measureSvg(d,parts,s,id,example)],{type:'image/svg+xml;charset=utf-8'}));
        else download(name+'-mm.csv',new Blob([measureCsv(d,parts,s,example)],{type:'text/csv;charset=utf-8'}));
    }
    $('scaleCsv').onclick=()=>save(false);
    $('scaleSvg').onclick=()=>save(true);
}
