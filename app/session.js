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
      focus:{x:.5,y:.5}
    }
  }
  function zoom(target,value){
    return target==='body'?Framing.clamp(value,.3,1):Framing.clamp(value,1,4)
  }
  function adapt(s,key){
    if(key!=='lcd')return 'cover'
    if(s.fit!=='auto')return s.fit
    const pic=(s.pair?s.photos.lcd:s.photos.main).image
    const p=Framing.place(s,...Framing.size(s,1000)).screen
    return Math.abs(Math.log((pic.width/pic.height)/(p.w/p.h)))>.58?'contain':'cover'
  }
  return {newState,bodyView,fresh,zoom,adapt}
})()
