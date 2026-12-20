// SPDX-License-Identifier: MIT
// Recompile the bundled trusted headers and drive the exported player's touch coordinates.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const build=path.resolve(process.argv[2]||'build'),root=path.resolve(__dirname,'..');
const args=fs.readFileSync(path.join(build,'cc.rsp'),'utf8');
const profiles=JSON.parse(fs.readFileSync(path.join(root,'sim/ShoreUI.html'),'utf8')
    .match(/const profiles=(.*);/)[1]);
const samples=['picker','picker-round'];
const mounts=['#include "shore_picker.h"','static shore_picker_t *m;'];
const cwd=fs.mkdtempSync(path.join(build,'picker-'));
for(const tag of samples){
    const id=tag.replace('-','_');
    fs.copyFileSync(path.join(root,'examples/profiles',tag+'.h'),path.join(cwd,tag+'.h'));
    mounts.push('#define shore_picker_from_project '+id+'_make',
        '#include "'+tag+'.h"','#undef shore_picker_from_project',
        '__attribute__((export_name("'+id+'"))) int '+id+'(int r){',
        'm='+id+'_make(lv_screen_active(),r ? SHORE_ROUND : SHORE_RECT);return m!=NULL;}');
}
mounts.push('__attribute__((export_name("release"))) void release(void){lv_obj_delete(shore_picker_object(m));}');
fs.writeFileSync(path.join(cwd,'mount.c'),mounts.join('\n'));
fs.writeFileSync(path.join(cwd,'test.rsp'),args+'\n"mount.c"\n');
execFileSync('zig',['cc','@test.rsp'],{cwd,stdio:'inherit'});
const native=require('./frame.cjs').load(path.join(cwd,'shore.wasm'));
let count=0;
for(const name of samples){
    const html=fs.readFileSync(path.join(root,'examples/demos',name+'.html'),'utf8');
    const {theme,hsv,slots}=JSON.parse(html.match(/id="initial">([^<]+)</)[1]);
    const data=Buffer.from(html.match(/const binary='([\w+/=]+)'/)[1],'base64');
    assert(data.equals(fs.readFileSync(path.join(build,'shore.wasm'))));
    const web=new WebAssembly.Instance(new WebAssembly.Module(data),{}).exports;
    web._initialize();
    for(const [i,group] of profiles.entries())for(const [w,h] of group){
        const round=+(i===3),a=native.boot(w,h,round),b=web.boot(w,h,round);
        assert(a&&b&&native[name.replace('-','_')](round));
        assert(web.picker_mount(theme,...hsv,...slots));
        function check(state){
            native.redraw();web.redraw();
            assert(Buffer.from(native.memory.buffer,a,w*h*2).equals(Buffer.from(web.memory.buffer,b,w*h*2)),
                [name,w,h,round,state].join('/'));
            count++;
        }
        check('initial');
        const v=web.picker_info;
        for(const [x,y,hold] of [[v(20),v(21)-v(22),0],[v(24),v(25),0],[v(32),v(33),650],[v(30),v(31),0],[v(32),v(33),0]]){
            for(const dev of [native,web]){
                dev.touch(x,y,1);
                if(hold)dev.tick(hold);
                dev.touch(x,y,0);
            }
            check([x,y,hold]);
        }
        assert.equal(v(6),1);assert.equal(v(3),v(11));
        native.release();
    }
}
console.log(count+' exported C and HTML picker frames match across wheel, brightness, save and recall.');
