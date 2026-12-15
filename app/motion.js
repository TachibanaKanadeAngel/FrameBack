/* Pure, resolution-independent camera tracks. t is a fraction of the clip. */
const Motion=(()=>{
  const presets={
    dream:  {label:'梦境',sway:48,speed:42,breath:38,blur:75,soft:54,light:68},
    still:  {label:'呼吸',sway:20,speed:21,breath:64,blur:28,soft:18,light:16},
    hand:   {label:'手持',sway:77,speed:70,breath:20,blur:63,soft:12,light:10},
    cinema: {label:'电影',sway:30,speed:16,breath:90,blur:55,soft:24,light:36},
    ccd:    {label:'CCD',sway:62,speed:80,breath:18,blur:40,soft:38,light:39},
    glass:  {label:'破雾',sway:36,speed:28,breath:52,blur:84,soft:64,light:74}
  }
  const shots={reveal:'双景拉远',loop:'机背循环',finder:'取景窗'}
  const durations=[5,10,15]
  const controls=['sway','speed','breath','blur','soft','light']
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
  const mix=(a,b,t)=>a+(b-a)*t
  function smooth(a,b,t){
    const x=clamp((t-a)/(b-a))
    return x*x*(3-2*x)
  }
  function setup(preset='dream'){
    const {label,...values}=presets[preset]
    return {preset,...values,shot:'reveal',duration:10,scope:'both',af:true,birds:false,frost:true,aperture:null,optics:true,layer:null,cycles:1}
  }
  function apertureProfile(fStop=2.8){
    const f=Number(fStop)
    const valid=Number.isFinite(f)&&f>0?clamp(f,0.7,64):2.8
    const stop=2*Math.log2(valid)
    const openness=clamp((6.5-stop)/6.5,0,1)
    const diffraction=clamp((stop-5.5)/3.5,0,1)
    return {f:valid,stop,openness,diffraction}
  }
  // v2 splits motion's blur/soft from the composition's bgBlur/seam keys.
  function recipeKeys(params){
    const v2=params.get('v')==='2'||params.has('motionBlur')||params.has('edgeSoft')
    return {v2,blur:v2?'motionBlur':'blur',soft:v2?'edgeSoft':'soft'}
  }
  // Share only explicit motion controls. The layer and photo never enter the URL.
  function writeRecipe(params,m){
    params.set('v','2')
    params.set('shot',m.shot)
    params.set('fx',m.preset)
    params.set('seconds',m.duration)
    if(m.scope!=='both')params.set('shake',m.scope)
    if(!m.af)params.set('af','0')
    if(m.birds)params.set('birds','1')
    if(m.frost===false)params.set('frost','0')
    if(m.aperture!=null&&Number.isFinite(m.aperture))params.set('f',String(Number(m.aperture.toFixed(2))))
    if(m.optics===false)params.set('optics','0')
    for(const key of controls){
      if(m[key]===presets[m.preset][key])continue
      params.set(key==='blur'?'motionBlur':key==='soft'?'edgeSoft':key,m[key])
    }
  }
  function readRecipe(params){
    const shot=params.get('shot'),preset=params.get('fx')
    if(!Object.hasOwn(shots,shot))return null
    const m=setup(Object.hasOwn(presets,preset)?preset:'dream')
    m.shot=shot
    const seconds=Number(params.get('seconds')),scope=params.get('shake')
    if(durations.includes(seconds))m.duration=seconds
    if(['screen','body'].includes(scope))m.scope=scope
    m.af=params.get('af')!=='0'
    m.birds=params.get('birds')==='1'
    m.frost=params.get('frost')!=='0'
    const fRaw=params.get('f')
    if(fRaw!==null&&/^\d+(?:\.\d{1,2})?$/.test(fRaw)){
      const fv=Number(fRaw)
      if(Number.isFinite(fv)&&fv>=0.7&&fv<=64)m.aperture=Number(fv.toFixed(2))
    }
    m.optics=params.get('optics')!=='0'
    const keys=recipeKeys(params)
    for(const key of controls){
      const raw=params.get(key==='blur'?keys.blur:key==='soft'?keys.soft:key)
      if(/^\d{1,3}$/.test(raw))m[key]=clamp(+raw,0,100)
    }
    return m
  }

  // Integer harmonics meet at both ends of a loop, including their velocity.
  function position(m,t){
    const repeat=m.shot==='loop'
    const phase=2*Math.PI*(repeat?t-Math.floor(t):clamp(t))
    const frequency=1+m.speed*m.duration/260
    const wave=(n,offset=0)=>{
      if(!repeat)return Math.sin(phase*n+offset)
      const k=Math.floor(n)
      return mix(Math.sin(phase*k+offset),Math.sin(phase*(k+1)+offset),n-k)
    }
    const fast=m.preset==='hand'||m.preset==='ccd'
    const x=.72*wave(frequency)+.24*wave(frequency+2,1.1)+.12*wave(1,2.5)
    const y=.65*wave(frequency+1,.6)+.32*wave(1,2.8)
    const twitch=fast?.13*wave(frequency*5,1.7)+.06*wave(frequency*9):0
    const sway=m.sway/100
    const settle=m.shot==='reveal'?1-smooth(.68,.86,t):1
    const body=m.scope==='screen'||m.shot==='finder'?0:
      sway*settle*(m.shot==='reveal'?smooth(.24,.65,t):1)
    const lcd=m.scope==='body'&&m.shot!=='finder'?0:settle
    const enter=repeat?0:clamp(1-t*m.duration/.48)
    const exit=m.shot==='finder'?clamp(1-(1-t)*m.duration/.62):0
    const slide=(-(enter**2.6)-(exit**3))*.26
    const pulse=(1-wave((frequency+1)/2,Math.PI/2))/2
    const frostOn=!repeat&&m.frost!==false&&m.blur>0?Math.max(.55,m.blur/100):0
    const frostVeil=frostOn*(m.shot==='reveal'?smooth(0,1,clamp(1-t*m.duration/.72)):
      Math.max(smooth(0,1,clamp(1-t*m.duration/.58)),smooth(0,1,exit)))
    const frostPortal=frostOn*(m.shot==='reveal'?1-smooth(.20,.50,t):
      Math.max(1-smooth(.03,.15,t),smooth(0,1,exit)*.78))
    const frostSheen=frostOn*(m.shot==='reveal'?
      (smooth(0,1,clamp(1-t*m.duration/.9))*.45+smooth(.15,.32,t)*(1-smooth(.32,.52,t))):
      Math.max(clamp(1-Math.abs(t-.06)*15)*.5,smooth(0,1,exit)*.45))
    const frostRadius=repeat?1:m.shot==='reveal'?
      clamp(.08+.16*smooth(.05,.24,t)+.76*smooth(.22,.48,t)):
      clamp(.08+.92*smooth(.02,.16,t)-smooth(0,1,exit)*.78)
    return {
      x:(x+twitch)*sway*.058*lcd,
      y:((y-twitch)*sway*.046+slide)*lcd,
      angle:wave(frequency,.4)*sway*.018*lcd,
      zoom:(pulse*m.breath*.00095+enter**2*.085)*lcd,
      guard:sway*lcd*(fast?.16:.13),
      handX:(-x+twitch)*.027*body,handY:(-y+twitch)*.026*body,
      roll:wave(frequency+1,2)*.027*body,
      parallaxX:wave(frequency,-.6)*sway*.026*lcd,
      parallaxY:wave(frequency+1,-.3)*sway*.012*lcd,
      drift:wave(frequency,-.8),pulse,phase,
      focus:smooth(0,1,Math.max(enter,exit))*lcd,
      streak:enter*lcd,
      exit:exit*lcd,
      frostVeil,frostPortal,frostSheen,frostRadius,
      reveal:m.shot==='reveal'?smooth(.18,.68,t):1,
      settle
    }
  }

  function frame(m,t){
    const at=position(m,t)
    if(m.layer){
      const count=m.layer.length
      at.index=Math.floor(clamp(t)*m.cycles*count+1e-8)%count
    }
    const dt=1/(m.duration*60)
    const a=position(m,t-dt),b=position(m,t+dt)
    const smear=at.settle>0?m.blur/100:0
    at.trailX=clamp((b.x-a.x)*smear*2,-.07,.07)
    at.trailY=clamp((b.y-a.y)*smear*2.4,-.24,.24)
    at.streak=at.streak**1.4*smear
    const hasFrost=m.shot!=='loop'&&m.frost!==false
    at.defocus=(at.focus*(hasFrost?.14:.26)+at.exit*(hasFrost?.45:.74))*smear
    return at
  }

  // Bound the inverse-rotated corners, including both ends of the shutter path.
  function cover(r,f){
    const c=Math.abs(Math.cos(f.angle)),s=Math.abs(Math.sin(f.angle))
    const w=r.w*(1+2*Math.abs(f.x)),h=r.h*(1+2*Math.abs(f.y))
    return Math.max(1+f.guard,(w*c+h*s)/r.w+Math.abs(f.trailX),
      (h*c+w*s)/r.h+Math.abs(f.trailY))+f.zoom
  }

  function bodyPose(p,f){
    const b=p.body,back=p.back
    const c=Math.abs(Math.cos(f.roll)),s=Math.abs(Math.sin(f.roll))
    const w=b.w*c+b.h*s,h=b.h*c+b.w*s
    const k=Math.min(1,back.w/w,back.h/h)
    const cx=b.x+b.w/2,cy=b.y+b.h/2
    const x=clamp(cx+f.handX*b.w,back.x+w*k/2,back.x+back.w-w*k/2)
    const y=clamp(cy+f.handY*b.h,back.y+h*k/2,back.y+back.h-h*k/2)
    return {cx,cy,x,y,k,angle:f.roll}
  }

  // The initial crop is wholly inside the LCD. The final crop is the full print.
  function cameraView(screen,width,height,reveal){
    const start=Math.max(width/screen.w,height/screen.h)*1.025
    const z=start**(1-reveal)
    const k=(z-1)/(start-1)
    return {z,x:k*(width/2-start*(screen.x+screen.w/2)),
      y:k*(height/2-start*(screen.y+screen.h/2))}
  }
  return {presets,shots,durations,setup,frame,cover,bodyPose,cameraView,smooth,readRecipe,writeRecipe,apertureProfile}
})()
if(typeof module!=='undefined')module.exports=Motion
