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
  function photo(g,src,r,view,mode) {
    g.drawImage(src,...Framing.crop(src,r,view,mode))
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

  let lastBody
  function chassis(model,scale) {
    if(model.image)return model.image
    const resolution=Math.min(4,Math.max(1,Math.ceil(scale*1.3)))
    if(lastBody?.model===model && lastBody.resolution>=resolution)return lastBody.canvas
    const canvas=surface(model.width*resolution,model.height*resolution)
    const c=canvas.getContext('2d')
    c.scale(resolution,resolution)
    FrameModels.draw(c,model)
    lastBody={model,resolution,canvas}
    return canvas
  }
  function camera(g,p,s,lcd,anim){
    const {body:b,screen:r,turn,scale}=p
    const lens=chassis(s.model,scale)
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

    g.save()
    mask(g,r,Math.min(r.w,r.h)*(s.model.image?0:.011))
    box(g,r,'#0c0c0d')
    const fit=Session.adapt(s,'lcd')
    if(s.fit==='auto' && fit==='contain'){
      photo(g,wash(lcd,.79),r,{x:0,y:0,z:1},'cover')
      box(g,r,'#09101975')
    }
    photo(g,lcd,r,s.lcd,fit)
    if(s.gloss){
      const grad=g.createLinearGradient(r.x,r.y,r.x+r.w*.55,r.y+r.h)
      grad.addColorStop(0,'#ffffff37')
      grad.addColorStop(.55,'#ffffff04')
      grad.addColorStop(1,'#00000012')
      box(g,r,grad)
    }
    if(s.grid || anim){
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
    }
    g.restore()
  }

  function caption(g,p,s) {
    const {art:r,footer,margin}=p
    const y=r.y+r.h+(margin+footer)*.5
    const right=s.exif?s.photos.main.info:''
    const family='"PingFang SC","Microsoft YaHei",sans-serif'
    g.fillStyle='#eb592e'
    g.beginPath();g.arc(r.x+footer*.072,y,footer*.072,0,Math.PI*2);g.fill()
    g.fillStyle='#212224'
    g.textBaseline='middle'
    g.textAlign='left'
    g.font='600 '+footer*.296+'px '+family
    g.fillText(s.caption||'FrameBack',r.x+footer*.29,y,r.w*(right ? .41 : .55))
    g.textAlign='right'
    g.fillStyle='#54534f'
    g.font='500 '+footer*.20+'px '+family
    g.fillText(right || 'FRAMEBACK    /    '+s.model.name,r.x+r.w,y,r.w*(right ? .53 : .36))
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

  function draw(canvas,s,time=null) {
    const w=canvas.width,h=canvas.height
    const p=Framing.place(s,w,h)
    const {art,back,main}=p
    const anim=time===null?null:exposure(time)
    const g=canvas.getContext('2d')
    const lcd=(s.pair?s.photos.lcd:s.photos.main).image
    const src=s.photos.main.image
    g.save()
    g.imageSmoothingQuality='high'
    g.fillStyle='#fffdf7'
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
        photo(g,image,behind,{x:0,y:0,z:1},'cover')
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
      const strip=surface(side?edge:main.w,side?main.h:edge)
      const c=strip.getContext('2d')
      c.translate(-main.x,-main.y)
      photo(c,src,main,view,'cover')
      c.setTransform(1,0,0,1,0,0)
      const fade=c.createLinearGradient(0,0,side?edge:0,side?0:edge)
      fade.addColorStop(0,'#0000');fade.addColorStop(1,'#000')
      c.globalCompositeOperation='destination-in'
      c.fillStyle=fade;c.fillRect(0,0,strip.width,strip.height)
      g.drawImage(strip,main.x,main.y)
      g.save()
      const clip={...main}
      if(side)clip.x+=strip.width-1
      else clip.y+=strip.height-1
      mask(g,clip)
      photo(g,src,main,view,'cover')
      g.restore()
    }else photo(g,src,main,view,'cover')
    camera(g,p,s,lcd,anim)
    if(anim?.flare)box(g,art,'rgba(255,253,239,'+anim.flare*.8+')')
    g.restore()
    if(s.border){
      g.save();caption(g,p,s);g.restore()
    }
    return p
  }
  return {draw,surface,exposure}
})()
