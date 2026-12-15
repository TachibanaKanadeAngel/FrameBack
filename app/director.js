const MotionStudio=(()=>{
  const labels={sway:'摇晃幅度',speed:'摇晃速度',breath:'呼吸变焦',blur:'运动模糊',soft:'边缘柔焦',light:'棱镜漏光'}
  const tips={
    reveal:'从屏中照拉远，露出机背和完整构图。最后一刻停稳。',
    loop:'机身与屏中照轻轻错动。首尾相接，适合重复播放。',
    finder:'单独展示屏中照。画面从模糊中落定，结尾向上滑出。'
  }
  // Share the decoded pixel budget across the whole sequence, including large imports.
  const maxPixels=24000000,maxFrames=120
  async function decodeFrame(pic,count,base,loadImage){
    const url=URL.createObjectURL(pic)
    try{
      const image=await loadImage(url)
      const bw=base.videoWidth||base.width||1,bh=base.videoHeight||base.height||1
      if(Math.abs(image.width/image.height*bh/bw-1)>.01){
        throw new Error('前景比例与屏中照不同，请保留原图画幅和透明区域。')
      }
      const scale=Math.min(1,2048/Math.max(image.width,image.height),
        Math.sqrt(maxPixels/(count*image.width*image.height)))
      const frame=Paper.surface(image.width*scale,image.height*scale)
      const g=frame.getContext('2d')
      g.imageSmoothingQuality='high'
      g.drawImage(image,0,0,frame.width,frame.height)
      return frame
    }finally{URL.revokeObjectURL(url)}
  }
  function connect(state,apply,loadImage,openSave){
    const el=id=>document.getElementById(id)
    const dialog=el('director'),canvas=el('motion-screen'),seek=el('seek')
    const play=el('play'),repeat=el('repeat'),file=el('layer-file')
    const dial=el('aperture-dial'),irisCanvas=el('aperture-iris'),box=el('aperture-box')
    let draft,render,playing=false,at=0,request,last,ticket=0,focusDraft,drag=null,life=0
    const currentState=()=>{const base=state();return {...base,_shutterDisabled:true,_compositeDisabled:true,...(focusDraft?{focus:focusDraft}:{})}}
    function redraw(){
      if(!render||!draft)return
      render(at)
      seek.value=Math.round(at*1000)
      const seconds=(at*draft.duration).toFixed(1)
      el('clock').textContent=seconds+' / '+draft.duration+'s'
      seek.setAttribute('aria-valuetext',seconds+' 秒')
    }
    function activeVideos(){
      const st=state(),list=[]
      if(st.photos?.main?.kind==='video')list.push(st.photos.main)
      if(st.pair&&st.photos?.lcd?.kind==='video'&&st.photos.lcd!==st.photos.main)list.push(st.photos.lcd)
      return list
    }
    function syncPreviewVideos(tNorm,isPlay){
      const items=activeVideos()
      if(!items.length)return
      const st=state(),main=items[0]
      const primary=Timeline.primaryVideo(st)||main
      if(isPlay){
        const pSpan=Math.max(1/Timeline.FPS,Timeline.spanOf(primary))
        for(const item of items){
          const v=item.video
          const a0=item.trimStart??0,a1=item.trimEnd??item.duration??5
          v.playbackRate=v===main.video?1:Framing.clamp(Timeline.spanOf(item)/pSpan,.25,4)
          if(v.ended||v.currentTime<a0-.05||v.currentTime>=a1-1/(Timeline.FPS*2))v.currentTime=a0
          if(v.paused)v.play().catch(()=>{})
        }
        if(!st.pair&&Math.abs(st.lcdDelay||0)>.01&&st.photos?.main?.delayImage){
          const dv=st.photos.main.delayImage
          const pos=Timeline.mapElapsed(st,Math.max(0,(main.video.currentTime??0)-(main.trimStart??0)))
          if(pos?.delaySec!=null){
            if(Math.abs(dv.currentTime-pos.delaySec)>.09)dv.currentTime=pos.delaySec
            if(dv.paused)dv.play().catch(()=>{})
          }
        }
      }else{
        const elapsed=Framing.clamp(tNorm,0,1)*(draft?.duration||3)
        const pos=Timeline.mapElapsed(st,elapsed)||{}
        const myLife=life
        for(const item of items){
          const v=item.video
          if(!v.paused)v.pause()
          v.playbackRate=1
          const target=item===st.photos.main?pos.mainSec:item===st.photos.lcd?pos.lcdSec:null
          if(target!=null&&Math.abs(v.currentTime-target)>.02){
            v.onseeked=()=>{
              if(myLife!==life||!render)return
              v.onseeked=null
              render.refreshVideo?.()
              redraw()
            }
            v.currentTime=target
          }
        }
        if(!st.pair&&Math.abs(st.lcdDelay||0)>.01&&st.photos?.main?.delayImage&&pos.delaySec!=null){
          const dv=st.photos.main.delayImage
          if(!dv.paused)dv.pause()
          if(Math.abs(dv.currentTime-pos.delaySec)>.03)dv.currentTime=pos.delaySec
        }
      }
    }
    function tick(now){
      if(!playing)return
      if(now-last>=32){
        at+=(now-last)/(draft.duration*1000)
        last=now
        if(at>=1){
          if(repeat.getAttribute('aria-pressed')==='true')at%=1
          else {at=1;run(false)}
        }
        syncPreviewVideos(at,playing)
        redraw()
      }
      if(playing)request=requestAnimationFrame(tick)
    }
    function run(start){
      cancelAnimationFrame(request)
      playing=start
      play.textContent=start?'暂停':'播放'
      play.setAttribute('aria-label',play.textContent)
      syncPreviewVideos(at,start)
      if(start){
        if(at>=1)at=0
        last=performance.now()
        request=requestAnimationFrame(tick)
      }
    }
    function rebuild(){
      render=Film.create(canvas,currentState(),draft)
      redraw()
      last=performance.now()
    }
    play.onclick=()=>run(!playing)
    repeat.onclick=()=>repeat.setAttribute('aria-pressed',repeat.getAttribute('aria-pressed')!=='true')
    seek.oninput=()=>{at=+seek.value/1000;run(false);redraw()}
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)run(false)})
    canvas.onclick=e=>{
      if(!draft?.af||!render?.focusAt)return
      const rect=canvas.getBoundingClientRect()
      const scale=Math.min(rect.width/canvas.width,rect.height/canvas.height)
      if(!(scale>0))return
      const ox=rect.left+(rect.width-canvas.width*scale)/2
      const oy=rect.top+(rect.height-canvas.height*scale)/2
      const next=render.focusAt((e.clientX-ox)/scale,(e.clientY-oy)/scale,at)
      if(next){
        focusDraft.x=next.x;focusDraft.y=next.y
        redraw()
      }
    }

    function choices(host,items,choose){
      const buttons=[]
      for(const [id,name] of Object.entries(items)){
        const b=document.createElement('button')
        b.textContent=name.label||name
        b.onclick=()=>choose(id)
        el(host).append(b)
        buttons.push([id,b])
      }
      return active=>buttons.forEach(([id,b])=>b.setAttribute('aria-pressed',id===active))
    }
    const markShot=choices('shots',Motion.shots,shot=>{
      if(draft.shot===shot)return
      draft.shot=shot
      at=playing?0:at
      sync();rebuild()
    })
    function reset(preset){
      draft.preset=preset
      for(const key of Object.keys(labels))draft[key]=Motion.presets[preset][key]
      sync();redraw()
    }
    const markPreset=choices('presets',Motion.presets,reset)
    el('motion-reset').onclick=()=>reset(draft.preset)
    const sliders=[]
    for(const [key,label] of Object.entries(labels)){
      const row=document.createElement('label')
      row.className='row'
      const slider=document.createElement('input'),value=document.createElement('output')
      slider.type='range'
      slider.setAttribute('aria-label',label)
      slider.dataset.motion=key
      row.append(label,slider,value)
      el('motion-sliders').append(row)
      function update(){
        slider.value=draft[key]
        value.textContent=draft[key]+'%'
        row.toggleAttribute('data-modified',draft[key]!==Motion.presets[draft.preset][key])
        slider.disabled=draft.shot!=='finder'&&draft.scope==='body'&&['breath','blur'].includes(key)
      }
      slider.oninput=()=>{draft[key]=+slider.value;update();redraw()}
      sliders.push(update)
    }
    for(const n of Motion.durations)el('duration').add(new Option(n+' 秒',n))
    el('duration').onchange=()=>{draft.duration=+el('duration').value;redraw()}
    el('scope').onchange=()=>{draft.scope=el('scope').value;sync();redraw()}
    el('af').onchange=()=>{draft.af=el('af').checked;syncAperture();redraw()}
    el('optics').onchange=()=>{draft.optics=el('optics').checked;redraw()}
    el('birds').onchange=()=>{draft.birds=el('birds').checked;redraw()}
    el('frost').onchange=()=>{draft.frost=el('frost').checked;redraw()}
    const stopButtons=PhotoMeta.QUICK_STOPS.map(val=>{
      const b=document.createElement('button')
      b.type='button'
      b.textContent=String(val)
      b.onclick=()=>{draft.aperture=val;syncAperture();redraw()}
      el('aperture-stops').append(b)
      return [val,b]
    })
    el('aperture-auto').onclick=()=>{
      if(draft.aperture==null)return
      draft.aperture=null
      syncAperture();redraw()
    }
    function drawDial(apValue){
      const dpr=Math.min(2,window.devicePixelRatio||1)
      const cw=Math.max(220,Math.round((dial.clientWidth||282)*dpr))
      const ch=Math.round((dial.clientHeight||34)*dpr)
      if(dial.width!==cw||dial.height!==ch){dial.width=cw;dial.height=ch}
      const dg=dial.getContext('2d')
      const bg=dg.createLinearGradient(0,0,0,ch)
      bg.addColorStop(0,'#1e2124')
      bg.addColorStop(1,'#131517')
      dg.fillStyle=bg
      dg.fillRect(0,0,cw,ch)
      const pos=PhotoMeta.stopPos(apValue)
      const halfStops=2.6
      const pxPerStop=cw/(halfStops*2)
      const cx=cw/2
      dg.font='600 '+Math.round(10*dpr)+'px Consolas,monospace'
      dg.textAlign='center';dg.textBaseline='middle'
      const minT=Math.floor((pos-halfStops)*3)
      const maxT=Math.ceil((pos+halfStops)*3)
      for(let t=minT;t<=maxT;t++){
        const stop=t/3
        if(stop<-.4||stop>9.4)continue
        const rel=stop-pos
        const tx=cx+rel*pxPerStop
        const fade=Math.max(0,1-Math.pow(Math.abs(rel)/halfStops,2.1))
        if(fade<=.02)continue
        const isMajor=Math.abs(stop-Math.round(stop))<.02&&stop>=0&&stop<=9
        const tickH=isMajor?10*dpr:5*dpr
        dg.fillStyle='rgba(255,255,255,'+((isMajor?.86:.40)*fade).toFixed(3)+')'
        dg.fillRect(tx-.7*dpr,ch-tickH-3*dpr,1.4*dpr,tickH)
        if(isMajor){
          const near=Math.max(0,1-Math.abs(rel)*1.9)
          dg.fillStyle='rgba(255,255,255,'+((.60+.36*near)*fade).toFixed(3)+')'
          dg.fillText(String(PhotoMeta.STOPS[Math.round(stop)]),tx,10.5*dpr)
        }
      }
      const glow=dg.createLinearGradient(cx-24*dpr,0,cx+24*dpr,0)
      glow.addColorStop(0,'rgba(255,100,60,0)')
      glow.addColorStop(.5,'rgba(255,100,60,.45)')
      glow.addColorStop(1,'rgba(255,100,60,0)')
      dg.fillStyle=glow
      dg.fillRect(cx-24*dpr,ch-17*dpr,48*dpr,16*dpr)
      dg.fillStyle='#ff6a45'
      dg.fillRect(cx-dpr,3*dpr,2*dpr,ch-5*dpr)
    }
    function syncAperture(){
      if(!draft)return
      const ap=Paper.resolveAperture(currentState(),draft)
      const prof=Motion.apertureProfile(ap.value)
      box.toggleAttribute('data-custom',draft.aperture!=null)
      el('aperture-source').textContent=ap.label
      el('aperture-value').textContent='f/'+ap.value
      el('aperture-auto').disabled=draft.aperture==null
      el('aperture-auto').textContent=draft.aperture==null?'自动中':'恢复自动'
      dial.setAttribute('aria-valuenow',String(ap.value))
      dial.setAttribute('aria-valuetext','f/'+ap.value+' · '+ap.label)
      el('optics').checked=draft.optics!==false
      el('focus-hint').hidden=!draft.af
      canvas.style.cursor=draft.af?'crosshair':''
      for(const [val,btn] of stopButtons)btn.setAttribute('aria-pressed',Math.abs(val-ap.value)<.03)
      const ig=irisCanvas.getContext('2d')
      ig.clearRect(0,0,36,36)
      const irisColor=window.getComputedStyle?.(el('aperture-value'))?.color||'#202422'
      Film.drawIrisIcon(ig,18,18,13,prof.openness,irisColor)
      drawDial(ap.value)
    }
    const dialPxPerStop=()=>(dial.clientWidth||282)/5.2
    function setDialPos(pos,snap=false){
      let p=Framing.clamp(pos,-.15,9)
      if(snap){
        const maj=Math.round(p)
        if(maj>=0&&maj<=9&&Math.abs(p-maj)<.09)p=maj
        else{
          const third=Math.round(p*3)/3
          if(Math.abs(p-third)<.07)p=third
        }
      }
      draft.aperture=PhotoMeta.stopToAperture(p)
      syncAperture();redraw()
    }
    dial.onpointerdown=e=>{
      if(e.button!==0||!draft)return
      dial.setPointerCapture(e.pointerId)
      const cur=PhotoMeta.stopPos(Paper.resolveAperture(currentState(),draft).value)
      drag={id:e.pointerId,x:e.clientX,pos:cur,moved:false}
    }
    dial.onpointermove=e=>{
      if(!drag||drag.id!==e.pointerId)return
      const dx=e.clientX-drag.x
      if(Math.abs(dx)>3)drag.moved=true
      if(drag.moved)setDialPos(drag.pos-dx/dialPxPerStop())
    }
    dial.onpointerup=dial.onpointercancel=e=>{
      if(!drag||drag.id!==e.pointerId)return
      if(!drag.moved){
        const rect=dial.getBoundingClientRect()
        const rel=e.clientX-(rect.left+rect.width/2)
        setDialPos(drag.pos+rel/dialPxPerStop(),true)
      }else{
        setDialPos(drag.pos-(e.clientX-drag.x)/dialPxPerStop(),true)
      }
      drag=null
    }
    dial.onwheel=e=>{
      if(!draft)return
      e.preventDefault()
      const dir=(e.deltaY>0||e.deltaX>0)?1/3:-1/3
      const cur=PhotoMeta.stopPos(Paper.resolveAperture(currentState(),draft).value)
      setDialPos(Math.round((cur+dir)*3)/3)
    }
    dial.onkeydown=e=>{
      if(!draft)return
      const cur=PhotoMeta.stopPos(Paper.resolveAperture(currentState(),draft).value)
      const step=e.shiftKey?1:1/3
      if(e.key==='ArrowLeft'||e.key==='ArrowDown'){e.preventDefault();setDialPos(Math.round((cur-step)*3)/3)}
      else if(e.key==='ArrowRight'||e.key==='ArrowUp'){e.preventDefault();setDialPos(Math.round((cur+step)*3)/3)}
      else if(e.key==='Home'){e.preventDefault();setDialPos(-.15)}
      else if(e.key==='End'){e.preventDefault();setDialPos(9)}
      else if(e.key==='Backspace'||e.key==='Delete'){e.preventDefault();draft.aperture=null;syncAperture();redraw()}
    }
    if(window.ResizeObserver)new ResizeObserver(()=>{if(draft&&dialog.open)syncAperture()}).observe(dial)
    function sync(){
      markShot(draft.shot);markPreset(draft.preset)
      el('shot-tip').textContent=tips[draft.shot]
      el('duration').value=draft.duration
      el('scope-row').hidden=draft.shot==='finder'
      el('scope').value=draft.scope
      el('af').checked=draft.af
      el('birds').checked=draft.birds
      el('frost-row').hidden=draft.shot==='loop'
      el('frost').checked=draft.frost!==false
      el('remove-layer').hidden=!draft.layer
      el('cycles-row').hidden=!(draft.layer?.length>1)
      el('cycles').value=draft.cycles
      el('cycle-count').textContent=draft.cycles+' 次'
      el('add-layer').textContent=draft.layer?'替换前景':'＋ 导入 PNG / WebP'
      sliders.forEach(update=>update())
      syncAperture()
    }
    function describeLayer(){
      el('layer-hint').textContent=draft.layer?
        '已叠加前景 · '+draft.layer.length+' 帧。替换屏中照时会自动移除。':''
    }
    function setLayer(frames,base=null){
      draft.layer=frames
      draft.base=base
      // Start close to 24 fps, with an integral number of passes for a clean loop.
      draft.cycles=frames?.length>1?Framing.clamp(Math.round(draft.duration*24/frames.length),1,15):1
      describeLayer()
      sync();redraw()
    }
    el('cycles').oninput=()=>{
      draft.cycles=+el('cycles').value
      el('cycle-count').textContent=draft.cycles+' 次'
      redraw()
    }
    el('add-layer').onclick=()=>file.click()
    el('remove-layer').onclick=()=>setLayer(null)
    function loading(busy){
      for(const id of ['motion-apply','motion-export','add-layer','remove-layer'])el(id).disabled=busy
    }
    file.onchange=async()=>{
      const files=Array.from(file.files)
      if(!files.length)return
      file.value=''
      if(files.length>maxFrames){
        el('layer-hint').textContent='序列过长，请先精简到 '+maxFrames+' 帧以内。'
        return
      }
      if(files.some(pic=>!['image/png','image/webp'].includes(pic.type))){
        el('layer-hint').textContent='请选用带透明背景的 PNG 或 WebP。'
        return
      }
      const id=++ticket
      const base=(state().pair?state().photos.lcd:state().photos.main).image
      const frames=[]
      const order=new Intl.Collator(undefined,{numeric:true})
      files.sort((a,b)=>order.compare(a.name,b.name))
      loading(true)
      try{
        for(const pic of files){
          el('layer-hint').textContent='正在读取前景 '+(frames.length+1)+' / '+files.length
          frames.push(await decodeFrame(pic,files.length,base,loadImage))
          if(id!==ticket||!dialog.open)return
        }
        setLayer(frames,base)
      }catch(error){
        if(id===ticket)el('layer-hint').textContent=error.message
      }finally{if(id===ticket)loading(false)}
    }
    el('animate').onclick=()=>{
      ++life
      draft={...(state().motion||Motion.setup())}
      focusDraft={...(state().focus||{x:.5,y:.5})}
      el('film-name').textContent=state().model.fullName||state().model.name
      describeLayer()
      const [w,h]=Framing.size(state(),720,true)
      canvas.width=Math.round(w*Math.min(1,940/h))
      canvas.height=Math.min(940,h)
      const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      at=reduce?.45:0
      loading(false);sync()
      dialog.showModal()
      syncAperture()
      rebuild();run(!reduce)
    }
    function dispose(){
      ++life
      ++ticket
      playing=false
      cancelAnimationFrame(request);request=null
      for(const item of activeVideos()){
        const v=item.video
        if(!v.paused)v.pause()
        v.onseeked=null
        v.playbackRate=1
      }
      const delayed=state().photos?.main?.delayImage
      if(delayed){
        if(!delayed.paused)delayed.pause()
        delayed.onseeked=null
      }
      render=draft=focusDraft=drag=null
      canvas.width=canvas.height=1
    }
    dialog.onclose=()=>{if(!dialog.open&&draft)dispose()}
    dialog.querySelector('.close').onclick=()=>dialog.close()
    function save(exportNow){
      const config=draft,focus=focusDraft?{...focusDraft}:null
      dispose()
      dialog.close()
      apply(config,focus)
      if(exportNow)openSave('motion')
    }
    el('motion-apply').onclick=()=>save(false)
    el('motion-export').onclick=()=>save(true)
  }
  return {connect}
})()
