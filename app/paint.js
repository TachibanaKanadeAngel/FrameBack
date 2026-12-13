const Paper = (()=>{
  function surface(w,h){
    const c=document.createElement('canvas')
    c.width=Math.max(1,Math.ceil(w))
    c.height=Math.max(1,Math.ceil(h))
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
  function wash(src,strength){
    const prev=backgrounds.get(src)
    if(prev?.strength===strength)return prev.image
    const a=src.width/src.height
    const edge=14+Math.round(210*(1-strength)**2)
    const first=surface(Math.min(edge*a,edge),Math.min(edge/a,edge))
    const k=first.getContext('2d')
    k.imageSmoothingQuality='high'
    k.drawImage(src,0,0,first.width,first.height)
    const second=surface(first.width*2,first.height*2)
    const b=second.getContext('2d')
    b.drawImage(first,0,0,second.width,second.height)
    // Extra resampling works on browsers without canvas filter support.
    const image=surface(480*Math.min(1,a),480*Math.min(1,1/a))
    const c=image.getContext('2d')
    if('filter' in c)c.filter='blur('+(1+strength*13)+'px)'
    const bleed=48
    c.drawImage(second,-bleed,-bleed,image.width+bleed*2,image.height+bleed*2)
    backgrounds.set(src,{strength,image})
    return image
  }
  let grain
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

  let lastPalette
  function palette(imgA,imgB){
    if(!imgA)return ['#d9cbb4','#c74621','#354b5e','#7d8a7e','#2b2a29']
    if(lastPalette && lastPalette.a===imgA && lastPalette.b===imgB)return lastPalette.colors
    const sample=surface(24,24)
    const g=sample.getContext('2d',{willReadFrequently:true})
    const buckets=new Map()
    const list=imgB && imgB!==imgA ? [imgA,imgB] : [imgA]
    for(const img of list){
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
    lastPalette={a:imgA,b:imgB,colors}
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

  function drawHud(g,r,s){
    const lcdPhoto=s.pair?s.photos.lcd:s.photos.main
    const meta=lcdPhoto?.meta
    const barH=r.h*.135
    const y0=r.y+r.h-barH
    const scrim=g.createLinearGradient(0,y0-barH*.35,0,r.y+r.h)
    scrim.addColorStop(0,'rgba(0,0,0,0)')
    scrim.addColorStop(1,'rgba(0,0,0,.68)')
    g.fillStyle=scrim
    g.fillRect(r.x,y0-barH*.35,r.w,barH*1.35)
    const fs=Math.min(barH*.44,r.w*.036)
    const cy=r.y+r.h-barH*.46
    const pad=r.w*.038
    g.textBaseline='middle'
    g.font='600 '+fs*.88+'px Consolas,monospace'
    // Left badge: AF-S / RAW
    const tag='AF-S'
    const tw=g.measureText(tag).width+fs*.75
    g.strokeStyle='rgba(255,255,255,.68)'
    g.lineWidth=fs*.08
    g.beginPath()
    g.roundRect(r.x+pad,cy-fs*.62,tw,fs*1.24,fs*.22)
    g.stroke()
    g.fillStyle='rgba(255,255,255,.92)'
    g.textAlign='center'
    g.fillText(tag,r.x+pad+tw/2,cy+fs*.04)

    // Right battery icon
    const bw=fs*1.45,bh=fs*.82
    const bx=r.x+r.w-pad-bw,by=cy-bh/2
    g.strokeStyle='rgba(255,255,255,.8)'
    g.beginPath();g.roundRect(bx,by,bw,bh,fs*.16);g.stroke()
    g.fillStyle='rgba(255,255,255,.8)'
    g.fillRect(bx+bw+fs*.08,cy-bh*.24,fs*.14,bh*.48)
    g.fillStyle='#8ee89f'
    g.fillRect(bx+fs*.16,by+fs*.16,(bw-fs*.32)*.78,bh-fs*.32)

    // Center: real LCD EXIF HUD or authentic EV metering scale
    g.textAlign='center'
    g.font='600 '+fs+'px Consolas,monospace'
    const hudItems=meta?.hud?.length?meta.hud:null
    if(hudItems){
      g.fillStyle='rgba(255,255,255,.94)'
      const text=hudItems.join('   ')
      g.fillText(text,r.x+r.w/2,cy+fs*.04,r.w-pad*2-tw-bw-fs*1.4)
    }else{
      const cx=r.x+r.w/2
      const span=Math.min(r.w*.34,fs*11)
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

  function camera(g,p,s,lcd,anim){
    const {body:b,screen:r,turn,scale}=p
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

    g.save()
    mask(g,r,Math.min(r.w,r.h)*(s.model.custom?0:s.model.src?.005:.011))
    box(g,r,'#0c0c0d')
    const fit=Session.adapt(s,'lcd')
    if(s.fit==='auto' && fit==='contain'){
      photo(g,wash(lcd,.79),r,{x:0,y:0,z:1},'cover',s.look)
      box(g,r,'#09101975')
    }
    photo(g,lcd,r,s.lcd,fit,s.look)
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

  function resolveMeta(s){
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
    return {camera,lens,specs,time,gap,accent:s.model.accent||'#eb592e',hasCamera:!!(customCam||active.camera||s.model.fullName)}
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

  function draw(canvas,s,time=null,highlight=null) {
    const w=canvas.width,h=canvas.height
    const p=Framing.place(s,w,h)
    const {art,back,main,wm}=p
    const anim=time===null?null:exposure(time)
    const g=canvas.getContext('2d')
    const lcd=(s.pair?s.photos.lcd:s.photos.main).image
    const src=s.photos.main.image
    const mainLook=s.lookScope==='all'?s.look:'none'
    g.save()
    g.imageSmoothingQuality='high'
    g.fillStyle=wm==='film'?'#141416':wm==='studio'?'#fcfbf8':'#fffdf7'
    g.fillRect(0,0,w,h)
    mask(g,art)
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
        box(g,back,g.createPattern(texture(),'repeat'))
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
    camera(g,p,s,lcd,anim)
    if(anim?.flare)box(g,art,'rgba(255,253,239,'+anim.flare*.8+')')
    g.restore()
    if(wm!=='none'){
      const colors=s.paletteStrip?palette(lcd,src):[]
      g.save();drawWatermark(g,p,s,colors);g.restore()
    }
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
  return {draw,surface,exposure,palette,previewBody}
})()
