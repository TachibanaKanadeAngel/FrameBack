/* Multi-layer composite foreground engine.
   - sequence (motion.layer) picks one frame per time.
   - composite (this module) overlays every part at once, with events evaluated on an
     independent clock so a frozen shutter frame can still blink. */
const Components=(()=>{
  const FoxLib=typeof Fox!=='undefined'?Fox:(typeof module!=='undefined'?require('./fox.js'):null)
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
  const num=(v,d)=>Number.isFinite(v)?v:d
  function hasContent(c){
    if(!c||c.enabled===false)return false
    if(c.kind==='fox')return true
    return c.kind==='custom'&&Array.isArray(c.layers)&&c.layers.some(l=>l&&!l.hidden&&l.image)
  }
  function blinkOpen(t,times,closed=.155){
    let open=1
    for(const k of times||[]){
      if(!Number.isFinite(k))continue
      const d=Math.abs((Number(t)||0)-k)
      const u=Math.min(1,d/Math.max(.01,closed))
      open=Math.min(open,u*u*(3-2*u))
    }
    return open
  }
  /* Manual blink times plus one natural blink shortly after the shutter mark. */
  function blinkSchedule(composite,{markRel=null,seconds=Infinity}={}){
    const ev=composite?.events?.blink||{}
    let times=Array.isArray(ev.times)?ev.times.filter(t=>Number.isFinite(t)&&t>=0):[]
    const after=ev.afterShutter
    if(markRel!=null&&Number.isFinite(markRel)&&Number.isFinite(after)&&after>0){
      const at=markRel+after
      if(at<=seconds-.05){
        times=times.filter(t=>t<markRel-.25||t>at+.9)
        times.push(at)
      }
    }
    times=Array.from(new Set(times.map(t=>+t.toFixed(3)))).sort((a,b)=>a-b)
    return {times,closed:Number.isFinite(ev.closed)&&ev.closed>0?ev.closed:.155}
  }
  /* poseTime may be frozen at the shutter; eventTime keeps advancing. */
  function foxState(composite,{poseTime,eventTime,markRel=null,seconds=Infinity}={}){
    const blink=blinkSchedule(composite,{markRel,seconds})
    const open=blinkOpen(eventTime,blink.times,blink.closed)
    const f=composite?.fox||{}
    const pose=FoxLib.pose(poseTime,{wind:num(f.wind,.68),shake:num(f.shake,.38),spread:!!f.spread,blinks:[],open})
    return {pose,open,blink}
  }
  // 2D affine matrices in canvas order [a,b,c,d,e,f].
  const ident=[1,0,0,1,0,0]
  const mul=(m,n)=>[
    m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],
    m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],
    m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]
  ]
  function localMatrix(layer,ref){
    const rw=num(ref?.w??ref?.width,1),rh=num(ref?.h??ref?.height,1)
    const x=num(layer.x,0)*rw,y=num(layer.y,0)*rh
    const s=num(layer.scale,1),r=num(layer.rotation,0)
    const c=Math.cos(r)*s,si=Math.sin(r)*s
    return [c,si,-si,c,x,y]
  }
  function resolveMatrices(layers,ref){
    const byId=new Map()
    for(const l of layers)if(l&&l.id!=null)byId.set(l.id,l)
    const cache=new Map(),visiting=new Set()
    function matrix(layer){
      if(cache.has(layer))return cache.get(layer)
      if(visiting.has(layer))return ident
      visiting.add(layer)
      let m=localMatrix(layer,ref)
      const p=layer.parent!=null?byId.get(layer.parent):null
      if(p&&p!==layer)m=mul(matrix(p),m)
      visiting.delete(layer)
      cache.set(layer,m)
      return m
    }
    return layers.map(l=>({layer:l,matrix:matrix(l)}))
  }
  function drawFox(g,r,composite,pose){
    const b=FoxLib.bounds,tr=composite.transform||{}
    const scale=Math.min(r.w/b.w,r.h/b.h)*.95*num(tr.scale,1)
    if(!(scale>0))return
    const cx=r.x+r.w*(.5+num(tr.x,0)),cy=r.y+r.h*(.5+num(tr.y,0))
    g.save()
    g.translate(cx,cy)
    g.scale(scale,scale)
    g.translate(-382+pose.pan*.35,-371+pose.tilt*.25)
    g.translate(-b.cx,-b.cy)
    FoxLib.drawActor(g,pose)
    g.restore()
  }
  const planCache=new WeakMap()
  function draw(g,r,composite,env={}){
    if(!hasContent(composite)||!r||r.w<=0||r.h<=0)return null
    const poseTime=num(env.poseTime,0),eventTime=num(env.eventTime,poseTime)
    const info={kind:composite.kind,drawn:[]}
    g.save()
    g.beginPath()
    g.rect(r.x,r.y,r.w,r.h)
    g.clip()
    if(composite.kind==='fox'){
      const state=foxState(composite,{poseTime,eventTime,markRel:env.markRel??null,seconds:env.seconds??Infinity})
      drawFox(g,r,composite,state.pose)
      info.open=state.open
      info.blink=state.blink
      info.pose=state.pose
    }else{
      let plan=planCache.get(composite)
      if(!plan){
        const layers=(composite.layers||[]).filter(l=>l&&!l.hidden&&l.image)
        const ref={w:(layers[0]?.image?.width||1),h:(layers[0]?.image?.height||1)}
        if(composite.reference){
          ref.w=composite.reference.width||composite.reference.w||ref.w
          ref.h=composite.reference.height||composite.reference.h||ref.h
        }
        const ordered=layers.map((l,i)=>({l,order:num(l.z,i)})).sort((a,b)=>a.order-b.order)
        const mats=new Map(resolveMatrices(ordered.map(o=>o.l),ref).map(x=>[x.layer,x.matrix]))
        plan={ordered,ref,mats}
        planCache.set(composite,plan)
      }
      const {ordered,ref,mats}=plan
      if(!ordered.length){g.restore();return info}
      const blink=blinkSchedule(composite,{markRel:env.markRel??null,seconds:env.seconds??Infinity})
      const open=blinkOpen(eventTime,blink.times,blink.closed)
      const fit=composite.fit==='contain'?'contain':'cover'
      const baseScale=(fit==='contain'?Math.min:Math.max)(r.w/ref.w,r.h/ref.h)
      if(!(baseScale>0)){g.restore();return info}
      const tr=composite.transform||{}
      g.translate(r.x+r.w/2+num(tr.x,0)*r.w,r.y+r.h/2+num(tr.y,0)*r.h)
      g.scale(baseScale*num(tr.scale,1),baseScale*num(tr.scale,1))
      info.open=open
      info.blink=blink
      for(const {l} of ordered){
        const image=open<.5&&l.blinkImage?l.blinkImage:l.image
        const m=mats.get(l)||ident
        g.save()
        g.transform(m[0],m[1],m[2],m[3],m[4],m[5])
        g.globalAlpha=clamp(num(l.opacity,1),0,1)
        g.drawImage(image,-ref.w/2,-ref.h/2,ref.w,ref.h)
        g.restore()
        info.drawn.push({id:l.id,name:l.name||'',blinked:image===l.blinkImage&&l.blinkImage!=null})
      }
      info.layers=info.drawn.length
    }
    g.restore()
    return info
  }
  return {blinkOpen,blinkSchedule,foxState,resolveMatrices,draw,hasContent}
})()
if(typeof module!=='undefined')module.exports=Components
