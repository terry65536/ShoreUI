// SPDX-License-Identifier: MIT
const tuneView=(()=>{
    const sampleFile=@@MARKS@@;
    const swatch={hit:'#62d5bc',early:'#ffad65',miss:'#b29af9',none:'#63849b',skip:'#2d5063'};
    const verdict={hit:'命中',early:'误触长按',miss:'漏掉长按',none:'无对应动作',skip:'未计分'};
    const options=[['','跳过'],['short','短按'],['long','长按']];
    const targets=['空白','海湾','播放键','倍速键','海面','潮汐读数','唤醒','潮汐曲线'];
    const datasets=[];
    let model,data,version=0,working=false,report,mounted=null;
    const active=()=>!by('tunePage').hidden;
    const scorable=row=>[3,4].includes(row.target);
    const two=n=>String(n+1).padStart(2,'0');
    const ms=i=>pressGrid[i]+' ms';
    function setData(id,name,set){
        const entry={id,name,...set,rows:[],row:0,col:referenceIndex,ready:false,paused:false};
        const found=datasets.findIndex(d=>d.id===id);
        if(found<0){
            datasets.push(entry);
            by('batch').add(new Option(name,id));
        }else datasets[found]=entry;
        choose(entry);
    }
    function choose(entry){
        version++;working=false;data=entry;
        by('batch').value=entry.id;
        clearLogError();
        if(active())show(true);
    }
    function start(module){
        model=pressTrial(module);
        guideView.start(module);
        sweepView.start(module);
        by('batch').replaceChildren();
        setData('demo','合成样例',restoreLabels(sampleFile,readLog));
        by('batch').onchange=()=>{
            epoch++;choose(datasets.find(d=>d.id===by('batch').value));
        };
        by('scanAction').onclick=()=>{
            if(working){version++;data.paused=true;working=false;progress()}
            else{data.paused=false;scan()}
        };
        by('candidate').oninput=ev=>pick(data.row,+ev.target.value);
        by('baseCol').onclick=()=>pick(data.row,referenceIndex);
        by('bestCol').onclick=()=>{if(report.best>=0)pick(data.row,report.best)};
        by('review').onclick=()=>pressView.review(data.records[data.row],data.row,pressGrid[data.col]);
        by('suggestSave').onclick=()=>{
            if(data.ready&&report.best>=0)download('shore_press_local.h',pressHeader(pressGrid[report.best]),'text/plain');
        };
        by('saveMarks').onclick=()=>download('shore-press-marks.json',saveLabels(data.records,data.marks),'application/json');
        by('exportMatrix').onclick=()=>download('shore-press-matrix.csv',
            scoreCSV(data.rows,data.marks,data.records,report),'text/csv');
        by('loadMarks').onclick=()=>by('marksFile').click();
        by('marksFile').onchange=async ev=>{
            const file=ev.target.files[0];ev.target.value='';
            if(!file)return;
            const stamp=++epoch;
            try{
                if(file.size>640*1024)throw Error('标注文件不能超过 640 KiB。');
                const bytes=await file.arrayBuffer();
                if(stamp!==epoch)return;
                const parsed=restoreLabels(new TextDecoder('utf-8',{fatal:true}).decode(bytes),readLog);
                setData('saved','已存标注',parsed);
            }catch(e){
                if(stamp!==epoch)return;
                by('logStatus').hidden=false;
                setText('logStatus',(e instanceof TypeError?'请使用 UTF-8 标注文件。':e.message)+' 已保留当前数据。');
            }
        };
        new ResizeObserver(()=>{if(active()&&data.ready){paint();fitPreview()}}).observe(by('matrixBox'));
    }
    function imported(records){
        if(!data)return;
        setData('log','串口日志',{records,marks:records.map(r=>r.guide?{...r.guide}:{intent:'',check:false})});
    }
    function guided(records){
        epoch++;
        const n=datasets.filter(d=>d.id.startsWith('guided')).length+1;
        setData('guided'+n,'引导采样 '+n,{records,marks:records.map(r=>({...r.guide}))});
    }
    function show(on){
        by('tunePage').hidden=by('suggestSave').hidden=!on;
        by('tuneTab').setAttribute('aria-pressed',on);
        version++;working=false;
        if(!on)return;
        setText('batchLabel',data.records.length+' 条记录 · 55 个候选阈值');
        by('suggestSave').disabled=true;
        by('scanPanel').hidden=data.ready;by('tuneReady').hidden=!data.ready;
        if(data.ready){render();return}
        if(data.paused)progress();
        else scan();
    }
    function progress(){
        const n=data.rows.length,total=data.records.length;
        by('scanProgress').max=total;by('scanProgress').value=n;
        setText('scanText',(working?'正在回放':'已停止')+' · '+n+' / '+total+' 条记录');
        setText('scanAction',working?'停止':'继续');
    }
    // Finite, interruptible work. Only completed rows are cached, and only
    // marks and grouping change when a user edits the expected outcomes.
    async function scan(){
        const ticket=++version;
        working=true;progress();
        try{
            for(let i=data.rows.length;i<data.records.length;i++){
                const row=[],record=data.records[i];
                for(let j=0;j<pressGrid.length;j++){
                    if(j%14===0){
                        await new Promise(resolve=>requestAnimationFrame(resolve));
                        if(ticket!==version)return;
                    }
                    row.push(replayCandidate(model,record,pressGrid[j]));
                }
                if(!scorable(row[0]))data.marks[i]={intent:'',check:false};
                data.rows.push(row);progress();
            }
            working=false;data.ready=true;data.paused=false;
            const summary=recommendPress(data.rows,data.marks);
            data.col=summary.best<0?referenceIndex:summary.best;
            // Show a failing hold-out first so the suggested value is easy to challenge.
            const miss=data.marks.findIndex((m,i)=>m.check&&m.intent&&
                data.rows[i][data.col].actual!==m.intent);
            if(miss>=0)data.row=miss;
            by('scanPanel').hidden=true;by('tuneReady').hidden=false;
            render();
        }catch(err){
            if(ticket!==version)return;
            working=false;data.paused=true;progress();
            setText('scanText','无法完成回放。'+err.message);
        }
    }
    function render(){
        if(mounted!==data){
            by('matrixRows').replaceChildren();
            data.rows.forEach((row,i)=>{
                const node=document.createElement('div');
                node.className='mapRow';
                const index=document.createElement('button'),select=document.createElement('select');
                const group=document.createElement('button'),cv=document.createElement('canvas');
                index.textContent=two(i);index.setAttribute('aria-label','查看记录 '+two(i));
                index.onclick=()=>pick(i,data.col);
                select.setAttribute('aria-label','记录 '+two(i)+' 的意图');
                options.forEach(([v,label])=>select.add(new Option(label,v)));
                select.value=data.marks[i].intent;
                select.onchange=()=>{
                    epoch++;data.marks[i].intent=select.value;
                    data.row=i;score(true);
                };
                group.setAttribute('aria-label','切换记录 '+two(i)+' 的分组');
                group.onclick=()=>{
                    epoch++;data.marks[i].check=!data.marks[i].check;
                    data.row=i;score(true);
                };
                if(!scorable(row[0])){
                    node.dataset.invalid='1';
                    node.title='此记录没有按在海面或倍速键上，仅供复核。';
                }
                cv.setAttribute('aria-hidden','true');
                cv.onclick=ev=>{
                    const box=cv.getBoundingClientRect();
                    pick(i,Math.max(0,Math.min(54,Math.floor((ev.clientX-box.left)*55/box.width))));
                };
                node.append(index,select,group,cv);by('matrixRows').append(node);
            });
            mounted=data;
        }
        score();
    }
    function results(group,scoreId,noteId){
        const a=group[referenceIndex],b=group[report.best];
        const target=by(scoreId);
        target.replaceChildren();
        if(!a.count){
            target.textContent='—';setText(noteId,'尚未分配记录');return;
        }
        const old=document.createElement('em');
        old.textContent=a.hit+'/'+a.count;target.append(old);
        if(!b){setText(noteId,'仅显示 400 ms 参考值');return}
        const arrow=document.createElement('b');arrow.textContent='→';
        target.append(arrow,b.hit+'/'+b.count);
        const notes=['误触 '+b.early,'漏触 '+b.miss];
        if(b.none)notes.push('无动作 '+b.none);
        setText(noteId,notes.join(' · '));
    }
    function score(edited=false){
        const follow=edited&&report&&(data.col===report.best||(report.best<0&&data.col===referenceIndex));
        report=recommendPress(data.rows,data.marks);
        const {fit,check,best,lo,hi}=report,ok=best>=0;
        if(follow)data.col=ok?best:referenceIndex;
        by('suggestSave').disabled=by('bestCol').disabled=!ok;
        const label=by('recommended');label.textContent=ok?pressGrid[best]:'—';
        if(ok){
            const unit=document.createElement('small');unit.textContent='ms';label.append(unit);
        }
        setText('plateau',!ok?'暂不推荐':lo===hi?'单个最高分候选':'最高分段 '+pressGrid[lo]+'–'+pressGrid[hi]+' ms');
        results(fit,'trainScore','trainNote');results(check,'checkScore','checkNote');
        let hint=report.reason;
        if(ok){
            const ref=check[referenceIndex],test=check[best];
            hint='400 ms 参考值 → '+ms(best)+' 建议值。';
            if(!test.count)hint+='没有独立验证记录，建议留出部分样本再评估。';
            else if(test.hit<ref.hit)hint+='验证命中下降，建议先复核失败记录。';
            else if(test.hit===ref.hit&&test.miss>ref.miss&&test.early<ref.early)
                hint+='验证命中不变，少了 '+(ref.early-test.early)+' 次误触，多了 '+(test.miss-ref.miss)+' 次漏触。';
            else if(test.hit===ref.hit)hint+='验证命中数不变。';
            else hint+='验证多命中 '+(test.hit-ref.hit)+' 条。';
        }
        setText('tuneHint',hint);
        by('tuneHint').classList.toggle('caution',!ok||check[best].hit<=check[referenceIndex].hit);
        [...by('matrixRows').children].forEach((row,i)=>{
            const group=row.children[2],check=data.marks[i].check;
            group.setAttribute('aria-pressed',check);
            group.textContent=check?'验证':'标定';
            row.children[1].disabled=group.disabled=!!row.dataset.invalid;
        });
        pick(data.row,data.col);
    }
    function surface(cv){
        const width=cv.clientWidth,height=cv.clientHeight,k=Math.min(2,devicePixelRatio||1);
        cv.width=Math.round(width*k);cv.height=Math.round(height*k);
        const ctx=cv.getContext('2d');ctx.scale(k,k);
        return {ctx,width,height};
    }
    function paint(){
        const nodes=[...by('matrixRows').children];
        if(!nodes.length||!by('ticks').clientWidth)return;
        const {ctx,width,height}=surface(by('ticks'));
        const step=nodes[0].lastChild.clientWidth/55;
        const tickPos=i=>(i+.5)*step;
        ctx.font='11px "Segoe UI", sans-serif';ctx.textBaseline='middle';
        for(const i of (width<370?[0,10,26,40,54]:[0,10,20,30,40,54])){
            ctx.fillStyle='#a9c8d7';ctx.textAlign=i===0?'left':i===54?'right':'center';
            ctx.fillText(pressGrid[i],tickPos(i),height*.48);
        }
        const x=tickPos(data.col);
        ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(x-4,height-7);ctx.lineTo(x+4,height-7);ctx.lineTo(x,height);ctx.fill();
        nodes.forEach((node,i)=>{
            const selected=i===data.row;
            node.classList.toggle('selected',selected);
            node.firstChild.setAttribute('aria-current',selected);
            const {ctx,width,height:h}=surface(node.lastChild);
            const pad=step>=7?1:.3;
            data.rows[i].forEach((cell,j)=>{
                ctx.fillStyle=swatch[matrixCell(cell,data.marks[i])];
                ctx.globalAlpha=selected||j===data.col?1:.81;
                ctx.fillRect(j*step+pad,4,Math.max(1,step-pad*2),h-8);
            });
            ctx.globalAlpha=1;
            ctx.lineWidth=selected?2:1;
            ctx.strokeStyle=selected?'#fff':'#eaf9ff99';
            ctx.strokeRect(data.col*step+.5,2,Math.max(1,step-1),h-4);
        });
    }
    function fitPreview(){
        const cv=by('inspectScreen'),stage=by('screenPreview');
        const scale=Math.min((stage.clientWidth-34)/cv.width,(stage.clientHeight-35)/cv.height,2);
        cv.style.width=Math.floor(cv.width*scale)+'px';cv.style.height=Math.floor(cv.height*scale)+'px';
    }
    function pick(i,j){
        data.row=i;data.col=j;
        by('candidate').value=j;setText('viewMs',ms(j));
        const rec=data.records[i],cell=data.rows[i][j],status=matrixCell(cell,data.marks[i]);
        setText('recordIndex','记录 '+two(i)+' · '+ms(j));
        setText('judgement',verdict[status]);
        by('judgement').style.color=status==='skip'?'#b9d1dc':swatch[status];
        const cv=by('inspectScreen');
        cv.width=rec.w;cv.height=rec.h;
        by('screenPreview').classList.toggle('round',!!rec.r);
        const row=replayCandidate(model,rec,pressGrid[j]);
        const ctx=cv.getContext('2d'),pixels=ctx.createImageData(rec.w,rec.h);
        rgb565Pixels(pixels,model.seek(rec.n));ctx.putImageData(pixels,0,0);
        const desc=row.actual==='long'?(row.target===4?'进入全景':'打开调时滚轮'):
            row.actual==='short'?(row.target===4?'开始播放':'切换倍速'):'无对应动作';
        setText('outAction',desc);
        setText('outEvent',row.long<0?'未触发长按':'长按 '+row.long+' ms');
        setText('inputLocation',rec.w+' × '+rec.h+' · '+targets[row.target]);
        setText('inputDown',rec.times.at(-1)+' ms');
        setText('inputUp',rec.end+' ms'+(row.cancel?' · 取消':''));
        setText('review','双屏复核 · 400 / '+pressGrid[j]+' ms');
        let note='两屏均使用记录中的滤波参数和标准触区。';
        if(!scorable(row))note='起点不在海面或倍速键上，本条不参与标定。';
        else if(row.cancel)note='抬手时突跳未获确认，动作若已触发仍会保留。';
        else if(rec.times.at(-1)<pressGrid[j]&&rec.end>=pressGrid[j])
            note='末次按下采样早于阈值。之后只收到抬手，无法触发长按。';
        else if(row.long>=0&&row.actual==='none')note='设备已触发长按，控件没有执行对应动作，请检查移动轨迹。';
        else if(status==='skip')note='请根据真实意图标注短按或长按，或保持跳过。';
        setText('observation',note);
        paint();fitPreview();
    }
    return {start,show,imported,guided};
})();
