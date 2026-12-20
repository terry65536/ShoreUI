// Exercise the WebAssembly binary embedded in the actual release file.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||'build/ShoreUI.html','utf8');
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
const times=[365,740,1062,1320];
for(const m of times)assert(e.preview(m)>0);
let cases=0;
for(const [shape,dims] of profiles.entries())for(const [w,h] of dims){
 const round=shape===3,split=w*10>=h*19;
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
 cases++;
 console.log('OK',w,h,round?'round':'rect');
}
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
for(let i=0;i<80;i++)assert(e.boot(i%2?240:480,i%2?240:320,i%2));
console.log(cases+' profiles, 4 palettes each, 4320 simulated minutes, 80 remounts passed.');
