// Exercise the WebAssembly binary embedded in the actual release file.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||require('node:path').join(__dirname,'../sim/ShoreUI.html'),'utf8');
assert(!html.includes('@@WASM@@'));
const script=html.split('<script>')[1].split('</script>')[0];
new Function(script); // syntax check, no DOM required
const profiles=JSON.parse(script.match(/const profiles=(.*);/)[1]);
const mod=new WebAssembly.Module(Buffer.from(script.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
assert.deepEqual(WebAssembly.Module.imports(mod),[]);
const e=new WebAssembly.Instance(mod,{}).exports;
e._initialize();
function point(x,y,d){e.touch(Math.round(x),Math.round(y),d);e.tick(24)}
function tap(x,y){point(x,y,1);point(x,y,0)}
function swipe(x,y,xx){point(x,y,1);point(xx,y,1);point(xx,y,0)}
// Check horizontal motion independently of vertical movement with the tide.
function diskX(minute,bay){
 const pixels=new Uint16Array(e.memory.buffer,e.preview(minute,bay),128*45);
 let sum=0,count=0;
 for(let i=0;i<pixels.length;i++){
    const c=pixels[i],x=i%128;
    if(x>=32 && x<92 && (c>>11)>=27 && (c>>5&63)>=54 && (c&31)>17){
       sum+=x;count++;
    }
 }
 assert(count>45,'missing sun or moon');
 return sum/count;
}
for(const bay of [0,1,2])for(const m of [719,720,1439,0]){
 const dx=diskX(m,bay)-diskX((m+1)%1440,bay);
 assert(Math.abs(dx)<2,'sudden horizontal jump at '+m);
}
const times=[365,740,1062,1320];
for(const m of times)assert(e.preview(m)>0);
let cases=0;
for(const [shape,dims] of profiles.entries())for(const [w,h] of dims){
 const round=shape===3,split=w>=256&&w*10>=h*19;
 const ptr=e.boot(w,h,round);
 assert(ptr>0);
 const colors=new Set();
 for(const m of times){
    e.set(m,60,0,0);e.tick(40);
    const frame=new Uint16Array(e.memory.buffer,ptr,w*h);
    colors.add(frame[Math.floor(w/2)+w]);
    assert(new Set(frame).size>65,'color loss or blank frame');
 }
 assert(colors.size>=3,'palette is static');
 e.set(1062,60,0,1);e.tick(20);
 const sw=split?w*.51:w;
 const y=round?h*.775:h*.81;
 const left=round?w*.21:split?w*.54:w*.05;
 const right=w-(round?w*.21:split?w*.03:w*.05);
 point(left,y,1);
 assert.equal(e.get(3),0,'scrubbing must pause playback');
 assert(e.get(0)<100,'bad left endpoint');
 point((left+right)/2,y,1);
 assert(Math.abs(e.get(0)-720)<42,'bad middle');
 point(right,y,0);
 assert(e.get(0)>1340,'bad right endpoint');
 e.set(1062,60,0,0);e.tick(30);
 tap(sw*.5,h*.41);assert.equal(e.get(3),1,'tap should resume');
 tap(sw*.5,h*.41);assert.equal(e.get(3),0);
 tap(sw*(round?.5:.15),h*(round?.12:.1));assert.equal(e.get(2),1,'tap bay');
 swipe(sw*.82,h*.38,sw*.22);assert.equal(e.get(0),1350,'next event');
 swipe(sw*.22,h*.38,sw*.82);assert.equal(e.get(0),990,'previous event');
 tap(sw*(round?.54:.935),h*(round?.90:split?.16:.10));assert.equal(e.get(1),300,'speed');
 e.set(1439,60,0,1);
 for(let i=0;i<8;i++)e.tick(125);
 assert.equal(e.get(0),0,'midnight wrap');
 e.action(0);e.tick(3000);assert.equal(e.get(0),0,'pause drift');
 const panels=new Set();
 for(let theme=0;theme<3;theme++){
    e.set(1062,60,theme,0);
    for(let wide=0;wide<=1;wide++){
       e.style(theme,wide,1);e.redraw();
       assert.deepEqual([e.get(5),e.get(6),e.get(7)],[theme,wide,1]);
       assert(e.get(8)>0&&e.get(8)<=84000,'texture allocation out of range');
       const pixels=new Uint16Array(e.memory.buffer,ptr,w*h);
       if(!wide)panels.add(pixels[w*h-1]);
       assert.notEqual(pixels[w+1],pixels[w*h-1],'empty scene');
    }
 }
 assert.equal(panels.size,3,'missing panel theme');
 e.style(0,0,0);e.redraw();
 cases++;
 console.log('OK',w,h,round?'round':'rect');
}
// Interactions that used to be interpreted as taps or swipes.
assert(e.boot(480,320,0));e.set(1062,60,0,0);e.redraw();
function status(){return [0,1,2,3,5,6,7].map(i=>e.get(i))}
const base=status();
point(315,70,1);point(165,170,0);assert.deepEqual(status(),base,'diagonal swipe');
tap(223,27);assert.deepEqual(status(),base,'empty title area');
tap(4,246);assert.deepEqual(status(),base,'gutter');
point(394,29,1);point(403,29,0);assert.deepEqual(status(),base,'released across divider');
point(380,29,1);e.cancel();e.redraw();assert.deepEqual(status(),base,'canceled press');
tap(380,29);assert.equal(e.get(3),1,'recovery after cancellation');
tap(380,29);assert.deepEqual(status(),base);
for(const view of [1,0]){
 e.touch(200,110,1);e.tick(680);e.touch(200,110,0);e.redraw();
 assert.equal(e.get(6),view,'hold to change view');
 assert.equal(e.get(3),0,'hold should not trigger click');
}
for(const theme of [1,2,0]){e.action(8);assert.equal(e.get(5),theme)}
// In panorama only, idle controls hide. The first tap consumes the wake event.
e.set(1320,1,0,1);e.style(0,1,0);e.redraw();
assert.equal(e.get(10),1);
for(let i=0;i<24;i++)e.tick(125);
assert.equal(e.get(10),0,'panorama should clear after 3 seconds');
tap(430,32);assert.equal(e.get(10),1);assert.equal(e.get(1),1,'wake tap changed speed');
tap(430,32);assert.equal(e.get(1),60);
e.tick(3200);assert.equal(e.get(10),0);
e.touch(180,140,1);e.tick(680);e.touch(180,140,0);e.redraw();
assert.equal(e.get(6),0,'long press from sleeping panorama');
assert.equal(e.get(3),1);assert.equal(e.get(10),1);
e.set(720,60,0,1);e.style(0,0,1);e.redraw();
const idle=e.get(9);
for(let i=0;i<9;i++){e.set(720,60,0,1);e.tick(100);e.redraw()}
assert.equal(e.get(9),idle,'unchanged config triggered redraw');
e.tick(125);assert.equal(e.get(0),721,'unchanged config restarted the clock');
// Count bytes sent by the simulated RGB565 flush callback, excluding initial paint.
function traffic(playing,still){
 e.set(730,1,0,playing);e.style(0,0,still);e.redraw();
 const before=e.get(9);
 for(let i=0;i<8;i++)e.tick(125);
 return (e.get(9)-before)>>>0;
}
const motion=traffic(1,0),quiet=traffic(1,1),paused=traffic(0,0);
console.log('480x320, 1x, one second, simulated flush bytes:',{motion,quiet,paused});
assert(motion>0);assert.equal(quiet,0);assert.equal(paused,0);
e.set(1439,60,0,1);e.style(0,0,1);
for(let i=0;i<8;i++)e.tick(125);
assert.equal(e.get(0),0,'still mode must keep time');
e.set(1062,60,0,0);e.style(0,0,0);
for(const args of [[127,128,0],[1024,920,0],[1025,600,0],[128,359,0],[128,160,1]])
 assert.equal(e.boot(...args),0,'invalid viewport');
for(const args of [[1024,640,0],[169,473,0],[172,320,0],[246,128,0],[809,809,1]]){
 assert(e.boot(...args));e.redraw();assert(e.get(8)>0&&e.get(8)<=84000);
}
// The narrowest supported split and both sides of the aspect ratio threshold.
for (const [w,h,timelineX] of [[255,128,128],[256,128,193],[303,160,152],[304,160,229]]){
 assert(e.boot(w,h,0));e.set(60,60,0,1);e.redraw();
 tap(timelineX,h*.8);
 assert(Math.abs(e.get(0)-720)<45 && !e.get(3),'layout breakpoint '+w+'x'+h);
}
// Use centers of the two visible button regions, also after moving into panorama.
for(const size of [128,129,159,160,200,240,360,466,480,809]){
 assert(e.boot(size,size,1));e.set(720,60,0,0);
 for(const view of [0,1]){
    e.style(0,view,0);e.redraw();
    const y=size-Math.max(16,Math.floor(size/10));
    const width=5*Math.min(22,Math.max(12,Math.floor(size/19)-2));
    tap(size/2-width*.3,y);assert.equal(e.get(3),1,'play on circle '+size);
    tap(size/2-width*.3,y);assert.equal(e.get(3),0,'pause on circle '+size);
    tap(size/2+width*.2,y);assert.equal(e.get(1),view?900:300,'speed on circle '+size);
    const prev=status();tap(1,1);assert.deepEqual(status(),prev,'outside round screen');
 }
}
e.style(0,0,0);e.set(1062,60,0,0);
const small=e.boot(128,128,1);assert(small);
e.redraw();
const chart=new Uint16Array(e.memory.buffer,small,128*128).slice(86*128,99*128);
assert(new Set(chart).size>12,'128px circle has no visible curve');
tap(64,92);assert(Math.abs(e.get(0)-720)<50,'128px circle seek');
for(let b=0;b<3;b++){
 const values=[];
 for(let m=0;m<1440;m++){
    e.set(m,60,b,0);
    const cm=e.get(4);values.push(cm);assert(cm>=0&&cm<=312);
    e.action(3);
    const delta=(1440+e.get(0)-m)%1440;
    assert(delta>0&&delta<=360);
 }
 const max=Math.max(...values),min=Math.min(...values);
 assert(max-min>170);
}
const capacity=e.memory.buffer.byteLength;
for(let i=0;i<80;i++)assert(e.boot(i%2?240:480,i%2?240:320,i%2));
assert.equal(e.memory.buffer.byteLength,capacity,'unexpected memory growth during remounts');
console.log(cases+' profiles, 4 times, 3 themes, 2 views each, gesture and size checks, 4320 simulated minutes, 80 remounts passed.');
