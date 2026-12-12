const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {resolve}=require('node:path')
const vm=require('node:vm')
const Framing=require('../app/geometry.js')
const {collection}=require('../app/models.js')
const exposureInfo=require('../app/metadata.js')
const fits=(a,b)=>b.x>=a.x-1e-5 && b.y>=a.y-1e-5 &&
  b.x+b.w<=a.x+a.w+1e-5 && b.y+b.h<=a.y+a.h+1e-5

test('every model and LCD stays within its panel at both drag limits',()=>{
  assert.equal(new Set(collection.map(m=>m.id)).size,7)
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
test('page scripts use a shared scope without conflicting declarations',()=>{
  const root=resolve(__dirname,'..')
  const html=readFileSync(resolve(root,'index.html'),'utf8')
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1])
  assert.equal(ids.length,new Set(ids).size)
  const ctx=vm.createContext({})
  for(const [,path] of html.matchAll(/<script src="([^"]+)"/g)){
    const code=readFileSync(resolve(root,path),'utf8')
    if(path.endsWith('editor.js')){
      new vm.Script(code)
      for(const [,id] of code.matchAll(/byId\('([^']+)'\)/g))assert.ok(ids.includes(id),id)
    }else vm.runInContext(code,ctx)
  }
  assert.equal(vm.runInContext("Session.zoom('body',2)",ctx),1)
  assert.equal(vm.runInContext("Paper.exposure(.41).iris",ctx),1)
})
