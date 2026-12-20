// SPDX-License-Identifier: MIT
const pressView=(()=>{
    const labels=['海面按压','倍速按键','采样中断'];
    const targetNames=['空白区域','海湾','播放键','倍速键','海面','潮汐读数','唤醒','潮汐曲线'];
    const panels=['A','B'];
    const baseScreens=screens.map(s=>s.slice());
    let models,track,logs,split=-1,index=0,timer=null,running=false,reviewRecord=null;
    const dims=([w,h,r])=>(r?'圆屏':w===h?'方屏':w>h?'横屏':'竖屏')+' · '+w+' × '+h;
    const importedCase=()=>by('case').selectedIndex-labels.length;
    const selectedRecord=()=>importedCase()===shots.length?reviewRecord:shots[importedCase()];
    const visible=()=>!by('pressPage').hidden;
    function stop(){
        clearTimeout(timer);timer=null;running=false;
        setText('playOne','▶ 播放一次');
    }
    function selectMode(active,useRecord=false){
        if(finger)return;
        stop();epoch++;clearLogError();
        by('pressPage').hidden=by('pressSave').hidden=active!==true;
        by('capture').hidden=by('filterPage').hidden=by('saveConfig').hidden=active!==false;
        by('pressTab').setAttribute('aria-pressed',active===true);
        by('filterTab').setAttribute('aria-pressed',active===false);
        tuneView.show(active==='tune');
        if(active===true){
            if(useRecord)by('case').selectedIndex=labels.length+by('shots').selectedIndex;
            calculate();
        }else if(active===false)fit();
    }
    function review(record,i,threshold){
        const box=by('case'),k=labels.length+shots.length;
        if(box.options.length>k)box.remove(k);
        reviewRecord=record;
        box.add(new Option('标定复核 · '+String(i+1).padStart(2,'0')));
        box.selectedIndex=k;
        by('largePress').checked=false;
        by('recordFilter').checked=true;
        by('aMs').value=400;by('bMs').value=threshold;
        selectMode(true);window.scrollTo(0,0);
    }
    function imported(){
        reviewRecord=null;
        const choices=labels.map(s=>new Option(s));
        shots.forEach((s,i)=>choices.push(new Option((examples?'合成记录 ':'导入记录 ')+(i+1)+' · '+s.n+' 点')));
        by('case').replaceChildren(...choices);
        if(models){
            by('case').selectedIndex=labels.length;
            if(visible())calculate();
        }
    }
    function calculate(keep=false){
        stop();
        const rec=selectedRecord(),panel=by('device');
        const oldPos=index;
        const synthetic=!rec;
        if(!panel.disabled)panel.dataset.preferred=panel.selectedIndex;
        panel.disabled=!synthetic;
        if(panel.options.length>baseScreens.length)panel.remove(baseScreens.length);
        if(rec){
            const shape=[rec.w,rec.h,rec.r];
            let id=baseScreens.findIndex(d=>String(d)===String(shape));
            if(id<0){id=baseScreens.length;panel.add(new Option(dims(shape)))}
            panel.selectedIndex=id;
        }else panel.selectedIndex=+panel.dataset.preferred||0;
        const screen=rec?[rec.w,rec.h,rec.r]:baseScreens[panel.selectedIndex];
        const [w,h,round]=screen;
        by('trials').classList.toggle('round',!!round);
        by('recordFilter').disabled=synthetic;
        const filtering=rec&&by('recordFilter').checked;
        const dead=filtering?rec.d:0,jump=filtering?rec.j:0;
        const thresholds=[+by('aMs').value,+by('bMs').value];
        for(const [i,s] of panels.entries()){
            models[i].init(screen,thresholds[i],by('largePress').checked,dead,jump);
            setText('ms'+s,thresholds[i]+' ms');
            setText(s.toLowerCase()+'Text',thresholds[i]+' ms');
            for(const name of ['view','pin']){
                const cv=by(name+s);cv.width=w;cv.height=h;
            }
        }
        track=rec||models[0].simulate(['sea','speed','gap'][by('case').selectedIndex]);
        logs=models.map(m=>m.evaluate(track));
        split=firstDifference(logs);
        setText('details',(rec?(rec===reviewRecord?'标定复核':examples?'合成记录':'导入日志'):'合成手势')+' · '+track.n+' 个按下点 · '+track.end+' ms');
        setText('rule',rec?(filtering?'按记录中的 '+dead+' / '+jump+' px 参数处理。':'使用原始逻辑坐标。')+
            '屏幕尺寸随日志固定，ST1 未记录长按阈值。':'两屏使用相同的逻辑坐标。导入 ST1 日志后可按实测时间对照。');
        by('goDiff').disabled=split<0;
        setText('difference',split<0?'无差异':logs[0][split].ms+' ms');
        const tail=logs.map(list=>list.at(-1));
        const last=track.times.at(-1);
        let note=split<0?'两屏的长按事件和控件状态一致。':
            '第 '+(split+1)+' 次输入后，A、B 首次出现不同的事件或状态。';
        if(tail.some(t=>t.cancel))note='末点突跳未确认，抬手按取消处理。此前生效的操作仍然保留。';
        else if(tail.some((t,i)=>t.long<0&&last<thresholds[i]&&track.end>=thresholds[i]))
            note='末次按下采样在 '+last+' ms，之后直接抬手。空档里没有新的按下采样，不能补发长按事件。';
        else if(split>=0&&action(tail[0],true)!==action(tail[1],true))
            note='同一次按压，A 屏'+action(tail[0],true)+'，B 屏'+action(tail[1],true)+'。';
        setText('summary',note);
        for(const el of by('pressPage').querySelectorAll('[data-ms]'))
            el.setAttribute('aria-pressed',Number(el.dataset.ms)===thresholds[1]);
        by('at').max=track.n;
        seekPoint(keep?Math.min(oldPos,track.n):track.n);
        resize();
    }
    function action(row,up){
        if(row.wheel)return '打开调时滚轮';
        if(row.panorama)return '进入全景';
        if(row.speed!==60)return '切换倍速';
        if(row.bay)return '切换海湾';
        if(row.minute!==1062)return '调整潮汐时间';
        if(row.playing)return '开始播放';
        if(row.cancel)return '取消操作';
        if(!up)return row.long>=0?'已识别长按':'保持按下';
        return '画面未改变';
    }
    function seekPoint(n){
        index=Math.max(0,Math.min(track.n,n));
        const up=index===track.n;
        for(const [i,s] of panels.entries()){
            const row=logs[i][index],cv=by('view'+s),pin=by('pin'+s);
            const ctx=cv.getContext('2d'),overlay=pin.getContext('2d');
            const img=ctx.createImageData(cv.width,cv.height);
            rgb565Pixels(img,models[i].seek(index));
            ctx.putImageData(img,0,0);
            overlay.clearRect(0,0,cv.width,cv.height);
            if(!up){
                const radius=Math.max(5,Math.min(cv.width,cv.height)/31);
                overlay.beginPath();overlay.arc(row.x+.5,row.y+.5,radius,0,2*Math.PI);
                overlay.strokeStyle='#031826';overlay.lineWidth=4;overlay.stroke();
                overlay.strokeStyle=colors[i];overlay.lineWidth=2;overlay.stroke();
                overlay.fillStyle=colors[i]+'66';overlay.fill();
            }
            setText('evt'+s,row.long<0?(up?'未触发长按':'等待长按'):'长按 · '+row.long+' ms');
            setText('state'+s,action(row,up));
            const clock=String(Math.floor(row.minute/60)).padStart(2,'0')+':'+String(row.minute%60).padStart(2,'0');
            setText('reading'+s,row.cancel?'抬手取消':clock+' · '+row.speed+'×');
        }
        const r=logs[0][index];
        setText('now',r.ms+' / '+track.end+' ms');
        setText('stepLabel',up?'抬手 · '+track.n+' 个按下点':'采样 '+(index+1)+' / '+track.n);
        setText('position','按下区 '+targetNames[r.target]+' · 当前 '+r.x+', '+r.y+' px');
        by('at').value=index;
        by('before').disabled=index===0;
        by('after').disabled=by('end').disabled=up;
        rail();
    }
    function resize(){
        if(!visible()||!logs)return;
        for(const s of panels){
            const cv=by('view'+s),box=cv.closest('.stage');
            const border=2*parseFloat(getComputedStyle(cv.parentNode).paddingLeft);
            const scale=Math.max(.01,Math.min((box.clientWidth-border-10)/cv.width,
                (box.clientHeight-border-17)/cv.height,3));
            for(const node of [cv,by('pin'+s)]){
                node.style.width=Math.floor(cv.width*scale)+'px';
                node.style.height=Math.floor(cv.height*scale)+'px';
            }
        }
        rail();
    }
    function rail(){
        const cv=by('rail'),w=cv.clientWidth,h=cv.clientHeight;
        if(!w||!h||!track)return;
        const ctx=cv.getContext('2d'),k=Math.min(2,devicePixelRatio||1);
        cv.width=Math.round(w*k);cv.height=Math.round(h*k);ctx.scale(k,k);
        const high=extent(),x=t=>26+(w-45)*t/high;
        ctx.font='11px "Segoe UI",sans-serif';ctx.textBaseline='middle';
        for(let j=0;j<=4;j++){
            const t=Math.round(high*j/4);
            ctx.fillStyle='#93bfce26';ctx.fillRect(x(t),17,1,h-28);
            ctx.fillStyle='#a9c6d4';ctx.textAlign='center';ctx.fillText(String(t),x(t),10);
        }
        const up=x(track.end);
        ctx.fillStyle='#c9dfeb15';ctx.fillRect(up,21,Math.max(0,x(high)-up),h-30);
        for(const [i,s] of panels.entries()){
            const y=(h-23)*(i?.74:.29)+20,threshold=+by(s.toLowerCase()+'Ms').value;
            ctx.fillStyle=colors[i];ctx.textAlign='left';ctx.fillText(s,3,y);
            ctx.fillStyle='#c9dfeb27';ctx.fillRect(x(0),y-1,w-45,2);
            ctx.fillStyle=colors[i]+'85';
            for(const t of track.times)ctx.fillRect(x(t)-1,y-5,2,10);
            ctx.fillStyle=colors[i];ctx.fillRect(x(threshold)-1,y-13,2,26);
            const t=logs[i].at(-1).long;
            if(t>=0){
                ctx.beginPath();ctx.arc(x(t),y,5,0,2*Math.PI);ctx.fill();
                ctx.lineWidth=2;ctx.strokeStyle='#0b2334';ctx.stroke();
            }
        }
        ctx.fillStyle='#b1cbd988';ctx.fillRect(up,20,1,h-27);
        const cx=x(logs[0][index].ms);
        ctx.fillStyle='#e8f7ff';ctx.fillRect(cx-1,20,2,h-24);
        ctx.beginPath();ctx.moveTo(cx-4,19);ctx.lineTo(cx+4,19);ctx.lineTo(cx,24);ctx.fill();
    }
    function extent(){return Math.max(100,+by('aMs').value,+by('bMs').value,track.end)}
    function exportRows(){
        const fields=['long','panorama','wheel','playing','speed','bay','minute','cancel'];
        const rec=selectedRecord(),f=rec&&by('recordFilter').checked;
        const meta=[by('viewA').width,by('viewA').height,+by('trials').classList.contains('round'),
            +by('largePress').checked,f?rec.d:0,f?rec.j:0];
        const result=[['event','t_ms','raw_x','raw_y','x','y','target','a_ms','b_ms',
            'width','height','round','large','dead_px','jump_px',
            ...panels.flatMap(s=>fields.map(f=>s.toLowerCase()+'_'+f))].join(',')];
        logs[0].forEach((r,i)=>{
            const up=i===track.n;
            result.push([up?'up':'down',r.ms,...(track.xy[i]||['','']),r.x,r.y,r.target,
                by('aMs').value,by('bMs').value,...meta,...logs.flatMap(rows=>fields.map(f=>rows[i][f]))].join(','));
        });
        download('shore-press-comparison.csv',result.join('\n')+'\n','text/csv');
    }
    function play(){
        if(running){stop();return}
        if(index===track.n)seekPoint(0);
        running=true;
        setText('playOne','停止播放');
        const start=performance.now()-logs[0][index].ms;
        // One finite traversal, started only by the Play button. The LVGL
        // clock advances by recorded deltas, never by browser timer drift.
        function next(){
            if(index===track.n){stop();return}
            const due=start+logs[0][index+1].ms;
            timer=setTimeout(()=>{
                let to=index+1;
                const now=performance.now()-start;
                while(to<track.n&&logs[0][to+1].ms<=now)to++;
                seekPoint(to);next();
            },Math.max(0,due-performance.now()));
        }
        next();
    }
    function start(){
        const module=new WebAssembly.Module(decode(binary));
        models=panels.map(()=>pressTrial(module));
        for(const screen of baseScreens)by('device').add(new Option(dims(screen)));
        tuneView.start(module);
        by('tuneTab').onclick=()=>selectMode('tune');
        by('pressTab').onclick=()=>selectMode(true);
        by('filterTab').onclick=()=>selectMode(false);
        by('tryTiming').onclick=()=>{selectMode(true,true);window.scrollTo(0,0)};
        by('case').onchange=by('device').onchange=()=>{epoch++;calculate()};
        by('recordFilter').onchange=by('largePress').onchange=()=>calculate(true);
        by('aMs').oninput=by('bMs').oninput=()=>calculate(true);
        by('defaults').onclick=()=>{by('aMs').value=400;by('bMs').value=650;calculate(true)};
        for(const el of by('pressPage').querySelectorAll('[data-ms]'))
            el.onclick=()=>{by('bMs').value=el.dataset.ms;calculate(true)};
        by('playOne').onclick=play;
        const jumpTo=i=>{stop();seekPoint(i)};
        by('at').oninput=ev=>jumpTo(+ev.target.value);
        by('before').onclick=()=>jumpTo(index-1);
        by('after').onclick=()=>jumpTo(index+1);
        by('end').onclick=()=>jumpTo(track.n);
        by('goDiff').onclick=()=>jumpTo(split);
        by('rail').onpointerdown=ev=>{
            const r=by('rail').getBoundingClientRect();
            const t=extent()*(ev.clientX-r.left-26)/(r.width-45);
            let best=0;
            for(let i=1;i<=track.n;i++)
                if(Math.abs(logs[0][i].ms-t)<=Math.abs(logs[0][best].ms-t))best=i;
            jumpTo(best);
        };
        by('results').onclick=exportRows;
        by('pressSave').onclick=()=>download('shore_press_local.h',pressHeader(+by('bMs').value),'text/plain');
        for(const key of ['logOpen','logPaste'])by(key).addEventListener('click',stop,true);
        document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
        window.addEventListener('blur',stop);
        window.addEventListener('keydown',ev=>{if(ev.key==='Escape')stop()});
        new ResizeObserver(resize).observe(by('trials'));
        window.addEventListener('resize',resize);
        selectMode('tune');
    }
    return {start,imported,review};
})();
