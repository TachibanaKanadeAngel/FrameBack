const Session=(()=>{
  const fresh=()=>({x:0,y:0,z:1})
  function bodyView(layout){
    return layout==='float'?{x:-.6,y:.45,z:.52}:{x:0,y:0,z:.81}
  }
  function newState(photos,model){
    return {
      photos,model,layout:'stack',split:.53,rotate:'auto',ratio:0,
      main:fresh(),lcd:fresh(),body:bodyView('stack'),inset:bodyView('float'),
      pair:true,backdrop:'lcd',blur:.79,color:'#d9cbb4',grain:true,soft:true,
      border:true,watermark:'classic',wmSource:'main',wmCamera:'',wmMeta:'',wmDate:true,
      paletteStrip:false,caption:'日落与月升',exif:true,fit:'auto',
      gloss:true,grid:false,hud:true,shadow:true,look:'none',lookScope:'lcd',
      lcdDelay:0,focus:{x:.5,y:.5},shutter:null,composite:null
    }
  }
  const presets={
    'live-split':()=>({
      layout:'stack',split:.5,rotate:'auto',ratio:.75,
      backdrop:'lcd',blur:.86,soft:false,border:false,
      watermark:'none',paletteStrip:false,hud:false,gloss:true,grid:false,shadow:true,
      fit:'auto',body:{x:0,y:0,z:.82},look:'none',lcdDelay:0
    }),
    'live-matte':()=>({
      layout:'stack',split:.5,rotate:'auto',ratio:.75,
      backdrop:'solid',grain:true,soft:false,border:false,
      watermark:'none',paletteStrip:false,hud:false,gloss:true,grid:false,shadow:true,
      fit:'auto',body:{x:0,y:0,z:.82},look:'none',lcdDelay:0
    }),
    'live-float':()=>({
      layout:'float',rotate:'auto',ratio:.75,border:false,
      watermark:'none',paletteStrip:false,hud:false,gloss:true,shadow:true,
      inset:bodyView('float'),look:'none',lcdDelay:0
    }),
    'cinema-film':()=>({
      layout:'stack',split:.5,rotate:'auto',ratio:.75,
      backdrop:'main',blur:.85,soft:false,border:true,
      watermark:'classic',wmSource:'main',paletteStrip:true,hud:true,gloss:true,shadow:true,
      look:'cool',lookScope:'all',body:{x:0,y:0,z:.81}
    }),
    classic:()=>({
      layout:'stack',split:.53,rotate:'auto',ratio:0,
      backdrop:'lcd',blur:.79,soft:true,border:true,
      watermark:'classic',wmSource:'main',paletteStrip:false,hud:true,gloss:true,shadow:true,
      look:'none',lookScope:'lcd',body:bodyView('stack'),lcdDelay:0
    })
  }
  function applyPreset(s,name){
    const build=presets[name]
    if(!build)return s
    Object.assign(s,build())
    return s
  }
  function zoom(target,value){
    return target==='body'?Framing.clamp(value,.3,1):Framing.clamp(value,1,4)
  }
  function adapt(s,key){
    if(key!=='lcd')return 'cover'
    if(s.fit!=='auto')return s.fit
    const pic=(s.pair?s.photos.lcd:s.photos.main).image
    const w=pic.videoWidth||pic.width||1,h=pic.videoHeight||pic.height||1
    const p=Framing.place(s,...Framing.size(s,1000)).screen
    return Math.abs(Math.log((w/h)/(p.w/p.h)))>.58?'contain':'cover'
  }
  return {newState,bodyView,fresh,zoom,adapt,applyPreset}
})()
