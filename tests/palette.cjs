// SPDX-License-Identifier: MIT
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const series=[184,186,192,200,202,197,194,193,190,188,194,206,211,215,209,204,206,219,223,230,231,227,224,222,216,208,216,230,235,237,241,244,249,260,262,258,246,238,231,234,240,249,253,255,249,243,242,246];
function mount(e,mode){
    e.set(1062,60,0,0);e.style(0,0,1);
    function data(k){
        const a=new Int16Array(e.memory.buffer,e.meter_data(),series.length);
        series.forEach((v,i)=>a[i]=k===0?v:k===1?792-v:430-i-Math.round(Math.sin(i*.52)*4));
    }
    if(mode===1){
        data(0);assert(e.meter_slots(0,0,480,5,series.length)&&e.meter_pick(34));
    }else if(mode===2||mode===3){
        assert(e.ruler_mount(0,0,160,320,5,235,1));if(mode===3)assert(e.keypad_open());
    }else if(mode===4)assert(e.light_set(68,4000,1,0));
    else if(mode===8)assert(e.picker_mount(0,1720,704,918,0xff886b,0xffd07e,0x50e5cf,0xb19dff));
    else if(mode!==5){
        data(0);assert(e.desk_open(0,0,480,5,48,47,0,68,4000,1,0));
        if(mode===6||mode===7){
            for(let k=1;k<=2;k++){data(k);assert(e.desk_add(k,0,480,5,48,47,0))}
            assert(e.desk_show(mode===6?4:5));
        }
    }
}
function capture(e,addr,w,h){
    e.redraw();e.take_regions();
    return Buffer.from(new Uint8Array(e.memory.buffer,addr,w*h*2));
}
function sizes(html){
    return JSON.parse(html.match(/const profiles=(.*);/)[1])
        .flatMap((list,s)=>list.map(([w,h])=>[w,h,+(s===3)]));
}
module.exports={mount,capture,sizes};
if(require.main===module){
    const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
    const wasm=new WebAssembly.Module(Buffer.from(html.match(/atob\('([\w+/=]+)'\)/)[1],'base64'));
    const e=new WebAssembly.Instance(wasm,{}).exports;e._initialize();
    const screen=sizes(html);
    screen.push([128,128,1],[128,358,0],[358,128,0],[129,129,0],[223,223,1],[1024,640,0]);
    const night=[0x171932,0xf4f3ff,0xa49dff,0xffb882],sand=[0xfff3de,0x302439,0x007667,0xab413b];
    let count=0,rejected=0;
    for(const [w,h,r] of screen)for(let mode=0;mode<9;mode++){
        const tag=[w,h,r,mode].join('/'),addr=e.boot(w,h,r);
        assert(addr);mount(e,mode);
        const frame=()=>capture(e,addr,w,h);
        const base=frame();
        assert(e.palette(1,...night));const themed=frame();
        assert(!base.equals(themed),'no change '+tag);
        for(let i=0;i<4;i++){
            const bad=night.slice();bad[i]|=0x1000000;
            assert.equal(e.palette(1,...bad),0);rejected++;
        }
        assert(frame().equals(themed),'invalid '+tag);
        assert(e.palette(1,...sand));assert(!frame().equals(themed),'second '+tag);
        assert(e.palette(1,...night));assert(frame().equals(themed),'return '+tag);
        assert(e.palette(0,0,0,0,0));assert(frame().equals(base),'restore '+tag);
        assert(!e.palette(2,...night));
        count++;
    }
    assert(e.boot(320,240,0));mount(e,2);
    assert(e.palette(1,...night)&&e.keypad_open());e.redraw();e.take_regions();
    assert(e.keypad_press(50)&&e.keypad_press(55));
    assert(e.palette(1,...sand));assert.equal(e.keypad_info(1),270);
    assert.equal(e.ruler_info(0),235);assert.equal(e.ruler_info(1),0);
    assert(e.keypad_press(10));assert.equal(e.ruler_info(0),270);assert.equal(e.ruler_info(1),1);
    e.redraw();e.take_regions();e.tick(1000);e.redraw();assert.equal(e.take_regions(),0);
    assert(e.boot(320,240,0));mount(e,1);e.redraw();e.take_regions();
    assert(e.meter_pick(7));assert(e.palette(1,...night));assert.equal(e.meter_info(1),7);
    assert(e.boot(320,240,0));mount(e,8);
    assert(e.picker_rgb(0x79c136));assert(e.picker_slot(0,1));assert(e.palette(1,...sand));
    assert.equal(e.picker_info(10),0x79c136);assert.equal(e.picker_info(3),0x79c136);
    console.log(count+' mode/size combinations, '+rejected+' rejected colors, exact preset restores, draft, history, slots and idle passed.');
}
