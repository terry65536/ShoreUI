// SPDX-License-Identifier: MIT
// Two private LVGL instances own the two pointers and clocks. The gallery
// instance supplies the CSV so measuring never replaces either live frame.
function initReach(engine){
    const root=$('reach'),pick=$('reachSize');
    let base,d,units=[],mapping=false,focusId=0,frame=0,last=0,ticket=0,saving=false;
    let lamp=false,columns=[];
    const zone=(data,id)=>data.zones.find(z=>z.id===id);
    function mount(e,screen,large){
        const device=mountDevice(e,{...base,screen,state:{...base.state,largeTouch:large}});
        return {device,targets:readTargets(e,screen)};
    }
    function render(u){
        const {canvas,device,targets,api:e}=u;
        e.redraw();e.take_regions();
        blitDevice(canvas,device);
        const edit=lamp?-1:e.wheel_info(0);
        u.time.textContent=edit>=0?'调时 · '+wheelTime(edit):sceneValue(base,e);
        u.state.textContent=lamp?(e.light_info(2)?'已开':'已关'):edit>=0?(e.wheel_info(9)?'分钟列':'小时列'):
            (e.get(3)?'播放':'暂停')+' · '+e.get(1)+'×';
        canvas.setAttribute('aria-label',u.name+'，'+u.time.textContent+'，'+u.state.textContent);
        if(!mapping)return;
        const z=zone(targets,focusId);
        if(!z)return;
        const c=canvas.getContext('2d'),{w,h,map}=targets;
        const im=c.createImageData(w,h),v=im.data;
        for(let i=0;i<map.length;i++){
            if(map[i]===focusId){
                v[i*4]=55;v[i*4+1]=236;v[i*4+2]=197;v[i*4+3]=106;
            }else{v[i*4+1]=11;v[i*4+2]=25;v[i*4+3]=105}
        }
        const tmp=u.tint;
        tmp.width=w;tmp.height=h;tmp.getContext('2d').putImageData(im,0,0);
        c.drawImage(tmp,0,0);
        const lw=Math.max(1,Math.min(w,h)/180);
        c.save();c.lineWidth=lw;c.strokeStyle='#062633';
        const box=()=>c.strokeRect(z.x+lw/2,z.y+lw/2,z.size-lw,z.size-lw);
        box();c.setLineDash([4*lw,3*lw]);c.strokeStyle='#fff';box();c.restore();
        u.state.textContent=z.size+' × '+z.size+' px';
    }
    function cancel(u){
        if(u.pointer===null)return;
        const id=u.pointer;u.pointer=null;
        u.api.cancel();
        if(u.canvas.hasPointerCapture(id))u.canvas.releasePointerCapture(id);
        render(u);
    }
    function animate(t){
        frame=0;
        if(root.hidden||mapping||document.hidden||$('scale').open)return;
        let run=false;
        const dt=Math.max(0,Math.min(90,Math.round(t-last)));last=t;
        for(const u of units){
            const e=u.api;
            if(u.pointer===null&&(lamp||!e.get(3)||e.wheel_info(0)>=0))continue;
            if(dt){e.tick(dt);render(u)}
            run=true;
        }
        if(run)frame=requestAnimationFrame(animate);
    }
    function resume(){
        if(!frame&&!root.hidden&&!mapping&&!document.hidden&&!$('scale').open){
            last=performance.now();frame=requestAnimationFrame(animate);
        }
    }
    function stop(){
        cancelAnimationFrame(frame);frame=0;
        for(const u of units)cancel(u);
    }
    function makeUnit(prefix,name,large){
        const e=new WebAssembly.Instance(engine,{}).exports;
        e._initialize();
        const canvas=$(prefix+'Screen');
        const u={canvas,name,api:e,large,pointer:null,time:$(prefix+'Time'),state:$(prefix+'State'),
            count:$(prefix+'Count'),tint:document.createElement('canvas')};
        function point(ev){
            const r=canvas.getBoundingClientRect();
            const x=Math.floor((ev.clientX-r.left)*d.w/r.width),y=Math.floor((ev.clientY-r.top)*d.h/r.height);
            if(x<0||x>=d.w||y<0||y>=d.h||d.round&&(2*x+1-d.w)**2+(2*y+1-d.h)**2>d.w*d.w)return;
            return [x,y];
        }
        canvas.onpointerdown=ev=>{
            const xy=point(ev);
            if(!xy||u.pointer!==null||ev.button!==0)return;
            ev.preventDefault();canvas.focus({preventScroll:true});
            if(mapping){
                const id=u.targets.map[xy[1]*d.w+xy[0]];
                if(id)select(id);
                return;
            }
            u.pointer=ev.pointerId;canvas.setPointerCapture(ev.pointerId);
            e.touch(...xy,1);render(u);resume();
        };
        canvas.onpointermove=canvas.onpointerup=ev=>{
            if(u.pointer!==ev.pointerId)return;
            const xy=point(ev);
            if(!xy){cancel(u);return}
            const down=ev.type==='pointermove';
            if(!down)u.pointer=null;
            e.touch(...xy,+down);render(u);resume();
        };
        canvas.onpointercancel=canvas.onlostpointercapture=ev=>{if(u.pointer===ev.pointerId)cancel(u)};
        canvas.oncontextmenu=ev=>ev.preventDefault();
        canvas.onkeydown=ev=>{
            if(mapping||u.pointer!==null)return;
            if(lamp){
                const changes={' ':[0,0,1],ArrowLeft:[-1,0,0],ArrowRight:[1,0,0],ArrowUp:[0,100,0],ArrowDown:[0,-100,0]}[ev.key];
                if(!changes)return;
                const [level,temp,power]=changes;
                e.light_set(Math.max(1,Math.min(100,e.light_info(0)+level)),
                    Math.max(2700,Math.min(6500,e.light_info(1)+temp)),e.light_info(2)^power,e.light_info(6));
            }else if(e.wheel_info(0)>=0){
                if(!wheelKeys.includes(ev.key))return;
                e.wheel_key(wheelKeys.indexOf(ev.key));
            }else{
                const action={' ':0,ArrowLeft:2,ArrowRight:3,Enter:4}[ev.key];
                if(action===undefined)return;
                e.action(action);
            }
            ev.preventDefault();ev.stopPropagation();render(u);resume();
        };
        return u;
    }
    function select(id){
        if(!mapping){reset(true,id);return}
        focusId=id;
        for(const b of $('reachRows').children)b.setAttribute('aria-pressed',Number(b.dataset.id)===id);
        $('reachTip').textContent=zoneKinds[id][1]+' · 亮色为按下区域，虚线框为最大正方形。可点图切换。';
        units.forEach(render);
    }
    function fit(){
        if(root.hidden)return;
        for(const {canvas} of units){
            const parent=canvas.parentElement;
            const k=Math.min(parent.clientWidth*.84/d.w,parent.clientHeight*.83/d.h);
            canvas.style.width=Math.floor(d.w*k)+'px';canvas.style.height=Math.floor(d.h*k)+'px';
            canvas.style.imageRendering=k<1?'auto':'pixelated';
            canvas.style.borderRadius=d.round?'50%':'6px';
        }
    }
    function reset(map=false,id=lamp?8:2){
        stop();mapping=map;focusId=0;
        d=all[pick.selectedIndex];
        $('reachPrev').disabled=pick.selectedIndex===0;
        $('reachNext').disabled=pick.selectedIndex===all.length-1;
        $('reachTry').setAttribute('aria-pressed',!mapping);
        $('reachMap').setAttribute('aria-pressed',mapping);
        for(const u of units){
            Object.assign(u,mount(u.api,d,u.large));
            u.canvas.width=d.w;u.canvas.height=d.h;
            const n=u.targets.zones.filter(z=>z.size>=32).length;
            u.count.textContent=n+' / '+u.targets.zones.length+' ≥ 32 px';
        }
        fit();
        $('reachRows').replaceChildren();
        for(const k of columns){
            const a=zone(units[0].targets,k),b=zone(units[1].targets,k);
            if(!a||!b)continue;
            const button=document.createElement('button');
            button.className='reachLine';button.dataset.id=k;
            for(const value of [zoneKinds[k][1],a.size,b.size]){
                const label=document.createElement('span');label.textContent=value;
                if(typeof value==='number'&&value<32)label.className='low';
                button.append(label);
            }
            button.onclick=()=>select(k);button.setAttribute('aria-pressed','false');
            $('reachRows').append(button);
        }
        if(map)select(zone(units[0].targets,id)?id:columns[0]);
        else{
            $('reachTip').textContent=lamp?
                '两屏独立调光。点电源键，拖亮度环或色温条。空格开关，方向键微调。':
                d.round&&d.w<160?
                '小圆屏会按空间缩小触区。点海湾名切换，长按倍速调时。':
                base.state.panorama?'点海湾名切换，长按海景返回仪表。两屏独立操作。':
                '两屏独立操作。点海湾名切换，拖曲线选时，长按倍速调时。';
            units.forEach(render);
        }
    }
    function stopExport(){
        ticket++;saving=false;
        $('reachExport').querySelector('span').textContent='导出对照表';
    }
    async function exportAll(){
        if(saving){stopExport();return}
        saving=true;const job=++ticket;
        const csv=['shape,width_px,height_px,target_id,target,standard_px,large_px,delta_px,standard_x,standard_y,large_x,large_y'];
        try{
            for(const [i,screen] of all.entries()){
                $('reachExport').querySelector('span').textContent='停止 '+(i+1)+' / '+all.length;
                await nextPaint();
                if(job!==ticket)return;
                const a=mount(api,screen,false).targets,b=mount(api,screen,true).targets;
                for(const id of columns){
                    const p=zone(a,id),q=zone(b,id);
                    if(!p||!q)continue;
                    csv.push([tags[screen.group],screen.w,screen.h,id,zoneKinds[id][0],p.size,q.size,q.size-p.size,
                        p.x,p.y,q.x,q.y].join(','));
                }
            }
            download('ShoreUI-'+(lamp?'light-':'')+'touch-'+all.length+'.csv',new Blob([csv.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
        }catch(error){if(job===ticket)$('reachTip').textContent=error.message}
        finally{if(job===ticket)stopExport()}
    }
    function open(){
        if(packing||$('reachOpen').hidden)return;
        const sc=currentScene();
        lamp=sc.view==='light';
        columns=lamp?[8,9,10,11,12,13]:[1,2,3,4,5,7];
        $('reachTitle').textContent=lamp?'灯光调节，两种布局':'同一块屏，两种布局';
        $('lampGuide').hidden=!lamp;
        $('coastGuide').hidden=lamp;
        $('layoutNote').textContent=lamp?'只应用布局，主屏尺寸、灯光状态和配色保持不变。':'只应用布局，主屏尺寸、时间和配色保持不变。';
        // Always measure the two alternatives, even if the main screen
        // already uses large targets. Never import the trial clock.
        base=lamp?sc:{...sc,state:{...sc.state,playing:false,hidden:false,idle:0}};
        $('applyLayout').hidden=seed.source!=='main';
        if(seed.source==='main'){
            const large=sc.state.largeTouch===true;
            $('layoutOrigin').textContent='主屏 · '+screenCaption(sc.screen)+' · '+(large?'大触区':'标准布局');
            $('applyStandard').disabled=!large;
            $('applyLarge').disabled=large;
        }
        pick.replaceChildren(...all.map((s,i)=>new Option(screenCaption(s),String(i))));
        const index=all.findIndex(s=>s.reference);
        pick.selectedIndex=index>=0?index:Math.max(0,all.findIndex(s=>s.round&&s.w===160));
        root.hidden=false;document.body.classList.add('comparing');
        units=[makeUnit('standard','标准布局',false),makeUnit('large','大触区',true)];
        $('reachScope').textContent='对照表包含全部 '+all.length+' 种尺寸，按初始画面测量。切换尺寸或模式将复位两屏。';
        reset();window.scrollTo(0,0);
    }
    function close(){
        stopExport();stop();
        for(const {canvas} of units){
            canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=null;
            canvas.onpointercancel=canvas.onlostpointercapture=canvas.onkeydown=null;
            canvas.oncontextmenu=null;canvas.width=0;
        }
        units=[];base=null;
        root.hidden=true;document.body.classList.remove('comparing');
        $('reachOpen').focus();
    }
    $('reachOpen').onclick=open;$('reachBack').onclick=close;
    $('reachScale').onclick=()=>{
        stop();
        // Mount a fresh pair at the reference time. Never use a tinted
        // canvas, a running trial clock or a partially edited wheel.
        const pair=units.map(u=>{
            const canvas=document.createElement('canvas');
            canvas.width=d.w;canvas.height=d.h;
            const device=mount(api,d,u.large).device;
            blitDevice(canvas,device);
            return {label:u.name,canvas,data:u.targets};
        });
        showScale(d,pair,focusId||(lamp?8:2));
    };
    $('scale').addEventListener('close',resume);
    function apply(large){
        if(seed.source==='main')parent.postMessage({type:'atlas-layout',view:base.view,large},'*');
    }
    $('applyStandard').onclick=()=>apply(false);
    $('applyLarge').onclick=()=>apply(true);
    $('reachLegal').onclick=()=>$('legal').click();
    $('reachExport').onclick=exportAll;
    $('reachTry').onclick=()=>{if(mapping)reset()};
    $('reachReset').onclick=()=>reset();
    $('reachMap').onclick=()=>{if(!mapping)reset(true)};
    pick.onchange=()=>reset(mapping,focusId||undefined);
    $('reachPrev').onclick=()=>{pick.selectedIndex--;pick.onchange()};
    $('reachNext').onclick=()=>{pick.selectedIndex++;pick.onchange()};
    window.addEventListener('resize',fit);
    window.addEventListener('blur',stop);
    window.addEventListener('focus',resume);
    document.addEventListener('visibilitychange',()=>document.hidden?stop():resume());
    document.addEventListener('keydown',ev=>{
        if($('scale').open)return;
        if(ev.key==='Escape'&&!root.hidden&&!$('license').open){
            if(ev.target.tagName==='CANVAS'&&units.some(u=>u.canvas===ev.target&&u.api.wheel_info(0)>=0))return;
            ev.preventDefault();ev.stopImmediatePropagation();close();
        }
    },true);
    if(seed.reach)open();
    if(seed.measure)$('reachScale').click();
}
