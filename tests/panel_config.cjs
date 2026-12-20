// SPDX-License-Identifier: MIT
// Compile the exported profiles against the actual board header using Zig 0.14.1.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const js=html.split('<script>')[1].split('</script>')[0];
const api=vm.runInNewContext(js.slice(js.indexOf('function panelGeometry('),js.indexOf('function initPanel('))+
  '\n({panelHeader,panelGeometry})');
const dir=fs.mkdtempSync(path.resolve('display-test-'));
const put=(name,data)=>fs.writeFileSync(path.join(dir,name),data);
put('sdkconfig.h','#define CONFIG_SHORE_DISPLAY_PROFILE 1\n');
put('shore_display.h',fs.readFileSync(path.join(__dirname,'../examples/esp32s3/main/shore_display.h')));
put('probe.c',
'#include "shore_display.h"\n'+
'int map(int x,int y){shore_display_native_touch(&x,&y);return shore_display_contains(x,y)?(x|(y<<16)):-1;}\n'+
'int get(int k){const int fields[]={WIDTH,HEIGHT,ROWS,SHORE_LCD_X,SHORE_LCD_Y,LCD_SWAP,LCD_MX,LCD_MY};return fields[k];}\n');
function compile(header,expectOK=true){
    put('shore_display_local.h',header);
    const run=spawnSync('zig',['cc','-target','wasm32-freestanding','-std=c11','-Os','-nostdlib','-Wl,--no-entry',
        '-Wl,--export=map','-Wl,--export=get','probe.c','-o','probe.wasm'],{cwd:dir,encoding:'utf8'});
    if(run.error)throw run.error;
    if(!expectOK){
        assert(run.status!==0 && run.stderr.includes('shore_display.h:') && /static assertion failed|Incomplete ST7789 profile|Generate a version/.test(run.stderr),run.stderr);
        return;
    }
    assert.equal(run.status,0,run.stderr);
    return new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(path.join(dir,'probe.wasm'))),{}).exports;
}
const base={w:135,h:240,rot:90,x:40,y:53,rows:16,round:false,bgr:true,invert:true,native:true,test:true};
let points=0;
for(const rot of [0,90,180,270])for(const round of [false,true]){
    const v=round?{...base,w:200,h:200,round:true,rot,x:9,y:11}:{...base,rot,x:13,y:24};
    const p=api.panelGeometry(v);
    const e=compile(api.panelHeader(v));
    assert.deepEqual(Array.from({length:8},(_,i)=>e.get(i)),
        [p.width,p.height,p.rows,v.x,v.y,+[90,270].includes(rot),+[90,180].includes(rot),+[180,270].includes(rot)]);
    for(let y=0;y<v.h;y++)for(let x=0;x<v.w;x++){
        const [a,b]=rot===0?[x,y]:rot===90?[v.h-1-y,x]:rot===180?[v.w-1-x,v.h-1-y]:[y,v.w-1-x];
        const outside=round&&((2*a-p.width)**2+(2*b-p.height)**2>p.width**2);
        assert.equal(e.map(x,y),outside?-1:a|(b<<16));points++;
    }
    for(const [x,y] of [[-1,0],[0,-1],[v.w,0],[0,v.h],[4095,4095]])assert.equal(e.map(x,y),-1);
}
const header=api.panelHeader(base);
for(const [a,b] of [['FORMAT 1','FORMAT 9'],['ROWS 16','ROWS 3'],['ROT 90','ROT 45'],['X 40','X -1'],
    ['Y 53','Y 106'],['ROUND 0','ROUND 1'],['W 135','W 300'],['BGR 1','BGR 2'],['#define SHORE_LCD_TEST 1','']]){
    assert(header.includes(a));compile(header.replace(a,b),false);
}
for(const name of ['probe.c','probe.wasm','shore_display.h','shore_display_local.h','sdkconfig.h'])
    fs.unlinkSync(path.join(dir,name));
fs.rmdirSync(dir);
console.log(points+' native touch projections, 8 browser-to-C configurations and 9 compile-time rejections passed.');
