;(()=>{
  'use strict'
  const byId=id=>document.getElementById(id)
  const all=selector=>Array.from(document.querySelectorAll(selector))
  const canvas=byId('printout'),mat=byId('mat')
  const models=FrameModels.collection
  const params=new URLSearchParams(location.search)
  const first=models.find(item=>item.id===params.get('cam'))||models[0]
  const targets={lcd:'屏中照',main:'主照片',body:'机身'}
  const undo=[],redo=[]
  let s,examples,target='lcd',placement,request,timer,slot='main',importTicket=0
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
  function render(){
    request=null
    const [w,h]=Framing.size(s,1000)
    if(canvas.width!==w)canvas.width=w
    if(canvas.height!==h)canvas.height=h
    const width=Math.min(mat.clientWidth-24,mat.clientHeight*w/h)
    if(width>0){
      canvas.style.width=width+'px'
      canvas.style.height=width*h/w+'px'
    }
    placement=Paper.draw(canvas,s)
  }
  function queue(){
    if(s && !request)request=requestAnimationFrame(render)
  }
  function meter(input,value){
    input.value=value
    input.nextElementSibling.textContent=input.value+'%'
  }
  function select(key){
    target=key
    const zoom=byId('zoom')
    zoom.min=key==='body'?30:100
    zoom.max=key==='body'?100:400
    meter(zoom,Math.round(s[layer(key)].z*100))
    meter(byId('offsetX'),Math.round(s[layer(key)].x*100))
    meter(byId('offsetY'),Math.round(s[layer(key)].y*100))
    byId('current').textContent='正在调整 · '+targets[target]
    for(const button of all('#target button'))button.setAttribute('aria-pressed',button.dataset.value===key)
  }
  function sync(immediate=false){
    historyButtons()
    for(const el of all('[data-field]')){
      const key=el.dataset.field
      if(el.type==='checkbox')el.checked=s[key]
      else if(el.type==='range')meter(el,Math.round(s[key]*el.dataset.unit))
      else if(el.value!==String(s[key]))el.value=s[key]
    }
    for(const group of all('[data-for="layout"],[data-for="rotate"]')){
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
    byId('metadata').textContent=s.photos.main.info||'未读到曝光参数，题签将显示机身别名。'
    byId('print').hidden=!s.border
    byId('background').hidden=byId('split-row').hidden=s.layout==='float'
    byId('tint').hidden=s.backdrop!=='solid'
    byId('haze').hidden=s.backdrop==='solid'
    byId('dimensions').textContent=Framing.size(s,2048).join(' × ')+' px'
    const custom=!!s.model.image
    byId('calibration').hidden=!custom
    byId('copy').hidden=custom||location.protocol==='file:'
    for(const btn of all('#bodies button'))btn.setAttribute('aria-pressed',btn.dataset.model===s.model.id)
    if(custom){
      for(const input of all('[data-edge]')){
        const i=Number(input.dataset.edge)
        meter(input,+(100*s.model.window[i]/(i%2?s.model.height:s.model.width)).toFixed(1))
      }
    }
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
    for(const field of ['layout','rotate','target']){
      for(const btn of all('[data-for="'+field+'"] button')){
        btn.onclick=()=>{
          const value=btn.dataset.value
          if(field==='target'){select(value);return}
          if(value===s[field])return
          savePoint()
          s[field]=value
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
    byId('demo').onclick=()=>{
      ++importTicket
      savePoint()
      s.photos=examples;s.pair=true;s.caption='日落与月升'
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
      root.dataset.theme=themes[(themes.indexOf(root.dataset.theme||'paper')+1)%3]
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
      try{
        await navigator.clipboard.writeText(url.href)
        notice('已复制机身链接，链接中没有照片')
      }catch{window.prompt('复制机身链接',url.href)}
    }
  }

  function fillRack(){
    byId('custom').dataset.model='custom'
    for(const item of models){
      const button=document.createElement('button')
      button.dataset.model=item.id
      const c=Paper.surface(208,144)
      const g=c.getContext('2d')
      const k=Math.min(204/item.width,140/item.height)
      g.translate((208-k*item.width)/2,(144-k*item.height)/2)
      g.scale(k,k)
      FrameModels.draw(g,item)
      button.append(c,document.createTextNode(item.name))
      button.onclick=()=>{
        if(s.model===item)return
        savePoint()
        s.model=item
        select('body');sync()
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
      const [image,meta]=await Promise.all([loadImage(url),file.slice(0,512*1024).arrayBuffer()])
      return {image,info:exposureInfo(meta),url}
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
        const {width,height}=a.image
        const m={...a,width,height,name:'自定义',id:'custom'}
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
      }
      for(const photo of loaded)live.add(photo.url)
      disposeOld()
      select(key);sync()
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
        select(key)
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
      if(key){savePoint();reset(key);select(key);sync()}
    }
  }
  async function start(){
    const [lcd,main]=await Promise.all([loadImage('assets/sunset.jpg'),loadImage('assets/moonrise.jpg')])
    examples={lcd:{image:lcd,info:''},main:{image:main,info:''}}
    s=Session.newState(examples,first)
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
  })
})()
