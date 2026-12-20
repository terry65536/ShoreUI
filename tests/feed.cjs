// SPDX-License-Identifier: MIT
// Compare the live LVGL feed with an independent, absolute-time window.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const mod=new WebAssembly.Module(Buffer.from(html.match(/atob\('([\w+/=]+)'\)/)[1],'base64'));
const sizes=JSON.parse(html.match(/const profiles=(.*);/)[1])
   .flatMap((list,s)=>list.map(([w,h])=>[w,h,+(s===3)]));
const e=new WebAssembly.Instance(mod,{}).exports;
e._initialize();
const missing=-32768,max=0xffffffff;
let tested=0,updates=0,peak=0,stats=[0,0,0,0,0,0];
for(const [w,h,round] of sizes){
    assert(e.boot(w,h,round));
    e.set(1062,60,0,0);
    assert.equal(e.feed_apply(0,1,100),0);
    const state=[];
    for(let k=0;k<3;k++){
        const data=[102,missing,103],index=k===1?0:2,step=[5,7,15][k];
        state.push({data,index,step,last:0});
        new Int16Array(e.memory.buffer,e.meter_data(),3).set(data);
        const args=[k,0,1430,step,3,index,+(k===1)];
        assert(k?e.desk_add(...args):e.desk_open(...args,61,3500,1,0));
        assert.equal(e.feed_last(k),0);
        if(!k)assert.equal(e.feed_apply(1,1,507),0);
    }
    assert(e.desk_show(4));e.redraw();e.take_regions();
    function accept(k,id,v){
        const s=state[k];
        if(!s||!id||(v!==missing&&(v<(k===0?-9999:0)||v>(k===1?1000:9999))))return 0;
        if(id>s.last){
            const ahead=id-s.last;
            const oldSize=s.data.length;
            const latest=s.index===oldSize-1;
            s.data=s.data.concat(Array(Math.min(96,ahead-1)).fill(missing),v).slice(-96);
            s.index=latest?s.data.length-1:Math.max(0,s.index-Math.max(0,oldSize+ahead-96));
            s.last=id;
            return 1;
        }
        const i=s.data.length-1+id-s.last;
        if(i<0)return 5;
        if(s.data[i]===v)return 3;
        if(s.data[i]!==missing)return 4;
        s.data[i]=v;
        return 2;
    }
    function send(k,id,v,render=false){
        const expected=accept(k,id,v);
        assert.equal(e.feed_apply(k,id,v),expected,[k,id,v].join('/'));
        tested++;stats[expected]++;
        if(render){
            e.redraw();
            const regions=e.take_regions();
            if(expected!==1&&expected!==2)assert.equal(regions,0,'unsolicited redraw');
            else{
                assert(regions>0&&regions<128);
                const rects=new Uint16Array(e.memory.buffer,e.regions(),4*regions);
                let area=0;
                for(let i=0;i<rects.length;i+=4)area+=(rects[i+2]-rects[i]+1)*(rects[i+3]-rects[i+1]+1);
                peak=Math.max(peak,area/(w*h));
                assert(area<=w*h*.34);
                updates++;
            }
        }
        if(!state[k])return;
        const {last,data,index,step}=state[k];
        const minute=(1430+(3+last-data.length+index)*step)%1440;
        assert.equal(e.feed_last(k)>>>0,last);
        const check=[data.length,index,minute,data[index],data.filter(v=>v!==missing).length,...data];
        for(let i=0;i<check.length;i++)assert.equal(e.feed_info(k,i),check[i],'quantity '+k+' field '+i);
    }
    for(const [k,id,v] of [[3,1,2],[-1,1,2],[1,0,1],[2,1,-1],[1,1,1001],[0,1,-10000],
      [0,1,-9999],[0,3,9999],[2,1,9999],[1,1,missing],[0,2,-42],[0,2,-42],[0,2,450],
      [0,3,missing],[2,1,10000],[1,1,missing],[1,1,1000],[0,3,2147483647]])send(k,id,v,true);
    for(let i=0;i<270;i++){
        const k=i%3,s=state[k],id=s.last+(i%5===1?-1:i%7===1?-18:i%9===0?4:2);
        if(id>0)send(k,id,i%11===0?missing:i*3);
    }
    for(const k of [0,1,2]){
        for(const delta of [95,96,97,3000000000])send(k,state[k].last+delta,42);
        for(const [id,val] of [[max,0],[max-95,33],[max-96,45],[max,0],[max,22],[1,11],[0,1]])send(k,id,val);
    }
}
assert(stats.every(Boolean));
console.log(sizes.length+' screens, '+tested+' packets, result counts '+stats.join('/')+
    ', '+updates+' partial updates (max '+(peak*100).toFixed(1)+'%), no writes on rejection.');
