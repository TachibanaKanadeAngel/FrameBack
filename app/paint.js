const Paper = (()=>{
  const isVideo=el=>!!(el && 'videoWidth' in el)
  const ready=el=>!!(el && (el.videoWidth>0 || el.width>0) && (!('readyState' in el) || el.readyState>=2))
  // Shutter freeze: active only on a single live video, after the marked frame.
  function shutterView(s){
    if(!s||s._shutterDisabled)return null
    const cfg=Timeline.shutterConfig(s)
    if(!cfg||!cfg.valid||cfg.mode==='sync'||!s.shutter?.frame)return null
    const now=s._shutterNow!=null?s._shutterNow:(s.photos.main.video?.currentTime??-Infinity)
    if(!(now>=cfg.markSec-1e-3))return null
    return {cfg,lcd:cfg.mode==='lcd',main:cfg.mode==='main',frame:s.shutter.frame}
  }
  function lcdImage(s){
    const sv=shutterView(s)
    if(sv?.lcd)return sv.frame
    if(!s.pair && Math.abs(s.lcdDelay||0)>.01 && ready(s.photos.main.delayImage)){
      return s.photos.main.delayImage
    }
    return (s.pair?s.photos.lcd:s.photos.main).image
  }
  function mainImage(s){
    const sv=shutterView(s)
    if(sv?.main)return sv.frame
    return s.photos.main.image
  }
  function snapshot(src,maxSide=2048){
    const w=src?.videoWidth||src?.width||1,h=src?.videoHeight||src?.height||1
    const k=Math.min(1,maxSide/Math.max(w,h))
    const c=surface(Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k)))
    const g=c.getContext('2d')
    g.imageSmoothingQuality='high'
    try{g.drawImage(src,0,0,c.width,c.height)}catch{}
    return c
  }
  function compositeState(s){
    if(!s||s._compositeDisabled)return null
    const c=s.composite
    if(!c||typeof Components==='undefined'||!Components.hasContent(c))return null
    return c
  }
  /* Pose may freeze with the shutter; blink events always run on the output clock. */
  function actorClocks(s){
    const c=compositeState(s)
    if(!c)return null
    const p=s.photos?.main
    const isVid=p?.kind==='video'
    let eventTime
    if(Number.isFinite(s._clockNow))eventTime=Math.max(0,s._clockNow)
    else if(isVid)eventTime=Math.max(0,(p.video?.currentTime??0)-(p.trimStart??0))
    else eventTime=Math.max(0,Number(s._actorPreviewTime)||0)
    const cfg=Timeline.shutterConfig(s)
    const markRel=cfg&&cfg.valid?Math.max(0,cfg.markSec-cfg.t0):null
    const target=c.target||'main'
    const frozen=markRel!=null&&cfg.mode!=='sync'&&eventTime>=markRel-1e-3
    let poseTime=eventTime
    if(frozen&&((target==='lcd'&&cfg.mode==='lcd')||(target==='main'&&cfg.mode==='main')||target==='art'))poseTime=markRel
    return {eventTime,poseTime,markRel,seconds:cfg&&cfg.valid?cfg.seconds:null,frozen}
  }
  function drawComposite(g,r,s){
    const c=compositeState(s)
    if(!c)return null
    const clk=actorClocks(s)
    if(!clk)return null
    return Components.draw(g,r,c,{poseTime:clk.poseTime,eventTime:clk.eventTime,markRel:clk.markRel,seconds:clk.seconds??Infinity})
  }
  function surface(w,h){
    const c=document.createElement('canvas')
    c.width=Math.max(1,Math.ceil(w))
    c.height=Math.max(1,Math.ceil(h))
    return c
  }
  function resizeSurface(c,w,h){
    const cw=Math.max(1,Math.ceil(w)),ch=Math.max(1,Math.ceil(h))
    if(!c)return surface(cw,ch)
    if(c.width!==cw || c.height!==ch){c.width=cw;c.height=ch}
    else c.getContext('2d').clearRect(0,0,cw,ch)
    return c
  }
  function box(g,r,fill){
    g.fillStyle=fill
    g.fillRect(r.x,r.y,r.w,r.h)
  }
  function mask(g,r,radius=0){
    g.beginPath()
    g.roundRect(r.x,r.y,r.w,r.h,radius)
    g.clip()
  }
  const lookFilters={
    none:'',
    warm:'contrast(1.04) saturate(1.12) sepia(0.14)',
    cool:'contrast(1.06) saturate(0.92) hue-rotate(-6deg)',
    mono:'grayscale(1) contrast(1.14) brightness(1.02)',
    airy:'brightness(1.07) contrast(0.92) saturate(0.94)'
  }
  const lookTints={
    warm:'rgba(255,192,118,.09)',
    cool:'rgba(82,146,198,.10)',
    airy:'rgba(232,246,244,.12)'
  }
  function photo(g,src,r,view,mode,look='none') {
    if(!ready(src))return
    const f=lookFilters[look]
    const hasFilter='filter' in g
    if(f && hasFilter){
      g.save()
      g.filter=f
      g.drawImage(src,...Framing.crop(src,r,view,mode))
      g.restore()
    }else{
      g.drawImage(src,...Framing.crop(src,r,view,mode))
      if(look==='mono'){
        g.save()
        g.globalCompositeOperation='saturation'
        box(g,r,'#808080')
        g.restore()
      }
    }
    if(lookTints[look])box(g,r,lookTints[look])
    if(look==='mono'){
      const vig=g.createRadialGradient(r.x+r.w/2,r.y+r.h/2,Math.min(r.w,r.h)*.28,r.x+r.w/2,r.y+r.h/2,Math.max(r.w,r.h)*.74)
      vig.addColorStop(0,'rgba(0,0,0,0)')
      vig.addColorStop(1,'rgba(0,0,0,.22)')
      box(g,r,vig)
    }
  }
  const backgrounds=new WeakMap()
  const washPool=[null,null,null]
  let lastWash=null
  function wash(src,strength){
    if(!ready(src))return surface(2,2)
    const live=isVideo(src)
    if(!live){
      const prev=backgrounds.get(src)
      if(prev?.strength===strength)return prev.image
    }else if(lastWash && lastWash.src===src && lastWash.strength===strength && Math.abs((lastWash.time??-1)-(src.currentTime??-2))<1e-4 && washPool[2]){
      return washPool[2]
    }
    const sw=src.videoWidth||src.width||1,sh=src.videoHeight||src.height||1
    const a=sw/sh
    const edge=14+Math.round(210*(1-strength)**2)
    const make=live?(i,w,h)=>(washPool[i]=resizeSurface(washPool[i],w,h)):(_,w,h)=>surface(w,h)
    const first=make(0,Math.min(edge*a,edge),Math.min(edge/a,edge))
    const k=first.getContext('2d')
    k.imageSmoothingQuality='high'
    k.drawImage(src,0,0,first.width,first.height)
    const second=make(1,first.width*2,first.height*2)
    const b=second.getContext('2d')
    b.drawImage(first,0,0,second.width,second.height)
    // Extra resampling works on browsers without canvas filter support.
    const image=make(2,480*Math.min(1,a),480*Math.min(1,1/a))
    const c=image.getContext('2d')
    if('filter' in c)c.filter='blur('+(1+strength*13)+'px)'
    const bleed=48
    c.drawImage(second,-bleed,-bleed,image.width+bleed*2,image.height+bleed*2)
    if('filter' in c)c.filter='none'
    if(!live)backgrounds.set(src,{strength,image})
    else lastWash={src,strength,time:src.currentTime}
    return image
  }
  let grain
  const grainPatterns=new WeakMap()
  function grainPattern(g){
    let p=grainPatterns.get(g)
    if(!p){p=g.createPattern(texture(),'repeat');grainPatterns.set(g,p)}
    return p
  }
  function texture(){
    if(grain)return grain
    grain=surface(181,181)
    const g=grain.getContext('2d')
    const pix=g.createImageData(181,181)
    let s=7331
    for(let i=0;i<pix.data.length;i+=4){
      s=(Math.imul(s,22695477)+1)>>>0
      pix.data[i]=pix.data[i+1]=pix.data[i+2]=s>>>24
      pix.data[i+3]=255
    }
    g.putImageData(pix,0,0)
    return grain
  }

  let stripCache
  function stripSurface(w,h){
    const cw=Math.max(1,Math.ceil(w)),ch=Math.max(1,Math.ceil(h))
    if(!stripCache)stripCache=surface(cw,ch)
    else if(stripCache.width!==cw || stripCache.height!==ch){
      stripCache.width=cw;stripCache.height=ch
    }else{
      stripCache.getContext('2d').clearRect(0,0,cw,ch)
    }
    return stripCache
  }

  let lastPalette,paletteSample
  function palette(imgA,imgB){
    if(!ready(imgA))return ['#d9cbb4','#c74621','#354b5e','#7d8a7e','#2b2a29']
    const live=isVideo(imgA)||isVideo(imgB)
    if(!live && lastPalette && lastPalette.a===imgA && lastPalette.b===imgB)return lastPalette.colors
    if(!paletteSample)paletteSample=surface(24,24)
    const sample=paletteSample
    const g=sample.getContext('2d',{willReadFrequently:true})
    const buckets=new Map()
    const list=imgB && imgB!==imgA ? [imgA,imgB] : [imgA]
    for(const img of list){
      if(!ready(img))continue
      try{
        g.clearRect(0,0,24,24)
        g.drawImage(img,0,0,24,24)
        const data=g.getImageData(0,0,24,24).data
        for(let i=0;i<data.length;i+=4){
          if(data[i+3]<128)continue
          const r=data[i],gr=data[i+1],b=data[i+2]
          const key=((r>>5)<<6)|((gr>>5)<<3)|(b>>5)
          const entry=buckets.get(key)||{r:0,g:0,b:0,n:0}
          entry.r+=r;entry.g+=gr;entry.b+=b;entry.n++
          buckets.set(key,entry)
        }
      }catch{
        // Ignore tainted canvas in file:// protocol
      }
    }
    const ranked=[...buckets.values()].map(e=>{
      const r=Math.round(e.r/e.n),gr=Math.round(e.g/e.n),b=Math.round(e.b/e.n)
      const max=Math.max(r,gr,b),min=Math.min(r,gr,b)
      const sat=max?(max-min)/max:0
      const lum=(r*.299+gr*.587+b*.114)/255
      const extreme=(lum<.08||lum>.94)?.35:1
      return {r,g:gr,b,score:e.n*(.45+sat*1.6)*extreme}
    }).sort((a,b)=>b.score-a.score)
    const picked=[]
    for(const minDist of [58,34,14,0]){
      for(const c of ranked){
        if(picked.length>=5)break
        if(picked.every(p=>Math.hypot(p.r-c.r,p.g-c.g,p.b-c.b)>=minDist))picked.push(c)
      }
    }
    const toHex=c=>'#'+[c.r,c.g,c.b].map(v=>v.toString(16).padStart(2,'0')).join('')
    const colors=picked.length?picked.map(toHex):['#d9cbb4','#c74621','#354b5e','#7d8a7e','#2b2a29']
    if(!live)lastPalette={a:imgA,b:imgB,colors}
    return colors
  }

  let lastBody
  function chassis(model,scale) {
    if(model.image)return model.image
    if(model.src)return null
    const resolution=Math.min(4,Math.max(1,Math.ceil(scale*1.3)))
    if(lastBody?.model===model && lastBody.resolution>=resolution)return lastBody.canvas
    const canvas=surface(model.width*resolution,model.height*resolution)
    const c=canvas.getContext('2d')
    c.scale(resolution,resolution)
    FrameModels.draw(c,model)
    lastBody={model,resolution,canvas}
    return canvas
  }

  const MODEL_APERTURES={
    xe1:2.8,ts3:3.3,m10:2,ep1:3.5,wx80:3.3,grd2:2.4,gh5:2.8,
    ixus50:2.8,k7:3.5,j25:3.1,x1:2.8,f1:2.8,ixus132:3.2,z30:3.5,t33:3.5,eos40d:2.8
  }
  function resolveAperture(s,m=null){
    if(typeof m?.aperture==='number'&&Number.isFinite(m.aperture)&&m.aperture>=0.7&&m.aperture<=64){
      return {value:PhotoMeta.formatAperture(m.aperture),source:'custom',label:'自定义'}
    }
    if(s.exif!==false){
      const manual=PhotoMeta.parseAperture(s.wmMeta)
      if(manual)return {value:manual,source:'manual',label:'手填参数'}
    }
    if(s.wmSource!=='body'){
      const lcdM=(s.pair?s.photos?.lcd?.meta:s.photos?.main?.meta)||null
      const mainM=s.photos?.main?.meta||null
      const exifAp=lcdM?.aperture||mainM?.aperture
      if(typeof exifAp==='number'&&Number.isFinite(exifAp)&&exifAp>0&&exifAp<=64){
        return {value:PhotoMeta.formatAperture(exifAp),source:'exif',label:'照片 EXIF'}
      }
    }
    const lensAp=PhotoMeta.parseAperture(s.model?.lens)
    if(lensAp)return {value:lensAp,source:'lens',label:(s.model?.name?s.model.name+' ':'')+'镜头'}
    const modelAp=MODEL_APERTURES[s.model?.id]
    if(modelAp)return {value:modelAp,source:'model',label:(s.model?.name||'机身')+' 默认'}
    return {value:2.8,source:'default',label:'默认光圈'}
  }

  function frostedPanel(g,r,radius,{backdrop=null,backdropRect=null,tint='rgba(16,20,26,.42)',border='rgba(255,255,255,.32)',sheen=.18,borderWidth=1}={}){
    g.save()
    mask(g,r,radius)
    if(backdrop&&backdropRect)g.drawImage(backdrop,backdropRect.x,backdropRect.y,backdropRect.w,backdropRect.h)
    box(g,r,tint)
    if(sheen>0){
      const glow=g.createLinearGradient(0,r.y,0,r.y+r.h)
      glow.addColorStop(0,`rgba(255,255,255,${sheen})`)
      glow.addColorStop(.5,`rgba(255,255,255,${(sheen*.18).toFixed(3)})`)
      glow.addColorStop(1,'rgba(0,0,0,.08)')
      box(g,r,glow)
    }
    g.restore()
    if(border){
      g.save()
      g.strokeStyle=border
      g.lineWidth=borderWidth
      g.beginPath();g.roundRect(r.x,r.y,r.w,r.h,radius);g.stroke()
      g.restore()
    }
  }

  function formatHudClock(sec){
    const s=Math.max(0,Number(sec)||0)
    const tenth=Math.floor(s*10+1e-6)
    const total=Math.floor(tenth/10),m=Math.floor(total/60),w=total%60
    return String(m).padStart(2,'0')+':'+String(w).padStart(2,'0')+'.'+(tenth%10)
  }
  function drawHud(g,r,s,m=null){
    const lcdPhoto=s.pair?s.photos.lcd:s.photos.main
    const meta=lcdPhoto?.meta
    const isVid=lcdPhoto?.kind==='video'
    const sv=shutterView(s)
    const frozen=!!sv?.lcd
    const barH=r.h*.135
    const y0=r.y+r.h-barH
    const scrim=g.createLinearGradient(0,y0-barH*.35,0,r.y+r.h)
    scrim.addColorStop(0,'rgba(0,0,0,0)')
    scrim.addColorStop(1,'rgba(10,14,18,.62)')
    g.fillStyle=scrim
    g.fillRect(r.x,y0-barH*.35,r.w,barH*1.35)
    const fs=Math.min(barH*.44,r.w*.036)
    const cy=r.y+r.h-barH*.46
    const pad=r.w*.038
    g.textBaseline='middle'
    g.font='600 '+fs*.88+'px Consolas,monospace'
    // Left badge: REC / frozen HOLD / AF-S frosted pill
    const tag=isVid?(frozen?'HOLD':'REC'):'AF-S'
    const dotSpace=isVid?fs*.68:0
    const tw=g.measureText(tag).width+fs*.75+dotSpace
    frostedPanel(g,{x:r.x+pad,y:cy-fs*.62,w:tw,h:fs*1.24},fs*.24,
      {tint:'rgba(14,18,24,.44)',border:'rgba(255,255,255,.58)',sheen:.16,borderWidth:fs*.08})
    if(isVid&&!frozen){
      g.fillStyle='#ff3b30'
      g.beginPath();g.arc(r.x+pad+fs*.52,cy,fs*.24,0,Math.PI*2);g.fill()
    }
    g.fillStyle='rgba(255,255,255,.94)'
    g.textAlign='center'
    g.fillText(tag,r.x+pad+(tw+dotSpace)/2,cy+fs*.04)

    // Right battery icon
    const bw=fs*1.45,bh=fs*.82
    const bx=r.x+r.w-pad-bw,by=cy-bh/2
    g.strokeStyle='rgba(255,255,255,.8)'
    g.beginPath();g.roundRect(bx,by,bw,bh,fs*.16);g.stroke()
    g.fillStyle='rgba(255,255,255,.8)'
    g.fillRect(bx+bw+fs*.08,cy-bh*.24,fs*.14,bh*.48)
    g.fillStyle='#8ee89f'
    g.fillRect(bx+fs*.16,by+fs*.16,(bw-fs*.32)*.78,bh-fs*.32)

    // Center: real LCD EXIF HUD, live REC timecode, manual exposure, or EV metering scale
    g.textAlign='center'
    g.font='600 '+fs+'px Consolas,monospace'
    // One master switch hides camera exposure data on paper, LCD HUD and motion readouts.
    let hudItems=s.exif!==false&&meta?.hud?.length?meta.hud:null
    if(!hudItems&&s.exif!==false&&(s.wmMeta||'').trim()){
      const parsed=PhotoMeta.hudFromText(s.wmMeta,m?.aperture||null)
      if(parsed.length)hudItems=parsed
    }else if(hudItems&&m?.aperture&&s.exif!==false){
      hudItems=PhotoMeta.patchHudAperture(hudItems,m.aperture)
    }
    if(hudItems){
      g.fillStyle='rgba(255,255,255,.94)'
      const text=hudItems.join('   ')
      g.fillText(text,r.x+r.w/2,cy+fs*.04,r.w-pad*2-tw-bw-fs*1.4)
    }else if(isVid){
      const vid=!s.pair&&Math.abs(s.lcdDelay||0)>.01&&s.photos.main.delayImage?s.photos.main.delayImage:lcdPhoto.video
      const tCur=frozen?sv.cfg.markSec:(vid?.currentTime??0)
      const resH=Math.max(lcdPhoto.width||0,lcdPhoto.height||0)
      const qTag=resH>=3800?'4K':resH>=1900?'1080P':'HD'
      g.fillStyle='rgba(255,255,255,.94)'
      g.fillText(formatHudClock(tCur)+'   '+qTag,r.x+r.w/2,cy+fs*.04,r.w-pad*2-tw-bw-fs*1.4)
    }else{
      const cx=r.x+r.w/2
      const span=Math.min(r.w*.34,fs*11)
      if(m?.aperture&&cx-span*.65-(r.x+pad+tw)>fs*2.4){
        g.save()
        g.textAlign='left'
        g.fillStyle='rgba(255,255,255,.92)'
        g.font='600 '+fs*.92+'px Consolas,monospace'
        g.fillText('F'+PhotoMeta.formatAperture(m.aperture),r.x+pad+tw+fs*.65,cy+fs*.04)
        g.restore()
      }
      g.fillStyle='rgba(255,255,255,.78)'
      g.font='500 '+fs*.82+'px Consolas,monospace'
      g.fillText('−2',cx-span*.56,cy)
      g.fillText('0',cx,cy-fs*.46)
      g.fillText('+2',cx+span*.56,cy)
      for(let i=-4;i<=4;i++){
        const tx=cx+(i/4)*span*.4
        const tall=i%2===0?fs*.38:fs*.22
        g.fillStyle=i===0?'#ff865c':'rgba(255,255,255,.7)'
        g.fillRect(tx-fs*.04,cy-tall/2+fs*.14,fs*.08,tall)
      }
    }
  }

  function drawBody(g,p,s){
    const {body:b,turn,scale}=p
    const lens=chassis(s.model,scale)
    if(lens){
      g.save()
      g.translate(b.x,b.y+(turn?b.h:0))
      if(turn)g.rotate(-Math.PI/2)
      if(s.shadow){
        g.shadowBlur=b.w*.046
        g.shadowOffsetY=b.w*.035
        g.shadowColor='rgba(12,8,8,.52)'
      }
      g.drawImage(lens,0,0,s.model.width*scale,s.model.height*scale)
      g.restore()
    }
  }

  function displayPhoto(g,r,s,lcd,fit){
    box(g,r,'#0c0c0d')
    if(s.fit==='auto' && fit==='contain'){
      photo(g,wash(lcd,.79),r,{x:0,y:0,z:1},'cover',s.look)
      box(g,r,'#09101975')
    }
    photo(g,lcd,r,s.lcd,fit,s.look)
  }
  function camera(g,p,s,lcd,anim){
    const r=p.screen
    drawBody(g,p,s)
    g.save()
    const corner=s.model.windowRadius?s.model.windowRadius*p.scale:Math.min(r.w,r.h)*(s.model.custom?0:s.model.src?.005:.011)
    mask(g,r,corner)
    displayPhoto(g,r,s,lcd,Session.adapt(s,'lcd'))
    if((s.composite?.target||'main')==='lcd')drawComposite(g,r,s)
    if(s.gloss){
      const grad=g.createLinearGradient(r.x,r.y,r.x+r.w*.55,r.y+r.h)
      grad.addColorStop(0,'#ffffff37')
      grad.addColorStop(.55,'#ffffff04')
      grad.addColorStop(1,'#00000012')
      box(g,r,grad)
    }
    if(s.hud)drawHud(g,r,s)
    if(s.grid || anim){
      g.save()
      g.translate(r.x,r.y)
      g.scale(r.w,r.h)
      g.lineWidth=.0025
      if(s.grid) {
        g.strokeStyle='#ffffff66'
        g.beginPath()
        for(const k of [1/3,2/3]){
          g.moveTo(k,0);g.lineTo(k,1)
          g.moveTo(0,k);g.lineTo(1,k)
        }
        g.stroke()
      }
      const d=anim?.focus ?? .5
      const x=s.focus.x, y=s.focus.y
      const u=.065+d*.055, v=u*r.w/r.h
      g.strokeStyle=d<.08?'#baffac':'#ffffffeb'
      g.lineWidth=.004
      for(const i of [-1,1])for(const j of [-1,1]){
        g.beginPath();g.moveTo(x+u*i,y+.52*v*j);g.lineTo(x+u*i,y+v*j)
        g.lineTo(x+.52*u*i,y+v*j);g.stroke()
      }
      if(anim?.iris){
        g.fillStyle='#090909'
        const band=anim.iris*.51
        g.fillRect(0,0,1,band)
        g.fillRect(0,1-band,1,band)
      }
      g.restore()
    }
    g.restore()
  }

  function resolveMeta(s,m=null){
    const mainObj=s.photos.main
    const lcdObj=s.pair?s.photos.lcd:s.photos.main
    const mainM=mainObj.meta||PhotoMeta.empty()
    const lcdM=lcdObj.meta||PhotoMeta.empty()
    const useBody=s.wmSource==='body'
    const active=s.wmSource==='lcd'?lcdM:mainM
    const activeObj=s.wmSource==='lcd'?lcdObj:mainObj
    const bodyName=s.model.fullName||('FRAMEBACK · '+s.model.name)
    const bodyLens=s.model.lens||''
    const customCam=(s.wmCamera||'').trim()
    const camera=customCam||(useBody?bodyName:(active.camera||bodyName))
    const lens=customCam?'':(useBody?bodyLens:(active.lens||(!active.camera?bodyLens:'')))
    let specs=''
    if(s.exif){
      if((s.wmMeta||'').trim())specs=s.wmMeta.trim()
      else if(s.wmSource==='pair' && lcdM.exposure && mainM.exposure && lcdM.exposure!==mainM.exposure){
        specs=lcdM.exposure+'  /  '+mainM.exposure
      }else{
        specs=active.exposure||activeObj.info||(useBody?bodyLens:'')
      }
    }
    const gap=s.pair?PhotoMeta.gap(lcdM,mainM):null
    let time=''
    if(s.wmDate!==false){
      if(gap)time=gap.label
      else if(active.takenAt)time=active.takenAt.full
    }
    return {
      camera,lens,specs,time,gap,
      accent:s.model.accent||'#eb592e',
      hasCamera:!!(customCam||active.camera||s.model.fullName),
      aperture:resolveAperture(s,m)
    }
  }

  function drawPaletteDots(g,x,y,radius,colors,align='left',border='rgba(0,0,0,.12)'){
    if(!colors.length)return
    const step=radius*2.65
    const total=step*(colors.length-1)+radius*2
    const start=align==='right'?x-total+radius:align==='center'?x-total/2+radius:x+radius
    for(let i=0;i<colors.length;i++){
      const cx=start+i*step
      g.beginPath();g.arc(cx,y,radius,0,Math.PI*2)
      g.fillStyle=colors[i];g.fill()
      g.lineWidth=Math.max(.8,radius*.14)
      g.strokeStyle=border;g.stroke()
    }
  }

  function drawApertureMark(g,cx,cy,radius,color,dotColor='#eb592e'){
    g.save()
    g.translate(cx,cy)
    g.strokeStyle=color
    g.lineWidth=Math.max(1.2,radius*.13)
    g.beginPath();g.arc(0,0,radius,0,Math.PI*2);g.stroke()
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      const a2=a+Math.PI/2.15
      g.beginPath()
      g.moveTo(Math.cos(a)*radius*.36,Math.sin(a)*radius*.36)
      g.lineTo(Math.cos(a2)*radius*.92,Math.sin(a2)*radius*.92)
      g.stroke()
    }
    g.beginPath();g.arc(0,0,radius*.22,0,Math.PI*2)
    g.fillStyle=dotColor;g.fill()
    g.restore()
  }

  function drawWatermark(g,p,s,colors){
    const {art:r,footer,header,margin,wm}=p
    if(wm==='none')return
    const info=resolveMeta(s)
    const family='"PingFang SC","Microsoft YaHei",-apple-system,sans-serif'
    const mono='Consolas,"SF Mono",ui-monospace,monospace'

    if(wm==='classic'){
      const y=r.y+r.h+(margin+footer)*.5
      const sub=info.time
      const yTop=sub?y-footer*.14:y
      const hasDots=s.paletteStrip && colors.length
      const leftMax=r.w*(hasDots?.33:(info.specs?.42:.54))
      const rightMax=r.w*(hasDots?.35:.50)
      g.fillStyle='#eb592e'
      g.beginPath();g.arc(r.x+footer*.072,yTop,footer*.072,0,Math.PI*2);g.fill()
      g.fillStyle='#212224'
      g.textBaseline='middle'
      g.textAlign='left'
      g.font='600 '+footer*.29+'px '+family
      g.fillText(s.caption||'FrameBack',r.x+footer*.28,yTop,leftMax)
      if(sub){
        g.fillStyle='#78756e'
        g.font='500 '+footer*.155+'px '+mono
        g.fillText(sub,r.x+footer*.28,y+footer*.18,leftMax)
      }
      if(hasDots){
        drawPaletteDots(g,r.x+r.w*.5,y,footer*.056,colors,'center')
      }
      g.textAlign='right'
      if(info.specs && info.hasCamera){
        g.fillStyle='#2b2c2e'
        g.font='600 '+footer*.19+'px '+family
        g.fillText(info.camera,r.x+r.w,y-footer*.14,rightMax)
        g.fillStyle='#62605a'
        g.font='500 '+footer*.165+'px '+mono
        g.fillText(info.specs,r.x+r.w,y+footer*.16,rightMax)
      }else{
        g.fillStyle='#54534f'
        g.font='500 '+footer*.20+'px '+family
        const rightText=info.specs||(info.hasCamera?info.camera:'FRAMEBACK    /    '+s.model.name)
        g.fillText(rightText,r.x+r.w,y,rightMax)
      }
      return
    }

    if(wm==='studio'){
      const topY=r.y+r.h
      const cy=topY+(margin+footer)*.5
      const hasDots=s.paletteStrip && colors.length
      const leftMax=r.w*(hasDots?.32:.44)
      const rightMax=r.w*(hasDots?.36:.48)
      g.strokeStyle='rgba(32,34,36,.08)'
      g.lineWidth=Math.max(1,footer*.01)
      g.beginPath();g.moveTo(r.x,topY+footer*.08);g.lineTo(r.x+r.w,topY+footer*.08);g.stroke()
      const emblemR=footer*.18
      drawApertureMark(g,r.x+emblemR,cy,emblemR,'#202224',info.accent)
      const lx=r.x+emblemR*2.55
      g.textAlign='left';g.textBaseline='middle'
      g.fillStyle='#191a1c'
      g.font='700 '+footer*.235+'px '+family
      g.fillText(info.camera,lx,cy-footer*.13,leftMax)
      const subLeft=info.lens||s.caption||'双景照相馆'
      g.fillStyle='#6d6b66'
      g.font='500 '+footer*.145+'px '+family
      g.fillText(subLeft,lx,cy+footer*.16,leftMax)
      if(hasDots){
        drawPaletteDots(g,r.x+r.w*.5,cy,footer*.05,colors,'center')
      }
      const rightX=r.x+r.w
      g.textAlign='right'
      g.fillStyle='#1f2022'
      g.font='600 '+footer*.175+'px '+mono
      const specLine=info.specs||('FRAMEBACK · '+s.model.name)
      const dateLine=info.time||(s.caption&&info.lens?s.caption:'')
      g.fillText(specLine,rightX,dateLine?cy-footer*.14:cy,rightMax)
      if(dateLine){
        g.fillStyle='#787670'
        g.font='500 '+footer*.135+'px '+mono
        g.fillText(dateLine,rightX,cy+footer*.15,rightMax)
      }
      return
    }

    if(wm==='film'){
      const w=r.x*2+r.w,h=r.y+r.h+footer+margin
      const spH=header*.42,spW=spH*1.32,step=spW*2.25
      const count=Math.max(4,Math.floor((w-margin*2)/step))
      const startX=(w-(count-1)*step-spW)/2
      g.fillStyle='#27282b'
      for(let i=0;i<count;i++){
        const sx=startX+i*step
        g.beginPath();g.roundRect(sx,margin*.55,spW,spH,spH*.22);g.fill()
        g.beginPath();g.roundRect(sx,h-margin*.55-spH,spW,spH,spH*.22);g.fill()
      }
      g.fillStyle='#e7a44c'
      g.textBaseline='middle'
      const topTextY=margin*.55+spH+header*.34
      g.font='600 '+header*.28+'px '+mono+', "Microsoft YaHei", sans-serif'
      g.textAlign='left'
      g.fillText('▶ FRAMEBACK 400   ·   36A',r.x,topTextY,r.w*.5)
      g.textAlign='right'
      g.fillText(info.time||s.caption||'TWO MOMENTS',r.x+r.w,topTextY,r.w*.46)

      const botTextY=r.y+r.h+(footer-spH)*.52
      g.font='600 '+footer*.23+'px '+mono
      g.textAlign='left'
      g.fillStyle='#e7a44c'
      const leftBot=info.specs?`${info.camera}   ·   ${info.specs}`:info.camera
      g.fillText(leftBot,r.x,botTextY,r.w*(s.paletteStrip?.74:.94))
      if(s.paletteStrip){
        drawPaletteDots(g,r.x+r.w,botTextY,footer*.075,colors,'right','rgba(255,255,255,.22)')
      }else{
        g.textAlign='right'
        g.fillStyle='rgba(231,164,76,.72)'
        g.fillText(s.model.id.toUpperCase(),r.x+r.w,botTextY,r.w*.2)
      }
      return
    }

    if(wm==='overlay'){
      const unit=Math.min(r.w,r.h)
      const pad=unit*.036
      const band=unit*.14
      const scrim=g.createLinearGradient(0,r.y+r.h-band*1.3,0,r.y+r.h)
      scrim.addColorStop(0,'rgba(0,0,0,0)')
      scrim.addColorStop(1,'rgba(0,0,0,.56)')
      g.fillStyle=scrim
      g.fillRect(r.x,r.y+r.h-band*1.3,r.w,band*1.3)
      const baseY=r.y+r.h-pad
      g.textBaseline='bottom'
      g.textAlign='left'
      g.fillStyle='rgba(255,253,247,.95)'
      g.font='600 '+unit*.026+'px '+family
      g.fillText(s.caption||info.camera,r.x+pad,info.time?baseY-unit*.024:baseY,r.w*.46)
      if(info.time){
        g.fillStyle='rgba(255,253,247,.76)'
        g.font='500 '+unit*.016+'px '+mono
        g.fillText(info.time,r.x+pad,baseY,r.w*.46)
      }
      g.textAlign='right'
      g.fillStyle='rgba(255,253,247,.94)'
      g.font='600 '+unit*.019+'px '+family
      g.fillText(info.camera,r.x+r.w-pad,info.specs?baseY-unit*.023:baseY,r.w*.48)
      if(info.specs){
        g.fillStyle='rgba(255,253,247,.8)'
        g.font='500 '+unit*.016+'px '+mono
        g.fillText(info.specs,r.x+r.w-pad,baseY,r.w*.48)
      }
      if(s.paletteStrip){
        drawPaletteDots(g,r.x+r.w-pad,baseY-unit*(info.specs?.058:.034),unit*.0075,colors,'right','rgba(255,255,255,.35)')
      }
      return
    }

    if(wm==='frost'){
      const unit=Math.min(r.x*2+r.w,r.y+r.h+footer+margin)
      const pillY=r.y+r.h+unit*.024
      const pillH=unit*.092
      const pill={x:r.x,y:pillY,w:r.w,h:pillH}
      const rim=g.createLinearGradient(pill.x,pill.y,pill.x+pill.w,pill.y+pill.h)
      rim.addColorStop(0,'rgba(255,255,255,.62)')
      rim.addColorStop(.5,'rgba(255,255,255,.32)')
      rim.addColorStop(1,'rgba(255,255,255,.20)')
      frostedPanel(g,pill,pillH*.36,{tint:'rgba(16,20,26,.44)',border:rim,sheen:.22,borderWidth:Math.max(1,unit*.0018)})
      const pad=pillH*.34
      const cy=pillY+pillH*.5
      const hasDots=s.paletteStrip && colors.length
      const sub=info.time
      const yTop=sub?cy-pillH*.14:cy
      const leftMax=r.w*(hasDots?.31:(info.specs?.40:.52))
      const rightMax=r.w*(hasDots?.33:.48)
      g.fillStyle=info.accent
      g.beginPath();g.arc(r.x+pad+pillH*.075,yTop,pillH*.075,0,Math.PI*2);g.fill()
      g.fillStyle='rgba(255,255,255,.96)'
      g.textBaseline='middle'
      g.textAlign='left'
      g.font='600 '+pillH*.27+'px '+family
      g.fillText(s.caption||'FrameBack',r.x+pad+pillH*.25,yTop,leftMax)
      if(sub){
        g.fillStyle='rgba(255,255,255,.70)'
        g.font='500 '+pillH*.15+'px '+mono
        g.fillText(sub,r.x+pad+pillH*.25,cy+pillH*.18,leftMax)
      }
      if(hasDots){
        drawPaletteDots(g,r.x+r.w*.5,cy,pillH*.055,colors,'center','rgba(255,255,255,.38)')
      }
      g.textAlign='right'
      const rx=r.x+r.w-pad
      if(info.specs && info.hasCamera){
        g.fillStyle='rgba(255,255,255,.95)'
        g.font='600 '+pillH*.19+'px '+family
        g.fillText(info.camera,rx,cy-pillH*.14,rightMax)
        g.fillStyle='rgba(255,255,255,.72)'
        g.font='500 '+pillH*.155+'px '+mono
        g.fillText(info.specs,rx,cy+pillH*.17,rightMax)
      }else{
        g.fillStyle='rgba(255,255,255,.88)'
        g.font='500 '+pillH*.19+'px '+family
        const rightText=info.specs||(info.hasCamera?info.camera:'FRAMEBACK    /    '+s.model.name)
        g.fillText(rightText,rx,cy,rightMax)
      }
    }
  }

  function drawHighlight(g,p,highlight){
    if(!highlight || highlight.alpha<=.01)return
    const boxRect=highlight.key==='lcd'?p.screen:highlight.key==='body'?p.body:p.main
    if(!boxRect)return
    const {x,y,w,h}=boxRect
    const len=Math.min(w,h)*.12
    g.save()
    g.globalAlpha=highlight.alpha
    g.strokeStyle='#ff643c'
    g.lineWidth=Math.max(2,Math.min(p.art.w,p.art.h)*.0038)
    g.setLineDash([6,6])
    g.strokeRect(x+1,y+1,Math.max(0,w-2),Math.max(0,h-2))
    g.setLineDash([])
    g.lineWidth=Math.max(3,Math.min(p.art.w,p.art.h)*.0055)
    for(const [cx,cy,dx,dy] of [[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]){
      g.beginPath()
      g.moveTo(cx+dx*len,cy);g.lineTo(cx,cy);g.lineTo(cx,cy+dy*len)
      g.stroke()
    }
    g.restore()
  }

  // Time is normalized over one three-second exposure. The print uses no time effects.
  function exposure(t) {
    const clamp=n=>Framing.clamp(n,0,1)
    return {
      focus:clamp(1-4*t)**2,iris:clamp(1-Math.abs(t-.41)*20),
      flare:clamp(1-Math.abs(t-.465)*14)**2,
      push:1+.06*((1+Math.cos(Math.PI*clamp((t-.45)/.5)))/2)
    }
  }

  function scene(canvas,s,p,{anim=null,includeCamera=false}={}) {
    const w=canvas.width,h=canvas.height
    const {art,back,main,wm}=p
    const g=canvas.getContext('2d')
    const lcd=lcdImage(s)
    const src=mainImage(s)
    const mainLook=s.lookScope==='all'?s.look:'none'
    g.save()
    g.imageSmoothingQuality='high'
    if(wm==='frost'){
      const bgSrc=s.backdrop==='main'?src:lcd
      const blurred=wash(bgSrc,Math.max(.82,s.blur||.85))
      const full={x:0,y:0,w,h}
      photo(g,blurred,full,{x:0,y:0,z:1.06},'cover',s.look==='none'?'none':s.look)
      const veil=g.createLinearGradient(0,0,w,h)
      veil.addColorStop(0,'rgba(248,251,255,.30)')
      veil.addColorStop(.55,'rgba(238,243,248,.18)')
      veil.addColorStop(1,'rgba(16,20,26,.22)')
      box(g,full,veil)
      g.save()
      g.globalAlpha=.055
      box(g,full,grainPattern(g))
      g.restore()
      g.save()
      g.shadowColor='rgba(10,14,20,.28)'
      g.shadowBlur=Math.min(w,h)*.032
      g.shadowOffsetY=Math.min(w,h)*.012
      g.fillStyle='rgba(255,255,255,.16)'
      g.beginPath();g.roundRect(art.x,art.y,art.w,art.h,p.radius||0);g.fill()
      g.restore()
    }else{
      g.fillStyle=wm==='film'?'#141416':wm==='studio'?'#fcfbf8':'#fffdf7'
      g.fillRect(0,0,w,h)
    }
    mask(g,art,p.radius||0)
    box(g,art,s.color)
    const float=s.layout==='float'
    if(!float){
      if(s.backdrop!=='solid'){
        const bg=s.backdrop==='main'?src:lcd
        const image=s.blur>0?wash(bg,s.blur):bg
        const axis=s.layout==='stack'?'h':'w'
        const behind={...back}
        behind[axis]+=Math.min(main.w,main.h)*.12
        photo(g,image,behind,{x:0,y:0,z:1},'cover',mainLook)
        const shade=g.createLinearGradient(back.x,back.y,back.x,back.y+back.h)
        shade.addColorStop(0,'#00000013')
        shade.addColorStop(1,'#00000048')
        box(g,art,shade)
      }
      if(s.grain){
        g.save()
        g.globalAlpha=.075
        box(g,back,grainPattern(g))
        g.restore()
      }
    }

    const view=anim?{...s.main,z:s.main.z*anim.push}:s.main
    const edge=s.soft && !float?Math.min(main.w,main.h)*.11:0
    if(edge){
      // Blend a narrow strip of the cropped photo against the background.
      const side=s.layout==='side'
      const strip=stripSurface(side?edge:main.w,side?main.h:edge)
      const c=strip.getContext('2d')
      c.save()
      c.translate(-main.x,-main.y)
      photo(c,src,main,view,'cover',mainLook)
      c.restore()
      const fade=c.createLinearGradient(0,0,side?edge:0,side?0:edge)
      fade.addColorStop(0,'#0000');fade.addColorStop(1,'#000')
      c.save()
      c.globalCompositeOperation='destination-in'
      c.fillStyle=fade;c.fillRect(0,0,strip.width,strip.height)
      c.restore()
      g.drawImage(strip,main.x,main.y)
      g.save()
      const clip={...main}
      if(side)clip.x+=strip.width-1
      else clip.y+=strip.height-1
      mask(g,clip)
      photo(g,src,main,view,'cover',mainLook)
      g.restore()
    }else photo(g,src,main,view,'cover',mainLook)
    if((s.composite?.target||'main')==='main')drawComposite(g,main,s)
    if(includeCamera){
      camera(g,p,s,lcd,anim)
      if(anim?.flare)box(g,art,'rgba(255,253,239,'+anim.flare*.8+')')
    }
    g.restore()
    if(wm==='frost'){
      g.save()
      const bevel=g.createLinearGradient(art.x,art.y,art.x+art.w,art.y+art.h)
      bevel.addColorStop(0,'rgba(255,255,255,.68)')
      bevel.addColorStop(.5,'rgba(255,255,255,.32)')
      bevel.addColorStop(1,'rgba(255,255,255,.22)')
      g.strokeStyle=bevel
      g.lineWidth=Math.max(1.2,Math.min(w,h)*.0018)
      g.beginPath();g.roundRect(art.x,art.y,art.w,art.h,p.radius||0);g.stroke()
      g.restore()
    }
  }
  function imprint(g,p,s){
    if(p.wm!=='none'){
      const lcd=lcdImage(s)
      const src=mainImage(s)
      const colors=s.paletteStrip?palette(lcd,src):[]
      g.save();drawWatermark(g,p,s,colors);g.restore()
    }
  }
  function draw(canvas,s,time=null,highlight=null) {
    const p=Framing.place(s,canvas.width,canvas.height)
    const anim=time===null?null:exposure(time)
    const g=canvas.getContext('2d')
    scene(canvas,s,p,{anim,includeCamera:true})
    imprint(g,p,s)
    if(highlight && anim===null){
      drawHighlight(g,p,highlight)
    }
    return p
  }
  // Show the whole camera upright, independent of its position on the print.
  function previewBody(canvas,model,lcd,look){
    const s={model,layout:'float',rotate:'flat',watermark:'none',inset:Session.fresh(),
      lcd:Session.fresh(),fit:'cover',look,gloss:true}
    const {width,height}=canvas
    const g=canvas.getContext('2d')
    g.clearRect(0,0,width,height)
    g.imageSmoothingQuality='high'
    camera(g,Framing.place(s,width,height),s,lcd,null)
  }
  return {draw,surface,exposure,palette,previewBody,scene,drawBody,displayPhoto,drawHud,imprint,mask,frostedPanel,wash,texture,resolveMeta,resolveAperture,lcdImage,mainImage,snapshot,shutterView,actorClocks,drawComposite,ready}
})()
