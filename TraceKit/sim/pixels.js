function rgb565Pixels(data,view){
 const out=data.data;
 for(let i=0,j=0;i<view.length;i++){
   const v=view[i],r=v>>11,g=v>>5&63,b=v&31;
   out[j++]=(r<<3)|(r>>2);out[j++]=(g<<2)|(g>>4);out[j++]=(b<<3)|(b>>2);out[j++]=255;
 }
}
