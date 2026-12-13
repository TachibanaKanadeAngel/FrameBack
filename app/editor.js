;(()=>{
  'use strict'
  const byId=id=>document.getElementById(id)
  const all=selector=>Array.from(document.querySelectorAll(selector))
  const canvas=byId('printout'),mat=byId('mat')
  const models=FrameModels.collection
  const params=new URLSearchParams(location.search)
  const first=FrameModels.find(params.get('cam'))
  const targets={lcd:'屏中照',main:'主照片',body:'机身'}
  const undo=[],redo=[]
  let s,examples,paris=null,target='lcd',placement,request,timer,slot='main',importTicket=0,bodyTicket=0
  let highlight=null,highlightTimer=null,lastSwatchPair='',persistPrefs=true,lastPrefs=''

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

  function duplicate(){
    // Retain references to the pixel buffers while copying mutable placement values.
    return {...s,main:{...s.main},lcd:{...s.lcd},body:{...s.body},inset:{...s.inset},focus:{...s.focus}}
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
    ++importTicket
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
  function renderSwatches(){
    const lcd=(s.pair?s.photos.lcd:s.photos.main).image
    const main=s.photos.main.image
    const key=(lcd.src||'')+'|'+(main.src||'')
    if(key===lastSwatchPair)return
    lastSwatchPair=key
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
  const prefKeys=['layout','ratio','rotate','watermark','wmSource','exif','wmDate','paletteStrip','hud','shadow','gloss','look','lookScope']
  function savePrefs(){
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
  function applyPrefsAndRecipe(state){
    const allow={
      layout:['stack','side','float'],
      rotate:['auto','flat','vertical'],
      watermark:['classic','studio','film','overlay','none'],
      look:['none','warm','cool','mono','airy'],
      lookScope:['lcd','all'],
      wmSource:['main','lcd','body','pair']
    }
    const ratios=[0,1,0.8,0.75,0.5625,1.5,16/9]
    const matchRatio=v=>Number.isFinite(v)?ratios.find(x=>Math.abs(x-v)<1e-3):undefined
    const recipeParams=['layout','wm','ratio','rotate','look','scope','source','hud','palette','exif','date']
    const hasRecipe=recipeParams.some(p=>params.has(p))
    persistPrefs=!hasRecipe
    if(!hasRecipe){
      try{
        const saved=JSON.parse(localStorage.getItem('frameback-prefs')||'null')
        if(saved && typeof saved==='object'){
          for(const k of prefKeys){
            if(!(k in saved))continue
            if(allow[k]){if(allow[k].includes(saved[k]))state[k]=saved[k]}
            else if(k==='ratio'){const m=matchRatio(Number(saved.ratio));if(m!==undefined)state.ratio=m}
            else if(typeof saved[k]==='boolean')state[k]=saved[k]
          }
        }
      }catch{}
    }
    const map={layout:'layout',rotate:'rotate',wm:'watermark',look:'look',scope:'lookScope',source:'wmSource'}
    for(const [param,key] of Object.entries(map)){
      const v=params.get(param)
      if(v && allow[key].includes(v))state[key]=v
    }
    const rawRatio=params.get('ratio')
    if(rawRatio!==null && rawRatio!==''){
      const matched=matchRatio(Number(rawRatio))
      if(matched!==undefined)state.ratio=matched
    }
    if(params.has('hud'))state.hud=params.get('hud')!=='0'
    if(params.has('palette'))state.paletteStrip=params.get('palette')==='1'
    if(params.has('exif'))state.exif=params.get('exif')!=='0'
    if(params.has('date'))state.wmDate=params.get('date')!=='0'
    state.border=state.watermark!=='none'&&state.watermark!=='overlay'
  }
  function sync(immediate=false){
    savePrefs()
    historyButtons()
    for(const el of all('[data-field]')){
      const key=el.dataset.field
      if(el.type==='checkbox')el.checked=!!s[key]
      else if(el.type==='range')meter(el,Math.round(s[key]*el.dataset.unit))
      else if(el.value!==String(s[key]??''))el.value=s[key]??''
    }
    for(const group of all('[data-for="layout"],[data-for="rotate"],[data-for="watermark"],[data-for="lookScope"]')){
      for(const button of group.children)button.setAttribute('aria-pressed',s[group.dataset.for]===button.dataset.value)
    }
    for(const key of ['lcd','main']){
      const thumb=byId('thumb-'+key)
      const src=s.photos[s.pair?key:'main'].image.src
      if(thumb.getAttribute('src')!==src)thumb.setAttribute('src',src)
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
    for(const btn of all('#bodies button'))btn.setAttribute('aria-pressed',btn.dataset.model===s.model.id)
    if(custom){
      for(const input of all('[data-edge]')){
        const i=Number(input.dataset.edge)
        meter(input,+(100*s.model.window[i]/(i%2?s.model.height:s.model.width)).toFixed(1))
      }
    }
    describeMeta()
    renderSwatches()
    select(target)
    if(immediate)render()
    else queue()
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
        s[key]=el.type==='checkbox'?el.checked:el.type==='range'?Number(el.value)/el.dataset.unit:key==='ratio'?Number(el.value):el.value
        sync()
      }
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
          if(field==='watermark')s.border=value!=='none'&&value!=='overlay'
          sync()
        }
      }
    }
    byId('recenter').onclick=()=>{savePoint();reset(target);sync()}
    byId('same').onchange=()=>{savePoint();s.pair=!byId('same').checked;reset('lcd');sync()}
    byId('exchange').onclick=()=>{
      savePoint()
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
      ++importTicket
      savePoint()
      s.photos=examples;s.pair=true;s.caption='日落与月升'
      reset('main');reset('lcd');sync()
    }
    byId('paris').onclick=async()=>{
      const btn=byId('paris')
      const ticket=++importTicket
      if(!paris){
        btn.disabled=true
        try{
          const [dawn,night]=await Promise.all([loadImage('assets/eiffel-dawn.jpg'),loadImage('assets/eiffel-night.jpg')])
          paris={lcd:{image:dawn,info:'',meta:PhotoMeta.empty()},main:{image:night,info:'',meta:PhotoMeta.empty()}}
        }catch(error){
          notice(error.message)
          return
        }finally{
          btn.disabled=false
        }
      }
      if(ticket!==importTicket)return
      savePoint()
      s.photos=paris;s.pair=true;s.caption='巴黎 · 两个时刻'
      reset('main');reset('lcd');sync()
    }
    byId('past').onclick=()=>travel(undo,redo)
    byId('future').onclick=()=>travel(redo,undo)
    document.addEventListener('keydown',ev=>{
      if(document.querySelector('dialog[open]') || ev.target.matches('input[type=text]'))return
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
      Paper.draw(big,s)
      byId('viewer').showModal()
    }
    byId('viewer').onclick=()=>byId('viewer').close()
    byId('viewer').onclose=()=>{byId('large').width=1}
    byId('copy').onclick=async()=>{
      const url=new URL(location.href)
      url.hash='';url.search=''
      url.searchParams.set('cam',s.model.id)
      url.searchParams.set('layout',s.layout)
      if(s.ratio)url.searchParams.set('ratio',String(+s.ratio.toFixed(4)))
      if(s.rotate!=='auto')url.searchParams.set('rotate',s.rotate)
      url.searchParams.set('wm',s.watermark)
      if(s.wmSource!=='main')url.searchParams.set('source',s.wmSource)
      if(!s.exif)url.searchParams.set('exif','0')
      if(!s.wmDate)url.searchParams.set('date','0')
      if(s.look!=='none'){
        url.searchParams.set('look',s.look)
        if(s.lookScope!=='lcd')url.searchParams.set('scope',s.lookScope)
      }
      if(!s.hud)url.searchParams.set('hud','0')
      if(s.paletteStrip)url.searchParams.set('palette','1')
      try{
        await navigator.clipboard.writeText(url.href)
        notice('已复制构图配方链接（含机身、版式与滤镜，不含照片）')
      }catch{window.prompt('复制构图配方链接',url.href)}
    }
  }

  async function ensureModel(item){
    if(!item?.src || item.image)return item
    const img=await loadImage(item.src)
    item.image=img
    return item
  }
  function fillRack(){
    byId('custom').dataset.model='custom'
    for(const item of models){
      const button=document.createElement('button')
      button.dataset.model=item.id
      if(item.src){
        const img=document.createElement('img')
        img.src=item.src
        img.alt=''
        img.loading='lazy'
        const badge=document.createElement('span')
        badge.className='badge'
        badge.textContent='实拍'
        button.title='实拍机背 · '+item.fullName+(item.lens?' · '+item.lens:'')
        button.append(img,document.createTextNode(item.name),badge)
      }else{
        const c=Paper.surface(208,144)
        const g=c.getContext('2d')
        const k=Math.min(204/item.width,140/item.height)
        g.translate((208-k*item.width)/2,(144-k*item.height)/2)
        g.scale(k,k)
        FrameModels.draw(g,item)
        button.title=item.fullName+(item.lens?' · '+item.lens:'')
        button.append(c,document.createTextNode(item.name))
      }
      button.onclick=async()=>{
        if(s.model===item)return
        const ticket=++bodyTicket
        if(item.src && !item.image){
          button.disabled=true
          try{await ensureModel(item)}
          catch(error){notice(error.message);return}
          finally{button.disabled=false}
        }
        if(ticket!==bodyTicket)return
        savePoint()
        s.model=item
        select('body',true);sync()
      }
      byId('bodies').insertBefore(button,byId('custom'))
    }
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
  async function loadLocal(file){
    if(!/^image\/(jpeg|png|webp|avif)$/i.test(file.type))throw new Error('请选择 JPEG、PNG、WebP 或 AVIF 图片')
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
    const urls=new Set()
    function retain(snapshot){
      for(const obj of [snapshot.photos.main,snapshot.photos.lcd,snapshot.model]){
        if(obj.url)urls.add(obj.url)
      }
    }
    retain(s)
    for(let i=undo.length-1;i>=0;i--){
      const before=new Set(urls)
      retain(undo[i])
      if(urls.size>5){
        undo.splice(0,i+1)
        for(const url of urls)if(!before.has(url))urls.delete(url)
        break
      }
    }
    for(const url of live)if(!urls.has(url)){URL.revokeObjectURL(url);live.delete(url)}
  }
  async function replaceFiles(files,key){
    if(!files.length)return
    const ticket=++importTicket
    const take=Array.from(files).slice(0,key==='body'?1:2)
    const loaded=[]
    try{
      for(const file of take)loaded.push(await loadLocal(file))
      if(ticket!==importTicket)return
      const [a,b]=loaded
      savePoint()
      if(key==='body'){
        ++bodyTicket
        const {width,height}=a.image
        const m={...a,width,height,name:'自定义',id:'custom',custom:true}
        s.model={...m,window:Framing.calibrate([10,29,56,57],m)}
        byId('calibration').open=true
        reset('body')
        notice('已载入机身，可在「校准屏幕」调整屏幕区域')
      }else{
        s.photos=b?{lcd:a,main:b}:{...s.photos,[key]:a}
        if(b||key==='lcd')s.pair=true
        if(s.caption==='日落与月升')s.caption=''
        reset(key)
        if(b||!s.pair){reset('lcd');reset('main')}
        const detected=loaded.find(x=>x.meta?.camera||x.meta?.exposure)
        const gap=s.pair?PhotoMeta.gap(s.photos.lcd.meta,s.photos.main.meta):null
        if(gap)notice('已识别双时刻：'+gap.label)
        else if(detected?.meta?.camera)notice('已识别相机：'+detected.meta.camera)
      }
      for(const photo of loaded)live.add(photo.url)
      disposeOld()
      select(key,true);sync()
    }catch(error){notice(error.message)}
    finally{
      for(const photo of loaded)if(!live.has(photo.url))URL.revokeObjectURL(photo.url)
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
    document.addEventListener('dragover',e=>{e.preventDefault();bench.classList.add('over')})
    document.addEventListener('dragleave',e=>{if(!e.relatedTarget)bench.classList.remove('over')})
    document.addEventListener('drop',e=>{
      e.preventDefault()
      bench.classList.remove('over')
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
    const [lcd,main]=await Promise.all([loadImage('assets/sunset.jpg'),loadImage('assets/moonrise.jpg'),ensureModel(first)])
    examples={lcd:{image:lcd,info:'',meta:PhotoMeta.empty()},main:{image:main,info:'',meta:PhotoMeta.empty()}}
    s=Session.newState(examples,first)
    applyPrefsAndRecipe(s)
    fillRack()
    connectControls()
    fileEvents()
    gestures()
    Output.connect(()=>s)
    sync(true)
    byId('export').disabled=false
    if(window.ResizeObserver)new ResizeObserver(queue).observe(mat)
    else window.addEventListener('resize',queue)
  }
  start().catch(error=>{
    byId('notice').hidden=false
    byId('notice').textContent='启动失败。'+error.message
    console.error(error)
  })})()
