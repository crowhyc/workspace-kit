'use strict';
// A single UTF-8, uncompressed ZIP for the small generated text templates only.
function packWorkspace(files) {
  const encoder=new TextEncoder();
  const out=[], central=[];
  const bytes=n=>new Uint8Array(n);
  const count=Object.keys(files).length;
  if(count>500)throw Error('模板文件过多');
  function u16(arr,at,x){new DataView(arr.buffer).setUint16(at,x,true);}
  function u32(arr,at,x){new DataView(arr.buffer).setUint32(at,x,true);}
  let offset=0,csize=0;
  for(const [name,body] of Object.entries(files)){
    if(name.startsWith('/')||name.includes('\\')||name.split('/').some(p=>p.startsWith('.')||!p))throw Error('不支持的路径');
    const path=encoder.encode('my-workspace/'+name),data=encoder.encode(body);
    if(path.length>65535 || data.length>2e6)throw Error('模板过大');
    let crc=0xffffffff;
    for(const x of data) {
      crc^=x;
      for(let b=0;b<8;b++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    crc=(~crc)>>>0;
    const h=bytes(30),c=bytes(46);
    u32(h,0,0x04034b50);u16(h,4,20);u16(h,6,0x0800);u16(h,12,0x21);
    u32(h,14,crc);u32(h,18,data.length);u32(h,22,data.length);u16(h,26,path.length);
    u32(c,0,0x02014b50);u16(c,4,20);c.set(h.subarray(4),6);u32(c,42,offset);
    out.push(h,path,data);central.push(c,path);
    offset+=30+path.length+data.length;csize+=46+path.length;
  }
  const end=bytes(22);u32(end,0,0x06054b50);u16(end,8,count);u16(end,10,count);u32(end,12,csize);u32(end,16,offset);
  return new Blob([...out,...central,end],{type:'application/zip'});
}
if(typeof module==='object')module.exports=packWorkspace;
