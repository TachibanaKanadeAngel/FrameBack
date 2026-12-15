const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {resolve}=require('node:path')
const vm=require('node:vm')
const Timeline=require('../app/timeline.js')
const close=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-6,(msg||'')+' '+a+' != '+b)
const vid=(duration,extra={})=>({kind:'video',duration,...extra})

test('live export keeps the 15 s ceiling, rolls a long source and never jumps on the last frames',()=>{
  const state={pair:false,photos:{main:vid(30,{trimStart:0,trimEnd:30})}}
  assert.equal(Timeline.liveSeconds(state),15)
  assert.equal(Timeline.clipSeconds(state,'video'),15)
  assert.equal(Timeline.frameCount(15),450)
  const frames=[0,225,448,449].map(index=>Timeline.framePlan(state,{seconds:15,index,total:450}))
  close(frames[0].mainSec,0)
  close(frames[1].mainSec,7.5)
  close(frames[2].mainSec,448/30)
  close(frames[3].mainSec,449/30)
  assert.ok(frames[3].mainSec-frames[2].mainSec<1/29,'last two frames stay one frame apart')
  assert.ok(frames[3].mainSec<15,'last frame never requests the out point')
  // A moved trim window is honoured inside the 15 s cap.
  const moved={pair:false,photos:{main:vid(30,{trimStart:10,trimEnd:28})}}
  const p=Timeline.framePlan(moved,{seconds:15,index:449,total:450})
  close(p.mainSec,10+449/30)
  // Trimming rolls a 15 s window instead of allowing 30 s clips.
  assert.deepEqual(Timeline.applyTrim({duration:30,trimStart:0,trimEnd:15},'end',20),{trimStart:5,trimEnd:20})
  assert.deepEqual(Timeline.applyTrim({duration:30,trimStart:5,trimEnd:20},'end',30),{trimStart:15,trimEnd:30})
  assert.deepEqual(Timeline.applyTrim({duration:30,trimStart:15,trimEnd:30},'start',0),{trimStart:0,trimEnd:15})
  assert.deepEqual(Timeline.applyTrim({duration:8,trimStart:0,trimEnd:8},'end',8),{trimStart:0,trimEnd:8})
})

test('dual videos follow the same phase in preview and export',()=>{
  const state={pair:true,photos:{
    main:vid(10,{trimStart:0,trimEnd:10}),
    lcd:vid(4,{trimStart:0,trimEnd:4})
  }}
  assert.equal(Timeline.clipSeconds(state,'video'),10)
  const mid=Timeline.framePlan(state,{seconds:10,index:150,total:300})
  close(mid.mainSec,5);close(mid.lcdSec,2)
  const late=Timeline.framePlan(state,{seconds:10,index:225,total:300})
  close(late.mainSec,7.5);close(late.lcdSec,3)
  const paused=Timeline.mapElapsed(state,5)
  close(paused.mainSec,5);close(paused.lcdSec,2)
  // Delayed LCD for a single source follows the chosen offset and stays in range.
  const single={pair:false,lcdDelay:1.5,photos:{main:vid(10,{trimStart:0,trimEnd:10})}}
  const d=Timeline.mapElapsed(single,7)
  close(d.mainSec,7);close(d.delaySec,8.5)
  const capped=Timeline.framePlan(single,{seconds:10,index:299,total:300})
  assert.ok(capped.delaySec<=10-1/30+1e-9)
  // When the LCD is the only video, it drives the clip itself.
  const lcdOnly={pair:true,photos:{main:{kind:'image'},lcd:vid(6,{trimStart:1,trimEnd:5})}}
  assert.equal(Timeline.clipSeconds(lcdOnly,'video'),4)
  const lo=Timeline.framePlan(lcdOnly,{seconds:4,index:120,total:120})
  close(lo.lcdSec,1+119/30)
})

test('motion duration 5/10/15 is respected for live sources and short sources loop at original speed',()=>{
  const state={pair:false,motion:{duration:5,shot:'reveal'},photos:{main:vid(30,{trimStart:0,trimEnd:30})}}
  assert.equal(Timeline.clipSeconds(state,'motion',5),5)
  assert.equal(Timeline.frameCount(Timeline.clipSeconds(state,'motion',5)),150)
  const last=Timeline.framePlan(state,{seconds:5,index:149,total:150})
  close(last.mainSec,149/30)
  assert.ok(last.elapsed<=5-1/30+1e-9)
  // A 4 s source during a 10 s motion clip wraps modulo its span instead of freezing at the end.
  const short={pair:false,motion:{duration:10,shot:'loop'},photos:{main:vid(4,{trimStart:0,trimEnd:4})}}
  assert.equal(Timeline.clipSeconds(short,'motion',10),10)
  const wrapped=Timeline.framePlan(short,{seconds:10,index:150,total:300})
  close(wrapped.mainSec,1)
  const nearlyEnd=Timeline.framePlan(short,{seconds:10,index:299,total:300})
  close(nearlyEnd.mainSec,(299/30)%4)
})

test('paused scrubbing lands on the last frame instead of wrapping to the start',()=>{
  const item={duration:10,trimStart:0,trimEnd:10}
  close(Timeline.scrubTime(item,0),0)
  close(Timeline.scrubTime(item,0.5),5-1/60)
  close(Timeline.scrubTime(item,1),10-1/30)
  const moved={duration:30,trimStart:12,trimEnd:27}
  close(Timeline.scrubTime(moved,1),27-1/30)
  const state={pair:false,photos:{main:vid(10,{trimStart:0,trimEnd:10})}}
  const paused={...state,photos:{main:vid(10,{trimStart:0,trimEnd:10,currentTime:Timeline.scrubTime(item,1)})}}
  const pos=Timeline.mapElapsed(paused,paused.photos.main.currentTime-paused.photos.main.trimStart)
  close(pos.mainSec,10-1/30)
})

test('shutter freezes one side from the marked frame and stays single-video only',()=>{
  const base=()=>({pair:false,photos:{main:vid(5,{trimStart:0,trimEnd:5})},shutter:{enabled:true,mode:'lcd',markSec:2.1}})
  const s=base()
  const cfg=Timeline.shutterConfig(s)
  assert.equal(cfg.valid,true)
  assert.equal(cfg.markIndex,63)
  assert.equal(cfg.markSec,2.1)
  assert.equal(cfg.total,150)
  assert.equal(cfg.active,true)
  const before=Timeline.framePlan(s,{seconds:5,index:62,total:150,shutter:cfg})
  const at=Timeline.framePlan(s,{seconds:5,index:63,total:150,shutter:cfg})
  const after=Timeline.framePlan(s,{seconds:5,index:149,total:150,shutter:cfg})
  assert.deepEqual(before.frozen,{lcd:false,main:false})
  assert.deepEqual(at.frozen,{lcd:true,main:false})
  assert.deepEqual(after.frozen,{lcd:true,main:false})
  // The moving side still samples the current output frame; the frozen side holds the mark.
  close(before.mainSec,62/30)
  close(at.mainSec,63/30)
  close(after.mainSec,149/30)

  const sm={...base(),shutter:{...base().shutter,mode:'main'}}
  const cm=Timeline.shutterConfig(sm)
  assert.deepEqual(Timeline.framePlan(sm,{seconds:5,index:62,total:150,shutter:cm}).frozen,{lcd:false,main:false})
  assert.deepEqual(Timeline.framePlan(sm,{seconds:5,index:63,total:150,shutter:cm}).frozen,{lcd:false,main:true})

  const ss={...base(),shutter:{...base().shutter,mode:'sync'}}
  const cs=Timeline.shutterConfig(ss)
  assert.equal(cs.mode,'sync')
  assert.equal(cs.valid,true)
  assert.equal(cs.active,false)
  assert.deepEqual(Timeline.framePlan(ss,{seconds:5,index:149,total:150,shutter:cs}).frozen,{lcd:false,main:false})

  // Preview freeze switches when the playhead crosses the marked frame.
  assert.deepEqual(Timeline.shutterStateAt(cfg,2.0),{lcd:false,main:false})
  assert.deepEqual(Timeline.shutterStateAt(cfg,2.1),{lcd:true,main:false})

  // Marks snap to the 30 fps grid; unaligned input still lands on frame 63.
  const unaligned={...base(),shutter:{...base().shutter,markSec:2.11}}
  assert.equal(Timeline.shutterConfig(unaligned).markIndex,63)
  close(Timeline.shutterConfig(unaligned).markSec,2.1)

  // A mark on the final frame is rejected with guidance instead of freezing nothing.
  const last={...base(),shutter:{...base().shutter,markSec:5-1/30}}
  assert.equal(Timeline.shutterConfig(last).valid,false)
  // Rolling the trim window past the mark invalidates it until reselected.
  const rolled={...base(),photos:{main:vid(20,{trimStart:10,trimEnd:25})}}
  assert.equal(Timeline.shutterConfig(rolled).valid,false)
  const moved={pair:false,photos:{main:vid(20,{trimStart:10,trimEnd:25})},shutter:{enabled:true,mode:'lcd',markSec:12.1}}
  const mv=Timeline.shutterConfig(moved)
  assert.equal(mv.valid,true)
  assert.equal(mv.markIndex,63)
  // Only a single live video gets the shutter entry.
  assert.equal(Timeline.shutterConfig({...base(),pair:true}),null)
  assert.equal(Timeline.shutterConfig({pair:false,photos:{main:{kind:'image'}},shutter:{enabled:true,mode:'lcd',markSec:1}}),null)
  assert.equal(Timeline.shutterConfig({pair:false,photos:{main:vid(5)}}),null)
})

function recipeContext(){
  const ctx=vm.createContext({URLSearchParams,URL})
  for(const file of ['app/geometry.js','app/session.js','app/motion.js','app/recipe.js']){
    vm.runInContext(readFileSync(resolve(__dirname,'..',file),'utf8'),ctx)
  }
  return ctx
}
function roundTrip(ctx,setup){
  const raw=vm.runInContext(`JSON.stringify((()=>{
    const s=Session.newState({main:{},lcd:{}},{id:'q3'})
    ${setup}
    const url=new URL('https://example.test/')
    Recipe.write(s,url)
    const back=Session.newState({main:{},lcd:{}},{id:'q3'})
    Recipe.apply(back,url.searchParams)
    return {query:url.searchParams.toString(),s,back}
  })())`,ctx)
  return JSON.parse(raw)
}

test('recipe v2 keeps composition blur/seam independent from motion blur/edge soft in both directions',()=>{
  const ctx=recipeContext()
  const a=roundTrip(ctx,`
    s.layout='stack';s.ratio=.75;s.backdrop='lcd';s.blur=.86;s.soft=false
    s.motion={...Motion.setup('dream'),shot:'reveal',blur:22,soft:68}
  `)
  assert.match(a.query,/(^|&)v=2(&|$)/)
  assert.match(a.query,/(^|&)bgBlur=86(&|$)/)
  assert.match(a.query,/(^|&)seam=0(&|$)/)
  assert.match(a.query,/(^|&)motionBlur=22(&|$)/)
  assert.match(a.query,/(^|&)edgeSoft=68(&|$)/)
  assert.equal(a.back.blur,0.86)
  assert.equal(a.back.soft,false)
  assert.equal(a.back.motion.blur,22)
  assert.equal(a.back.motion.soft,68)

  // Motion left at dream defaults must not overwrite the composition values.
  const b=roundTrip(ctx,`
    s.layout='stack';s.ratio=.75;s.backdrop='lcd';s.blur=.86;s.soft=false
    s.motion={...Motion.setup('dream'),shot:'reveal'}
  `)
  assert.equal(b.back.blur,0.86)
  assert.equal(b.back.soft,false)
  assert.equal(b.back.motion.blur,75)
  assert.equal(b.back.motion.soft,54)

  // Reverse direction: default composition with non-default motion must not leak into composition.
  const c=roundTrip(ctx,`
    s.layout='stack';s.ratio=.75;s.backdrop='lcd';s.blur=.79;s.soft=true
    s.motion={...Motion.setup('dream'),shot:'reveal',blur:22,soft:68}
  `)
  assert.equal(c.back.blur,0.79)
  assert.equal(c.back.soft,true)
  assert.equal(c.back.motion.blur,22)
  assert.equal(c.back.motion.soft,68)

  // Zero is a real value and must survive the round trip.
  const d=roundTrip(ctx,`
    s.layout='stack';s.ratio=.75;s.backdrop='lcd';s.blur=0;s.soft=false
    s.motion={...Motion.setup('dream'),shot:'reveal',blur:0,soft:0}
  `)
  assert.match(d.query,/(^|&)bgBlur=0(&|$)/)
  assert.match(d.query,/(^|&)motionBlur=0(&|$)/)
  assert.match(d.query,/(^|&)edgeSoft=0(&|$)/)
  assert.equal(d.back.blur,0)
  assert.equal(d.back.soft,false)
  assert.equal(d.back.motion.blur,0)
  assert.equal(d.back.motion.soft,0)

  // No motion: composition still round-trips both directions and zeros.
  const e=roundTrip(ctx,`s.blur=.32;s.soft=false;s.motion=null`)
  assert.equal(e.back.blur,0.32)
  assert.equal(e.back.soft,false)
  assert.equal(e.back.motion,null)
})

test('recipe keeps body view, crops, focus, fit and toggles, and reads legacy links sensibly',()=>{
  const ctx=recipeContext()
  const r=roundTrip(ctx,`
    s.layout='float';s.ratio=.8;s.blur=.5;s.soft=false
    s.main={x:.2,y:-.3,z:1.4};s.lcd={x:-.1,y:.15,z:1.2}
    s.inset={x:.6,y:-.4,z:.7};s.focus={x:.3,y:.7}
    s.fit='contain';s.shadow=false;s.gloss=false;s.grid=true;s.exif=false;s.hud=true
    s.motion=null
  `)
  assert.deepEqual(r.back.main,{x:.2,y:-.3,z:1.4})
  assert.deepEqual(r.back.lcd,{x:-.1,y:.15,z:1.2})
  assert.deepEqual(r.back.inset,{x:.6,y:-.4,z:.7})
  assert.deepEqual(r.back.focus,{x:.3,y:.7})
  assert.equal(r.back.fit,'contain')
  assert.equal(r.back.shadow,false)
  assert.equal(r.back.gloss,false)
  assert.equal(r.back.grid,true)
  assert.equal(r.back.exif,false)
  assert.equal(r.back.blur,0.5)
  assert.equal(r.back.soft,false)
  // Photos, titles and layers never enter the link.
  assert.ok(!r.query.includes('sunset')&&!r.query.includes('caption'))

  const legacy=(query)=>JSON.parse(vm.runInContext(`JSON.stringify((()=>{
    const s=Session.newState({main:{},lcd:{}},{id:'xe1'})
    Recipe.apply(s,new URLSearchParams(${JSON.stringify(query)}))
    return s
  })())`,ctx))
  // Legacy composition-only link.
  const comp=legacy('cam=xe1&layout=stack&wm=classic&blur=86&soft=0')
  assert.equal(comp.blur,0.86)
  assert.equal(comp.soft,false)
  assert.equal(comp.motion,null)
  // Legacy motion link: blur/soft belong to motion, composition keeps its defaults.
  const mot=legacy('cam=xe1&shot=reveal&fx=dream&seconds=5&blur=22&soft=68')
  assert.equal(mot.blur,0.79)
  assert.equal(mot.soft,true)
  assert.equal(mot.motion.blur,22)
  assert.equal(mot.motion.soft,68)
  // Malformed values are ignored instead of corrupting state.
  const bad=legacy('v=2&bgBlur=oops&seam=&fit=zoom&focus=1&main=1,2&lcd=NaN,0,1&shot=none')
  assert.equal(bad.blur,0.79)
  assert.equal(bad.soft,true)
  assert.equal(bad.fit,'auto')
  assert.equal(bad.motion,null)
})
