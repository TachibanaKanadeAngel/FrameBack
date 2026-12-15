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
  assert.equal(collection.filter(m=>m.src).length,28)
  assert.equal(collection.filter(m=>!m.src).length,11)
  assert.equal(find('q3').fullName,'LEICA Q3')
  assert.equal(find('a7m2').fullName,'SONY α7 II')
  assert.equal(find('XE1').fullName,'FUJIFILM X-E1')
  assert.equal(find('pine').id,'zf')
  assert.equal(find('action5').fullName,'DJI Osmo Action 5 Pro')
  assert.equal(find('pocket3').id,'pocket4p')
  assert.equal(find('zve1').fullName,'SONY ZV-E1')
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
      assert.equal(credits({model,photos,pair:true},true).length,1)
      assert.equal(credits({model,photos,pair:false},true).length,0)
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
test('all six watermark styles keep canvas geometry valid and non-overlapping',()=>{
  const model=collection[0]
  for(const watermark of ['classic','studio','film','overlay','frost','none']){
    const s={model,layout:'stack',rotate:'auto',ratio:.8,body:{x:0,y:0,z:.81},split:.53,watermark}
    const [w,h]=Framing.size(s,2048)
    const p=Framing.place(s,w,h)
    assert.equal(p.wm,watermark)
    assert.ok(fits({x:0,y:0,w,h},p.art))
    assert.ok(fits(p.art,p.back) && fits(p.art,p.main))
    assert.ok(fits(p.back,p.body) && fits(p.body,p.screen))
    if(watermark==='film')assert.ok(p.header>0 && p.footer>0)
    if(watermark==='frost')assert.ok(p.radius>0 && p.margin>0 && p.footer>0)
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
test('render stills and all shots with HUD, birds, foreground, watermark styles and filter fallback',()=>{
  const root=resolve(__dirname,'..')
  const makeCtx=(withFilter)=>{
    const ops=[]
    const g={
      imageSmoothingQuality:'high',fillStyle:'',strokeStyle:'',lineWidth:1,font:'',textAlign:'',textBaseline:'',globalAlpha:1,globalCompositeOperation:'source-over',shadowBlur:0,shadowOffsetY:0,shadowColor:'',
      save(){},restore(){},translate(){},scale(){},rotate(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},bezierCurveTo(){},arc(){},roundRect(){},clip(){},fill(){},stroke(){},clearRect(){},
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
    for(const file of ['app/models.js','app/geometry.js','app/timeline.js','app/session.js','app/metadata.js','app/fox.js','app/components.js','app/paint.js','app/motion.js','app/film.js']){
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
        for(const shot of Object.keys(Motion.shots)){
          const config={...Motion.setup('ccd'),shot,birds:true,layer:[globalThis.__img,globalThis.__img2]};
          const draw=Film.create(globalThis.__target,s,config);
          for(const t of [0,.42,1])draw(t);
        }
      })()`,Object.assign(ctx,{__img:img,__img2:img2,__target:target}))
    }
    for(const wm of ['classic','studio','film','overlay','frost','none']){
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
test('muxMp4 writes valid ftyp, moov and mdat boxes for constant 30fps video',async()=>{
  const ctx=vm.createContext({Uint8Array,DataView,Blob,Math,Array})
  vm.runInContext(readFileSync(resolve(__dirname,'../app/output.js'),'utf8'),ctx)
  const muxMp4=vm.runInContext('Output.muxMp4',ctx)
  const chunks=Array.from({length:90},(_,i)=>({data:Uint8Array.from([0,0,0,2,i%30===0?0x65:0x41,i]),isKey:i%30===0}))
  const avcC=Uint8Array.from([1,0x4d,0,0x2a,0xff,0xe1,0,4,0x67,0x4d,0,0x2a,1,0,2,0x68,0xee])
  const blob=muxMp4(chunks,avcC,720,960,30)
  assert.equal(blob.type,'video/mp4')
  const bytes=new Uint8Array(await blob.arrayBuffer())
  const text=Buffer.from(bytes).toString('latin1')
  assert.equal(text.slice(4,8),'ftyp')
  assert.ok(text.includes('moov')&&text.includes('avc1')&&text.includes('avcC')&&text.includes('mdat'))
  const mvhdIdx=text.indexOf('mvhd')
  const dv=new DataView(bytes.buffer)
  assert.equal(dv.getUint32(mvhdIdx+16),30000)
  assert.equal(dv.getUint32(mvhdIdx+20),90000)
})

test('parseAperture, log-stop mapping, HUD patching and APEX fallback handle camera edge cases',()=>{
  assert.equal(PhotoMeta.parseAperture('FUJINON 23mm f/2'),2)
  assert.equal(PhotoMeta.parseAperture('SUMMILUX 28mm f/1.7'),1.7)
  assert.equal(PhotoMeta.parseAperture('35mm F2.8 1/500s ISO 400'),2.8)
  assert.equal(PhotoMeta.parseAperture('Noctilux 50mm f/0.95'),0.95)
  assert.equal(PhotoMeta.parseAperture('Planar 50mm 1:1.4'),1.4)
  assert.equal(PhotoMeta.parseAperture('RF50 f1.8'),1.8)
  assert.equal(PhotoMeta.parseAperture('f/1.4-2.8'),1.4)
  assert.equal(PhotoMeta.parseAperture('RF50 · 35 mm · 1/500 s · ISO 800'),null)
  assert.equal(PhotoMeta.parseAperture('NIKKOR Z DX 16-50mm'),null)
  assert.equal(PhotoMeta.parseAperture('f/0.2 f/99'),null)

  let prev=-Infinity
  for(const stop of [0.95,1.0,1.2,1.4,1.7,1.8,2,2.5,2.8,4,5.6,8,11,16,22]){
    const pos=PhotoMeta.stopPos(stop)
    assert.ok(pos>prev,`non-monotonic stop ${stop}`)
    prev=pos
    assert.ok(Math.abs(PhotoMeta.stopToAperture(pos)-stop)<=0.05,`round trip ${stop}`)
  }
  assert.deepEqual(PhotoMeta.hudFromText('35mm f/2.8 1/500s ISO 400'),['1/500','F2.8','ISO 400'])
  assert.deepEqual(PhotoMeta.patchHudAperture(['1/500','F2','ISO 800'],1.4),['1/500','F1.4','ISO 800'])

  // APEX ApertureValue (0x9202 = 3.0 -> f/2.8) and ShutterSpeedValue (0x9201 = 8.0 -> 1/256s)
  const buf=new ArrayBuffer(128),d=new DataView(buf)
  d.setUint32(0,0xffd8ffe1);d.setUint16(4,124);d.setUint32(6,0x45786966)
  const base=12,w=(p,x)=>d.setUint16(base+p,x,true),l=(p,x)=>d.setUint32(base+p,x,true),sl=(p,x)=>d.setInt32(base+p,x,true)
  w(0,0x4949);w(2,42);l(4,8)
  w(8,1);w(10,0x8769);w(12,4);l(14,1);l(18,26)
  w(26,2)
  w(28,0x9202);w(30,5);l(32,1);l(36,64)
  w(40,0x9201);w(42,10);l(44,1);l(48,72)
  l(64,30);l(68,10)
  sl(72,80);sl(76,10)
  const apex=PhotoMeta.read(buf)
  assert.ok(Math.abs(apex.aperture-Math.SQRT2*2)<1e-4)
  assert.ok(Math.abs(apex.shutter-1/256)<1e-6)
  assert.deepEqual(apex.hud,['1/256','F2.8'])
})

test('aperture priority resolves custom > manual > EXIF > lens/model and renders live ruler + focusAt',()=>{
  const root=resolve(__dirname,'..')
  const ops=[]
  const makeG=()=>{
    const g={
      imageSmoothingQuality:'high',fillStyle:'',strokeStyle:'',lineWidth:1,font:'',textAlign:'',textBaseline:'',globalAlpha:1,globalCompositeOperation:'source-over',shadowBlur:0,shadowOffsetY:0,shadowColor:'',
      save(){},restore(){},translate(){},scale(){},rotate(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},bezierCurveTo(){},arc(){},roundRect(){},clip(){},fill(){},stroke(){},clearRect(){},
      fillRect(){},strokeRect(){},setLineDash(){},drawImage(){},fillText(t,x,y,m){ops.push(String(t))},measureText(t){return{width:String(t).length*6}},
      createLinearGradient(){return{addColorStop(){}}},createRadialGradient(){return{addColorStop(){}}},createPattern(){return{}},
      putImageData(){},createImageData(w,h){return{data:new Uint8ClampedArray(w*h*4)}},
      getImageData(x,y,w,h){return{data:new Uint8ClampedArray(w*h*4).fill(180)}}
    }
    return g
  }
  const mockDoc={createElement(){const g=makeG();return{width:100,height:100,getContext(){return g}}}}
  const ctx=vm.createContext({document:mockDoc,Math,Number,String,Array,Map,Set,WeakMap,Object,Uint8Array,Uint8ClampedArray})
  for(const file of ['app/models.js','app/geometry.js','app/timeline.js','app/session.js','app/metadata.js','app/fox.js','app/components.js','app/paint.js','app/motion.js','app/film.js']){
    vm.runInContext(readFileSync(resolve(root,file),'utf8'),ctx)
  }
  const target={width:720,height:900,getContext(){return makeG()}}
  const res=vm.runInContext(`(()=>{
    const q3=FrameModels.find('q3')
    const xe1=FrameModels.find('xe1')
    const img={width:2000,height:1500,src:'a.jpg'}
    const s=Session.newState({
      lcd:{image:img,info:'',meta:{...PhotoMeta.empty(),aperture:1.8,hud:['1/500','F1.8','ISO 400']}},
      main:{image:img,info:'',meta:{...PhotoMeta.empty(),aperture:5.6,hud:['1/125','F5.6','ISO 100']}}
    },q3)
    const pExif=Paper.resolveAperture(s,null)
    const sBody={...s,wmSource:'body'}
    const pBodyLens=Paper.resolveAperture(sBody,null)
    const pManual=Paper.resolveAperture({...s,wmMeta:'35mm f/4 1/250s'},null)
    const pNoExif={...s,exif:false,wmMeta:'35mm f/4'}
    const pIgnoredManual=Paper.resolveAperture(pNoExif,null)
    const pCustom=Paper.resolveAperture({...s,wmMeta:'f/4'},{aperture:0.95})
    const pModelDefault=Paper.resolveAperture(Session.newState({main:{image:img,info:'',meta:PhotoMeta.empty()},lcd:{image:img,info:'',meta:PhotoMeta.empty()}},xe1),null)

    const m={...Motion.setup('dream'),shot:'finder',aperture:1.4,light:80}
    const draw=Film.create(globalThis.__target,s,m)
    draw(0.5)
    const inside=draw.focusAt(360,450,0.5)
    const outside=draw.focusAt(5,5,0.5)
    return {pExif,pBodyLens,pManual,pIgnoredManual,pCustom,pModelDefault,inside,outside}
  })()`,Object.assign(ctx,{__target:target}))

  assert.equal(res.pExif.value,1.8)
  assert.equal(res.pExif.source,'exif')
  assert.equal(res.pBodyLens.value,1.7)
  assert.equal(res.pBodyLens.source,'lens')
  assert.equal(res.pManual.value,4)
  assert.equal(res.pManual.source,'manual')
  assert.equal(res.pIgnoredManual.value,1.8)
  assert.equal(res.pCustom.value,0.95)
  assert.equal(res.pCustom.source,'custom')
  assert.equal(res.pModelDefault.value,2.8)
  assert.equal(res.pModelDefault.source,'model')
  assert.ok(res.inside&&Math.abs(res.inside.x-0.5)<0.05&&Math.abs(res.inside.y-0.5)<0.05)
  assert.equal(res.outside,null)
  assert.ok(ops.includes('F1.4'))
  assert.ok(ops.includes('1.4')&&ops.includes('2')&&ops.includes('2.8'))
})

test('live video media geometry, non-cached wash/palette, presets, windowRadius and REC HUD',()=>{
  const root=resolve(__dirname,'..')
  const texts=[],radii=[]
  const makeG=()=>{
    const g={
      imageSmoothingQuality:'high',fillStyle:'',strokeStyle:'',lineWidth:1,font:'',textAlign:'',textBaseline:'',globalAlpha:1,globalCompositeOperation:'source-over',shadowBlur:0,shadowOffsetY:0,shadowColor:'',
      save(){},restore(){},translate(){},scale(){},rotate(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},bezierCurveTo(){},arc(){},
      roundRect(x,y,w,h,r){radii.push(r)},clip(){},fill(){},stroke(){},clearRect(){},
      fillRect(){},strokeRect(){},setLineDash(){},drawImage(){},fillText(t){texts.push(String(t))},measureText(t){return{width:String(t).length*6}},
      createLinearGradient(){return{addColorStop(){}}},createRadialGradient(){return{addColorStop(){}}},createPattern(){return{}},
      putImageData(){},createImageData(w,h){return{data:new Uint8ClampedArray(w*h*4)}},
      getImageData(x,y,w,h){const a=new Uint8ClampedArray(w*h*4);for(let i=0;i<a.length;i+=4){a[i]=(i*13)%256;a[i+1]=(i*41)%256;a[i+2]=(i*73)%256;a[i+3]=255}return{data:a}}
    }
    return g
  }
  const mockDoc={createElement(){const g=makeG();return{width:100,height:100,getContext(){return g}}}}
  const ctx=vm.createContext({document:mockDoc,Math,Number,String,Array,Map,Set,WeakMap,Object,Uint8Array,Uint8ClampedArray})
  for(const file of ['app/models.js','app/geometry.js','app/timeline.js','app/session.js','app/metadata.js','app/fox.js','app/components.js','app/paint.js']){
    vm.runInContext(readFileSync(resolve(root,file),'utf8'),ctx)
  }
  const vidEl={width:0,height:0,videoWidth:1920,videoHeight:1080,readyState:2,currentTime:3.4}
  const target={width:900,height:1200,getContext(){return makeG()}}
  const res=vm.runInContext(`(()=>{
    const vid={kind:'video',video:globalThis.__vid,image:globalThis.__vid,width:1920,height:1080,duration:8,trimStart:0,trimEnd:8,info:'1920×1080',meta:PhotoMeta.empty()}
    const a5=FrameModels.find('action5')
    a5.image={width:a5.width,height:a5.height}
    const s=Session.newState({main:vid,lcd:vid},a5)
    s.pair=false
    Session.applyPreset(s,'live-split')
    const splitOk=s.ratio===.75&&!s.border&&!s.soft&&s.watermark==='none'&&!s.hud&&s.backdrop==='lcd'
    s.hud=true
    Paper.draw(globalThis.__target,s)
    const w1=Paper.wash(globalThis.__vid,.8),w2=Paper.wash(globalThis.__vid,.8)
    const pal1=Paper.palette(globalThis.__vid,globalThis.__vid)
    const pPocket=Framing.place({model:FrameModels.find('pocket4p'),layout:'stack',rotate:'auto',body:{x:0,y:0,z:.81},split:.5},900,1200)
    const crop=Framing.crop(globalThis.__vid,{x:0,y:0,w:900,h:600},{x:0,y:0,z:1},'cover')
    Session.applyPreset(s,'live-matte')
    const matteOk=s.backdrop==='solid'&&s.grain&&!s.border&&s.watermark==='none'
    return {splitOk,matteOk,sameWashSurf:w1===w2,palLen:pal1.length,pocketTurn:pPocket.turn,crop}
  })()`,Object.assign(ctx,{__vid:vidEl,__target:target}))
  assert.ok(res.splitOk&&res.matteOk)
  assert.ok(res.sameWashSurf)
  assert.equal(res.palLen,5)
  assert.equal(res.pocketTurn,false)
  assert.equal(res.crop[2],1620)
  assert.equal(res.crop[3],1080)
  assert.ok(texts.includes('REC'))
  assert.ok(texts.some(t=>t.includes('00:03.4')))
  assert.ok(radii.some(r=>r>12))
})

test('Film.create dynamically refreshes texture and plate as live video time advances',()=>{
  const root=resolve(__dirname,'..')
  let drawCalls=0
  const makeG=()=>{
    return {
      imageSmoothingQuality:'high',fillStyle:'',strokeStyle:'',lineWidth:1,font:'',textAlign:'',textBaseline:'',globalAlpha:1,globalCompositeOperation:'source-over',shadowBlur:0,shadowOffsetY:0,shadowColor:'',
      save(){},restore(){},translate(){},scale(){},rotate(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},bezierCurveTo(){},arc(){},
      roundRect(){},clip(){},fill(){},stroke(){},clearRect(){},
      fillRect(){},strokeRect(){},setLineDash(){},drawImage(src){if(src===vidEl)drawCalls++},fillText(){},measureText(t){return{width:String(t).length*6}},
      createLinearGradient(){return{addColorStop(){}}},createRadialGradient(){return{addColorStop(){}}},createPattern(){return{}},
      putImageData(){},createImageData(w,h){return{data:new Uint8ClampedArray(w*h*4)}},
      getImageData(x,y,w,h){return{data:new Uint8ClampedArray(w*h*4).fill(128)}}
    }
  }
  const vidEl={width:0,height:0,videoWidth:1920,videoHeight:1080,readyState:2,currentTime:0}
  const mockDoc={createElement(){const g=makeG();return{width:100,height:100,getContext(){return g}}}}
  const ctx=vm.createContext({document:mockDoc,Math,Number,String,Array,Map,Set,WeakMap,Object,Uint8Array,Uint8ClampedArray})
  for(const file of ['app/models.js','app/geometry.js','app/timeline.js','app/session.js','app/metadata.js','app/fox.js','app/components.js','app/paint.js','app/motion.js','app/film.js']){
    vm.runInContext(readFileSync(resolve(root,file),'utf8'),ctx)
  }
  const target={width:720,height:960,getContext(){return makeG()}}
  const counts=vm.runInContext(`(()=>{
    const vid={kind:'video',video:globalThis.__vid,image:globalThis.__vid,width:1920,height:1080,duration:4,trimStart:0,trimEnd:4,meta:PhotoMeta.empty()}
    const q3=FrameModels.find('q3')
    const s=Session.newState({main:vid,lcd:vid},q3)
    s.pair=false
    const out={}
    for(const shot of ['reveal','loop','finder']){
      const draw=Film.create(globalThis.__target,s,{...Motion.setup('dream'),shot})
      const before=globalThis.__calls()
      draw(0.25)
      const sameTime=globalThis.__calls()-before
      globalThis.__vid.currentTime+=0.5
      draw(0.5)
      const nextTime=globalThis.__calls()-before-sameTime
      out[shot]={sameTime,nextTime}
    }
    return out
  })()`,Object.assign(ctx,{__vid:vidEl,__target:target,__calls:()=>drawCalls}))
  assert.equal(counts.reveal.sameTime,0)
  assert.ok(counts.reveal.nextTime>0)
  assert.equal(counts.finder.sameTime,0)
  assert.ok(counts.finder.nextTime>0)
  assert.equal(counts.loop.sameTime,0)
  assert.ok(counts.loop.nextTime>0)
})
