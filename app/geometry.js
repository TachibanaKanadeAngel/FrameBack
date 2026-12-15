/* All editor, pointer and export geometry is expressed in output pixels. */
const Framing = (() => {
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
  const rect=(x,y,w,h)=>({x,y,w,h})
  function size(state, requested, even=false){
    let ratio=state.ratio
    if(!ratio) ratio=state.layout==='side'?1.5:state.layout==='float'?1:0.8
    const limit=Math.min(requested,6144,6144*ratio,Math.sqrt(16000000*ratio))
    const round=n=>even?2*Math.floor(n/2):Math.round(n)
    return [round(limit),round(limit/ratio)]
  }

  function watermarkKind(s){
    if(s.watermark)return s.watermark
    return s.border?'classic':'none'
  }

  function place(s,w,h) {
    const unit=Math.min(w,h)
    const wm=watermarkKind(s)
    const margin=wm==='classic'?unit*.036:wm==='studio'?unit*.034:wm==='film'?unit*.032:wm==='frost'?unit*.046:0
    const header=wm==='film'?unit*.056:wm==='frost'?unit*.014:0
    const footer=wm==='classic'?unit*.087:wm==='studio'?unit*.122:wm==='film'?unit*.072:wm==='frost'?unit*.112:0
    const radius=wm==='frost'?unit*.026:0
    const art=rect(margin,margin+header,w-margin*2,h-margin*2-header-footer)
    const main={...art}, back={...art}
    if(s.layout==='stack'){
      back.h=art.h*s.split
      main.y+=back.h
      main.h-=back.h
    }else if(s.layout==='side'){
      back.w=art.w*s.split
      main.x+=back.w
      main.w-=back.w
    }
    const m=s.model
    const float=s.layout==='float'
    const turn=s.rotate==='vertical'||(s.rotate==='auto' && !float && m.width>m.height && back.h/back.w>1.12)
    const bw=turn?m.height:m.width,bh=turn?m.width:m.height
    const view=float && s.inset?s.inset:s.body
    const scale=Math.min(back.w/bw,back.h/bh)*view.z
    const body=rect(back.x+(back.w-bw*scale)*(.5+view.x*.5),
      back.y+(back.h-bh*scale)*(.5+view.y*.5),bw*scale,bh*scale)
    const [x,y,a,b]=m.window
    const local=turn?[y,m.width-x-a,b,a]:m.window
    const screen=rect(body.x+local[0]*scale,body.y+local[1]*scale,local[2]*scale,local[3]*scale)
    return {art,main,back,body,turn,screen,scale,margin,header,footer,wm,radius}
  }

  /* Source rectangles avoid off-screen drawing on very wide panoramas. */
  const mediaWidth=m=>(m && (m.videoWidth||m.width))||1
  const mediaHeight=m=>(m && (m.videoHeight||m.height))||1
  function crop(photo,area,view,fit){
    const w=mediaWidth(photo),h=mediaHeight(photo)
    const scale=(fit==='contain'?Math.min:Math.max)(area.w/w,area.h/h)*view.z
    const sw=Math.min(area.w/scale,w),sh=Math.min(area.h/scale,h)
    const dx=area.w-sw*scale,dy=area.h-sh*scale
    return [(w-sw)*(.5-.5*view.x),(h-sh)*(.5-.5*view.y),sw,sh,
      area.x+dx*(.5+.5*view.x), area.y+dy*(.5+.5*view.y),sw*scale,sh*scale]
  }
  function pan(view,dx,dy,area,image,fit){
    const iw=mediaWidth(image),ih=mediaHeight(image)
    const zoom=(fit==='contain'?Math.min:Math.max)(area.w/iw,area.h/ih)*view.z
    const next=(p,d,free)=>Math.abs(free)<.5?p:clamp(p+d*2/Math.abs(free),-1,1)
    view.x=next(view.x,dx,area.w-iw*zoom)
    view.y=next(view.y,dy,area.h-ih*zoom)
  }
  const inside=(r,x,y)=>x>=r.x && y>=r.y && x<=r.x+r.w && y<=r.y+r.h
  function hit(p,x,y){
    if(inside(p.screen,x,y))return 'lcd'
    if(inside(p.body,x,y))return 'body'
    if(inside(p.main,x,y))return 'main'
    return inside(p.back,x,y)?'body':null
  }
  function calibrate([left,top,width,height],m){
    const x=clamp(left,0,97),y=clamp(top,0,97)
    return [x*m.width,y*m.height,clamp(width,3,100-x)*m.width,clamp(height,3,100-y)*m.height].map(n=>n/100)
  }
  return {place,crop,pan,hit,calibrate,clamp,size,watermarkKind}
})()
if(typeof module!=='undefined')module.exports=Framing
