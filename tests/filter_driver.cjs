// SPDX-License-Identifier: MIT
// Compile a trusted lab export together with the exact ESP32 example read path.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const header=path.resolve(process.argv[2]||path.join(root,'examples/profiles/filter.h'));
const work=path.resolve(process.argv[3]||'build');
fs.mkdirSync(work,{recursive:true});
const cwd=fs.mkdtempSync(path.join(work,'touch-test-'));
const src=fs.readFileSync(path.join(root,'examples/esp32s3/main/main.c'),'utf8');
const part=(first,last)=>{
    const a=src.indexOf(first),b=src.indexOf(last,a);
    assert(a>=0&&b>a);return src.slice(a,b);
};
const reader=part('#ifdef CONFIG_SHORE_TOUCH_FILTER','static i2c_master_dev_handle_t ft;')+
    part('static void pointer_read(','static void add_touch(');
fs.writeFileSync(path.join(cwd,'reader.inc'),reader);
fs.copyFileSync(header,path.join(cwd,'shore_filter_local.h'));
for(const cal of [0,1])for(const filter of [0,1]){
    const file='reader-'+cal+filter+'.wasm';
    execFileSync('zig',['cc','-O2','-target','wasm32-wasi','-mexec-model=reactor','-std=c11',
        '-Wall','-Wextra','-Werror','-I'+cwd,'-I'+path.join(root,'include'),
        ...(cal?['-DCONFIG_SHORE_CALIBRATE=1']:[]),...(filter?['-DCONFIG_SHORE_TOUCH_FILTER=1']:[]),
        path.join(root,'src/touch.c'),path.join(root,'src/touch_filter.c'),
        path.join(root,'tests/filter_driver.c'),'-o',file],{cwd,stdio:'inherit'});
    const e=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(path.join(cwd,file))),{}).exports;
    e._initialize();
    assert.equal(e.board_test(),0,'driver assertion line, calibration='+cal+', filter='+filter);
}
console.log('Driver C: four configurations, mapped pixels, calibration bypass, cancellation, bus fault, multitouch and release recovery passed.');
