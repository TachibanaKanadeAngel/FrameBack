/* Read only the exposure fields of the first JPEG EXIF segment.
   No identifying tags, thumbnails or GPS data are exported. */
function exposureInfo(bytes) {
  const d=new DataView(bytes)
  if(d.byteLength<4||d.getUint16(0)!==0xffd8)return ''
  for(let i=2;i+4<=d.byteLength;){
    if(d.getUint8(i++)!==255)break
    const marker=d.getUint8(i++)
    if(marker===255){i--;continue}
    if(marker===218||marker===217)break
    const n=d.getUint16(i),end=i+n
    if(n<2||end>d.byteLength)break
    if(marker===225 && n>=16 && d.getUint32(i+2)===0x45786966 && d.getUint16(i+6)===0){
      const base=i+8
      const order=d.getUint16(base),le=order===0x4949
      if(!le && order!==0x4d4d)break
      const u16=offset=>d.getUint16(base+offset,le)
      const u32=offset=>d.getUint32(base+offset,le)
      if(u16(2)!==42)break
      function field(table,key){
        if(!table||table<8||base+table+2>end)return
        const count=u16(table)
        for(let j=0;j<count;j++){
          const t=table+2+j*12
          if(base+t+12>end)break
          if(u16(t)!==key||u32(t+4)!==1)continue
          const type=u16(t+2),ptr=u32(t+8)
          if(type===3)return u16(t+8)
          if(type===4)return ptr
          if(type===5 && base+ptr+8<=end && u32(ptr+4))return u32(ptr)/u32(ptr+4)
        }
      }
      const exif=field(u32(4),0x8769)
      const f=field(exif,0x920a),a=field(exif,0x829d)
      const t=field(exif,0x829a),iso=field(exif,0x8827)
      const fmt=x=>Number(x.toFixed(1))
      return [f && fmt(f)+' mm', a && 'f/'+fmt(a), t && (t<.5?'1/'+Math.round(1/t):+t.toFixed(2))+' s',
        iso && 'ISO '+iso].filter(Boolean).join('   ·   ')
    }
    i=end
  }
  return ''
}
if(typeof module!=='undefined')module.exports=exposureInfo
