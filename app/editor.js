;(()=>{
  'use strict'
  const byId=id=>document.getElementById(id)
  const all=selector=>Array.from(document.querySelectorAll(selector))
  const canvas=byId('printout'),mat=byId('mat')
  const params=new URLSearchParams(location.search)
  const first=FrameModels.find(params.get('cam')||'xe1')
  const targets={lcd:'屏中素材',main:'主画面',body:'机身'}
  const undo=[],redo=[]
  let s,syncRack,examples,paris=null,target='lcd',placement,request,timer,slot='main',importTicket=0,bodyTicket=0
  let highlight=null,highlightTimer=null,swatchLcd,swatchMain,persistPrefs=true,lastPrefs=''
  let loadingPhotos=false,loadingBody=false,videoPlaying=true,videoRaf=null,delayLoading=false,lastVideoDraw=0
  let shutterCaptureTicket=0,shutterDrag=null
  let actorRaf=null,actorPreviewTime=0,actorImportTicket=0
  const urlVideos=new Map()

  const hasVideo=()=>!!(s&&(s.photos.main?.kind==='video'||(s.pair&&s.photos.lcd?.kind==='video')))
  const primaryVideoItem=()=>{
    if(!s)return null
    return s.photos.main?.kind==='video'?s.photos.main:(s.pair&&s.photos.lcd?.kind==='video'?s.photos.lcd:null)
  }
  const allVideoItems=()=>{
    if(!s)return []
    const list=[]
    if(s.photos.main?.kind==='video')list.push(s.photos.main)
    if(s.pair&&s.photos.lcd?.kind==='video'&&s.photos.lcd!==s.photos.main)list.push(s.photos.lcd)
    if(s.photos.main?.delayImage)list.push({video:s.photos.main.delayImage,item:s.photos.main,isDelay:true})
    return list
  }
  const formatClock=sec=>{
    const n=Math.max(0,Number(sec)||0)
    const m=Math.floor(n/60),r=Math.floor(n-m*60)
    return String(m).padStart(2,'0')+':'+String(r).padStart(2,'0')
  }

  function updateActions(){
    byId('animate').disabled=byId('export').disabled=loadingBody||loadingPhotos
  }
  function beginImport(loading){
    loadingPhotos=loading
    updateActions()
    return ++importTicket
  }

  try{
    const savedTheme=localStorage.getItem('frameback-theme')
    if(['paper','night','mist'].includes(savedTheme))document.documentElement.dataset.theme=savedTheme
  }catch{}

  function notice(message){
    clearTimeout(timer)
    byId('notice').textContent=message
    byId('notice').hidden=false
    timer=setTimeout(()=>byId('notice').hidden=true,3400)
  }

  function cloneComposite(c){
    if(!c)return null
    return {
      ...c,
      transform:c.transform?{...c.transform}:{x:0,y:0,scale:1},
      fox:c.fox?{...c.fox}:c.fox,
      events:c.events?{...c.events,blink:c.events.blink?{...c.events.blink,times:[...(c.events.blink.times||[])]}:c.events.blink}:c.events,
      layers:Array.isArray(c.layers)?c.layers.map(l=>({...l})):c.layers,
      reference:c.reference?{...c.reference}:c.reference
    }
  }
  function duplicate(){
    // Retain references to the pixel buffers while copying mutable placement values.
    const photos={
      main:s.photos.main?{...s.photos.main}:s.photos.main,
      lcd:s.photos.lcd?{...s.photos.lcd}:s.photos.lcd
    }
    return {...s,photos,main:{...s.main},lcd:{...s.lcd},body:{...s.body},inset:{...s.inset},focus:{...s.focus},
      shutter:s.shutter?{...s.shutter}:null,composite:cloneComposite(s.composite)}
  }
  function historyButtons(){
    byId('past').disabled=!undo.length
    byId('future').disabled=!redo.length
  }
  function savePoint(){
    persistPrefs=true
    undo.push(duplicate())
    if(undo.length>32)undo.shift()
    redo.length=0
    historyButtons()
  }
  function travel(from,to){
    if(!s || !from.length)return
    beginImport(false)
    cancelBodyLoad()
    to.push(duplicate())
    s=from.pop()
    sync()
  }
  function layer(key){
    return key==='body'&&s.layout==='float'?'inset':key
  }
  function reset(key){
    s[layer(key)]=key==='body'?Session.bodyView(s.layout):Session.fresh()
    if(key==='lcd')s.focus={x:.5,y:.5}
  }
  function flashLayer(key){
    cancelAnimationFrame(highlightTimer)
    const start=performance.now()
    function step(now){
      const elapsed=now-start
      const alpha=Math.max(0,1-elapsed/460)
      highlight=alpha>.01?{key,alpha:alpha*.85}:null
      queue()
      if(highlight)highlightTimer=requestAnimationFrame(step)
    }
    highlight={key,alpha:.85}
    queue()
    highlightTimer=requestAnimationFrame(step)
  }
  function render(){
    request=null
    const [w,h]=Framing.size(s,1000)
    if(canvas.width!==w)canvas.width=w
    if(canvas.height!==h)canvas.height=h
    const width=Math.min(mat.clientWidth-24,(mat.clientHeight-16)*w/h)
    if(width>0){
      canvas.style.width=width+'px'
      canvas.style.height=width*h/w+'px'
    }
    if(s.composite&&!hasVideo())s._actorPreviewTime=actorPreviewTime
    placement=Paper.draw(canvas,s,null,highlight)
  }
  function queue(){
    if(s && !request)request=requestAnimationFrame(render)
  }
  function meter(input,value){
    input.value=value
    input.nextElementSibling.textContent=input.value+'%'
  }
  function select(key,shouldFlash=false){
    target=key
    const zoom=byId('zoom')
    zoom.min=key==='body'?30:100
    zoom.max=key==='body'?100:400
    meter(zoom,Math.round(s[layer(key)].z*100))
    meter(byId('offsetX'),Math.round(s[layer(key)].x*100))
    meter(byId('offsetY'),Math.round(s[layer(key)].y*100))
    byId('current').textContent='正在调整 · '+targets[target]
    for(const button of all('#target button'))button.setAttribute('aria-pressed',button.dataset.value===key)
    if(shouldFlash)flashLayer(key)
  }
  function renderSwatches(force=false){
    const lcd=Paper.lcdImage(s)
    const main=Paper.mainImage(s)
    if(!force&&lcd===swatchLcd&&main===swatchMain)return
    swatchLcd=lcd
    swatchMain=main
    const host=byId('swatches')
    host.textContent=''
    for(const hex of Paper.palette(lcd,main)){
      const btn=document.createElement('button')
      btn.type='button'
      btn.className='swatch'
      btn.style.background=hex
      btn.title='应用吸色 '+hex+' 作为纯色底图'
      btn.setAttribute('aria-label','应用底色 '+hex)
      btn.onclick=()=>{
        savePoint()
        s.backdrop='solid'
        s.color=hex
        sync()
        notice('已切换为照片提取色 '+hex)
      }
      host.append(btn)
    }
  }
  function describeMeta(){
    const mainM=s.photos.main.meta||PhotoMeta.empty()
    const lcdM=(s.pair?s.photos.lcd:s.photos.main).meta||PhotoMeta.empty()
    const active=s.wmSource==='lcd'?lcdM:mainM
    const fallbackCam=s.model.fullName||s.model.name
    byId('wm-camera').placeholder=s.wmSource==='body'?`当前机身：${fallbackCam}`:(active.camera?`自动识别：${active.camera}`:`跟随机身：${fallbackCam}`)
    byId('wm-meta').placeholder=active.exposure?`自动识别：${active.exposure}`:'自动识别焦距/光圈/快门/ISO'
    const lines=[]
    if(active.camera)lines.push('机身 · '+active.camera+(active.lens?' / '+active.lens:''))
    if(active.exposure)lines.push('曝光 · '+active.exposure+(active.ev!=null&&Math.abs(active.ev)>=.05?` · ${active.ev>0?'+':''}${active.ev.toFixed(1)} EV`:''))
    if(active.takenAt)lines.push('时间 · '+active.takenAt.full)
    const gap=s.pair?PhotoMeta.gap(lcdM,mainM):null
    if(gap)lines.push('双景 · '+gap.label)
    byId('metadata').textContent=lines.length?lines.join('\n'):'未读到原相机 EXIF，水印将显示机身名，也可在上方手动填写。'
    const bar=byId('moment-bar')
    if(gap){
      byId('moment-text').textContent=gap.label
      bar.hidden=false
    }else{
      bar.hidden=true
    }
  }
  const prefKeys=['layout','ratio','rotate','watermark','wmSource','exif','wmDate','paletteStrip','hud','shadow','gloss','grid','look','lookScope']
  let prefsTimer=null
  function savePrefsNow(){
    if(!persistPrefs)return
    try{
      const data={}
      for(const k of prefKeys)data[k]=s[k]
      const json=JSON.stringify(data)
      if(json===lastPrefs)return
      lastPrefs=json
      localStorage.setItem('frameback-prefs',json)
    }catch{}
  }
  function savePrefs(){
    if(!persistPrefs||prefsTimer)return
    prefsTimer=setTimeout(()=>{prefsTimer=null;savePrefsNow()},150)
  }
  function applyPrefsAndRecipe(state){
    const allow=Recipe.ALLOW
    const ratios=[0,1,0.8,0.75,0.5625,1.5,16/9]
    const matchRatio=v=>Number.isFinite(v)?ratios.find(x=>Math.abs(x-v)<1e-3):undefined
    const hasRecipe=Recipe.hasRecipe(params)
    persistPrefs=!hasRecipe
    let explicitBorder=false
    if(!hasRecipe){
      try{
        const saved=JSON.parse(localStorage.getItem('frameback-prefs')||'null')
        if(saved && typeof saved==='object'){
          for(const k of prefKeys){
            if(!(k in saved))continue
            if(allow[k]){if(allow[k].includes(saved[k]))state[k]=saved[k]}
            else if(k==='ratio'){const m=matchRatio(Number(saved.ratio));if(m!==undefined)state.ratio=m}
            else if(k==='split'){const v=Number(saved.split);if(Number.isFinite(v))state.split=Framing.clamp(v,.3,.7)}
            else if(typeof saved[k]==='boolean'){
              state[k]=saved[k]
              if(k==='border')explicitBorder=true
            }
          }
        }
      }catch{}
    }
    Recipe.apply(state,params)
    if(params.has('border'))state.border=params.get('border')!=='0'
    else if(!explicitBorder||params.has('wm'))state.border=!['none','overlay','frost'].includes(state.watermark)
  }
  function sync(immediate=false){
    if(s.motion?.layer&&s.motion.base!==(s.pair?s.photos.lcd:s.photos.main).image){
      s.motion={...s.motion,layer:null,base:null,cycles:1}
    }
    byId('animate').toggleAttribute('data-applied',!!s.motion)
    savePrefs()
    historyButtons()
    for(const el of all('[data-field]')){
      const key=el.dataset.field
      if(el.type==='checkbox')el.checked=!!s[key]
      else if(el.type==='range'){
        if(el.dataset.unit)meter(el,Math.round(s[key]*el.dataset.unit))
        else el.value=s[key]??0
      }
      else if(el.value!==String(s[key]??''))el.value=s[key]??''
    }
    for(const group of all('[data-for="layout"],[data-for="rotate"],[data-for="watermark"],[data-for="lookScope"]')){
      for(const button of group.children)button.setAttribute('aria-pressed',s[group.dataset.for]===button.dataset.value)
    }
    const matchPreset={
      'live-split':s.layout==='stack'&&s.ratio===.75&&s.backdrop==='lcd'&&!s.soft&&!s.border&&s.watermark==='none'&&!s.hud,
      'live-matte':s.layout==='stack'&&s.ratio===.75&&s.backdrop==='solid'&&!s.soft&&!s.border&&s.watermark==='none'&&!s.hud,
      'live-float':s.layout==='float'&&s.ratio===.75&&!s.border&&s.watermark==='none'&&!s.hud,
      'cinema-film':s.layout==='stack'&&s.ratio===.75&&s.backdrop==='main'&&s.look==='cool'&&s.paletteStrip&&s.watermark==='classic',
      classic:s.layout==='stack'&&s.ratio===0&&s.backdrop==='lcd'&&s.soft&&s.border&&s.watermark==='classic'&&s.hud
    }
    for(const button of all('#style-presets [data-preset]')){
      button.setAttribute('aria-pressed',String(!!matchPreset[button.dataset.preset]))
    }
    for(const key of ['lcd','main']){
      const thumb=byId('thumb-'+key)
      const entry=s.photos[s.pair?key:'main']
      const src=entry.thumbUrl||entry.image.src
      if(src&&thumb.getAttribute('src')!==src)thumb.setAttribute('src',src)
    }
    byId('same').checked=!s.pair
    byId('exchange').disabled=!s.pair
    byId('choose-lcd').classList.toggle('related',!s.pair)
    byId('print').hidden=s.watermark==='none'
    byId('look-scope-row').hidden=s.look==='none'
    byId('background').hidden=byId('split-row').hidden=s.layout==='float'
    byId('tint').hidden=s.backdrop!=='solid'
    byId('haze').hidden=s.backdrop==='solid'
    byId('dimensions').textContent=Framing.size(s,2048).join(' × ')+' px'
    const custom=!!s.model.custom
    byId('calibration').hidden=!custom
    byId('copy').hidden=custom||location.protocol==='file:'
    syncRack()
    if(custom){
      for(const input of all('[data-edge]')){
        const i=Number(input.dataset.edge)
        meter(input,+(100*s.model.window[i]/(i%2?s.model.height:s.model.width)).toFixed(1))
      }
    }
    describeMeta()
    syncActorUi()
    renderSwatches()
    updateVideoUi()
    driveActorLoop()
    driveVideoLoop()
    select(target)
    if(immediate)render()
    else queue()
  }

  function defaultComposite(kind='fox'){
    if(kind!=='fox')return null
    return {enabled:true,kind:'fox',target:'main',fit:'cover',
      transform:{x:0,y:.12,scale:1},fox:{wind:.68,shake:.38,spread:false},
      events:{blink:{times:[1.12,4.35],closed:.155,afterShutter:.9}},layers:null}
  }
  function syncActorUi(){
    if(!s)return
    const comp=s.composite
    const body=byId('actor-body')
    for(const btn of all('[data-actor-kind]')){
      btn.setAttribute('aria-pressed',String(btn.dataset.actorKind===(comp?(comp.kind||'fox'):'none')))
    }
    byId('actor-import').setAttribute('aria-pressed',String(comp?.kind==='custom'))
    if(!comp){body.hidden=true;return}
    body.hidden=false
    const kind=comp.kind||'fox'
    for(const btn of all('[data-actor-target]'))btn.setAttribute('aria-pressed',String((comp.target||'main')===btn.dataset.actorTarget))
    const tr=comp.transform||{}
    const setRange=(id,val,text)=>{const el=byId(id);el.value=String(val);el.nextElementSibling.textContent=text}
    setRange('actor-scale',Math.round((tr.scale??1)*100),Math.round((tr.scale??1)*100)+'%')
    setRange('actor-x',Math.round((tr.x||0)*100),Math.round((tr.x||0)*100))
    setRange('actor-y',Math.round((tr.y||0)*100),Math.round((tr.y||0)*100))
    const foxMode=kind==='fox'
    byId('actor-wind-row').hidden=!foxMode
    byId('actor-shake-row').hidden=!foxMode
    if(foxMode){
      const f=comp.fox||{}
      setRange('actor-wind',Math.round((f.wind??.68)*100),Math.round((f.wind??.68)*100)+'%')
      setRange('actor-shake',Math.round((f.shake??.38)*100),Math.round((f.shake??.38)*100)+'%')
    }
    const blink=comp.events?.blink||{}
    const times=Array.isArray(blink.times)?blink.times:[]
    const after=Number.isFinite(blink.afterShutter)?blink.afterShutter:null
    byId('actor-blinks').textContent=(times.length?times.map(t=>t.toFixed(2)+'s').join(' · '):'无手动时刻')+(after?' · 快门后 +'+after.toFixed(1)+'s':'')
    byId('actor-after').checked=after!=null
    let hint=''
    if(foxMode)hint='内置月下狐狸（围巾 / 身体 / 头耳 / 眼口 4 部分同时绘制）· 6 秒循环'
    else{
      const parts=comp.layers||[]
      const pairs=parts.filter(l=>l.blinkImage).length
      hint=parts.length+' 个部件同时叠加'+(pairs?` · ${pairs} 组眨眼变体`:' · 命名为 name-open / name-blink 可组成眨眼部件')
    }
    if(s.motion)hint+=' · 动态短片暂不使用角色前景'
    if(!hasVideo())hint+=' · 静态图 20fps 循环预览'
    byId('actor-hint').textContent=hint
  }
  function driveActorLoop(){
    cancelAnimationFrame(actorRaf);actorRaf=null
    const active=!!(s?.composite&&s.composite.enabled!==false)
    if(!active||hasVideo()||document.hidden||document.querySelector('dialog[open]'))return
    let last=performance.now()
    const step=now=>{
      actorRaf=null
      if(!s?.composite||hasVideo()||document.hidden||document.querySelector('dialog[open]'))return
      const dt=Math.min(.08,Math.max(0,(now-last)/1000))
      last=now
      actorPreviewTime=(actorPreviewTime+dt)%6
      if(now-(step.lastDraw||0)>=50){step.lastDraw=now;s._actorPreviewTime=actorPreviewTime;queue()}
      actorRaf=requestAnimationFrame(step)
    }
    actorRaf=requestAnimationFrame(step)
  }

  function connectControls(){
    let changing=null
    const continuous=all('input[type="range"],input[type="text"],input[type="color"]')
    const begin=el=>{
      if(changing!==el)savePoint()
      changing=el
    }
    for(const el of continuous){
      el.onchange=el.onblur=()=>{changing=null}
    }
    for(const el of all('[data-field]')){
      el.oninput=()=>{
        if(continuous.includes(el))begin(el)
        else {changing=null;savePoint()}
        const key=el.dataset.field
        s[key]=el.type==='checkbox'?el.checked:el.type==='range'?(el.dataset.unit?Number(el.value)/el.dataset.unit:Number(el.value)):key==='ratio'?Number(el.value):el.value
        sync()
      }
    }
    for(const btn of all('#style-presets [data-preset]')){
      btn.onclick=()=>{
        const name=btn.dataset.preset
        savePoint()
        Session.applyPreset(s,name)
        if(name==='live-matte'){
          const lcd=(s.pair?s.photos.lcd:s.photos.main).image
          const pal=Paper.palette(lcd,s.photos.main.image)
          const isBalanced=hex=>{
            const n=parseInt(hex.slice(1),16)
            const r=(n>>16)&255,gr=(n>>8)&255,b=n&255
            const lum=(r*.299+gr*.587+b*.114)/255
            return lum>=.14&&lum<=.88
          }
          const pick=pal.find(c=>c!=='#d9cbb4'&&isBalanced(c))||pal.find(isBalanced)||pal[0]
          if(pick)s.color=pick
          renderSwatches(true)
        }
        sync()
        notice('已应用「'+btn.textContent+'」一键模板')
      }
    }
    byId('resample-swatches').onclick=()=>{
      if(!hasVideo())return
      renderSwatches(true)
      notice('已提取当前视频帧配色')
    }
    byId('video-play').onclick=toggleVideo
    for(const btn of all('[data-actor-kind]')){
      btn.onclick=()=>{
        const kind=btn.dataset.actorKind
        if(kind==='none'){
          if(!s.composite)return
          savePoint();s.composite=null;sync();driveActorLoop();notice('已移除角色前景')
        }else if(kind==='fox'){
          if(s.composite?.kind==='fox')return
          savePoint();s.composite=defaultComposite('fox');sync();driveActorLoop();notice('已叠加月下狐狸：部件同时绘制，快门定格后仍按眨眼轨道眨眼')
        }
      }
    }
    byId('actor-import').onclick=()=>byId('actor-file').click()
    byId('actor-file').onchange=async()=>{
      const input=byId('actor-file')
      const files=Array.from(input.files||[]).filter(f=>isImageFile(f))
      input.value=''
      if(!files.length){notice('请选择 PNG 或 WebP 部件图片');return}
      const ticket=++actorImportTicket
      const order=new Intl.Collator(undefined,{numeric:true})
      files.sort((a,b)=>order.compare(a.name,b.name))
      const loaded=[]
      try{
        for(const file of files){
          const url=URL.createObjectURL(file)
          const image=await loadImage(url)
          loaded.push({file,url,image,base:file.name.replace(/\.[^.]+$/,'')})
        }
      }catch(error){notice(error.message);return}
      if(ticket!==actorImportTicket)return
      const groups=new Map()
      for(const item of loaded){
        const m=/^(.*?)[-_ ](open|blink|closed|shut)$/i.exec(item.base)
        if(!m)continue
        if(!groups.has(m[1]))groups.set(m[1],{})
        groups.get(m[1])[/open/i.test(m[2])?'open':'blink']=item
      }
      const consumed=new Set(),layers=[]
      for(const [name,g] of groups){
        if(g.open&&g.blink){
          consumed.add(g.open);consumed.add(g.blink)
          layers.push({id:'part-'+layers.length,name,image:g.open.image,blinkImage:g.blink.image,z:layers.length})
        }
      }
      for(const item of loaded){
        if(consumed.has(item))continue
        const m=/^(.*?)[-_ ](open|blink|closed|shut)$/i.exec(item.base)
        const name=m?m[1]+(m[2].toLowerCase()==='open'?'':'-'+m[2].toLowerCase()):item.base
        if(m&&/open/i.test(m[2])){
          const g=groups.get(m[1])
          if(g?.blink)continue
        }
        layers.push({id:'part-'+layers.length,name,image:item.image,z:layers.length})
      }
      if(!layers.length){notice('没有可用的部件图片');return}
      const prev=s.composite
      const base=prev||defaultComposite('fox')
      const next=cloneComposite(base)
      next.kind='custom'
      next.target=prev?.target||'main'
      next.fit=prev?.fit||'cover'
      if(!prev)next.transform={x:0,y:0,scale:1}
      next.layers=layers
      next.reference={width:layers[0].image.width||1,height:layers[0].image.height||1}
      savePoint()
      s.composite=next
      sync();driveActorLoop()
      const pairs=layers.filter(l=>l.blinkImage).length
      notice(`已叠加 ${layers.length} 个部件${pairs?`（${pairs} 组眨眼）`:''}，按同一时刻同时绘制`)
    }
    for(const btn of all('[data-actor-target]')){
      btn.onclick=()=>{
        if(!s?.composite)return
        const target=btn.dataset.actorTarget
        if(s.composite.target===target)return
        savePoint();s.composite={...s.composite,target};sync()
      }
    }
    const bindActorRange=(id,mutate)=>{
      const el=byId(id)
      el.oninput=()=>{
        if(!s?.composite)return
        begin(el)
        s.composite=mutate(cloneComposite(s.composite),Number(el.value))
        syncActorUi();queue()
      }
    }
    bindActorRange('actor-scale',(c,v)=>({...c,transform:{...c.transform,scale:v/100}}))
    bindActorRange('actor-x',(c,v)=>({...c,transform:{...c.transform,x:v/100}}))
    bindActorRange('actor-y',(c,v)=>({...c,transform:{...c.transform,y:v/100}}))
    bindActorRange('actor-wind',(c,v)=>({...c,fox:{...(c.fox||{}),wind:v/100}}))
    bindActorRange('actor-shake',(c,v)=>({...c,fox:{...(c.fox||{}),shake:v/100}}))
    byId('actor-blink-add').onclick=()=>{
      if(!s?.composite)return
      const p=primaryVideoItem()
      const t=hasVideo()&&p?.video?Math.max(0,(p.video.currentTime-(p.trimStart??0))):actorPreviewTime
      const at=+t.toFixed(2)
      const cur=cloneComposite(s.composite)
      const blink=cur.events?.blink||{times:[],closed:.155,afterShutter:.9}
      const times=[...(blink.times||[])].filter(x=>Math.abs(x-at)>.08)
      times.push(at);times.sort((a,b)=>a-b)
      savePoint()
      s.composite={...cur,events:{...cur.events,blink:{...blink,times}}}
      syncActorUi();queue()
      notice('已在 '+at.toFixed(2)+'s 添加一次眨眼')
    }
    byId('actor-blink-clear').onclick=()=>{
      if(!s?.composite)return
      const cur=cloneComposite(s.composite)
      const blink=cur.events?.blink||{closed:.155,afterShutter:.9}
      if(!(blink.times||[]).length)return
      savePoint()
      s.composite={...cur,events:{...cur.events,blink:{...blink,times:[]}}}
      syncActorUi();queue()
      notice('已清空手动眨眼时刻')
    }
    byId('actor-after').onchange=()=>{
      if(!s?.composite)return
      const cur=cloneComposite(s.composite)
      const blink=cur.events?.blink||{times:[],closed:.155}
      const afterShutter=byId('actor-after').checked?.9:null
      savePoint()
      s.composite={...cur,events:{...cur.events,blink:{...blink,afterShutter}}}
      syncActorUi();queue()
    }
    byId('shutter-toggle').onclick=toggleShutter
    byId('shutter-fire').onclick=()=>{
      if(!s?.shutter||!shutterAvailable())return
      const p=primaryVideoItem()
      if(!p?.video)return
      savePoint()
      setShutterMark(p.video.currentTime,{replay:true})
    }
    byId('shutter-cover').onclick=saveShutterStill
    for(const btn of all('[data-shutter-mode]')){
      btn.onclick=()=>{
        if(!s?.shutter)return
        const mode=btn.dataset.shutterMode
        if(!['lcd','main','sync'].includes(mode)||s.shutter.mode===mode)return
        savePoint()
        s.shutter={...s.shutter,mode}
        sync()
        notice(mode==='sync'?'已切到同步对比：两边继续播放':mode==='lcd'?'已切换：屏内停在快门帧':'已切换：屏外主画面停在快门帧')
      }
    }
    const marker=byId('shutter-marker'),scrubWrap=byId('video-scrub').parentElement
    const markerFraction=e=>{
      const rect=scrubWrap.getBoundingClientRect()
      return rect.width>0?Framing.clamp((e.clientX-rect.left)/rect.width,0,1):0
    }
    marker.onpointerdown=e=>{
      if(e.button!==0||!s?.shutter||!shutterAvailable())return
      e.preventDefault()
      try{marker.setPointerCapture(e.pointerId)}catch{}
      shutterDrag={id:e.pointerId,moved:false}
    }
    marker.onpointermove=e=>{
      if(!shutterDrag||shutterDrag.id!==e.pointerId)return
      const cfg=Timeline.shutterConfig(s)
      if(!cfg)return
      const idx=Math.round(markerFraction(e)*(cfg.total-1))
      const mark=+(cfg.t0+idx/Timeline.FPS).toFixed(4)
      if(!shutterDrag.moved){
        if(Math.abs(mark-(s.shutter.markSec??-1))<1e-6)return
        shutterDrag.moved=true
        savePoint()
        videoPlaying=false;cancelAnimationFrame(videoRaf);videoRaf=null
      }
      s.shutter={...s.shutter,markSec:mark,frame:null,frameAt:null}
      const p=primaryVideoItem()
      if(p?.video){if(!p.video.paused)p.video.pause();p.video.currentTime=mark}
      updateShutterUi();updateVideoUi();queue()
    }
    const endMarkerDrag=(e,commit)=>{
      if(!shutterDrag||shutterDrag.id!==e.pointerId)return
      const drag=shutterDrag
      shutterDrag=null
      try{marker.releasePointerCapture(e.pointerId)}catch{}
      if(!s?.shutter)return
      if(drag.moved){
        if(commit)setShutterMark(s.shutter.markSec,{replay:false})
      }else{
        const cfg=Timeline.shutterConfig(s)
        const p=primaryVideoItem()
        if(p?.video&&cfg?.valid)jumpToVideoTime(p,cfg.markSec)
      }
    }
    marker.onpointerup=e=>endMarkerDrag(e,true)
    marker.onpointercancel=e=>endMarkerDrag(e,false)
    byId('video-scrub').oninput=()=>{
      const p=primaryVideoItem()
      if(!p?.video)return
      videoPlaying=false
      const targetTime=Timeline.scrubTime(p,Number(byId('video-scrub').value)/1000)
      p.video.pause()
      p.video.onseeked=()=>{p.video.onseeked=null;renderSwatches(true);queue()}
      p.video.currentTime=targetTime
      syncVideoElements(true,false)
      updateVideoUi()
      driveVideoLoop()
      queue()
    }
    byId('trim-start').oninput=()=>{
      const p=primaryVideoItem();if(!p)return
      begin(byId('trim-start'))
      const next=Timeline.applyTrim(p,'start',Number(byId('trim-start').value))
      if(next){p.trimStart=next.trimStart;p.trimEnd=next.trimEnd}
      syncVideoElements(true,false)
      updateVideoUi();queue()
    }
    byId('trim-end').oninput=()=>{
      const p=primaryVideoItem();if(!p)return
      begin(byId('trim-end'))
      const next=Timeline.applyTrim(p,'end',Number(byId('trim-end').value))
      if(next){p.trimStart=next.trimStart;p.trimEnd=next.trimEnd}
      syncVideoElements(true,false)
      updateVideoUi();queue()
    }
    byId('video-reset-trim').onclick=()=>{
      const p=primaryVideoItem();if(!p)return
      savePoint()
      p.trimStart=0;p.trimEnd=+Math.min(p.duration,Timeline.MAX_LIVE).toFixed(2)
      s.lcdDelay=0
      syncVideoElements(true,false)
      sync()
    }
    for(const [id,prop] of [['zoom','z'],['offsetX','x'],['offsetY','y']]){
      const el=byId(id)
      el.oninput=()=>{
        begin(el)
        s[layer(target)][prop]=Number(el.value)/100
        select(target)
        queue()
      }
    }
    for(const el of all('[data-edge]')){
      el.oninput=()=>{
        begin(el)
        const values=all('[data-edge]').map(n=>Number(n.value))
        s.model={...s.model,window:Framing.calibrate(values,s.model)}
        sync()
      }
    }
    for(const field of ['layout','rotate','target','watermark','lookScope']){
      for(const btn of all('[data-for="'+field+'"] button')){
        btn.onclick=()=>{
          const value=btn.dataset.value
          if(field==='target'){select(value,true);return}
          if(value===s[field])return
          savePoint()
          s[field]=value
          if(field==='watermark')s.border=!['none','overlay','frost'].includes(value)
          sync()
        }
      }
    }
    byId('recenter').onclick=()=>{savePoint();reset(target);sync()}
    byId('same').onchange=()=>{savePoint();clearShutter(true);s.pair=!byId('same').checked;reset('lcd');sync()}
    byId('exchange').onclick=()=>{
      savePoint()
      clearShutter(true)
      s.photos={lcd:s.photos.main,main:s.photos.lcd}
      reset('main');reset('lcd');sync()
    }
    byId('use-moment').onclick=()=>{
      const gap=s.pair?PhotoMeta.gap(s.photos.lcd.meta,s.photos.main.meta):null
      if(!gap)return
      savePoint()
      s.caption=gap.label
      sync()
      notice('已将双时刻跨度填入作品标题')
    }
    byId('demo').onclick=()=>{
      beginImport(false)
      savePoint()
      clearShutter(true)
      s.photos=examples;s.pair=true;s.caption='日落与月升'
      reset('main');reset('lcd');sync()
    }
    byId('paris').onclick=async()=>{
      const btn=byId('paris')
      const ticket=beginImport(!paris)
      if(!paris){
        btn.disabled=true
        try{
          const [dawn,night]=await Promise.all([loadImage('assets/eiffel-dawn.jpg'),loadImage('assets/eiffel-night.jpg')])
          paris={
            lcd:{image:dawn,info:'',meta:PhotoMeta.empty(),credit:{author:'Tristan Nitot',license:'CC BY-SA 3.0',file:'Eiffel_tower_at_dawn_horizontal.jpg'}},
            main:{image:night,info:'',meta:PhotoMeta.empty(),credit:{author:'Getfunky Paris',license:'CC BY 2.0',file:'Eiffel_Tower_and_Pont_Alexandre_III_at_night.jpg'}}
          }
        }catch(error){
          notice(error.message)
          return
        }finally{
          btn.disabled=false
          if(ticket===importTicket){loadingPhotos=false;updateActions()}
        }
      }
      if(ticket!==importTicket)return
      savePoint()
      clearShutter(true)
      s.photos=paris;s.pair=true;s.caption='巴黎 · 两个时刻'
      reset('main');reset('lcd');sync()
    }
    byId('past').onclick=()=>travel(undo,redo)
    byId('future').onclick=()=>travel(redo,undo)
    document.addEventListener('keydown',ev=>{
      if(document.querySelector('dialog[open]') || ev.target.matches('input[type=text],input[type=range],select'))return
      if(ev.code==='Space' && hasVideo()){
        ev.preventDefault()
        toggleVideo()
        return
      }
      if(!(ev.ctrlKey||ev.metaKey)||!['z','y'].includes(ev.key.toLowerCase()))return
      ev.preventDefault()
      if(ev.shiftKey||ev.key.toLowerCase()==='y')travel(redo,undo)
      else travel(undo,redo)
    })
    byId('theme').onclick=()=>{
      const themes=['paper','night','mist'],root=document.documentElement
      const next=themes[(themes.indexOf(root.dataset.theme||'paper')+1)%3]
      root.dataset.theme=next
      try{localStorage.setItem('frameback-theme',next)}catch{}
    }
    byId('enlarge').onclick=()=>{
      const big=byId('large')
      ;[big.width,big.height]=Framing.size(s,1600)
      if(s.composite&&!hasVideo())s._actorPreviewTime=actorPreviewTime
      Paper.draw(big,s)
      byId('viewer').showModal()
    }
    byId('viewer').onclick=()=>byId('viewer').close()
    byId('viewer').onclose=()=>{byId('large').width=1}
    byId('copy').onclick=async()=>{
      const url=new URL(location.href)
      url.hash='';url.search=''
      Recipe.write(s,url)
      try{
        await navigator.clipboard.writeText(url.href)
        notice(s.motion?'已复制构图与动效配方，不含照片或前景图':'已复制构图配方链接（含机身、版式与滤镜，不含照片）')
      }catch{window.prompt('复制构图配方链接',url.href)}
    }
  }

  async function ensureModel(item){
    if(!item?.src || item.image)return item
    item.image=await loadImage(item.src)
    return item
  }
  function cancelBodyLoad(){
    ++bodyTicket
    loadingBody=false
    updateActions()
  }
  async function chooseModel(item){
    cancelBodyLoad()
    if(s.model===item)return true
    const ticket=bodyTicket
    loadingBody=true
    updateActions()
    try{
      await ensureModel(item)
    }catch{
      if(ticket===bodyTicket){
        const message=item.fullName+' 加载失败，请重试或换一款机身'
        if(byId('wall').open)byId('wall-hint').textContent=message
        else notice(message)
      }
      return false
    }finally{
      if(ticket===bodyTicket){loadingBody=false;updateActions()}
    }
    if(ticket!==bodyTicket)return false
    savePoint()
    s.model=item
    select('body',true)
    sync()
    return true
  }

  async function loadImage(src){
    const pic=new Image()
    await new Promise((resolve,reject)=>{
      pic.onload=resolve
      pic.onerror=()=>reject(new Error('图片读取失败，请换成 JPEG、PNG 或 WebP 再试'))
      pic.src=src
    })
    return pic
  }
  function ensureDelayVideo(item){
    if(!item?.url || item.delayImage || delayLoading)return
    const existing=(urlVideos.get(item.url)||[])[1]
    if(existing){item.delayImage=existing;return}
    delayLoading=true
    const v=document.createElement('video')
    v.muted=true;v.playsInline=true;v.preload='auto';v.crossOrigin='anonymous'
    v.onloadeddata=()=>{
      delayLoading=false
      if(!live.has(item.url)){v.removeAttribute('src');v.load();return}
      item.delayImage=v
      const list=urlVideos.get(item.url)||[]
      list.push(v)
      urlVideos.set(item.url,list)
      syncVideoElements(false,videoPlaying)
      queue()
    }
    v.onerror=()=>{delayLoading=false}
    v.src=item.url
  }
  function syncVideoElements(forceSeek=false,playing=false){
    const p=primaryVideoItem()
    if(!p?.video)return
    const v=p.video
    const t0=p.trimStart??0,t1=p.trimEnd??p.duration??5
    const span=Math.max(1/Timeline.FPS,t1-t0)
    const last=Math.max(t0,t1-1/Timeline.FPS)
    if(playing){
      if(v.ended||v.currentTime>=t1-1/(Timeline.FPS*2)){
        v.currentTime=t0
        if(s.pair&&s.photos.lcd?.kind==='video'&&s.photos.lcd.video!==v){
          s.photos.lcd.video.currentTime=s.photos.lcd.trimStart??0
        }
        v.play().catch(()=>{})
      }else if(v.currentTime<t0-.05){
        v.currentTime=t0
      }
    }else{
      const target=Framing.clamp(v.currentTime,t0,last)
      if(forceSeek&&Math.abs(v.currentTime-target)>1e-3)v.currentTime=target
    }
    const elapsed=Framing.clamp((v.currentTime??t0)-t0,0,span)
    const pos=Timeline.mapElapsed(s,elapsed)
    if(!pos)return
    if(s.pair&&s.photos.lcd?.kind==='video'&&s.photos.main?.kind==='video'){
      const sv=s.photos.lcd.video
      if(sv!==v&&sv.readyState>=2&&pos.lcdSec!=null&&(forceSeek||Math.abs(sv.currentTime-pos.lcdSec)>.14)){
        sv.currentTime=pos.lcdSec
      }
    }else if(!s.pair&&Math.abs(s.lcdDelay||0)>.01){
      ensureDelayVideo(p)
      if(p.delayImage&&p.delayImage.readyState>=2&&pos.delaySec!=null&&(forceSeek||Math.abs(p.delayImage.currentTime-pos.delaySec)>.14)){
        p.delayImage.currentTime=pos.delaySec
      }
    }
  }
  function updateVideoUi(){
    const vidOn=hasVideo()
    byId('video-dock').hidden=byId('video-panel').hidden=byId('resample-swatches').hidden=!vidOn
    byId('bench-tip').hidden=vidOn
    byId('save-video-btn').textContent=vidOn?'实况 MP4':'3 秒快门'
    if(!vidOn){updateShutterUi();return}
    const p=primaryVideoItem()
    const t0=p.trimStart??0,t1=p.trimEnd??p.duration??5,dur=p.duration||5
    const span=Math.max(.1,t1-t0)
    const cur=Framing.clamp((p.video?.currentTime??t0)-t0,0,span)
    byId('video-info').textContent=(p.width||0)+'×'+(p.height||0)+' · 原片 '+dur.toFixed(1)+'s · 有效 '+Math.min(Timeline.MAX_LIVE,span).toFixed(1)+'s'
    const ts=byId('trim-start'),te=byId('trim-end')
    ts.max=String(+Math.max(0,dur-0.5).toFixed(2));te.max=String(+dur.toFixed(2))
    ts.value=String(+t0.toFixed(2));te.value=String(+t1.toFixed(2))
    byId('trim-start-out').textContent=t0.toFixed(1)+'s'
    byId('trim-end-out').textContent=t1.toFixed(1)+'s'
    byId('delay-row').hidden=s.pair||!!s.shutter
    byId('lcd-delay-out').textContent=((s.lcdDelay||0)>0?'+':'')+(s.lcdDelay||0).toFixed(2)+'s'
    const playBtn=byId('video-play')
    if(playBtn.dataset.playing!==String(videoPlaying)){
      playBtn.dataset.playing=String(videoPlaying)
      playBtn.innerHTML=videoPlaying
        ?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7Zm6 0h4v14h-4Z"/></svg>'
        :'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5 19 12 7 19Z"/></svg>'
    }
    byId('video-scrub').value=String(Math.round(cur/span*1000))
    byId('video-clock').textContent=formatClock(cur)+' / '+formatClock(span)
    updateShutterUi()
  }
  function pauseAllVideos(){
    cancelAnimationFrame(videoRaf);videoRaf=null
    for(const list of urlVideos.values())for(const v of list){if(!v.paused)v.pause();v.playbackRate=1}
  }
  function toggleVideo(){
    if(!hasVideo())return
    videoPlaying=!videoPlaying
    if(!videoPlaying)renderSwatches(true)
    updateVideoUi()
    driveVideoLoop()
    queue()
  }
  const shutterAvailable=()=>!!(s&&!s.pair&&s.photos?.main?.kind==='video')
  function clearShutter(restoreDelay=true){
    if(!s?.shutter)return
    const prev=s.shutter.delayBefore
    s.shutter=null
    ++shutterCaptureTicket
    if(restoreDelay&&Number.isFinite(prev))s.lcdDelay=Framing.clamp(prev,-2,2)
  }
  function updateShutterUi(){
    const dock=byId('shutter-dock'),marker=byId('shutter-marker'),hint=byId('shutter-hint')
    if(!hasVideo()||!shutterAvailable()){
      dock.hidden=true;marker.hidden=true
      return
    }
    const on=!!s.shutter
    dock.hidden=false
    const toggle=byId('shutter-toggle')
    toggle.setAttribute('aria-pressed',String(on))
    toggle.textContent=on?'退出留住这一秒':'留住这一秒'
    byId('shutter-modes').hidden=!on
    for(const btn of all('[data-shutter-mode]')){
      btn.setAttribute('aria-pressed',String(on&&btn.dataset.shutterMode===s.shutter.mode))
    }
    byId('shutter-fire').hidden=!on
    byId('shutter-cover').hidden=!on
    byId('shutter-fire').textContent=on&&s.shutter.markSec==null?'按下快门':'重按快门'
    if(!on){marker.hidden=true;hint.textContent='';return}
    const cfg=Timeline.shutterConfig(s)
    if(s.shutter.markSec==null){
      marker.hidden=true
      hint.textContent=cfg&&cfg.mode==='sync'?'同步对比：两边继续播放，不会定格。':'播放到想留住的瞬间，按「按下快门」；也可先暂停并拖动时间轴微调。'
      return
    }
    if(!cfg||!cfg.valid){
      marker.hidden=true
      const p=primaryVideoItem()
      const t0=p?.trimStart??0,t1=p?.trimEnd??p?.duration??5
      const out=s.shutter.markSec<t0-1e-3||s.shutter.markSec>Math.max(t0,t1-1/Timeline.FPS)+1e-3
      hint.textContent=out?'快门标记已落在当前片段之外，请拖动标记或重新按快门。':'快门落在最后一帧，再往前一点，能看见画面继续走。'
      return
    }
    const rangeSec=Math.max(1/Timeline.FPS,(cfg.total-1)/Timeline.FPS)
    const frac=Framing.clamp((cfg.markSec-cfg.t0)/rangeSec,0,1)
    marker.hidden=false
    marker.style.left=(frac*100).toFixed(2)+'%'
    marker.dataset.invalid='false'
    if(cfg.mode==='sync')hint.textContent='快门 '+cfg.markSec.toFixed(2)+'s · 同步对比（不定格）'
    else if(cfg.mode==='lcd')hint.textContent='快门 '+cfg.markSec.toFixed(2)+'s · 屏内停在快门帧，屏外继续播放'
    else hint.textContent='快门 '+cfg.markSec.toFixed(2)+'s · 屏外主画面停住，屏内继续播放'
  }
  function jumpToVideoTime(p,sec){
    if(!p?.video)return
    videoPlaying=false
    cancelAnimationFrame(videoRaf);videoRaf=null
    if(!p.video.paused)p.video.pause()
    const target=Framing.clamp(sec,p.trimStart??0,Math.max(p.trimStart??0,(p.trimEnd??p.duration??5)-1/Timeline.FPS))
    p.video.onseeked=()=>{p.video.onseeked=null;renderSwatches(true);queue()}
    try{p.video.currentTime=target}catch{}
    syncVideoElements(true,false)
    updateVideoUi();driveVideoLoop();queue()
  }
  async function setShutterMark(sec,{replay=false}={}){
    const p=primaryVideoItem()
    if(!p?.video||!s?.shutter)return
    const cfg=Timeline.shutterConfig(s)
    if(!cfg)return
    const v=p.video
    const idx=Framing.clamp(Math.round((Number(sec)-cfg.t0)*Timeline.FPS),0,cfg.total-1)
    const markSec=+(cfg.t0+idx/Timeline.FPS).toFixed(4)
    s.shutter={...s.shutter,markSec,frame:null,frameAt:null}
    videoPlaying=false
    cancelAnimationFrame(videoRaf);videoRaf=null
    for(const list of urlVideos.values())for(const item of list){if(!item.paused)item.pause();item.playbackRate=1}
    const ticket=++shutterCaptureTicket
    await new Promise(resolve=>{
      if(!v.seeking&&Math.abs(v.currentTime-markSec)<.01&&v.readyState>=2)return resolve()
      let done=false
      const finish=()=>{if(done)return;done=true;v.removeEventListener('seeked',onSeek);clearTimeout(guard);resolve()}
      const onSeek=()=>finish()
      const guard=setTimeout(finish,900)
      v.addEventListener('seeked',onSeek,{once:true})
      try{v.currentTime=markSec}catch{finish()}
    })
    if(ticket!==shutterCaptureTicket||!s?.shutter)return
    if(v.readyState>=2&&v.videoWidth)s.shutter={...s.shutter,frame:Paper.snapshot(v),frameAt:markSec}
    const fresh=Timeline.shutterConfig(s)
    if(replay&&fresh?.valid){
      v.currentTime=Math.max(fresh.t0,fresh.markSec-0.8)
      videoPlaying=true
    }
    updateVideoUi();updateShutterUi();driveVideoLoop();queue()
  }
  function toggleShutter(){
    if(!shutterAvailable())return
    savePoint()
    if(s.shutter){
      const prev=s.shutter.delayBefore
      s.shutter=null
      ++shutterCaptureTicket
      if(Number.isFinite(prev))s.lcdDelay=Framing.clamp(prev,-2,2)
      sync()
      notice('已退出「留住这一秒」，恢复原屏主时差')
    }else{
      s.shutter={enabled:true,mode:'lcd',markSec:null,frame:null,frameAt:null,delayBefore:Number(s.lcdDelay)||0}
      s.lcdDelay=0
      sync()
      notice('已开启「留住这一秒」：播到想留住的瞬间，按「按下快门」')
    }
  }
  async function saveShutterStill(){
    const cfg=Timeline.shutterConfig(s)
    const p=primaryVideoItem()
    if(!cfg||!cfg.valid||!p?.video){notice('请先播放到想留住的瞬间并按下快门');return}
    const v=p.video
    if(v.currentTime<cfg.markSec-1e-3){
      jumpToVideoTime(p,Timeline.scrubTime(p,1))
      notice('播放头还在快门之前，已跳到片尾；看过反差后再点一次「存这一帧」。')
      return
    }
    videoPlaying=false;cancelAnimationFrame(videoRaf);videoRaf=null
    if(!v.paused)v.pause()
    updateVideoUi()
    if(v.seeking)await new Promise(resolve=>{
      let done=false
      const finish=()=>{if(done)return;done=true;v.removeEventListener('seeked',finish);clearTimeout(guard);resolve()}
      const guard=setTimeout(finish,600)
      v.addEventListener('seeked',finish,{once:true})
    })
    const [w,h]=Framing.size(s,2048)
    const canvas=Paper.surface(w,h)
    Paper.draw(canvas,s)
    await new Promise(resolve=>{
      canvas.toBlob(blob=>{
        if(!blob){notice('当前帧导出失败，请重试');resolve();return}
        const url=URL.createObjectURL(blob)
        const a=document.createElement('a')
        a.href=url
        a.download='FrameBack-'+s.model.id+'-shutter-'+Math.round((v.currentTime-(p.trimStart??0))*1000)+'ms.jpg'
        document.body.append(a);a.click();a.remove()
        setTimeout(()=>URL.revokeObjectURL(url),1500)
        notice('已保存当前帧双景封面')
        resolve()
      },'image/jpeg',.95)
    })
  }
  function driveVideoLoop(){
    const dialogOpen=!!document.querySelector('dialog[open]')
    if(!hasVideo() || !videoPlaying || document.hidden || dialogOpen){
      pauseAllVideos()
      return
    }
    const items=allVideoItems()
    if(s.pair&&s.photos.lcd?.kind==='video'&&s.photos.main?.kind==='video'){
      const m=s.photos.main,l=s.photos.lcd
      const mSpan=Math.max(.1,(m.trimEnd??m.duration??5)-(m.trimStart??0))
      const lSpan=Math.max(.1,(l.trimEnd??l.duration??5)-(l.trimStart??0))
      if(l.video)l.video.playbackRate=Framing.clamp(lSpan/mSpan,.25,4)
      if(m.video)m.video.playbackRate=1
    }else{
      for(const entry of items){const v=entry.video||entry;v.playbackRate=1}
    }
    for(const entry of items){
      const v=entry.video||entry
      if(!entry.isDelay && !s.pair && Math.abs(s.lcdDelay||0)>.01)ensureDelayVideo(entry)
      if(v.paused)v.play().catch(()=>{})
    }
    if(pDelayPauseNeeded())pDelayPause()
    if(!videoRaf)videoRaf=requestAnimationFrame(tickVideo)
  }
  function pDelayPauseNeeded(){
    return !s?.pair && Math.abs(s?.lcdDelay||0)<=.01 && s?.photos.main?.delayImage && !s.photos.main.delayImage.paused
  }
  function pDelayPause(){s.photos.main.delayImage.pause()}
  function tickVideo(now){
    videoRaf=null
    const dialogOpen=!!document.querySelector('dialog[open]')
    if(!hasVideo() || !videoPlaying || document.hidden || dialogOpen){
      pauseAllVideos()
      return
    }
    if(!lastVideoDraw || now-lastVideoDraw>=32){
      lastVideoDraw=now
      syncVideoElements(false,true)
      updateVideoUi()
      render()
    }
    videoRaf=requestAnimationFrame(tickVideo)
  }
  async function loadVideo(file){
    const url=URL.createObjectURL(file)
    const video=document.createElement('video')
    video.muted=true;video.playsInline=true;video.preload='auto';video.crossOrigin='anonymous'
    try{
      await new Promise((resolve,reject)=>{
        let done=false
        const finish=()=>{if(!done){done=true;cleanup();resolve()}}
        const fail=()=>{if(!done){done=true;cleanup();reject(new Error('视频读取失败，请尝试 MP4 / MOV (H.264) 格式'))}}
        const cleanup=()=>{video.onloadeddata=null;video.onseeked=null;video.onerror=null;clearTimeout(guard)}
        const guard=setTimeout(()=>{if(video.readyState>=2)finish();else fail()},6000)
        video.onloadeddata=()=>{
          const t=Number.isFinite(video.duration)&&video.duration>0?Math.min(.04,video.duration*.01):.01
          try{video.currentTime=t}catch{finish()}
        }
        video.onseeked=finish
        video.onerror=fail
        video.src=url
      })
      const w=video.videoWidth||1280,h=video.videoHeight||720
      const dur=Number.isFinite(video.duration)&&video.duration>0?video.duration:5
      const tw=Math.min(320,w),th=Math.max(1,Math.round(tw*h/w))
      const thumbCanvas=Paper.surface(tw,th)
      thumbCanvas.getContext('2d').drawImage(video,0,0,tw,th)
      let thumbUrl=''
      try{thumbUrl=thumbCanvas.toDataURL('image/jpeg',.85)}catch{}
      urlVideos.set(url,[video])
      return {
        kind:'video',video,image:video,width:w,height:h,duration:dur,
        trimStart:0,trimEnd:+Math.min(dur,Timeline.MAX_LIVE).toFixed(2),
        thumbCanvas,thumbUrl,
        info:`${w}×${h} · ${dur.toFixed(1)}s`,meta:PhotoMeta.empty(),url
      }
    }catch(error){
      video.removeAttribute('src');video.load()
      URL.revokeObjectURL(url)
      throw error
    }
  }
  function isVideoFile(file){
    return /^video\//i.test(file.type||'')||/\.(mp4|mov|webm|m4v)$/i.test(file.name||'')
  }
  function isImageFile(file){
    return /^image\/(jpeg|png|webp|avif)$/i.test(file.type||'')||/\.(jpe?g|png|webp|avif)$/i.test(file.name||'')
  }
  async function loadLocal(file,{imageOnly=false}={}){
    if(isVideoFile(file)){
      if(imageOnly)throw new Error('自定义机背只支持 JPEG / PNG / WebP 图片')
      return loadVideo(file)
    }
    if(!isImageFile(file))throw new Error(imageOnly?'自定义机背只支持 JPEG / PNG / WebP 图片':'请选择图片或 MP4 / MOV / WebM 视频')
    const url=URL.createObjectURL(file)
    try{
      const [image,buf]=await Promise.all([loadImage(url),file.slice(0,512*1024).arrayBuffer()])
      const meta=PhotoMeta.read(buf)
      return {image,info:meta.exposure,meta,url}
    }catch(error){URL.revokeObjectURL(url);throw error}
  }
  const live=new Set()
  function disposeOld(){
    // Avoid pinning every uploaded file in memory for the lifetime of a session.
    const urls=new Set(),layers=new Set()
    function retain(snapshot){
      if(snapshot.motion?.layer)layers.add(snapshot.motion.layer)
      for(const obj of [snapshot.photos.main,snapshot.photos.lcd,snapshot.model]){
        if(obj.url)urls.add(obj.url)
      }
    }
    retain(s)
    for(let i=undo.length-1;i>=0;i--){
      const before=new Set(urls)
      retain(undo[i])
      if(urls.size>5||layers.size>2){
        undo.splice(0,i+1)
        for(const url of urls)if(!before.has(url))urls.delete(url)
        break
      }
    }
    for(const url of live)if(!urls.has(url)){
      for(const v of (urlVideos.get(url)||[])){v.pause();v.removeAttribute('src');v.load()}
      urlVideos.delete(url)
      URL.revokeObjectURL(url);live.delete(url)
    }
  }
  const AUTO_CAPTIONS=new Set(['日落与月升','巴黎 · 两个时刻'])
  async function replaceFiles(files,key){
    if(!files.length)return
    const ticket=beginImport(true)
    const allFiles=Array.from(files)
    const take=allFiles.slice(0,key==='body'?1:2)
    const extra=allFiles.length-take.length
    const withExtra=msg=>extra>0?msg+'（另有 '+extra+' 个文件未使用）':msg
    const loaded=[]
    try{
      for(const file of take)loaded.push(await loadLocal(file,{imageOnly:key==='body'}))
      if(ticket!==importTicket)return
      const [a,b]=loaded
      savePoint()
      if(key==='body'){
        cancelBodyLoad()
        const {width,height}=a.image
        const m={...a,width,height,name:'自定义',id:'custom',custom:true}
        s.model={...m,window:Framing.calibrate([10,29,56,57],m)}
        byId('calibration').open=true
        reset('body')
        notice(withExtra('已载入机身，可在「校准屏幕」调整屏幕区域'))
      }else{
        clearShutter(true)
        const onlyDemo=!s.photos.main.url&&!s.photos.lcd.url
        if(!b&&a.kind==='video'&&onlyDemo){
          s.photos={lcd:examples.lcd,main:a}
          s.pair=false
          key='main'
        }else{
          s.photos=b?{lcd:a,main:b}:{...s.photos,[key]:a}
          if(b||key==='lcd')s.pair=true
        }
        if(a.kind==='video'||b?.kind==='video')videoPlaying=true
        if(AUTO_CAPTIONS.has(s.caption))s.caption=''
        reset(key)
        if(b||!s.pair){reset('lcd');reset('main')}
        const detected=loaded.find(x=>x.meta?.camera||x.meta?.exposure)
        const gap=s.pair?PhotoMeta.gap(s.photos.lcd.meta,s.photos.main.meta):null
        if(gap)notice(withExtra('已识别双时刻：'+gap.label))
        else if(detected?.meta?.camera)notice(withExtra('已识别相机：'+detected.meta.camera))
        else if(b)notice(withExtra('已载入 2 个素材：第 1 个进屏中照，第 2 个做主画面'))
        else if(a.kind==='video'||b?.kind==='video')notice(withExtra('已载入视频：可在左侧点击「实况分屏」一键套用或裁剪片段'))
        else if(extra>0)notice(withExtra('已载入素材'))
      }
      for(const photo of loaded)live.add(photo.url)
      disposeOld()
      select(key,true);sync()
    }catch(error){notice(error.message)}
    finally{
      for(const photo of loaded)if(!live.has(photo.url)){
        for(const v of (urlVideos.get(photo.url)||[])){v.pause();v.removeAttribute('src');v.load()}
        urlVideos.delete(photo.url)
        URL.revokeObjectURL(photo.url)
      }
      if(ticket===importTicket){loadingPhotos=false;updateActions()}
    }
  }
  function fileEvents(){
    for(const key of ['lcd','main']){
      byId('choose-'+key).onclick=()=>{slot=key;byId('file').click()}
    }
    byId('custom').onclick=()=>byId('camera').click()
    for(const id of ['file','camera']){
      const input=byId(id)
      input.onchange=()=>{
        replaceFiles(input.files,id==='camera'?'body':slot)
        input.value=''
      }
    }
    const bench=mat.parentElement
    document.addEventListener('dragover',e=>{
      e.preventDefault()
      if(!document.querySelector('dialog[open]'))bench.classList.add('over')
    })
    document.addEventListener('dragleave',e=>{if(!e.relatedTarget)bench.classList.remove('over')})
    document.addEventListener('drop',e=>{
      e.preventDefault()
      bench.classList.remove('over')
      if(document.querySelector('dialog[open]'))return
      const at=locate(e)
      const hit=Framing.hit(placement,at.x,at.y)
      const key=e.target.closest('#custom')?'body':
        (e.target.closest('#choose-lcd')||hit==='lcd')?'lcd':'main'
      replaceFiles(e.dataTransfer.files,key)
    })
  }
  function locate(e){
    const r=canvas.getBoundingClientRect()
    return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height}
  }
  function gestures(){
    const points=new Map()
    let start,prev,changed,lastScroll=-Infinity
    const distance=()=>{
      const [a,b]=points.values()
      return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))
    }
    function mark(){if(!changed){savePoint();changed=true}}
    canvas.onpointerdown=e=>{
      if(e.button!==0 || points.size>=2)return
      const at=locate(e)
      if(!points.size){
        const key=Framing.hit(placement,at.x,at.y)
        if(!key)return
        select(key,true)
        changed=false
        start=at
      }
      canvas.setPointerCapture(e.pointerId)
      points.set(e.pointerId,at)
      if(points.size===2)prev=distance()
    }
    canvas.onpointermove=e=>{
      const last=points.get(e.pointerId)
      if(!last)return
      const at=locate(e)
      if(!changed && points.size===1 && Math.hypot(at.x-start.x,at.y-start.y)<3)return
      mark()
      points.set(e.pointerId,at)
      const view=s[layer(target)]
      if(points.size===2){
        const next=distance()
        view.z=Session.zoom(target,view.z*next/prev)
        prev=next
      }else{
        const dx=at.x-last.x,dy=at.y-last.y
        if(target==='body'){
          for(const [axis,span,delta] of [['x','w',dx],['y','h',dy]]){
            const free=placement.back[span]-placement.body[span]
            if(free>.5)view[axis]=Framing.clamp(view[axis]+2*delta/free,-1,1)
          }
        }else{
          const r=target==='lcd'?placement.screen:placement.main
          const image=s.photos[s.pair?target:'main'].image
          Framing.pan(view,dx,dy,r,image,Session.adapt(s,target))
        }
      }
      select(target);queue()
    }
    canvas.onpointerup=e=>{
      if(!points.has(e.pointerId))return
      if(!changed && points.size===1 && target==='lcd' && s.grid){
        mark()
        const r=placement.screen
        s.focus={x:Framing.clamp((start.x-r.x)/r.w,.13,.87),y:Framing.clamp((start.y-r.y)/r.h,.16,.84)}
        queue()
      }
      points.delete(e.pointerId)
    }
    canvas.onlostpointercapture=canvas.onpointercancel=e=>points.delete(e.pointerId)
    canvas.onwheel=e=>{
      const {x,y}=locate(e),key=Framing.hit(placement,x,y)
      if(!key)return
      e.preventDefault()
      if(key!==target||e.timeStamp-lastScroll>400)savePoint()
      lastScroll=e.timeStamp
      s[layer(key)].z=Session.zoom(key,s[layer(key)].z*Math.exp(-e.deltaY*.0016))
      select(key);queue()
    }
    canvas.ondblclick=e=>{
      const {x,y}=locate(e),key=Framing.hit(placement,x,y)
      if(key){savePoint();reset(key);select(key,true);sync()}
    }
  }
  async function start(){
    const [lcd,main,model]=await Promise.all([
      loadImage('assets/sunset.jpg'),loadImage('assets/moonrise.jpg'),
      ensureModel(first).catch(()=>{
        notice(first.fullName+' 加载失败，已切换到插画机身')
        return FrameModels.find('x100vi')
      })
    ])
    examples={lcd:{image:lcd,info:'',meta:PhotoMeta.empty()},main:{image:main,info:'',meta:PhotoMeta.empty()}}
    s=Session.newState(examples,model)
    applyPrefsAndRecipe(s)
    syncRack=CameraRack.connect(()=>s,loadImage,chooseModel,cancelBodyLoad)
    connectControls()
    fileEvents()
    gestures()
    const openSave=Output.connect(()=>s)
    MotionStudio.connect(()=>s,(motion,focus)=>{
      savePoint()
      s.motion=motion
      if(focus)s.focus=focus
      disposeOld()
      sync()
      notice('已应用「'+Motion.shots[motion.shot]+'」动效，静态照片保持原样')
    },loadImage,openSave)
    sync(true)
    updateActions()
    document.addEventListener('visibilitychange',()=>{driveVideoLoop();driveActorLoop()})
    const obs=new MutationObserver(()=>{
      if(document.querySelector('dialog[open]')){pauseAllVideos();driveActorLoop()}
      else{
        if(hasVideo()&&!videoPlaying){syncVideoElements(true,false);updateVideoUi();queue()}
        driveVideoLoop();driveActorLoop()
      }
    })
    for(const id of ['save','director','wall','viewer'])obs.observe(byId(id),{attributes:true,attributeFilter:['open']})
    if(window.ResizeObserver)new ResizeObserver(queue).observe(mat)
    else window.addEventListener('resize',queue)
  }
  start().catch(error=>{
    byId('notice').hidden=false
    byId('notice').textContent='启动失败。'+error.message
    console.error(error)
  })})()
