// SPDX-License-Identifier: MIT
// Run the ST7789 profile generator and the LVGL test card from the offline page.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const js=html.split('<script>')[1].split('</script>')[0];
const api=vm.runInNewContext(js.slice(js.indexOf('function panelGeometry('),js.indexOf('function initPanel('))+
  '\n({panelGeometry,panelInitial,panelHeader,parsePanelHeader})');
const mod=new WebAssembly.Module(Buffer.from(js.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
const e=new WebAssembly.Instance(mod,{}).exports;
e._initialize();
function point(x,y,d){e.touch(x,y,d);e.tick(24);e.redraw()}
function tap(x,y){point(x,y,1);point(x,y,0)}
const defaults={w:240,h:320,rot:90,x:0,y:0,rows:24,round:false,invert:true,bgr:false,native:true,test:true};
const list=Array.from(html.split('id="panelSize"')[1].split('</select>')[0].matchAll(/value="([0-9]+)x([0-9]+)"/g),m=>[+m[1],+m[2]]);
assert.equal(list.length,7);
list.push([200,200],[129,257]);
let total=0;
for(const [w,h] of list)for(const rot of [0,90,180,270])for(const round of w===h?[false,true]:[false]){
    const swap=rot%180!==0,width=swap?h:w,height=swap?w:h;
    const mx=(swap?320:240)-width,my=(swap?240:320)-height;
    const v={...defaults,w,h,rot,round,x:mx,y:my};
    const p=api.panelGeometry(v);
    assert.deepEqual([p.width,p.height,p.mx,p.my],[width,height,mx,my]);
    const header=api.panelHeader(v);
    assert.equal(api.panelHeader(api.parsePanelHeader('\ufeff'+header.replaceAll('\n','\r\n'))),header);
    for(const key of ['ROT '+rot,'X '+mx,'Y '+my,'ROUND '+Number(round),'TEST 1'])
        assert(header.includes('#define SHORE_LCD_'+key+'\n'));
    assert.throws(()=>api.panelHeader({...v,x:mx+1}));
    assert.throws(()=>api.panelHeader({...v,y:my+1}));
    let normal,completed;
    for(const rows of [4,16,24,48]){
        assert.equal(api.panelGeometry({...v,rows}).bytes,4*width*rows);
        const addr=e.card_boot(width,height,round,rows);assert(addr);
        const pixels=()=>new Uint16Array(e.memory.buffer,addr,width*height);
        const at=(x,y)=>pixels()[y*width+x];
        assert.equal(e.card_get(0),0);
        assert.equal(e.card_get(1),-1);
        const original=Buffer.from(e.memory.buffer,addr,width*height*2).slice();
        if(!normal)normal=Buffer.from(original);
        else assert(original.equals(normal),'strip-dependent pixels '+[width,height,round,rows]);
        const bar=Math.max(6,Math.floor(width*(round?39:58)/600));
        const colors=[0xf800,0x07e0,0x001f,0xffff,0x8410,0];
        for(let j=0;j<6;j++)
            assert.equal(at((width>>1)-3*bar+j*bar+(bar>>1),Math.floor(height*.30)),colors[j]);
        if(!round){
            const border=at(0,0);
            assert.notEqual(border,at(1,1));
            assert.equal(border,at(width-1,height-1));
        }else{
            tap(1,1);assert.equal(e.card_get(1),-1);
        }
        const pos=i=>[e.card_get(4+i)&65535,e.card_get(4+i)>>16];
        const [x,y]=pos(0);
        point(x,y,1);assert.equal(e.card_get(3),1);
        e.cancel();e.redraw();point(x,y,0);assert.equal(e.card_get(0),0);
        point(x,y,1);point(width>>1,height>>1,1);point(x,y,0);
        assert.equal(e.card_get(0),0,'drag activated target');
        for(let i=0;i<5;i++){
            const [a,b]=pos(i);
            assert(a<width&&b<height);
            tap(a,b);tap(a,b);
            assert.deepEqual([0,1,2,3].map(k=>e.card_get(k)),[(1<<(i+1))-1,a,b,0]);
        }
        assert.equal(e.card_get(9),-1);
        const done=Buffer.from(e.memory.buffer,addr,width*height*2);
        if(!completed)completed=Buffer.from(done);
        else assert(done.equals(completed),'strip-dependent completed card');
        e.card_clear();e.redraw();
        assert.equal(e.card_get(0),0);assert.equal(e.card_get(1),-1);
        assert(normal.equals(Buffer.from(e.memory.buffer,addr,width*height*2)));
        const idle=e.get(9);e.tick(2000);e.redraw();assert.equal(e.get(9),idle);
        total++;
    }
}
assert.equal(total,192);
const sample=api.panelHeader(defaults);
for(const bad of ['','#pragma once\n','a'.repeat(4097),sample+'\n#include "other.h"',
    sample.replace('ROT 90','ROT 1+89'),sample.replace('W 240','W 0240'),
    sample.replace('INVERT 1','INVERT 5'),sample.replace('FORMAT 1','FORMAT 2'),
    sample.replace('ROWS 24','ROWS 21'),sample.replace('X 0','X 1'),
    sample.replace('SHORE_LCD_W','SHORE_LCD_ABC'),sample+'#define SHORE_LCD_W 1'])
    assert.throws(()=>api.parsePanelHeader(bad));
for(const invalid of [{rot:45},{w:127},{w:241},{h:321},{h:1},{round:true},{x:-1},{rows:5},
    {rows:0},{rows:50},{test:'0'},{native:0},{w:148.1},{rot:null},{x:NaN},{rows:Infinity}])
    assert.throws(()=>api.panelHeader({...defaults,...invalid}));
assert.equal(api.panelInitial(480,320,false).fits,false);
assert.equal(api.panelInitial(240,135,false).rot,90);
assert.equal(api.panelInitial(200,200,true).round,true);
assert(!e.card_boot(240,240,0,3));assert(!e.card_boot(240,240,0,9));assert(!e.card_boot(128,240,1,4));
e.boot(240,240,0);assert.equal(e.card_get(0),-1);
console.log(total+' ST7789 profile/card combinations passed: rotation, bounds, RGB565 patches, targets, cancellation, reset, idle and DMA strip comparisons.');
