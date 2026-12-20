// SPDX-License-Identifier: MIT
// Rebuild trusted local C headers and compare to the standalone LVGL player.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const build=path.resolve(process.argv[2]||'build'),root=path.resolve(__dirname,'..');
const args=fs.readFileSync(path.join(build,'cc.rsp'),'utf8');
const profiles=JSON.parse(fs.readFileSync(path.join(root,'sim/ShoreUI.html'),'utf8')
    .match(/const profiles=(.*);/)[1]);
const samples=['ruler','ruler-gain','ruler-rpm'];
const mounts=['#include "shore_ruler.h"','static shore_ruler_t *m;'];
for(const tag of samples){
    const id=tag.replace('-','_');
    mounts.push('#define shore_ruler_from_project '+id+'_make',
        '#include "'+tag+'.h"','#undef shore_ruler_from_project',
        '__attribute__((export_name("'+id+'"))) int '+id+'(int r){',
        'm='+id+'_make(lv_screen_active(),r ? SHORE_ROUND : SHORE_RECT);return m!=NULL;}');
}
mounts.push('__attribute__((export_name("release"))) void release(void){lv_obj_delete(shore_ruler_object(m));}');
const cwd=fs.mkdtempSync(path.join(build,'ruler-'));
for(const tag of samples)fs.copyFileSync(path.join(root,'examples/profiles',tag+'.h'),path.join(cwd,tag+'.h'));
fs.writeFileSync(path.join(cwd,'mount.c'),mounts.join('\n'));
fs.writeFileSync(path.join(cwd,'test.rsp'),args+'\n"mount.c"\n');
execFileSync('zig',['cc','@test.rsp'],{cwd,stdio:'inherit'});
const native=require('./frame.cjs').load(path.join(cwd,'shore.wasm'));
let count=0;
for(const name of samples){
    const html=fs.readFileSync(path.join(root,'examples/demos',name+'.html'),'utf8');
    const config=JSON.parse(html.match(/id="initial">([^<]+)</)[1]);
    const data=Buffer.from(html.match(/const binary='([\w+/=]+)'/)[1],'base64');
    assert(data.equals(fs.readFileSync(path.join(build,'shore.wasm'))));
    const web=new WebAssembly.Instance(new WebAssembly.Module(data),{}).exports;
    web._initialize();
    for(const [i,group] of profiles.entries())for(const [w,h] of group){
        const round=+(i===3),a=native.boot(w,h,round),b=web.boot(w,h,round);
        assert(a&&b&&native[name.replace('-','_')](round));
        const {theme,mode,lo,hi,step,value,decimals}=config;
        assert(web.ruler_mount(theme,mode,lo,hi,step,value,decimals));
        for(const state of [0,1]){
            if(state)for(const e of [web,native]){
                const x=Math.floor(w/2),y=Math.floor(h*(round?.8:.84));
                e.touch(x,y,1);e.touch(x,y,0);
            }
            native.redraw();web.redraw();
            assert(Buffer.from(native.memory.buffer,a,w*h*2).equals(Buffer.from(web.memory.buffer,b,w*h*2)),
                [name,w,h,round,state].join('/'));
            count++;
        }
        native.release();
    }
}
console.log(count+' exported C vs HTML ruler frames match, before and after touch.');
