// SPDX-License-Identifier: MIT
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'shore-trace-'));
process.once('exit',()=>fs.rmSync(cwd,{recursive:true,force:true}));
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const write=(f,text)=>fs.writeFileSync(path.join(cwd,f),text);
const src=read('examples/esp32s3/main/main.c');
function part(first,last){
    const a=src.indexOf(first),b=src.indexOf(last,a);
    assert(a>=0&&b>a);return src.slice(a,b);
}
write('reader.inc',part('#ifdef CONFIG_SHORE_TOUCH_FILTER','static i2c_master_dev_handle_t ft;')+
    part('static void pointer_read(','static void add_touch('));
write('shore_filter_local.h',read('examples/profiles/filter.h'));
function compile(files,options=[]){
    const result=path.join(cwd,'check.wasm');
    execFileSync('zig',['cc','-O2','-target','wasm32-wasi','-mexec-model=reactor','-std=c11',
        '-Wall','-Wextra','-Werror','-I'+cwd,'-I'+path.join(root,'include'),...options,
        ...files.map(f=>path.join(root,f)),'-o',result],{cwd,stdio:'inherit'});
    const e=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(result)),{}).exports;
    e._initialize();return e;
}
const e=compile(['src/trace.c','src/touch_filter.c','tests/trace.c']);
assert.equal(e.trace_test(),0,'recorder boundary assertion line');
function shot(w,h,r,d,j,rows,ms){
    assert.equal(e.start(w,h,r,d,j),1);
    rows.forEach(a=>e.sample(...a));
    const addr=e.finish(ms);assert(addr);
    const mem=Buffer.from(e.memory.buffer);
    return mem.subarray(addr,mem.indexOf(0,addr)).toString('ascii');
}
const pts=read('examples/data/touch-jumps.csv').trim().split(/\r?\n/).slice(1);
const round=shot(240,240,1,2,24,pts.map((p,i)=>[i*16+Math.floor(i/3)+(i>=41?72:0),...p.split(',').map(Number)]),1396);
const tap=shot(320,240,0,0,0,[[0,160,120]],54);
const jump=shot(240,320,0,3,32,[[0,110,160],[17,109,159],[33,111,161],[53,180,230]],70);
const full=shot(236,206,0,0,120,Array.from({length:512},(_,i)=>[i*12,i%236,i%206]),6150);
const sample='I (10) ShoreUI: simulated samples\n'+round+tap+jump;
if(process.argv.includes('--fixtures')){
    for (const [file,body] of [['sample.log',sample],['long.log',full]])
        fs.writeFileSync(path.join(root,'examples/data',file),body,{flag:'wx'});
}
assert.equal(read('examples/data/sample.log').replace(/\r/g,''),sample);
assert.equal(read('examples/data/long.log').replace(/\r/g,''),full);
console.log('C recorder: boundaries, wrap, cancellation and four reproducible trace examples passed.');
for(const cal of [0,1])for(const filter of [0,1])for(const trace of [0,1]){
    const opts=[cal&&'CALIBRATE',filter&&'TOUCH_FILTER',trace&&'TRACE_ONCE'].filter(Boolean);
    const driver=compile(['src/trace.c','src/touch.c','src/touch_filter.c','tests/filter_driver.c'],
        opts.map(v=>'-DCONFIG_SHORE_'+v+'=1'));
    assert.equal(driver.board_test(),0,'pointer_read assertion line for '+opts.join(','));
}
console.log('Production read callback: all 8 combinations of calibration, filtering and recording passed.');
for(const cal of [0,1])for(const filter of [0,1]){
    const opts=['GUIDE',cal&&'CALIBRATE',filter&&'TOUCH_FILTER'].filter(Boolean);
    const driver=compile(['src/trace.c','src/guide.c','src/touch.c','src/touch_filter.c','tests/filter_driver.c'],
        opts.map(v=>'-DCONFIG_SHORE_'+v+'=1'));
    assert.equal(driver.board_test(),0,'guided pointer_read assertion line for '+opts.join(','));
}
console.log('Guided read callback: 4 combinations, bus errors, multitouch, delayed writer and stop passed.');
for(const cal of [0,1])for(const filter of [0,1]){
    const opts=['SWEEP',cal&&'CALIBRATE',filter&&'TOUCH_FILTER'].filter(Boolean);
    const driver=compile(['src/sweep.c','src/touch.c','src/touch_filter.c','tests/filter_driver.c'],
        opts.map(v=>'-DCONFIG_SHORE_'+v+'=1'));
    assert.equal(driver.board_test(),0,'sweep pointer_read assertion line for '+opts.join(','));
}
console.log('Coverage read callback: 4 combinations, discarded contacts, no interpolation, completion signalled once.');
write('sdkconfig.h','#define CONFIG_SHORE_DISPLAY_PROFILE 1\n');
write('shore_display_local.h',read('examples/profiles/test-240x135.h')
    .replace('LCD_W 135','LCD_W 240').replace('LCD_X 40','LCD_X 0')
    .replace('LCD_Y 53','LCD_Y 0').replace('LCD_ROUND 0','LCD_ROUND 1'));
const roundCheck=compile(['src/touch.c','src/trace.c','tests/round.c']);
assert.equal(roundCheck.round_test(),0,'round inclusion assertion line');
console.log('57,600 pixels: panel boundary, calibrated input and recorder agree.');
