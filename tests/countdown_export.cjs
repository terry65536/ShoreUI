// SPDX-License-Identifier: MIT
// Run with trusted local exports after the simulator build.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const build=path.resolve(process.argv[2]||'build'),root=path.resolve(__dirname,'..');
const args=fs.readFileSync(path.join(build,'cc.rsp'),'utf8');
const profiles=JSON.parse(fs.readFileSync(path.join(root,'sim/ShoreUI.html'),'utf8')
    .match(/const profiles=(.*);/)[1]);
const samples=[['countdown',path.join(root,'examples/profiles'),path.join(root,'examples/demos')]];
if(process.argv[3]){
    const extra=path.resolve(process.argv[3]);
    for(const name of ['focus','amber-countdown'])samples.push([name,extra,extra]);
}
const cwd=fs.mkdtempSync(path.join(build,'countdown-'));
const src=['#include "shore_countdown.h"','static shore_countdown_t *m;'];
samples.forEach(([tag,headers],i)=>{
    fs.copyFileSync(path.join(headers,tag+'.h'),path.join(cwd,tag+'.h'));
    src.push('#define shore_countdown_from_project create_'+i,
        '#include "'+tag+'.h"','#undef shore_countdown_from_project',
        '__attribute__((export_name("mount'+i+'"))) int mount'+i+'(int r){',
        'm=create_'+i+'(lv_screen_active(),r?SHORE_ROUND:SHORE_RECT);return m!=NULL;}');
});
src.push('__attribute__((export_name("release"))) void release(void){lv_obj_delete(shore_countdown_object(m));}');
fs.writeFileSync(path.join(cwd,'mount.c'),src.join('\n'));
fs.writeFileSync(path.join(cwd,'test.rsp'),args+'\n"mount.c"\n');
execFileSync('zig',['cc','@test.rsp'],{cwd,stdio:'inherit'});
const native=require('./frame.cjs').load(path.join(cwd,'shore.wasm'));
let count=0;
samples.forEach(([tag,headers,htmls],i)=>{
    const html=fs.readFileSync(path.join(htmls,tag+'.html'),'utf8');
    const cfg=JSON.parse(html.match(/id="initial">([^<]+)</)[1]);
    const binary=Buffer.from(html.match(/const binary='([\w+/=]+)'/)[1],'base64');
    assert(binary.equals(fs.readFileSync(path.join(build,'shore.wasm'))));
    const web=new WebAssembly.Instance(new WebAssembly.Module(binary),{}).exports;
    web._initialize();
    for(const [index,group] of profiles.entries())for(const [w,h] of group){
        const round=+(index===3),a=native.boot(w,h,round);
        native.set(1062,60,0,0);
        assert(a&&native['mount'+i](round));
        const b=web.countdown_boot(w,h,round,cfg.theme,cfg.seconds);
        assert(b);
        if(cfg.palette)assert(web.palette(1,...cfg.palette));
        for(let step=0;step<6;step++){
            for(const e of [native,web]){
                if(step===1||step===2||step===3||step===4){
                    const key=step===3?2:1;
                    const xy=[web.countdown_info(11+2*key),web.countdown_info(12+2*key)];
                    e.touch(...xy,1);e.touch(...xy,0);
                }
                if(step===1)e.tick(3456);
                if(step===5)e.tick(3600000);
                e.redraw();
            }
            const raw=(e,p)=>Buffer.from(e.memory.buffer,p,w*h*2);
            assert.ok(raw(native,a).equals(raw(web,b)),[tag,w,h,round,step].join('/'));
            count++;
        }
        native.release();
    }
});
console.log('Countdown exports:',count,'matching RGB565 frames from',samples.length,'header / HTML pairs.');
