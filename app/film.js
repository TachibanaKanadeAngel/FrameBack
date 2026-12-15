/* A clip owns its cached layers. Preview, seeking and video use the same frame renderer. */
const Film=(()=>{
  const area=(w,h)=>({x:0,y:0,w,h})
  const center=(g,r)=>g.translate(r.x+r.w/2,r.y+r.h/2)
  function defocused(source,pool=null){
    // Reduce in steps so tiny details don't alias into dark dots at full defocus.
    let prev=source
    for(let level=1;level<=4;level++){
      const w=Math.max(1,Math.ceil(source.width/2**level)),h=Math.max(1,Math.ceil(source.height/2**level))
      let next=pool?.[level-1]
      if(!next){
        next=Paper.surface(w,h)
        if(pool)pool[level-1]=next
      }else if(next.width!==w||next.height!==h){next.width=w;next.height=h}
      else next.getContext('2d').clearRect(0,0,w,h)
      next.getContext('2d').drawImage(prev,0,0,next.width,next.height)
      prev=next
    }
    return prev
  }
  function updateSoftFocus(tex,focus={x:.5,y:.5}){
    const fx=focus?.x??.5,fy=focus?.y??.5
    if(tex.focus&&Math.abs(tex.focus.x-fx)<1e-3&&Math.abs(tex.focus.y-fy)<1e-3)return
    tex.focus={x:fx,y:fy}
    const c=tex.soft.getContext('2d')
    c.save()
    c.globalCompositeOperation='source-over'
    c.clearRect(0,0,tex.soft.width,tex.soft.height)
    c.drawImage(tex.small,0,0,tex.soft.width,tex.soft.height)
    c.globalCompositeOperation='destination-in'
    c.scale(tex.soft.width,tex.soft.height)
    const fade=c.createRadialGradient(fx,fy,.26,fx,fy,.64)
    fade.addColorStop(0,'#0000')
    fade.addColorStop(.55,'rgba(0,0,0,.58)')
    fade.addColorStop(1,'#000')
    c.fillStyle=fade
    c.fillRect(0,0,1,1)
    c.restore()
  }
  function texture(s,r,w,h,m){
    const maxSide=m.shot==='loop'?Math.max(r.w,r.h):Math.min(2048,Math.max(w,h)*1.5)
    const scale=maxSide/Math.max(r.w,r.h)
    const sharp=Paper.surface(r.w*scale,r.h*scale)
    const rect=area(sharp.width,sharp.height)
    const fit=m.shot==='finder'&&s.fit==='auto'?'cover':Session.adapt(s,'lcd')
    const g=sharp.getContext('2d')
    g.imageSmoothingQuality='high'
    const sw=Math.max(1,Math.round(sharp.width*.6)),sh=Math.max(1,Math.round(sharp.height*.6))
    const streak=Paper.surface(sw,sh)
    const sg=streak.getContext('2d')
    sg.imageSmoothingQuality='high'
    const fw=Math.max(1,Math.round(sharp.width*.56)),fh=Math.max(1,Math.round(sharp.height*.56))
    const frost=Paper.surface(fw,fh)
    const fg=frost.getContext('2d')
    fg.imageSmoothingQuality='high'
    const sheenGrad=fg.createLinearGradient(0,0,fw,fh)
    sheenGrad.addColorStop(0,'rgba(248,251,255,.24)')
    sheenGrad.addColorStop(.5,'rgba(235,241,248,.14)')
    sheenGrad.addColorStop(1,'rgba(218,226,238,.20)')
    const grainPat=fg.createPattern(Paper.texture(),'repeat')
    const frostBuf=Paper.surface(fw,fh)
    const pool=[]
    let small
    const paint=(isRefresh=false)=>{
      const source=Paper.lcdImage?Paper.lcdImage(s):(s.pair?s.photos.lcd:s.photos.main).image
      g.clearRect(0,0,sharp.width,sharp.height)
      Paper.displayPhoto(g,rect,s,source,fit)
      // Downsample and expand instead of relying on Canvas filter support.
      small=defocused(sharp,pool)
      // The loop shot never draws shutter streak or frosted glass; skip those buffers.
      if(m.shot!=='loop'){
        // Pre-bake a 1D vertical shutter streak texture for crisp, fast opening whip-pan blur.
        sg.clearRect(0,0,sw,sh)
        sg.globalAlpha=1
        sg.drawImage(sharp,0,0,sw,sh)
        for(let i=0;i<10;i++){
          const dy=(i/9-.5)*.24*sh
          sg.globalAlpha=1/(i+2)
          sg.drawImage(sharp,0,dy-sh*.12,sw,sh*1.24)
        }
        sg.globalAlpha=1
        // Pre-bake silky frosted glass base with etched grain and a single reusable portal buffer.
        fg.clearRect(0,0,fw,fh)
        if(isRefresh){
          if('filter' in fg)fg.filter='blur(6px)'
          fg.drawImage(small,-fw*.06,-fh*.06,fw*1.12,fh*1.12)
          if('filter' in fg)fg.filter='none'
        }else{
          fg.drawImage(Paper.wash(sharp,.76),0,0,fw,fh)
        }
        fg.fillStyle=sheenGrad
        fg.fillRect(0,0,fw,fh)
        fg.save()
        fg.globalAlpha=.06
        fg.fillStyle=grainPat
        fg.fillRect(0,0,fw,fh)
        fg.restore()
      }
      if(tex)tex.small=small
    }
    let tex
    paint(false)
    tex={sharp,soft:Paper.surface(sharp.width,sharp.height),small,streak,frost,frostBuf,scanlines:null,fit,focus:null,
      refresh:()=>{paint(true);tex.focus=null;updateSoftFocus(tex,s.focus)}}
    updateSoftFocus(tex,s.focus)
    return tex
  }

  function frostedPortalFrame(tex,focus,radius=.14){
    const {frost,frostBuf}=tex
    const fw=frostBuf.width,fh=frostBuf.height
    const pg=frostBuf.getContext('2d')
    pg.save()
    pg.globalCompositeOperation='source-over'
    pg.clearRect(0,0,fw,fh)
    pg.drawImage(frost,0,0,fw,fh)
    pg.globalCompositeOperation='destination-in'
    const fx=(focus?.x??.5)*fw,fy=(focus?.y??.5)*fh
    const unit=Math.min(fw,fh)
    const r0=Math.max(.03,radius*.48)*unit
    const r1=r0+unit*.36
    const portal=pg.createRadialGradient(fx,fy,r0,fx,fy,r1)
    portal.addColorStop(0,'rgba(0,0,0,.06)')
    portal.addColorStop(.48,'rgba(0,0,0,.44)')
    portal.addColorStop(1,'rgba(0,0,0,1)')
    pg.fillStyle=portal
    pg.fillRect(0,0,fw,fh)
    pg.restore()
    return frostBuf
  }

  function subject(g,r,s,m,f,fit){
    const img=m.layer[f.index]
    const base=(s.pair?s.photos.lcd:s.photos.main).image
    const [x,y,w,h,...dst]=Framing.crop(base,r,s.lcd,fit)
    const kx=img.width/base.width,ky=img.height/base.height
    const pivot=r.h*.88
    g.save()
    g.translate(r.w*(.5+f.parallaxX),pivot+f.parallaxY*r.h)
    g.rotate(f.parallaxX*.65)
    g.scale(1.04,1.04+f.zoom*.32)
    g.translate(-r.w/2,-pivot)
    g.drawImage(img,x*kx,y*ky,w*kx,h*ky,...dst)
    g.restore()
  }

  function photograph(g,r,s,m,f,tex,opt){
    const z=Motion.cover(r,f)
    const dx=r.w*f.trailX,dy=r.h*f.trailY
    const samples=Math.min(18,1+Math.floor(Math.hypot(dx,dy)/1.6))
    const w=r.w*z,h=r.h*z
    g.save()
    center(g,r)
    g.translate(r.w*f.x,r.h*f.y)
    g.rotate(f.angle)
    // Average exposures along the actual shutter path, leaving the bezel and HUD sharp.
    for(let i=0;i<samples;i++){
      const t=samples===1?0:i/(samples-1)-.5
      g.globalAlpha=1/(i+1)
      g.drawImage(tex.sharp,-w/2+dx*t,-h/2+dy*t,w,h)
    }
    if(f.streak>.02){
      g.globalAlpha=Math.min(.86,f.streak*.85)
      g.drawImage(tex.streak,-w/2,-h/2,w,h)
    }
    g.globalAlpha=1
    if(m.layer){
      g.translate(-w/2,-h/2)
      subject(g,area(w,h),s,m,f,tex.fit)
      g.translate(w/2,h/2)
    }
    const openFade=m.shot==='reveal'?1-Motion.smooth(.12,.62,f.reveal):1
    if(m.soft){
      const softFrac=m.soft/100
      const useOptics=m.optics!==false&&opt
      const softScale=useOptics?(.38+.92*opt.openness):1
      const softAlpha=Math.min(1,(softFrac*softScale+(useOptics?.12*opt.openness*opt.openness:0))*(m.shot==='finder'?.44:.48*openFade)*f.settle)
      g.globalAlpha=softAlpha
      g.drawImage(tex.soft,-w/2,-h/2,w,h)
      if(m.shot==='finder'||openFade>.05){
        g.save()
        g.globalCompositeOperation='screen'
        const bloomAlpha=useOptics?
          ((.06+.14*opt.openness)*softFrac+.035*opt.openness*opt.openness)*f.settle*openFade:
          .10*softFrac*f.settle*openFade
        g.globalAlpha=Math.min(.32,bloomAlpha)
        g.drawImage(tex.small,-w/2,-h/2,w,h)
        g.restore()
      }
    }
    if((f.frostPortal||0)>.01&&tex.frostBuf){
      const refract=1+.035*Math.min(1,f.frostPortal)
      const portal=frostedPortalFrame(tex,s.focus,f.frostRadius??.14)
      g.globalAlpha=Math.min(1,f.frostPortal)
      g.drawImage(portal,-w*refract/2,-h*refract/2,w*refract,h*refract)
    }
    if((f.frostVeil||0)>.01&&tex.frost){
      const refract=1+.04*Math.min(1,f.frostVeil)
      g.globalAlpha=Math.min(.92,f.frostVeil)
      g.drawImage(tex.frost,-w*refract/2,-h*refract/2,w*refract,h*refract)
    }
    if(f.defocus>.01){
      g.globalAlpha=f.defocus
      g.drawImage(tex.small,-w/2,-h/2,w,h)
    }
    g.restore()
  }

  // Each wing bends at the wrist. The tips lag behind the shoulders on the upstroke.
  function flock(g,r,m,f){
    const t=f.phase/(2*Math.PI)
    const pass=m.shot==='reveal'?t*1.8:t
    if(pass>=1)return
    g.save()
    g.translate(r.x,r.y)
    g.fillStyle='#121519'
    for(const [i,lag,y,span] of [[0,0,.24,.06],[1,.13,.18,.038],[2,.21,.3,.046]]){
      const wing=f.phase*m.duration*(1.65+.17*i)+i*2
      const beat=Math.sin(wing),tip=Math.sin(wing-.68)
      const glide=Math.max(0,Math.sin(f.phase*3+i))
      const wrist=.34+(.44*beat-.14)*(1-glide)
      const end=.41+(.72*tip-.34)*(1-glide)
      const x=1.58*pass-.18-lag+f.parallaxX*.8
      const h=y+.052*Math.sin(pass*6+i*.7)+.006*beat+f.parallaxY
      const scale=Math.min(r.w,r.h)*span*(1.2-.45*pass)
      g.save()
      g.translate(x*r.w,h*r.h)
      g.rotate(.19*Math.sin(8*pass+i)-.11)
      g.scale(scale,scale)
      g.globalAlpha=(.9-i*.12)*(1-f.defocus)
      g.beginPath()
      for(const side of [-1,1]){
        g.moveTo(0,.09)
        g.quadraticCurveTo(.47*side,-wrist+.05,side,-end)
        g.bezierCurveTo(.63*side,-end-.09,.51*side,-wrist-.16,0,-.04)
      }
      g.fill()
      g.restore()
    }
    g.restore()
  }

  function optics(g,r,s,m,f,tex,opt){
    g.save()
    g.translate(r.x,r.y)
    g.scale(r.w,r.h)
    const openFade=m.shot==='reveal'?1-Motion.smooth(.15,.68,f.reveal):1
    const useOptics=m.optics!==false&&opt
    const vigScale=useOptics?(.68+.58*opt.openness):1
    const shade=g.createRadialGradient(.5,.48,.38,.5,.5,.78)
    shade.addColorStop(0,'#05060600')
    shade.addColorStop(1,'#050606')
    g.fillStyle=shade
    g.globalAlpha=Math.min(1,(m.shot==='finder'?.42:.34*openFade)*m.soft/65*vigScale*f.settle)
    g.fillRect(0,0,1,1)
    if(s.gloss){
      const x=.2+f.drift*.12
      const shine=g.createLinearGradient(x-.52,0,x+.48,.7)
      shine.addColorStop(0,'#fff0')
      shine.addColorStop(.39,'#fff3')
      shine.addColorStop(.8,'#fff0')
      g.globalAlpha=.72
      g.fillStyle=shine
      g.fillRect(0,0,1,1)
    }
    if(m.preset==='ccd'&&tex){
      if(!tex.scanlines){
        const sl=Paper.surface(2,312)
        const sc=sl.getContext('2d')
        sc.fillStyle='#101221'
        for(let i=0;i<156;i++)sc.fillRect(0,i*2,2,1)
        tex.scanlines=sl
      }
      g.globalAlpha=.08
      g.drawImage(tex.scanlines,0,0,1,1)
    }
    if(m.light&&openFade>.01){
      g.globalCompositeOperation='screen'
      g.globalAlpha=m.light/100*f.settle*openFade
      const glow=g.createRadialGradient(.04,.16,.01,.04,.16,.66)
      glow.addColorStop(0,'#ffad689c')
      glow.addColorStop(.5,'#c5461a34')
      glow.addColorStop(1,'#ff800000')
      g.fillStyle=glow
      g.fillRect(0,0,1,1)
      for(let i=1;i<=18;i++){
        const x=(i*.618)%1+.018*Math.cos(i+f.phase)
        const y=(i*.347)%1+.047*Math.sin(i*4+f.phase)
        const alpha=.38+.32*Math.cos(i+f.phase)
        const baseR=i%3?.0016:.0036
        if(!useOptics){
          g.fillStyle='rgba(255,244,208,'+alpha+')'
          g.beginPath();g.arc(x,y,baseR,0,Math.PI*2);g.fill()
          continue
        }
        const rad=baseR*(.65+opt.openness*1.65)
        if(opt.openness>.42){
          g.fillStyle='rgba(255,244,208,'+(alpha*(.38+.26*opt.openness))+')'
          g.beginPath();g.arc(x,y,rad,0,Math.PI*2);g.fill()
          if(i%3===0){
            g.strokeStyle='rgba(255,248,224,'+(alpha*.42*opt.openness)+')'
            g.lineWidth=.0007
            g.beginPath();g.arc(x,y,rad*.92,0,Math.PI*2);g.stroke()
          }
        }else if(opt.diffraction<.35){
          g.fillStyle='rgba(255,244,208,'+(alpha*.65)+')'
          g.beginPath()
          const rot=i*.4+f.drift*.15
          for(let k=0;k<7;k++){
            const a=rot+k*Math.PI*2/7
            const px=x+Math.cos(a)*rad,py=y+Math.sin(a)*rad
            if(k===0)g.moveTo(px,py);else g.lineTo(px,py)
          }
          g.closePath();g.fill()
        }else{
          g.fillStyle='rgba(255,248,225,'+(alpha*.85)+')'
          g.beginPath();g.arc(x,y,baseR*.55,0,Math.PI*2);g.fill()
          if(i%3===0){
            g.strokeStyle='rgba(255,246,214,'+(alpha*(.35+.55*opt.diffraction))+')'
            g.lineWidth=.0006
            const ray=baseR*(1.6+2.6*opt.diffraction)
            g.beginPath()
            for(let k=0;k<7;k++){
              const a=i*.3+k*Math.PI/7
              g.moveTo(x-Math.cos(a)*ray,y-Math.sin(a)*ray)
              g.lineTo(x+Math.cos(a)*ray,y+Math.sin(a)*ray)
            }
            g.stroke()
          }
        }
      }
      // Sweep the prism streak diagonally across the frame over the clip.
      const sweep=m.shot==='loop'?Math.sin(f.phase):Math.cos(f.phase*.48+.2)
      const px=.49+.31*sweep
      const py=.63-.22*sweep+.05*Math.sin(f.phase*1.5)
      g.translate(px,py)
      g.rotate(-.41+f.drift*.09)
      for(const [sx,sy,alpha] of [[.36,.048,1],[.52,.095,.42]]){
        g.save()
        g.scale(sx,sy)
        g.globalAlpha=m.light/100*f.settle*openFade*alpha
        const prism=g.createRadialGradient(-.28,0,0,0,0,1)
        for(const [at,color] of [[0,'#fff0bacc'],[.22,'#f79a389e'],[.42,'#70e8b288'],[.64,'#3c9cff8e'],[1,'#7d42ff00']]){
          prism.addColorStop(at,color)
        }
        g.fillStyle=prism
        g.fillRect(-1,-1,2,2)
        g.restore()
      }
    }
    const frostLevel=Math.max(f.frostVeil||0,f.frostPortal||0)
    if((f.frostSheen||0)>.01){
      const gx=-.12+(m.shot==='reveal'?f.reveal*1.5:(1-Math.min(1,f.frostVeil||0))*1.35)+f.drift*.08
      const glare=g.createLinearGradient(gx-.42,0,gx+.34,1)
      glare.addColorStop(0,'rgba(255,255,255,0)')
      glare.addColorStop(.44,`rgba(255,255,255,${(.16*f.frostSheen).toFixed(3)})`)
      glare.addColorStop(.52,`rgba(255,255,255,${(.28*f.frostSheen).toFixed(3)})`)
      glare.addColorStop(.60,'rgba(255,255,255,0)')
      g.globalCompositeOperation='screen'
      g.globalAlpha=1
      g.fillStyle=glare
      g.fillRect(0,0,1,1)
    }
    if(frostLevel>.04){
      g.globalCompositeOperation='source-over'
      g.globalAlpha=1
      g.strokeStyle=`rgba(255,255,255,${(.22*Math.min(1,frostLevel)).toFixed(3)})`
      g.lineWidth=.004
      g.strokeRect(.002,.002,.996,.996)
    }
    g.restore()
  }

  function drawIrisIcon(g,cx,cy,ir,openness,color='rgba(255,255,255,.92)'){
    const hole=ir*(.16+.58*openness)
    g.save()
    g.translate(cx,cy)
    g.strokeStyle=color
    g.lineWidth=Math.max(.55,ir*.14)
    g.beginPath();g.arc(0,0,ir,0,Math.PI*2);g.stroke()
    g.beginPath()
    for(let k=0;k<7;k++){
      const a=k*Math.PI*2/7-.25
      const px=Math.cos(a)*hole,py=Math.sin(a)*hole
      if(k===0)g.moveTo(px,py);else g.lineTo(px,py)
    }
    g.closePath();g.stroke()
    g.globalAlpha*=.72
    g.lineWidth=Math.max(.45,ir*.1)
    g.beginPath()
    for(let k=0;k<7;k++){
      const a=k*Math.PI*2/7-.25
      g.moveTo(Math.cos(a)*hole,Math.sin(a)*hole)
      g.lineTo(Math.cos(a+.72)*ir*.94,Math.sin(a+.72)*ir*.94)
    }
    g.stroke()
    g.restore()
  }

  function drawApertureRuler(g,radius,size,baseW,f,ap,tex=null,backdropRect=null){
    const span=radius*1.18
    const ry=radius
    const rh=size*.020
    const targetPos=PhotoMeta.stopPos(ap.value)
    const displayPos=targetPos-f.focus*.65
    const dispAp=f.focus>.06?PhotoMeta.stopToAperture(displayPos):ap.value
    const dispOpt=Motion.apertureProfile(dispAp)

    // Top telemetry chip: live 7-blade iris + F-stop readout + lock indicator (frosted glass)
    const chipH=Math.max(7,size*.032)
    const chipFs=Math.max(5.5,size*.020)
    const chipW=Math.min(radius*1.32,Math.max(radius*.66,chipFs*4.4))
    g.save()
    Paper.frostedPanel(g,{x:-chipW/2,y:-radius-chipH/2,w:chipW,h:chipH},chipH*.45,{
      backdrop:tex?.frost,backdropRect,
      tint:'rgba(10,13,18,.48)',border:'rgba(255,255,255,.32)',sheen:.20,borderWidth:Math.max(.5,baseW*.45)
    })
    drawIrisIcon(g,-chipW*.28,-radius,chipH*.32,dispOpt.openness)
    g.font='600 '+chipFs+'px Consolas,monospace'
    g.textAlign='center';g.textBaseline='middle'
    g.fillStyle='rgba(255,255,255,.94)'
    g.fillText('F'+dispAp,chipW*.08,-radius+chipFs*.03,chipW*.56)
    g.fillStyle=f.focus>.06?'#ff9166':'#adfcb0'
    g.beginPath();g.arc(chipW*.40,-radius,Math.max(1.1,chipH*.11),0,Math.PI*2);g.fill()
    g.restore()

    // Bottom frosted-glass logarithmic sliding aperture ruler
    const pillX=-span*.54,pillY=ry-rh*1.75,pillW=span*1.08,pillH=rh*2.65
    Paper.frostedPanel(g,{x:pillX,y:pillY,w:pillW,h:pillH},rh*.52,{
      backdrop:tex?.frost,backdropRect,
      tint:'rgba(10,13,18,.46)',border:'rgba(255,255,255,.30)',sheen:.20,borderWidth:Math.max(.5,baseW*.45)
    })

    const halfStops=2.15
    const pxPerStop=(span*.96)/(halfStops*2)
    const tickMidY=ry+rh*.28
    g.save()
    g.beginPath();g.roundRect(pillX+baseW*.5,pillY+baseW*.5,pillW-baseW,pillH-baseW,rh*.45);g.clip()
    g.font='600 '+Math.max(5.5,size*.020)+'px Consolas,monospace'
    g.textAlign='center';g.textBaseline='middle'
    const minT=Math.floor((displayPos-halfStops)*3)
    const maxT=Math.ceil((displayPos+halfStops)*3)
    for(let t=minT;t<=maxT;t++){
      const stop=t/3
      if(stop<-.4||stop>9.4)continue
      const rel=stop-displayPos
      const tx=rel*pxPerStop
      const fade=Math.max(0,1-Math.pow(Math.abs(rel)/halfStops,2.2))
      if(fade<=.02)continue
      const isMajor=Math.abs(stop-Math.round(stop))<.02&&stop>=0&&stop<=9
      const th=isMajor?rh*.68:rh*.34
      g.fillStyle='rgba(255,255,255,'+((isMajor?.86:.46)*fade).toFixed(3)+')'
      g.fillRect(tx-baseW*.24,tickMidY-th/2,baseW*.48,th)
      if(isMajor){
        const txt=String(PhotoMeta.STOPS[Math.round(stop)])
        const near=Math.max(0,1-Math.abs(rel)*2.1)
        const alpha=(.66+.30*near)*fade
        g.fillStyle=near>.35?'rgba(255,255,255,'+alpha.toFixed(3)+')':'rgba(226,230,235,'+alpha.toFixed(3)+')'
        g.fillText(txt,tx,ry-rh*.78,pxPerStop*.88)
      }
    }
    const glow=g.createLinearGradient(-span*.12,0,span*.12,0)
    glow.addColorStop(0,'rgba(255,78,60,0)')
    glow.addColorStop(.5,'rgba(255,78,60,.85)')
    glow.addColorStop(1,'rgba(255,78,60,0)')
    g.fillStyle=glow
    g.fillRect(-span*.12,tickMidY-rh*.44,span*.24,rh*.88)
    g.fillStyle='#fff'
    g.fillRect(-baseW*.45,tickMidY-rh*.54,baseW*.9,rh*1.08)
    g.fillStyle='#ff684b'
    g.beginPath();g.arc(0,tickMidY-rh*.66,Math.max(.9,baseW*.45),0,Math.PI*2);g.fill()
    g.restore()
  }

  function focus(g,r,s,m,f,finderMode=false,ap=null,tex=null,screenRect=null){
    const size=Math.min(r.w,r.h)
    const radius=size*(finderMode?.175:.115)+size*(f.focus*.12+.007*f.pulse)
    const tick=radius*.27
    g.save()
    const x=Framing.clamp(r.w*(s.focus.x+f.x*.32),radius+tick,r.w-radius-tick)
    const y=Framing.clamp(r.h*(s.focus.y+f.y*.24),radius+tick,r.h-radius-tick)
    g.translate(r.x+x,r.y+y)
    const baseW=Math.max(.8,size*.0042)
    const color=f.focus>.06?'#fffc':'#fffdf4de'
    for(const [stroke,lw] of [['rgba(0,0,0,.4)',baseW*1.9],[color,baseW]]){
      g.strokeStyle=stroke
      g.lineWidth=lw
      for(const i of [-1,1])for(const j of [-1,1]){
        g.beginPath()
        g.moveTo(i*(radius-tick),j*radius)
        g.lineTo(i*radius,j*radius)
        g.lineTo(i*radius,j*(radius-tick))
        g.stroke()
      }
    }
    if(finderMode){
      const srcRect=screenRect||r
      const backdropRect={x:srcRect.x-(r.x+x),y:srcRect.y-(r.y+y),w:srcRect.w,h:srcRect.h}
      drawApertureRuler(g,radius,size,baseW,f,ap||Paper.resolveAperture(s,m),tex,backdropRect)
    }else{
      g.fillStyle=f.focus>.06?'#ff9166':'#adfcb0'
      g.fillRect(-tick*.48,radius-baseW/2,tick,baseW)
    }
    g.restore()
  }

  function screen(g,r,visible,s,m,f,tex,ap,opt){
    g.save()
    Paper.mask(g,r,Math.min(r.w,r.h)*(m.shot==='finder'?.022:.005))
    photograph(g,r,s,m,f,tex,opt)
    if(m.birds)flock(g,visible,m,f)
    optics(g,visible,s,m,f,tex,opt)
    if(m.shot==='reveal'){
      const openHud=1-Motion.smooth(.08,.55,f.reveal)
      const lcdHud=Motion.smooth(.28,.72,f.reveal)
      if(openHud>.01){
        g.save()
        g.globalAlpha=openHud
        if(s.hud)drawFinderToolbar(g,visible,tex,r)
        if(m.af)focus(g,visible,s,m,f,true,ap,tex,r)
        g.restore()
      }
      if(lcdHud>.01&&s.hud){
        g.save()
        g.globalAlpha=lcdHud
        Paper.drawHud(g,visible,s,m)
        g.restore()
      }
    }else if(m.shot!=='finder'){
      if(s.hud)Paper.drawHud(g,visible,s,m)
      if(m.af)focus(g,visible,s,m,f,false,ap,tex,r)
    }
    g.restore()
  }

  function buildFinderMatte(w,h,r,s,tex){
    const matte=Paper.surface(w,h)
    const g=matte.getContext('2d')
    g.fillStyle='#060708'
    g.fillRect(0,0,w,h)
    g.save()
    g.globalAlpha=.14
    g.drawImage(tex.small,0,0,w,h)
    g.restore()
    const v=g.createRadialGradient(w*.5,h*.5,w*.14,w*.5,h*.5,Math.max(w,h)*.64)
    v.addColorStop(0,'rgba(6,7,8,.25)');v.addColorStop(1,'rgba(4,5,6,.96)')
    g.fillStyle=v;g.fillRect(0,0,w,h)
    g.save()
    g.globalCompositeOperation='destination-out'
    g.beginPath();g.roundRect(r.x,r.y,r.w,r.h,Math.min(r.w,r.h)*.022);g.fill()
    g.restore()
    // Feathered inner negative edge so the bright frame blends softly into the dark matte.
    g.save()
    Paper.mask(g,r,Math.min(r.w,r.h)*.022)
    const feather=Math.min(r.w,r.h)*.046
    for(const [x0,y0,x1,y1,rx,ry,rw,rh] of [
      [r.x,r.y,r.x,r.y+feather,r.x,r.y,r.w,feather],
      [r.x,r.y+r.h,r.x,r.y+r.h-feather,r.x,r.y+r.h-feather,r.w,feather],
      [r.x,r.y,r.x+feather,r.y,r.x,r.y,feather,r.h],
      [r.x+r.w,r.y,r.x+r.w-feather,r.y,r.x+r.w-feather,r.y,feather,r.h]
    ]){
      const edge=g.createLinearGradient(x0,y0,x1,y1)
      edge.addColorStop(0,'rgba(5,6,7,.92)')
      edge.addColorStop(1,'rgba(5,6,7,0)')
      g.fillStyle=edge
      g.fillRect(rx,ry,rw,rh)
    }
    g.restore()
    // Subtle dark negative frame edge markings.
    const u=Math.min(w,h)
    g.font='600 '+Math.max(9,u*.0155)+'px Consolas,monospace'
    g.textBaseline='middle'
    g.fillStyle='rgba(222,212,192,.36)'
    g.textAlign='left'
    g.fillText('FF',r.x+r.w*.42,r.y-u*.025)
    g.fillText(s.model.fullName||s.model.name,r.x+r.w*.68,r.y-u*.025,r.w*.3)
    if(s.watermark!=='none'){
      g.fillText('◀ 22',r.x+u*.01,r.y+r.h+u*.028)
      g.textAlign='right'
      g.fillStyle='rgba(222,212,192,.52)'
      g.fillText('▶ 23',r.x+r.w-u*.01,r.y+r.h+u*.028)
    }
    return matte
  }

  function drawFinderToolbar(g,r,tex=null,screenRect=null){
    const u=Math.min(r.w,r.h)
    const pad=u*.055
    const cx=r.x+r.w-pad
    const top=r.y+r.h*.34
    const step=Math.min(r.h*.072,u*.088)
    const fs=Math.max(2,u*.02)
    g.save()
    const fyEnd=top+step*6+fs*1.25
    const pillW=Math.max(fs*2.2,u*.066)
    const pillTop=top-fs*1.12
    Paper.frostedPanel(g,{x:cx-pillW/2,y:pillTop,w:pillW,h:fyEnd-pillTop},pillW/2,{
      backdrop:tex?.frost,backdropRect:screenRect||r,
      tint:'rgba(12,16,22,.36)',border:'rgba(255,255,255,.26)',sheen:.18,borderWidth:Math.max(.45,u*.002)
    })
    g.textAlign='center';g.textBaseline='middle'
    g.strokeStyle='rgba(255,255,255,.88)'
    g.fillStyle='rgba(255,255,255,.90)'
    g.lineWidth=Math.max(.6,u*.003)
    // Camera swap icon
    const iw=fs*1.25,ih=fs*.9
    g.beginPath();g.roundRect(cx-iw/2,top-ih/2,iw,ih,fs*.22);g.stroke()
    g.beginPath();g.arc(cx,top,fs*.22,0,Math.PI*2);g.stroke()
    // Lens mode pill
    const py=top+step
    g.beginPath();g.roundRect(cx-fs*.46,py-fs*.72,fs*.92,fs*1.44,fs*.46);g.stroke()
    g.beginPath();g.arc(cx,py+fs*.24,fs*.25,0,Math.PI*2);g.stroke()
    // Mode badges
    g.font='600 '+fs*.72+'px Consolas,monospace'
    for(const [idx,label] of [[2,'AEB'],[3,'SMART'],[4,'TIFF'],[5,'RAW']]){
      g.fillText(label,cx,top+step*idx)
    }
    // Flash Auto icon
    const fy=top+step*6
    g.beginPath()
    g.moveTo(cx+fs*.1,fy-fs*.52);g.lineTo(cx-fs*.26,fy+fs*.04)
    g.lineTo(cx+fs*.04,fy+fs*.04);g.lineTo(cx-fs*.1,fy+fs*.52)
    g.lineTo(cx+fs*.26,fy-fs*.06);g.lineTo(cx-fs*.04,fy-fs*.06)
    g.closePath();g.fill()
    g.font='600 '+fs*.66+'px Consolas,monospace'
    g.fillText('Auto',cx,fy+fs*.76)
    g.restore()
  }

  function drawFinderHud(g,r,s,m,t,ap,tex=null){
    const u=Math.min(r.w,r.h)
    if(s.hud)drawFinderToolbar(g,r,tex,r)
    if(s.watermark!=='none'){
      const cardW=Math.min(r.w*.84,u*.92)
      const cardH=Math.max(38,u*.142)
      const cardX=r.x+(r.w-cardW)/2
      const cardY=r.y+r.h-cardH-u*.026
      const rim=g.createLinearGradient(cardX,cardY,cardX+cardW,cardY+cardH)
      rim.addColorStop(0,'rgba(255,255,255,.50)')
      rim.addColorStop(.5,'rgba(255,255,255,.26)')
      rim.addColorStop(1,'rgba(255,255,255,.14)')
      Paper.frostedPanel(g,{x:cardX,y:cardY,w:cardW,h:cardH},Math.min(cardH*.34,u*.034),{
        backdrop:tex?.frost,backdropRect:r,
        tint:'rgba(12,15,20,.44)',border:rim,sheen:.22,borderWidth:Math.max(.85,u*.002)
      })

      const trackW=Math.min(cardW*.66,u*.60)
      const left=r.x+(r.w-trackW)/2
      const barY=cardY+cardH*.28
      const fs=Math.max(9,u*.02)
      const fmtSec=sec=>'00:'+String(Math.round(sec)).padStart(2,'0')
      g.save()
      g.fillStyle='rgba(255,255,255,.32)'
      g.fillRect(left,barY,trackW,Math.max(1.2,u*.0025))
      const dotX=left+trackW*t
      g.fillStyle='rgba(255,255,255,.94)'
      g.fillRect(left,barY,trackW*t,Math.max(1.2,u*.0025))
      g.beginPath();g.arc(dotX,barY+u*.0012,Math.max(2,u*.0055),0,Math.PI*2);g.fill()
      g.font='500 '+fs*.72+'px Consolas,monospace'
      g.textBaseline='middle'
      g.fillStyle='rgba(255,255,255,.76)'
      g.textAlign='right';g.fillText(fmtSec(t*m.duration),left-u*.016,barY)
      g.textAlign='left';g.fillText(fmtSec(m.duration),left+trackW+u*.016,barY)

      g.textAlign='center'
      g.fillStyle='rgba(255,255,255,.96)'
      g.font='600 '+Math.max(11,u*.027)+'px "Microsoft YaHei",sans-serif'
      g.fillText(s.caption||'FrameBack',r.x+r.w/2,cardY+cardH*.56,cardW*.86)
      g.fillStyle='rgba(255,255,255,.68)'
      g.font='500 '+Math.max(9,u*.0195)+'px Consolas,"Microsoft YaHei",sans-serif'
      const info=Paper.resolveMeta(s,m)
      const cam=info.camera||s.model.fullName||s.model.name
      let sub=cam
      if(s.exif!==false&&ap){
        if(info.specs){
          const specText=m.aperture!=null&&/(?:^|[^a-z0-9.])f\s*\/?\s*\d/i.test(info.specs)
            ?info.specs.replace(/(^|[^a-z0-9.])f\s*\/?\s*\d+(?:\.\d+)?/i,'$1f/'+ap.value)
            :(m.aperture!=null?`f/${ap.value}   ·   ${info.specs}`:info.specs)
          sub=`${cam}   ·   ${specText}`
        }else{
          sub=`${cam}   ·   f/${ap.value}`
        }
      }
      g.fillText(sub,r.x+r.w/2,cardY+cardH*.80,cardW*.86)
      g.restore()
    }
  }

  function finder(g,s,m,tex,r,f,matte,t,ap,opt){
    screen(g,r,r,s,m,f,tex,ap,opt)
    g.drawImage(matte,0,0)
    g.save()
    Paper.mask(g,r,Math.min(r.w,r.h)*.022)
    if(m.af)focus(g,r,s,m,f,true,ap,tex,r)
    drawFinderHud(g,r,s,m,t,ap,tex)
    g.restore()
  }

  function create(canvas,s,m){
    const {width:w,height:h}=canvas
    const g=canvas.getContext('2d')
    const p=Framing.place(s,w,h)
    const r=m.shot==='finder'?{x:.11*w,y:.115*h,w:.78*w,h:.77*h}:p.screen
    const tex=texture(s,r,w,h,m)
    const liveVid=!!(s.photos?.main?.kind==='video'||(s.pair&&s.photos?.lcd?.kind==='video'))
    const vidSig=()=>{
      const a=s.photos?.main?.video,b=s.pair?s.photos?.lcd?.video:null,d=s.photos?.main?.delayImage
      return [a?.currentTime,b?.currentTime,d?.currentTime].map(v=>v==null?'-':Math.round(v*120)).join('|')
    }
    let lastSig=liveVid?vidSig():'',plate=null
    g.imageSmoothingQuality='high'
    let render
    if(m.shot==='finder'){
      const matte=buildFinderMatte(w,h,r,s,tex)
      render=t=>{
        if(liveVid){
          const cur=vidSig()
          if(cur!==lastSig){lastSig=cur;tex.refresh?.()}
        }
        updateSoftFocus(tex,s.focus)
        const ap=Paper.resolveAperture(s,m)
        finder(g,s,m,tex,r,Motion.frame(m,t),matte,t,ap,Motion.apertureProfile(ap.value))
      }
    }else{
      plate=Paper.surface(w,h)
      const shell=Paper.surface(w,h)
      Paper.scene(plate,s,p)
      Paper.drawBody(shell.getContext('2d'),p,s)
      render=t=>{
        if(liveVid){
          const cur=vidSig()
          if(cur!==lastSig){lastSig=cur;tex.refresh?.();Paper.scene(plate,s,p)}
        }
        updateSoftFocus(tex,s.focus)
        const ap=Paper.resolveAperture(s,m)
        const opt=Motion.apertureProfile(ap.value)
        const f=Motion.frame(m,t)
        const v=Motion.cameraView(r,w,h,f.reveal)
        const pose=Motion.bodyPose(p,f)
        g.save()
        g.translate(v.x,v.y);g.scale(v.z,v.z)
        g.drawImage(plate,0,0)
        g.save()
        Paper.mask(g,p.art,p.radius||0)
        g.translate(pose.x,pose.y);g.rotate(pose.angle);g.scale(pose.k,pose.k)
        g.translate(-pose.cx,-pose.cy)
        g.drawImage(shell,0,0)
        const x=Math.max(r.x,-v.x/v.z),y=Math.max(r.y,-v.y/v.z)
        const visible={x,y,w:Math.min(r.x+r.w,(w-v.x)/v.z)-x,h:Math.min(r.y+r.h,(h-v.y)/v.z)-y}
        screen(g,r,visible,s,m,f,tex,ap,opt)
        g.restore()
        if(p.wm==='frost'){
          g.save()
          const bevel=g.createLinearGradient(p.art.x,p.art.y,p.art.x+p.art.w,p.art.y+p.art.h)
          bevel.addColorStop(0,'rgba(255,255,255,.68)')
          bevel.addColorStop(.5,'rgba(255,255,255,.32)')
          bevel.addColorStop(1,'rgba(255,255,255,.22)')
          g.strokeStyle=bevel
          g.lineWidth=Math.max(1.2,Math.min(w,h)*.0018)
          g.beginPath();g.roundRect(p.art.x,p.art.y,p.art.w,p.art.h,p.radius||0);g.stroke()
          g.restore()
        }
        if(m.shot==='loop'||t>.54){
          g.globalAlpha=m.shot==='loop'?1:Motion.smooth(.54,.68,t)
          Paper.imprint(g,p,s)
        }
        g.restore()
      }
    }
    render.refreshVideo=()=>{
      if(!liveVid)return
      lastSig=vidSig()
      tex.refresh?.()
      if(plate)Paper.scene(plate,s,p)
    }
    render.focusAt=(px,py,t=0)=>{
      let x=px,y=py
      if(m.shot!=='finder'){
        const f=Motion.frame(m,t)
        const v=Motion.cameraView(r,w,h,f.reveal)
        const pose=Motion.bodyPose(p,f)
        const vx=(x-v.x)/v.z,vy=(y-v.y)/v.z
        const dx=vx-pose.x,dy=vy-pose.y
        const c=Math.cos(-pose.angle),si=Math.sin(-pose.angle)
        x=(dx*c-dy*si)/pose.k+pose.cx
        y=(dx*si+dy*c)/pose.k+pose.cy
      }
      if(x<r.x||x>r.x+r.w||y<r.y||y>r.y+r.h)return null
      return {
        x:Framing.clamp((x-r.x)/r.w,.13,.87),
        y:Framing.clamp((y-r.y)/r.h,.16,.84)
      }
    }
    return render
  }
  return {create,drawIrisIcon}
})()
