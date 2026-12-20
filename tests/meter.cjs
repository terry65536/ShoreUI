// SPDX-License-Identifier: MIT
// Run against the embedded LVGL and the CSV parser of the actual offline page.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
const profiles=JSON.parse(script.match(/const profiles=(.*);/)[1]);
const mod=new WebAssembly.Module(Buffer.from(script.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
const e=new WebAssembly.Instance(mod,{}).exports;
e._initialize();
function write(list){new Int16Array(e.memory.buffer,e.meter_data(),96).set(list)}
function point(x,y,d){e.touch(Math.round(x),Math.round(y),d);e.tick(24);e.redraw()}
function tap(x,y){point(x,y,1);point(x,y,0)}
function state(){return Array.from({length:8},(_,i)=>e.meter_info(i))}
const count=()=>e.meter_info(0),index=()=>e.meter_info(1);
const coast=()=>[0,1,2,3,5,6,7].map(i=>e.get(i));
let total=0;
for(const [shape,group] of profiles.entries())for(const [w,h] of group){
    const round=shape===3,split=w>=256&&w*10>=h*19;
    const p=e.boot(w,h,round);
    assert(p);
    e.set(1379,300,1,0);e.style(2,1,1);e.redraw();
    const saved=coast();
    for(let unit=0;unit<3;unit++){
        const data=[[ -9999,-999,-26,-1,0,12,345,999,9999],
                    [0,10,24,300,990,911,903,572,1000],
                    [0,411,389,266,243,159,97,454,9999]][unit];
        const colors=new Set();
        for(let theme=0;theme<3;theme++){
            write(data);
            assert.equal(e.meter_open(unit,theme,1430,5,9),1);
            e.redraw();
            write([0,0,0,0,0,0,0,0,0]); // input must have been copied
            const image=new Uint16Array(e.memory.buffer,p,w*h);
            colors.add(image[0]);assert(new Set(image).size>=10,'empty instrument');
            assert.equal(index(),8);assert.equal(e.meter_info(2),30);assert.equal(e.meter_info(3),data[8]);
            assert.equal(e.meter_info(4),Math.min(...data));assert.equal(e.meter_info(6),Math.max(...data));
            const left=round?w*.14:split?w*.45:w*.06,right=round?w*.86:w*.94,y=split?h*.4:h*.56;
            point(left,y,1);assert.equal(index(),0,'left edge '+w+'x'+h);
            point((left+right)/2,y,1);assert.equal(index(),4);
            point(right,y,0);assert.equal(index(),8);
            tap(left,y);assert.equal(index(),0);
            if(round){tap(1,1);assert.equal(index(),0)}
            point(w*(split?.2:.5),h*.29,1);e.cancel();e.redraw();
            assert.equal(index(),0,'cancel changed selection');
            tap(w*(split?.2:.5),h*.29);assert.equal(index(),8,'return to latest');
            e.meter_close();e.redraw();
            assert.deepEqual(coast(),saved,'state leaked to the seascape');
            total++;
        }
        assert.equal(colors.size,3);
    }
}
assert.equal(total,297);
console.log(total+' meter combinations passed: original presets × 3 quantities × 3 themes.');
// Each of 96 samples can be reached on the smallest supported circle.
e.boot(128,128,1);
write(Array.from({length:96},(_,i)=>i));
assert(e.meter_open(0,0,1439,15,96));e.redraw();
for(let i=0;i<96;i++){
    point(16+i,72,1);
    assert.equal(index(),i);assert.equal(e.meter_info(2),(1439+i*15)%1440);
}
point(111,72,0);
assert(e.meter_pick(51));
for(let i=0;i<51;i++){
    assert(e.meter_push(96+i));assert.equal(e.meter_info(3),51);
    assert.equal(index(),50-i);assert.equal(count(),96);
}
assert(e.meter_push(147));assert.equal(index(),0);assert.equal(e.meter_info(3),52);
assert(e.meter_pick(95));
for(let i=148;i<1148;i++){
    assert(e.meter_push(i));
    assert.deepEqual(state(),[96,95,(1439+i*15)%1440,i,i-95,i-47,i,1]);
}
const saved=state();
for(const args of [[3,0,0,1,1],[0,3,0,1,1],[0,0,-1,1,1],[0,0,1440,1,1],
       [0,0,0,0,1],[0,0,0,16,1],[0,0,0,1,0],[0,0,0,1,97]])assert.equal(e.meter_open(...args),0);
write([-2,0,4]);assert.equal(e.meter_open(1,0,1,1,3),0);
assert.equal(e.meter_pick(-1),0);assert.equal(e.meter_pick(96),0);
for(const bad of [-10000,10000,65536])assert.equal(e.meter_push(bad),0);
assert.deepEqual(saved,state(),'failed write destroyed valid history');
write([-1,-2]);assert(e.meter_open(0,2,0,1,2));assert.equal(e.meter_info(5),-2);
write([0]);assert(e.meter_open(1,1,10,15,1));e.redraw();
assert.equal(e.meter_push(1001),0);assert(e.meter_push(0));e.redraw();
assert.deepEqual(state(),[2,1,25,0,0,0,0,1]);
const idle=e.get(9);e.tick(5000);e.redraw();assert.equal(e.get(9),idle,'idle pixels while displaying samples');
console.log('96 positions, midnight wrap, history retention, 1,000 pushes, mean rounding, invalid writes, single and flat series passed.');
const start=script.indexOf('const sensors='),end=script.indexOf('function loadSeries(');
assert(start>=0&&end>start);
const csv=vm.runInNewContext("const two=n=>String(n).padStart(2,'0');\n"+script.slice(start,end)+
   '\n({parseSeries,parseValue,asCSV,demoSeries})');
for(let i=0;i<3;i++){
    const name=['temperature','humidity','voltage'][i]+'.csv';
    const demo=fs.readFileSync(path.join(__dirname,'../examples/data',name),'utf8');
    const parsed=csv.parseSeries(demo,i);
    assert.equal(csv.asCSV(i,parsed).trim(),demo.replaceAll('\r','').trim());
    write(parsed.data);
    assert(e.meter_open(i,0,parsed.first,parsed.step,parsed.data.length));
    assert.equal(e.meter_info(3),parsed.data.at(-1));
    e.redraw();
    const file=csv.asCSV(i,csv.demoSeries(i));
    assert.equal(csv.asCSV(i,csv.parseSeries('\ufeff'+file.replaceAll('\n','\r\n'),i)),file);
}
assert.equal(csv.parseValue('-0.1',0),-1);assert.equal(csv.parseValue('3.04',2),304);
assert.equal(csv.parseValue('100.0',1),1000);
assert.equal(csv.parseSeries('23:59,99\n00:14,97',1).step,15);
for(const invalid of ['','time,value','08:00,1','08:00,1\n08:03,2\n08:05,3',
 '08:00,2\n08:00,3','23:55,2\n24:00,4','10:10,2\n10:05,1','10:10,2\n10:30,3',
 '12:00,1.234\n12:02,1','12:00,1\n12:05,2,3','12:00,3\n12:05,=8+3',
 '00:00,1\n00:05,2e2','12:00,1\n12:05,-1','12:00,1\n12:05,100.1',
 '12:00,1\n'.repeat(97),'a'.repeat(16385)])assert.throws(()=>csv.parseSeries(invalid,1));
console.log('CSV round trips, signed decimal scaling, file bounds, monotonic timestamps and invalid input checks passed.');
