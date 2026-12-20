// SPDX-License-Identifier: MIT
// Isolated player only. The editor and its saved project never receive packets.
const demoTrace=@@FEED_CSV@@;
const channels=['temperature','humidity','voltage'];
const labels=['温度','湿度','电压'],units=['°C','%','V'];
let records=[],cursor=0,importId=0;
function parseTrace(text){
 const lines=text.trim().split(/\r?\n/);
 if(lines[0]!=='sensor,slot,value')throw Error('首行应为 sensor,slot,value');
 if(lines.length<2||lines.length>513)throw Error('文件需含 1 至 512 条样本。');
 return lines.slice(1).map((line,i)=>{
    const fields=line.split(',').map(s=>s.trim());
    const [sensor,id,raw]=fields,k=channels.indexOf(sensor);
    const invalid=why=>{throw Error('第 '+(i+2)+' 行 · '+why)};
    if(fields.length!==3||k<0)invalid('请检查传感器名和列数。');
    if(!/^[1-9]\d{0,9}$/.test(id)||Number(id)>0xffffffff)invalid('序号超出范围。');
    const digits=k===2?2:1,base=digits===2?100:10;
    let v=-32768;
    if(raw!==''){
       const match=/^(-?)(\d{1,4})(?:\.(\d{1,2}))?$/.exec(raw);
       if(!match||(match[3]||'').length>digits)invalid('请检查数值和小数位数。');
       v=(match[1]?-1:1)*(Number(match[2])*base+Number((match[3]||'').padEnd(digits,'0')));
       if(v<(k===0?-9999:0)||v>(k===1?1000:9999))invalid(labels[k]+'超出范围。');
    }
    const src=[scene.state.meter,...scene.state.extra].find(s=>s.kind===k);
    const slot=Number(id),minute=(src.first+(src.data.length+slot-1)*src.step)%1440;
    const two=n=>String(n).padStart(2,'0');
    return {k,slot,v,time:two(Math.floor(minute/60))+':'+two(minute%60),
      text:v===-32768?'缺测':(v/base).toFixed(digits)+' '+units[k]};
 });
}
function toggleFeed(open){
 cancel();
 by('feedToggle').setAttribute('aria-expanded',open);
 by('feedToggle').textContent=open?'收起回放':'采样回放';
 by('replay').hidden=!open;
 document.body.classList.toggle('replaying',open);
 fit();
}
function drawFeed(note){
 const n=records.length,done=n===cursor;
 by('feedCount').textContent=cursor+' / '+n;
 by('feedBar').max=n;by('feedBar').value=cursor;
 by('feedStep').disabled=by('feedBatch').disabled=done;
 by('feedBatch').textContent=done?'已完成':'下一组 · '+Math.min(3,n-cursor)+' 条';
 by('feedNote').textContent=note;
 const rows=by('feedRows');
 rows.replaceChildren();
 const start=Math.max(0,Math.min(n-5,cursor-3));
 for(let i=start;i<Math.min(start+5,n);i++){
    const r=records[i],b=document.createElement('button');
    b.type='button';b.className='packet';
    b.dataset.kind=r.k;
    b.dataset.state=i===cursor?'next':i>cursor?'pending':r.status;
    const status=i===cursor?'下一条':i>cursor?'等待':r.note;
    for(const text of [r.time,labels[r.k]+' #'+r.slot,r.text,status]){
       const span=document.createElement('span');
       span.textContent=text;b.append(span);
    }
    b.title=labels[r.k]+' #'+r.slot+' · '+r.time+' · '+r.text+' · '+status+'，查看曲线';
    b.setAttribute('aria-label',b.title);
    b.onclick=()=>{cancel();api.desk_sensor(r.k);paint()};
    rows.append(b);
 }
}
function restartFeed(){
 ++importId;
 cursor=0;
 by('feedError').hidden=true;
 drawFeed('按到达顺序手动推进，点选下方样本查看曲线。');
}
function advanceFeed(count){
 cancel();
 if(![2,4,5].includes(api.desk_info(0)))api.desk_show(4);
 const end=Math.min(records.length,cursor+count);
 const report=[];
 while(cursor<end){
    const r=records[cursor++],lastSlot=api.feed_last(r.k)>>>0;
    const rc=api.feed_apply(r.k,r.slot,r.v);
    const lost=r.slot-lastSlot-1,gap=r.v===-32768;
    const action=lost>0?'跳号':gap?'缺测':'写入';
    r.status=['blocked',lost>0||gap?'gap':'ok','ok','skip','blocked','skip'][rc];
    r.note=['无效',action,'已补录','重复','冲突','过期'][rc];
    const detail=rc===1&&lost>0?'漏采 '+lost+' 条'+(gap?'，本条缺测':''):r.note;
    report.push(labels[r.k]+' '+detail);
 }
 paint();
 drawFeed(report.join(' · '));
}
function initFeed(){
 records=parseTrace(demoTrace);
 by('feedToggle').hidden=false;
 by('feedToggle').onclick=()=>toggleFeed(by('replay').hidden);
 by('feedStep').onclick=()=>advanceFeed(1);
 by('feedBatch').onclick=()=>advanceFeed(3);
 by('feedAgain').onclick=reset;
 by('feedExample').onclick=()=>{
    records=parseTrace(demoTrace);
    by('feedSource').textContent='内置样本';
    reset();
 };
 by('feedOpen').onclick=()=>by('feedFile').click();
 by('feedFile').onchange=async ev=>{
    const f=ev.target.files[0];
    ev.target.value='';
    if(!f)return;
    const id=++importId;
    try{
       if(f.size>65536)throw Error('文件不能超过 64 KiB。');
       const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
       if(id!==importId)return;
       const next=parseTrace(text);
       records=next;
       by('feedSource').textContent=f.name;
       reset();
    }catch(e){
       if(id!==importId)return;
       by('feedError').textContent='未导入 · '+(e instanceof TypeError?'请使用 UTF-8 文件。':e.message);
       by('feedError').hidden=false;
    }
 };
 if(window.parent===window&&!scene.state.compare)toggleFeed(true);
}
