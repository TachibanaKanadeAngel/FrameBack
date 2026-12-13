const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync,mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const {resolve}=require('node:path')
const vm=require('node:vm')
const Framing=require('../app/geometry.js')
const {collection,find}=require('../app/models.js')
const exposureInfo=require('../app/metadata.js')
const {PhotoMeta}=exposureInfo
const fits=(a,b)=>b.x>=a.x-1e-5 && b.y>=a.y-1e-5 &&
  b.x+b.w<=a.x+a.w+1e-5 && b.y+b.h<=a.y+a.h+1e-5

test('photo and vector models have distinct recipes and retain earlier aliases',()=>{
  assert.equal(new Set(collection.map(m=>m.id)).size,collection.length)
  assert.equal(collection.filter(m=>m.src).length,20)
  assert.equal(collection.filter(m=>!m.src).length,8)
  assert.equal(find('q3').fullName,'LEICA Q3')
  assert.equal(find('a7m2').fullName,'SONY α7 II')
  assert.equal(find('XE1').fullName,'FUJIFILM X-E1')
  assert.equal(find('pine').id,'zf')
})
test('full-size and preview WebPs have calibrated dimensions, alpha and documented sources',()=>{
  const docs=readFileSync(resolve(__dirname,'../docs/ASSETS.md'),'utf8')
  const seen=new Set()
  for(const m of collection.filter(m=>m.src)){
    const [x,y,w,h]=m.window
    assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=m.width&&y+h<=m.height,m.id)
    assert.ok(m.credit.author&&docs.includes(m.credit.author)&&docs.includes(m.credit.file),m.id)
    for(const [path,width] of [[m.src,m.width],[m.thumb,288]]){
      const data=readFileSync(resolve(__dirname,'..',path))
      assert.equal(data.toString('ascii',8,16),'WEBPVP8X',path)
      assert.ok(data[20]&16,path)
      assert.equal(data.readUIntLE(24,3)+1,width,path)
      assert.equal(data.readUIntLE(27,3)+1,Math.round(m.height*width/m.width),path)
      const hash=createHash('sha256').update(data).digest('hex')
      assert.ok(!seen.has(hash)&&docs.includes(hash),path)
      seen.add(hash)
    }
  }
})
test('credits follow the selected body and visible photos only',()=>{
  const ctx=vm.createContext({})
  vm.runInContext(readFileSync(resolve(__dirname,'../app/output.js'),'utf8'),ctx)
  const credits=vm.runInContext('Output.credits',ctx)
  const photos={main:{},lcd:{credit:{file:'example.jpg',author:'Test',license:'CC BY 2.0'}}}
  for(const model of collection){
    const entries=credits({model,photos,pair:false})
    assert.equal(entries.length,model.src?1:0)
    if(model.src){
      assert.equal(entries[0].source,'https://commons.wikimedia.org/wiki/File:'+model.credit.file)
      assert.match(entries[0].terms,/^https:\/\/creativecommons\.org\/(licenses|publicdomain)\//)
    }
    assert.equal(credits({model,photos,pair:true}).length,entries.length+1)
  }
  assert.equal(credits({model:{custom:true},photos,pair:false}).length,0)
})
test('every model and LCD stays within its panel at both drag limits',()=>{
  for(const model of collection)for(const layout of ['stack','side','float'])
  for(const rotate of ['flat','vertical','auto'])for(const ratio of [0,.5625,.75,.8,1,1.5,16/9])
  for(const x of [-1,1])for(const y of [-1,1])for(const split of [.3,.7]){
    const s={model,layout,rotate,ratio,body:{x,y,z:.96},inset:{x,y,z:.52},split,border:true}
    const p=Framing.place(s,...Framing.size(s,2048))
    assert.ok(fits(p.art,p.back) && fits(p.art,p.main))
    assert.ok(fits(p.back,p.body) && fits(p.body,p.screen))
    assert.equal(Framing.hit(p,p.screen.x+1,p.screen.y+1),'lcd')
    if(layout==='stack')assert.equal(p.back.y+p.back.h,p.main.y)
    if(layout==='side')assert.equal(p.back.x+p.back.w,p.main.x)
  }
})
test('all five watermark styles keep canvas geometry valid and non-overlapping',()=>{
  const model=collection[0]
  for(const watermark of ['classic','studio','film','overlay','none']){
    const s={model,layout:'stack',rotate:'auto',ratio:.8,body:{x:0,y:0,z:.81},split:.53,watermark}
    const [w,h]=Framing.size(s,2048)
    const p=Framing.place(s,w,h)
    assert.equal(p.wm,watermark)
    assert.ok(fits({x:0,y:0,w,h},p.art))
    assert.ok(fits(p.art,p.back) && fits(p.art,p.main))
    assert.ok(fits(p.back,p.body) && fits(p.body,p.screen))
    if(watermark==='film')assert.ok(p.header>0 && p.footer>0)
    if(watermark==='overlay'||watermark==='none')assert.equal(p.margin,0)
  }
})
test('rotated LCD uses counterclockwise coordinates and keeps photo upright',()=>{
  const m=collection[0]
  const p=Framing.place({model:m,layout:'stack',rotate:'vertical',body:{x:0,y:0,z:1},split:.5},1200,1840)
  const [a,b,w,h]=m.window
  assert.equal(p.screen.x,p.body.x+b)
  assert.equal(p.screen.y,m.width-a-w)
  assert.equal(p.screen.w,h)
  assert.equal(p.screen.h,w)
})
test('source crops stay in the image, including panoramic sources',()=>{
  for(const fit of ['cover','contain'])for(const width of [51,500,4096])
  for(const x of [-1,.1,1])for(const z of [1,2,4]){
    const area={x:10,y:15,w:240,h:160}
    const [sx,sy,sw,sh,dx,dy,dw,dh]=Framing.crop({width,height:320},area,{x,y:-x,z},fit)
    assert.ok(fits({x:0,y:0,w:width,h:320},{x:sx,y:sy,w:sw,h:sh}))
    assert.ok(fits(area,{x:dx,y:dy,w:dw,h:dh}))
    assert.ok(Math.abs(sw/sh-dw/dh)<1e-6)
    if(fit==='cover')assert.ok(Math.abs(dw-240)+Math.abs(dh-160)<1e-6)
  }
})
test('oversized posters are capped and video dimensions are even',()=>{
  for(const ratio of [.5625,1,16/9]){
    const [w,h]=Framing.size({ratio},10000,true)
    assert.ok(w*h<=16000000 && Math.max(w,h)<=6144)
    assert.ok(w%2===0&&h%2===0)
  }
})
test('overlay mode can reach all four corners without leaving the print',()=>{
  const s={model:collection[0],layout:'float',rotate:'flat',border:true,body:{x:0,y:0,z:.8}}
  for(const x of [-1,1])for(const y of [-1,1]){
    const p=Framing.place({...s,inset:{x,y,z:.5}},1000,1000)
    assert.ok(Math.abs(p.body.x-p.art.x-(x+1)/2*(p.art.w-p.body.w))<1e-6)
    assert.ok(Math.abs(p.body.y-p.art.y-(y+1)/2*(p.art.h-p.body.h))<1e-6)
  }
})
test('manual screen bounds are clamped to the uploaded body',()=>{
  assert.deepEqual(Framing.calibrate([-3,91,120,30],{width:600,height:400}),[0,364,600,36])
})
test('exposure parser does not invent missing data and handles invalid buffers',()=>{
  for(const arr of [[],[255,216],[255,216,255,225,255,255], [255,216,255,255,255,255]]){
    assert.equal(exposureInfo(Uint8Array.from(arr).buffer),'')
  }
  for(const name of ['sunset','moonrise']){
    const jpeg=readFileSync(resolve(__dirname,'../assets/'+name+'.jpg'))
    assert.equal(exposureInfo(jpeg.buffer.slice(jpeg.byteOffset,jpeg.byteOffset+jpeg.byteLength)),'')
  }
})
test('little and big endian TIFF tags, rational and short exposure values',()=>{
  for(const le of [true,false]){
    const b=new ArrayBuffer(108),d=new DataView(b)
    d.setUint32(0,0xffd8ffe1);d.setUint16(4,104);d.setUint32(6,0x45786966)
    const w=(p,x)=>d.setUint16(12+p,x,le),l=(p,x)=>d.setUint32(12+p,x,le)
    w(0,le?0x4949:0x4d4d);w(2,42);l(4,8)
    w(8,1);w(10,0x8769);w(12,4);l(14,1);l(18,26)
    w(26,2);w(28,0x829a);w(30,5);l(32,1);l(36,64)
    w(40,0x8827);w(42,3);l(44,1);w(48,400)
    l(64,1);l(68,250)
    assert.equal(exposureInfo(b),'1/250 s   ·   ISO 400')
    for(let i=0;i<108;i++)assert.equal(exposureInfo(b.slice(0,i)),'')
    l(36,0xffffffff)
    assert.equal(exposureInfo(b),'ISO 400')
  }
})
test('full camera EXIF reads make, model, lens, 35mm focal, EV, REI ISO and shoot time',()=>{
  const buf=new ArrayBuffer(320),d=new DataView(buf),u8=new Uint8Array(buf)
  const le=true
  d.setUint32(0,0xffd8ffe1);d.setUint16(4,316);d.setUint32(6,0x45786966)
  const base=12
  const w=(p,x)=>d.setUint16(base+p,x,le)
  const l=(p,x)=>d.setUint32(base+p,x,le)
  const sl=(p,x)=>d.setInt32(base+p,x,le)
  const putStr=(p,str)=>{for(let i=0;i<str.length;i++)u8[base+p+i]=str.charCodeAt(i);u8[base+p+str.length]=0}
  w(0,0x4949);w(2,42);l(4,8)
  // IFD0 at 8: 3 entries (Make, Model, ExifIFD)
  w(8,3)
  w(10,0x010f);w(12,2);l(14,9);l(18,160)
  w(22,0x0110);w(24,2);l(26,7);l(30,172)
  w(34,0x8769);w(36,4);l(38,1);l(42,50)
  // ExifIFD at 50: 7 entries
  w(50,7)
  w(52,0xa405);w(54,3);l(56,1);w(60,35)
  w(64,0x829d);w(66,5);l(68,1);l(72,184)
  w(76,0x829a);w(78,5);l(80,1);l(84,192)
  w(88,0x8832);w(90,4);l(92,1);l(96,800)
  w(100,0x9204);w(102,10);l(104,1);l(108,200)
  w(112,0x9003);w(114,2);l(116,20);l(120,210)
  w(124,0xa434);w(126,2);l(128,16);l(132,236)
  putStr(160,'FUJIFILM')
  putStr(172,'X100VI')
  l(184,20);l(188,10)
  l(192,1);l(196,500)
  sl(200,-7);sl(204,10)
  putStr(210,'2026:05:18 18:12:00')
  putStr(236,'FUJINON 23mm F2')
  const meta=PhotoMeta.read(buf)
  assert.equal(meta.camera,'FUJIFILM X100VI')
  assert.equal(meta.lens,'FUJINON 23mm F2')
  assert.equal(meta.focal35,35)
  assert.equal(meta.aperture,2)
  assert.equal(meta.iso,800)
  assert.ok(Math.abs(meta.ev+0.7)<1e-6)
  assert.equal(meta.takenAt.full,'2026.05.18 18:12')
  assert.equal(meta.exposure,'35 mm   ·   f/2   ·   1/500 s   ·   ISO 800')
  assert.deepEqual(meta.hud,['1/500','F2','ISO 800','-0.7EV'])
})
test('dual-moment time gap formats minutes, days and years cleanly in chronological order',()=>{
  const mk=(y,mo,d,h,mi)=>({takenAt:{date:`${y}.${String(mo).padStart(2,'0')}.${String(d).padStart(2,'0')}`,time:`${String(h).padStart(2,'0')}:${String(mi).padStart(2,'0')}`,stamp:Date.UTC(y,mo-1,d,h,mi)}})
  assert.equal(PhotoMeta.gap(mk(2026,5,18,18,12),mk(2026,5,18,18,54)).label,'18:12 → 18:54 · 相隔 42 分钟')
  assert.equal(PhotoMeta.gap(mk(2026,5,18,18,54),mk(2026,5,18,18,12)).label,'18:12 → 18:54 · 相隔 42 分钟')
  assert.equal(PhotoMeta.gap(mk(2022,9,1,9,0),mk(2026,6,20,10,0)).span,'相隔 3 年 9 个月')
  assert.equal(PhotoMeta.gap(mk(2026,5,18,18,12),{takenAt:null}),null)
})
test('page scripts use a shared scope without conflicting declarations',()=>{
  const root=resolve(__dirname,'..')
  const html=readFileSync(resolve(root,'index.html'),'utf8')
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1])
  assert.equal(ids.length,new Set(ids).size)
  const ctx=vm.createContext({})
  for(const [,path] of html.matchAll(/<script src="([^"]+)"><\/script>/g)){
    const code=readFileSync(resolve(root,path),'utf8')
    for(const [,id] of code.matchAll(/byId\('([^']+)'\)/g))assert.ok(ids.includes(id),id)
    if(path.endsWith('editor.js'))new vm.Script(code)
    else vm.runInContext(code,ctx)
  }
  assert.equal(vm.runInContext("Session.zoom('body',2)",ctx),1)
  assert.equal(vm.runInContext("Paper.exposure(.41).iris",ctx),1)
})
test('Paper.draw renders all watermarks, paletteStrip, HUD, and mono fallback without errors',()=>{
  const root=resolve(__dirname,'..')
  const makeCtx=(withFilter)=>{
    const ops=[]
    const g={
      imageSmoothingQuality:'high',fillStyle:'',strokeStyle:'',lineWidth:1,font:'',textAlign:'',textBaseline:'',globalAlpha:1,globalCompositeOperation:'source-over',shadowBlur:0,shadowOffsetY:0,shadowColor:'',
      save(){},restore(){},translate(){},scale(){},rotate(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},arc(){},roundRect(){},clip(){},fill(){},stroke(){},clearRect(){},
      fillRect(){},strokeRect(){},setLineDash(){},drawImage(){},fillText(t,x,y,m){ops.push({t,x,y,m})},measureText(t){return{width:String(t).length*6}},
      createLinearGradient(){return{addColorStop(){}}},createRadialGradient(){return{addColorStop(){}}},createPattern(){return{}},
      putImageData(){},createImageData(w,h){return{data:new Uint8ClampedArray(w*h*4)}},
      getImageData(x,y,w,h){return{data:new Uint8ClampedArray(w*h*4).fill(180)}}
    }
    if(withFilter)g.filter=''
    return {g,ops}
  }
  for(const withFilter of [true,false]){
    let satUsed=false
    const mockDoc={createElement(){
      const {g}=makeCtx(withFilter)
      return {width:100,height:100,getContext(){return new Proxy(g,{set(t,p,v){if(p==='globalCompositeOperation'&&v==='saturation')satUsed=true;t[p]=v;return true}})}}
    }}
    const ctx=vm.createContext({document:mockDoc,Math,Number,String,Array,Map,Set,WeakMap,Object,Uint8Array,Uint8ClampedArray})
    for(const file of ['app/models.js','app/geometry.js','app/session.js','app/metadata.js','app/paint.js']){
      vm.runInContext(readFileSync(resolve(root,file),'utf8'),ctx)
    }
    const img={width:2400,height:1600,src:'sunset.jpg'}
    const img2={width:2400,height:1600,src:'moonrise.jpg'}
    for(const model of collection){
      const {g}=makeCtx(withFilter)
      const target={width:1080,height:1350,getContext(){return new Proxy(g,{set(t,p,v){if(p==='globalCompositeOperation'&&v==='saturation')satUsed=true;t[p]=v;return true}})}}
      vm.runInContext(`(()=>{
        const m=FrameModels.find('${model.id}');
        if(m.src)m.image={width:m.width,height:m.height};
        const s=Session.newState({main:{image:globalThis.__img2,info:'',meta:PhotoMeta.empty()},lcd:{image:globalThis.__img,info:'',meta:PhotoMeta.empty()}},m);
        Paper.previewBody(globalThis.__target,m,s.photos.lcd.image,'none');
        Paper.draw(globalThis.__target,s);
      })()`,Object.assign(ctx,{__img:img,__img2:img2,__target:target}))
    }
    for(const wm of ['classic','studio','film','overlay','none']){
      const {g}=makeCtx(withFilter)
      const target={width:1080,height:1350,getContext(){return new Proxy(g,{set(t,p,v){if(p==='globalCompositeOperation'&&v==='saturation')satUsed=true;t[p]=v;return true}})}}
      vm.runInContext(`(()=>{
        const s=Session.newState({main:{image:globalThis.__img2,info:'',meta:PhotoMeta.empty()},lcd:{image:globalThis.__img,info:'',meta:PhotoMeta.empty()}},FrameModels.collection[0]);
        s.watermark='${wm}';s.paletteStrip=true;s.look='mono';s.hud=true;s.wmMeta='35 mm · f/2 · 1/500 s · ISO 800';
        Paper.draw(globalThis.__target,s,null,{key:'lcd',alpha:.5});
      })()`,Object.assign(ctx,{__img:img,__img2:img2,__target:target}))
    }
    assert.equal(satUsed,!withFilter)
  }
})
test('EXIF falls back to DateTimeDigitized',()=>{
  const buf=new ArrayBuffer(128),d=new DataView(buf),u8=new Uint8Array(buf)
  d.setUint32(0,0xffd8ffe1);d.setUint16(4,124);d.setUint32(6,0x45786966)
  const base=12,w=(p,x)=>d.setUint16(base+p,x,true),l=(p,x)=>d.setUint32(base+p,x,true)
  const put=(p,s)=>{for(let i=0;i<s.length;i++)u8[base+p+i]=s.charCodeAt(i);u8[base+p+s.length]=0}
  w(0,0x4949);w(2,42);l(4,8);w(8,1);w(10,0x8769);w(12,4);l(14,1);l(18,26)
  w(26,1);w(28,0x9004);w(30,2);l(32,20);l(36,50);put(50,'2025:10:01 07:30:00')
  assert.equal(PhotoMeta.read(buf).takenAt.full,'2025.10.01 07:30')
})
test('offline build embeds every camera, thumbnail and sample',()=>{
  const root=resolve(__dirname,'..')
  const folder=mkdtempSync(resolve(tmpdir(),'frameback-test-'))
  try{
    const file=resolve(folder,'offline.html')
    execFileSync(process.execPath,[resolve(root,'tools/standalone.cjs'),file])
    const html=readFileSync(file,'utf8')
    assert.doesNotMatch(html,/<script src=|rel="stylesheet"|['"]assets\//)
    assert.ok(html.includes('MIT License')&&html.includes('实拍机背素材'))
    const data=new Set(Array.from(html.matchAll(/data:image\/(?:webp|jpeg);base64,([^']+)/g),m=>m[1]))
    const files=collection.filter(m=>m.src).flatMap(m=>[m.src,m.thumb])
    for(const photo of ['sunset','moonrise','eiffel-dawn','eiffel-night'])files.push('assets/'+photo+'.jpg')
    for(const name of files)assert.ok(data.has(readFileSync(resolve(root,name)).toString('base64')),name)
  }finally{
    rmSync(folder,{recursive:true,force:true})
  }
})
