const test=require('node:test')
const assert=require('node:assert/strict')
const Motion=require('../app/motion.js')
const Framing=require('../app/geometry.js')
const {collection}=require('../app/models.js')
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b)

test('loop joins at the same pose, lighting and shutter velocity for all styles and durations',()=>{
  for(const preset of Object.keys(Motion.presets))for(const duration of Motion.durations){
    const m={...Motion.setup(preset),duration,shot:'loop'}
    const first=Motion.frame(m,0),last=Motion.frame(m,1)
    for(const key of Object.keys(first))close(first[key],last[key])
    const step=.000001
    const a=Motion.frame(m,step),b=Motion.frame(m,1-step)
    for(const key of ['x','y','handX','handY','angle','roll','zoom']){
      close(first[key]-b[key],a[key]-last[key])
    }
  }
})

test('rear screen covers even the rotated corners during maximum blur, entry and exit',()=>{
  for(const shot of Object.keys(Motion.shots)){
    const m={...Motion.setup('hand'),shot,sway:100,blur:100,speed:100,duration:5}
    for(const r of [{w:240,h:640},{w:720,h:320},{w:100,h:100}]){
      for(let n=0;n<=300;n++){
        const f=Motion.frame(m,n/300)
        const c=Math.cos(f.angle),s=Math.sin(f.angle),z=Motion.cover(r,f)
        for(const i of [-.5,.5])for(const j of [-.5,.5])for(const shutter of [-.5,.5]){
          const x=(i-f.x)*r.w,y=(j-f.y)*r.h
          assert.ok(Math.abs(c*x+s*y-r.w*f.trailX*shutter)<=r.w*z/2+1e-7)
          assert.ok(Math.abs(c*y-s*x-r.h*f.trailY*shutter)<=r.h*z/2+1e-7)
        }
      }
    }
  }
})

test('all bodies stay within their panel and reveal opens inside the LCD',()=>{
  const m={...Motion.setup('hand'),sway:100,shot:'loop'}
  for(const model of collection)for(const layout of ['side','stack','float'])
  for(const rotate of ['flat','vertical'])for(const ratio of [.5625,16/9])for(const x of [-1,1]){
    const s={layout,model,rotate,ratio,split:.45,border:true,body:{x,y:-x,z:1}}
    const [w,h]=Framing.size(s,1080,true)
    const p=Framing.place(s,w,h),r=p.screen
    const start=Motion.cameraView(r,w,h,0)
    assert.ok(r.x*start.z+start.x<=0&&r.y*start.z+start.y<=0)
    assert.ok((r.x+r.w)*start.z+start.x>=w&&(r.y+r.h)*start.z+start.y>=h)
    const end=Motion.cameraView(r,w,h,1)
    close(end.x,0);close(end.y,0);close(end.z,1)
    for(const t of [0,.15,.32,.53,.71,.99]){
      const pose=Motion.bodyPose(p,Motion.frame(m,t))
      const c=Math.cos(pose.angle),sin=Math.sin(pose.angle)
      for(const i of [-.5,.5])for(const j of [-.5,.5]){
        const x=pose.x+pose.k*(i*p.body.w*c-j*p.body.h*sin)
        const y=pose.y+pose.k*(i*p.body.w*sin+j*p.body.h*c)
        assert.ok(x>=p.back.x-1e-6&&x<=p.back.x+p.back.w+1e-6)
        assert.ok(y>=p.back.y-1e-6&&y<=p.back.y+p.back.h+1e-6)
      }
    }
  }
})

test('motion scopes, disabled shutter and settled reveal are independent',()=>{
  const m=Motion.setup()
  const body=Motion.frame({...m,scope:'body'},.56)
  for(const key of ['x','y','angle','zoom','trailX','trailY','parallaxX','parallaxY'])close(body[key],0)
  assert.notEqual(body.roll,0)
  const screen=Motion.frame({...m,scope:'screen',blur:0},.02)
  for(const key of ['handX','handY','roll','trailX','trailY','defocus'])close(screen[key],0)
  assert.notEqual(screen.y,0)
  const end=Motion.frame(m,1)
  for(const key of ['x','y','angle','zoom','handX','handY','roll','defocus','guard'])close(end[key],0)
  close(Motion.cover({w:360,h:480},end),1)
})

test('recipe round trip includes tuning but excludes all image data and unknown parameters',()=>{
  const m={...Motion.setup('hand'),shot:'finder',duration:15,blur:0,scope:'screen',birds:true,af:false,frost:false,aperture:1.4,optics:false}
  const params=new URLSearchParams()
  Motion.writeRecipe(params,{...m,base:{src:'private'},layer:{src:'private'}})
  assert.deepEqual(Motion.readRecipe(params),m)
  assert.equal(params.get('f'),'1.4')
  assert.equal(params.get('optics'),'0')
  assert.equal(params.get('frost'),'0')
  assert.ok(!params.toString().includes('private'))
  assert.equal(Motion.readRecipe(new URLSearchParams('shot=constructor')),null)
  const input='shot=loop&fx=__proto__&sway=999&soft=NaN&seconds=0&shake=bad&f=999&optics=bad&layer=private'
  assert.deepEqual(Motion.readRecipe(new URLSearchParams(input)),{...Motion.setup(),shot:'loop',sway:100})
  assert.equal(Motion.readRecipe(new URLSearchParams('shot=finder&f=0.2')).aperture,null)
  assert.equal(Motion.readRecipe(new URLSearchParams('shot=finder&f=0.95')).aperture,0.95)
})

test('apertureProfile transitions smoothly from wide-open glow to stopped-down diffraction',()=>{
  const wide=Motion.apertureProfile(1.2)
  const mid=Motion.apertureProfile(4)
  const narrow=Motion.apertureProfile(16)
  assert.ok(wide.openness>0.9&&wide.diffraction===0)
  assert.ok(mid.openness>0.2&&mid.openness<0.5&&mid.diffraction===0)
  assert.ok(narrow.openness===0&&narrow.diffraction>0.6)
})

test('transparent sequences can be scrubbed in either direction and end at frame zero',()=>{
  const m={...Motion.setup(),shot:'loop',layer:Array(24),cycles:3}
  for(const [t,index] of [[0,0],[1/6,12],[1/3,0],[.75,6],[.5,12],[1,0]]){
    assert.equal(Motion.frame(m,t).index,index)
  }
})

test('opening vertical streak peaks at frame zero and settles within half a second',()=>{
  for(const shot of ['reveal','finder']){
    const m={...Motion.setup('dream'),shot,duration:10}
    const start=Motion.frame(m,0),settled=Motion.frame(m,.06),end=Motion.frame(m,1)
    assert.ok(start.streak>.5 && start.trailY>0)
    assert.equal(settled.streak,0)
    assert.equal(end.streak,0)
  }
  assert.equal(Motion.frame({...Motion.setup('dream'),shot:'loop'},0).streak,0)
})

test('frosted glass opening clears smoothly during reveal pullback and disables cleanly',()=>{
  const rev={...Motion.setup('glass'),shot:'reveal',duration:10}
  const open=Motion.frame(rev,0),peek=Motion.frame(rev,.2),clear=Motion.frame(rev,.6),end=Motion.frame(rev,1)
  assert.ok(open.frostVeil>.4&&open.frostPortal>.4&&open.frostRadius<.15)
  assert.equal(peek.frostVeil,0)
  assert.ok(peek.frostPortal>.5&&peek.frostRadius>.18&&peek.frostSheen>.05)
  assert.equal(clear.frostVeil,0);assert.equal(clear.frostPortal,0);assert.equal(clear.frostRadius,1)
  assert.equal(end.frostVeil,0);assert.equal(end.frostPortal,0);assert.equal(end.frostSheen,0)

  const fin={...Motion.setup('glass'),shot:'finder',duration:10}
  assert.equal(Motion.frame(fin,.25).frostPortal,0)
  assert.ok(Motion.frame(fin,.98).frostPortal>.1)

  const off=Motion.frame({...rev,frost:false},.2)
  assert.equal(off.frostVeil,0);assert.equal(off.frostPortal,0);assert.equal(off.frostSheen,0)
})
