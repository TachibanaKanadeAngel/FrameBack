const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {resolve}=require('node:path')
const vm=require('node:vm')
const {PhotoMeta}=require('../app/metadata.js')

const root=resolve(__dirname,'..')
const read=file=>readFileSync(resolve(root,file),'utf8')

function makeCtx(texts){
  const g={
    imageSmoothingQuality:'high',fillStyle:'',strokeStyle:'',lineWidth:1,font:'',textAlign:'',textBaseline:'',
    globalAlpha:1,globalCompositeOperation:'source-over',shadowBlur:0,shadowOffsetY:0,shadowColor:'',
    save(){},restore(){},translate(){},scale(){},rotate(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},
    quadraticCurveTo(){},bezierCurveTo(){},arc(){},roundRect(){},clip(){},fill(){},stroke(){},clearRect(){},
    fillRect(){},strokeRect(){},setLineDash(){},drawImage(){},
    fillText(t){texts.push(String(t))},measureText(t){return{width:String(t).length*6}},
    createLinearGradient(){return{addColorStop(){}}},createRadialGradient(){return{addColorStop(){}}},createPattern(){return{}},
    putImageData(){},createImageData(w,h){return{data:new Uint8ClampedArray(w*h*4)}},
    getImageData(x,y,w,h){return{data:new Uint8ClampedArray(w*h*4).fill(128)}}
  }
  return g
}

function paperContext(){
  const texts=[]
  const mockDoc={createElement(){const g=makeCtx(texts);return{width:100,height:100,getContext(){return g}}}}
  const ctx=vm.createContext({document:mockDoc,Math,Number,String,Array,Map,Set,WeakMap,Object,Uint8Array,Uint8ClampedArray,__texts:texts})
  for(const file of ['app/models.js','app/geometry.js','app/timeline.js','app/session.js','app/metadata.js','app/fox.js','app/components.js','app/paint.js']){
    vm.runInContext(read(file),ctx)
  }
  return {ctx,texts}
}

test('HUD master switch hides EXIF readouts on screen while live timecode and manual title survive',()=>{
  const {ctx,texts}=paperContext()
  const r=JSON.parse(vm.runInContext(`JSON.stringify((()=>{
    const model=FrameModels.find('q3')
    const img={width:2000,height:1500}
    const s=Session.newState({
      lcd:{image:img,info:'',meta:{...PhotoMeta.empty(),hud:['1/500','F2.8','ISO 400']}},
      main:{image:img,info:'',meta:PhotoMeta.empty()}
    },model)
    const rect={x:0,y:0,w:400,h:300}
    const g=document.createElement('canvas').getContext('2d')
    const text=()=>globalThis.__texts.join('|')
    s.exif=true;Paper.drawHud(g,rect,s,null);const on=text();globalThis.__texts.length=0
    s.exif=false;Paper.drawHud(g,rect,s,null);const off=text();globalThis.__texts.length=0
    s.exif=true;s.wmMeta='35mm f/2.8 1/500s ISO 800';s.photos.lcd.meta=PhotoMeta.empty()
    Paper.drawHud(g,rect,s,null);const manualOn=text();globalThis.__texts.length=0
    s.exif=false;Paper.drawHud(g,rect,s,null);const manualOff=text();globalThis.__texts.length=0

    const video={currentTime:5}
    const v=Session.newState({
      main:{kind:'video',width:1920,height:1080,video,meta:{...PhotoMeta.empty(),hud:['1/500','F2.8','ISO 800']}},
      lcd:{kind:'video',width:1920,height:1080,video,meta:{...PhotoMeta.empty(),hud:['1/500','F2.8','ISO 800']}}
    },model)
    v.pair=false;v.exif=false;v.hud=true
    Paper.drawHud(g,rect,v,null);const vidOff=text();globalThis.__texts.length=0
    v.exif=true;Paper.drawHud(g,rect,v,null);const vidOn=text()
    return {on,off,manualOn,manualOff,vidOff,vidOn}
  })())`,ctx))
  assert.match(r.on,/1\/500/)
  assert.match(r.on,/F2\.8/)
  assert.match(r.on,/ISO 400/)
  assert.doesNotMatch(r.off,/1\/500|F2\.8|ISO 400/)
  assert.match(r.off,/−2/) // neutral EV scale remains
  assert.match(r.manualOn,/1\/500/)
  assert.doesNotMatch(r.manualOff,/1\/500|ISO 800/)
  // Video keeps REC timecode even when exposure data is hidden.
  assert.match(r.vidOff,/REC/)
  assert.match(r.vidOff,/00:05\.0/)
  assert.match(r.vidOff,/1080P/)
  assert.doesNotMatch(r.vidOff,/1\/500|F2\.8|ISO 800/)
  assert.match(r.vidOn,/1\/500/)
})

function mk(y,mo,d,h=0,mi=0){
  return {takenAt:{
    date:`${y}.${String(mo).padStart(2,'0')}.${String(d).padStart(2,'0')}`,
    time:`${String(h).padStart(2,'0')}:${String(mi).padStart(2,'0')}`,
    stamp:Date.UTC(y,mo-1,d,h,mi)
  }}
}

test('time gap uses real calendar months, leap days and month ends instead of 365/30 day approximations',()=>{
  const span=(a,b)=>PhotoMeta.gap(a,b).span
  assert.equal(PhotoMeta.gap(mk(2022,9,1,9),mk(2026,6,20,10)).span,'相隔 3 年 9 个月')
  // Formerly "1 年 12 个月": 725 days apart.
  const a=mk(2024,1,1),b=mk(2025,12,26)
  assert.equal(Math.round((b.takenAt.stamp-a.takenAt.stamp)/86400000),725)
  assert.equal(span(a,b),'相隔 1 年 11 个月')
  // Swapping order never changes the span.
  assert.equal(PhotoMeta.gap(b,a).label,PhotoMeta.gap(a,b).label)
  assert.equal(span(mk(2026,1,31),mk(2026,3,1)),'相隔 1 个月')
  assert.equal(span(mk(2026,1,31),mk(2026,2,28)),'相隔 1 个月')
  assert.equal(span(mk(2024,2,29),mk(2025,2,28)),'相隔 1 年')
  assert.equal(span(mk(2024,2,29),mk(2025,3,1)),'相隔 1 年')
  assert.equal(span(mk(2024,2,29),mk(2028,2,29)),'相隔 4 年')
  assert.equal(span(mk(2026,5,18,18,12),mk(2026,5,20,10,0)),'相隔 2 天')
  for(const d of [725,366,365,1461]){
    const x=mk(2024,1,1),y=mk(2024,1,1,0,d*24*60)
    assert.doesNotMatch(PhotoMeta.gap(x,y).span,/12 个月/)
  }
})

function directorContext(){
  const texts=[]
  const els=new Map()
  const makeCtxStub=()=>({
    save(){},restore(){},clearRect(){},fillRect(){},strokeRect(){},beginPath(){},arc(){},fill(){},stroke(){},
    roundRect(){},translate(){},scale(){},rotate(){},fillText(t){texts.push(String(t))},measureText(t){return{width:String(t).length*6}},
    createLinearGradient(){return{addColorStop(){}}},createRadialGradient(){return{addColorStop(){}}},
    drawImage(){},createPattern(){return{}}
  })
  function makeEl(tag){
    const el={
      tagName:tag,children:[],style:{},dataset:{},attrs:{},textContent:'',value:'',checked:false,hidden:false,disabled:false,open:false,
      width:0,height:0,clientWidth:282,clientHeight:34,
      append(...nodes){for(const n of nodes)this.children.push(n)},
      add(n){this.children.push(n)},
      appendChild(n){this.children.push(n);return n},
      setAttribute(k,v){this.attrs[k]=String(v)},
      getAttribute(k){return this.attrs[k]??null},
      toggleAttribute(k,on){if(on)this.attrs[k]='';else delete this.attrs[k]},
      addEventListener(){},removeEventListener(){},
      getContext(){return makeCtxStub()},
      getBoundingClientRect(){return{left:0,top:0,width:282,height:34}},
      setPointerCapture(){},
      focus(){},
      click(){if(this.onclick)this.onclick()},
      showModal(){this.open=true},
      close(){this.open=false;if(this.onclose)this.onclose()},
      querySelector(sel){return sel==='.close'?makeEl('button'):null}
    }
    return el
  }
  const document={
    documentElement:{dataset:{}},
    getElementById(id){if(!els.has(id))els.set(id,makeEl(id));return els.get(id)},
    createElement(tag){return makeEl(tag)},
    addEventListener(){},
    hidden:false
  }
  const window={devicePixelRatio:1,matchMedia:()=>({matches:false}),getComputedStyle:()=>({color:'#202422'})}
  let drawCount=0
  const Film={
    create(){return function render(){drawCount++}},
    drawIrisIcon(){}
  }
  const Paper={resolveAperture:()=>({value:2.8,label:'默认光圈'})}
  const ctx=vm.createContext({
    document,window,Film,Paper,Framing:require('../app/geometry.js'),PhotoMeta,Motion:require('../app/motion.js'),Timeline:require('../app/timeline.js'),
    requestAnimationFrame(){return 1},cancelAnimationFrame(){},performance:{now:()=>0},
    setTimeout,clearTimeout,Option:function(t,v){return{text:t,value:v}},
    Math,Number,String,Array,Object,Map,Set,WeakMap,Uint8Array
  })
  vm.runInContext(read('app/director.js'),ctx)
  return {ctx,document,get:()=>drawCount,texts}
}

test('closing the director invalidates delayed seek callbacks and reopening starts clean',()=>{
  const {ctx,document,get}=directorContext()
  const video={currentTime:0,paused:true,playbackRate:1,readyState:2,pause(){this.paused=true},play(){this.paused=false;return Promise.resolve()}}
  const item={kind:'video',video,duration:10,trimStart:0,trimEnd:10,width:1920,height:1080}
  const state=()=>({photos:{main:item,lcd:item},pair:false,model:{name:'X',fullName:'X'},focus:{x:.5,y:.5}})
  const r=JSON.parse(vm.runInContext(`JSON.stringify((()=>{
    const els=names=>names.map(n=>document.getElementById(n))
    const [dialog,seek,section]=els(['director','seek','motion-screen'])
    let applied=0,saved=0
    MotionStudio.connect(globalThis.__state,()=>{applied++},()=>{},()=>{saved++})
    const animate=document.getElementById('animate')
    animate.onclick()
    seek.value='500';seek.oninput()
    const firstCallback=globalThis.__video.onseeked
    const type1=typeof firstCallback
    const drawBeforeClose=globalThis.__getDraw()
    dialog.close()
    const afterClose={onseeked:globalThis.__video.onseeked,paused:globalThis.__video.paused,draw:globalThis.__getDraw()}
    let threw=''
    try{firstCallback&&firstCallback()}catch(e){threw=e.message}
    const afterLate={threw,draw:globalThis.__getDraw(),renderAlive:!!globalThis.__renderProbe}
    animate.onclick()
    seek.value='250';seek.oninput()
    const secondCallback=globalThis.__video.onseeked
    const drawBeforeSecond=globalThis.__getDraw()
    let threw2=''
    try{secondCallback&&secondCallback()}catch(e){threw2=e.message}
    const afterSecond={threw:threw2,draw:globalThis.__getDraw()}
    dialog.close()
    return {type1,drawBeforeClose,afterClose,afterLate,secondType:typeof secondCallback,drawBeforeSecond,afterSecond,applied,saved}
  })())`,Object.assign(ctx,{__state:state,__video:video,__getDraw:get})))
  assert.equal(r.type1,'function')
  assert.equal(r.afterClose.onseeked,null)
  assert.equal(r.afterClose.paused,true)
  assert.equal(r.afterLate.threw,'')
  assert.equal(r.afterLate.draw,r.afterClose.draw)
  assert.equal(r.secondType,'function')
  assert.equal(r.afterSecond.threw,'')
  assert.ok(r.afterSecond.draw>r.drawBeforeSecond,'fresh callback still redraws after reopening')
  assert.equal(r.applied,0)
  assert.equal(r.saved,0)
  assert.ok(document.getElementById('director').open===false)
})

test('shutter view swaps only the frozen side image, follows export overrides and shows HOLD instead of REC',()=>{
  const {ctx}=paperContext()
  const r=JSON.parse(vm.runInContext(`JSON.stringify((()=>{
    const model=FrameModels.find('q3')
    const video={videoWidth:1920,videoHeight:1080,width:0,height:0,readyState:2,currentTime:1}
    const item={kind:'video',video,image:video,width:1920,height:1080,duration:5,trimStart:0,trimEnd:5,meta:PhotoMeta.empty()}
    const s=Session.newState({main:item,lcd:item},model)
    s.pair=false;s.hud=true;s.exif=true
    const frame={width:1920,height:1080}
    s.shutter={enabled:true,mode:'lcd',markSec:2.1,frame}
    const g=document.createElement('canvas').getContext('2d')
    const rect={x:0,y:0,w:400,h:300}
    const img=()=>({lcd:Paper.lcdImage(s)===frame,main:Paper.mainImage(s)===frame,view:!!Paper.shutterView(s)})
    video.currentTime=2.0;const before=img()
    video.currentTime=3.4;const after=img()
    Paper.drawHud(g,rect,s,null);const hudFrozen=globalThis.__texts.join('|');globalThis.__texts.length=0
    s.shutter={...s.shutter,mode:'main'}
    video.currentTime=3.4
    const mainMode=img()
    Paper.drawHud(g,rect,s,null);const hudMain=globalThis.__texts.join('|');globalThis.__texts.length=0
    s.shutter={...s.shutter,mode:'sync'}
    const syncMode=img()
    s.shutter={...s.shutter,mode:'lcd'}
    // Export override: video element still at frame 0 while output draws frame after the mark.
    video.currentTime=0;s._shutterNow=3.0
    const exported=img()
    delete s._shutterNow
    s._shutterDisabled=true
    const disabled=img()
    delete s._shutterDisabled
    return {before,after,mainMode,syncMode,exported,disabled,hudFrozen,hudMain}
  })())`,ctx))
  const T={lcd:true,main:false}
  const F={lcd:false,main:false}
  assert.deepEqual(r.before,{...F,view:false})
  assert.deepEqual(r.after,{...T,view:true})
  assert.deepEqual(r.mainMode,{lcd:false,main:true,view:true})
  assert.deepEqual(r.syncMode,{...F,view:false})
  assert.deepEqual(r.exported,{...T,view:true})
  assert.deepEqual(r.disabled,{...F,view:false})
  assert.match(r.hudFrozen,/HOLD/)
  assert.doesNotMatch(r.hudFrozen,/REC/)
  assert.match(r.hudFrozen,/00:02\.1/)
  assert.match(r.hudMain,/REC/)
  assert.match(r.hudMain,/00:03\.4/)
})

test('actor clocks freeze only the pose of the frozen side while blink time keeps running',()=>{
  const {ctx}=paperContext()
  const r=JSON.parse(vm.runInContext(`JSON.stringify((()=>{
    const model=FrameModels.find('q3')
    const video={videoWidth:1920,videoHeight:1080,width:0,height:0,readyState:2,currentTime:3.0}
    const item={kind:'video',video,image:video,width:1920,height:1080,duration:6,trimStart:0,trimEnd:6,meta:PhotoMeta.empty()}
    const s=Session.newState({main:item,lcd:item},model)
    s.pair=false
    s.shutter={enabled:true,mode:'main',markSec:2.1,frame:{width:1920,height:1080}}
    s.composite={kind:'fox',target:'main',fox:{wind:.68,shake:.38},events:{blink:{times:[1.12,4.35],closed:.155,afterShutter:.9}}}
    const snap=label=>{const c=Paper.actorClocks(s);return {label,event:c.eventTime,pose:c.poseTime,mark:c.markRel,frozen:c.frozen,seconds:c.seconds}}
    const rows=[]
    rows.push(snap('main frozen target main'))
    s.composite={...s.composite,target:'lcd'};rows.push(snap('main frozen target lcd'))
    s.composite={...s.composite,target:'main'};s.shutter={...s.shutter,mode:'lcd'};rows.push(snap('lcd frozen target main'))
    s.composite={...s.composite,target:'lcd'};rows.push(snap('lcd frozen target lcd'))
    s.composite={...s.composite,target:'main'};s.shutter={...s.shutter,mode:'sync'};rows.push(snap('sync'))
    s.shutter={...s.shutter,mode:'main'};video.currentTime=1.5;rows.push(snap('before mark'))
    video.currentTime=3.4;s._clockNow=2.8;rows.push(snap('export clock override'))
    delete s._clockNow;s._compositeDisabled=true;rows.push({label:'disabled',null:Paper.actorClocks(s)===null})
    return rows
  })())`,ctx))
  const by=Object.fromEntries(r.map(x=>[x.label,x]))
  assert.equal(by['main frozen target main'].pose,2.1)
  assert.equal(by['main frozen target main'].event,3)
  assert.equal(by['main frozen target main'].frozen,true)
  assert.equal(by['main frozen target main'].seconds,6)
  assert.equal(by['main frozen target lcd'].pose,3)
  assert.equal(by['lcd frozen target main'].pose,3)
  assert.equal(by['lcd frozen target lcd'].pose,2.1)
  assert.equal(by['sync'].pose,3)
  assert.equal(by['sync'].frozen,false)
  assert.equal(by['before mark'].pose,1.5)
  assert.equal(by['export clock override'].event,2.8)
  assert.equal(by['export clock override'].pose,2.8<2.1?0:2.1)
  assert.equal(by.disabled.null,true)
})
