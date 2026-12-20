// Export exactly what LVGL flushed, no browser or npm packages needed.
const fs=require("node:fs"), z=require("node:zlib");
function be(x){const b=Buffer.alloc(4);b.writeUInt32BE(x>>>0);return b}
function chunk(id,data){
  const block=Buffer.concat([Buffer.from(id),data]);
  let sum=~0;
  for(const c of block){
    sum^=c;
    for(let j=0;j<8;j++)sum=(sum>>>1)^((sum&1)?0xedb88320:0);
  }
  return Buffer.concat([be(data.length),block,be(~sum)]);
}
function capture(e,addr,w,h,round=false){
  const buf=Buffer.alloc((w*4+1)*h),pixels=new Uint16Array(e.memory.buffer,addr,w*h);
  let offset=0;
  for(let y=0;y<h;y++){
    offset++;
    for(let x=0;x<w;x++){
      const inside=!round || (x-w/2)**2+(y-h/2)**2<=w*w/4;
      const c=inside?pixels[y*w+x]:0xffff;
      buf[offset++]=Math.round((c>>11)*255/31);
      buf[offset++]=Math.round((c>>5&63)*255/63);
      buf[offset++]=Math.round((c&31)*255/31);
      buf[offset++]=inside?255:0;
    }
  }
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",Buffer.concat([be(w),be(h),Buffer.from([8,6,0,0,0])])),chunk("IDAT",z.deflateSync(buf)),chunk("IEND",Buffer.alloc(0))]);
}
function load(path){
  const mod=new WebAssembly.Module(fs.readFileSync(path));
  const e=new WebAssembly.Instance(mod,{}).exports;
  e._initialize();
  return e;
}
module.exports={load,capture};
if(require.main===module){
  const e=load(process.argv[2]);
  for(const spec of process.argv.slice(3)){
    const [w,h,round=0,time=1062,bay=0,playing=0,theme=0,panorama=0]=spec.split('x').map(Number);
    const ptr=e.boot(w,h,round);
    if(!ptr)throw new Error('Unsupported size: '+spec);
    e.set(time,60,bay,playing);e.style(theme,panorama,0);e.redraw();
    fs.writeFileSync(spec+'.png',capture(e,ptr,w,h,round));
  }
}
