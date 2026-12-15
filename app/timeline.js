/* One shared clock for editor preview, motion director and frame export.
   Output frames are numbered from 0; a 5 s clip has 150 frames (0..149) at 30 fps. */
const Timeline=(()=>{
  const FPS=30
  const MAX_LIVE=15
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
  const isVideo=item=>item?.kind==='video'
  function spanOf(item){
    if(!item)return 0
    const t0=item.trimStart??0
    const t1=item.trimEnd??item.duration??0
    return Math.max(0,t1-t0)
  }
  function primaryVideo(state){
    if(!state)return null
    if(isVideo(state.photos?.main))return state.photos.main
    if(state.pair&&isVideo(state.photos?.lcd))return state.photos.lcd
    return null
  }
  function hasVideo(state){
    return !!(isVideo(state?.photos?.main)||(state?.pair&&isVideo(state?.photos?.lcd)))
  }
  function frameCount(seconds,fps=FPS){
    return Math.max(1,Math.round(Math.max(.1,Number(seconds)||0)*fps))
  }
  function liveSeconds(state){
    const p=primaryVideo(state)
    if(!p)return 3
    return Math.max(.5,Math.min(MAX_LIVE,spanOf(p)||5))
  }
  /* Format 'video' with a live source takes its effective trim (max 15 s).
     Motion clips always respect the chosen 5/10/15 s duration. */
  function clipSeconds(state,format,motionDuration){
    if(format==='motion')return Math.max(.5,Number(motionDuration)||5)
    if(hasVideo(state))return +liveSeconds(state).toFixed(2)
    return 3
  }
  /* Map elapsed seconds of the primary video to absolute media times.
     A second video follows the primary's phase; a delayed LCD follows by lcdDelay. */
  function mapElapsed(state,elapsed){
    const main=state?.photos?.main,lcd=state?.photos?.lcd
    const mainV=isVideo(main)?main:null
    const lcdV=state?.pair&&isVideo(lcd)?lcd:null
    const primary=mainV||lcdV
    if(!primary)return null
    const pSpan=Math.max(1/FPS,spanOf(primary))
    const p0=primary.trimStart??0
    const raw=Math.max(0,Number(elapsed)||0)
    const pRel=((raw%pSpan)+pSpan)%pSpan
    const pTime=p0+pRel
    let mainSec=null,lcdSec=null,delaySec=null,phase=0
    if(mainV){
      const m0=mainV.trimStart??0
      mainSec=mainV===primary?pTime:m0+pRel
      phase=clamp(((mainSec-m0)/Math.max(1/FPS,spanOf(mainV))),0,1)
    }
    if(lcdV){
      if(mainV){
        const l0=lcdV.trimStart??0
        lcdSec=l0+clamp(phase,0,1)*spanOf(lcdV)
      }else lcdSec=pTime
    }
    if(!state.pair&&mainV&&Math.abs(state.lcdDelay||0)>.01){
      const t0=mainV.trimStart??0,t1=mainV.trimEnd??mainV.duration??5
      delaySec=clamp((mainSec??t0)+(state.lcdDelay||0),t0,Math.max(t0,t1-1/FPS))
    }
    return {elapsed:raw,mainSec,lcdSec,delaySec,phase}
  }
  function shutterEligible(state){
    return !!(state&&!state.pair&&state.photos?.main?.kind==='video'&&state.shutter&&state.shutter.enabled!==false)
  }
  /* Single-video only: the shutter freezes one side from this frame onward. */
  function shutterConfig(state){
    if(!shutterEligible(state))return null
    const sh=state.shutter,p=state.photos.main
    const seconds=clipSeconds(state,'video')
    const total=frameCount(seconds)
    const t0=p.trimStart??0
    const mode=['lcd','main','sync'].includes(sh.mode)?sh.mode:'lcd'
    const raw=sh.markSec!=null&&Number.isFinite(sh.markSec)?sh.markSec:null
    let markIndex=null,markSec=null,valid=false
    if(raw!=null){
      markIndex=Math.round((raw-t0)*FPS)
      if(markIndex>=0&&markIndex<=total-2){
        markSec=+(t0+markIndex/FPS).toFixed(4)
        valid=true
      }else{
        markSec=raw
        markIndex=clamp(markIndex,0,total-1)
      }
    }
    return {mode,markSec,rawMarkSec:raw,markIndex,t0,seconds,total,valid,active:valid&&mode!=='sync'}
  }
  /* Whether each side is frozen at an absolute source time (preview) or frame time (export). */
  function shutterStateAt(cfg,nowSec){
    if(!cfg||!cfg.valid||cfg.mode==='sync')return {lcd:false,main:false}
    const on=Number.isFinite(nowSec)&&nowSec>=cfg.markSec-1e-3
    return {lcd:on&&cfg.mode==='lcd',main:on&&cfg.mode==='main'}
  }
  function frameProgress(index,total,loop=false){
    if(total<=1)return 0
    return loop?index/total:index/(total-1)
  }
  /* plan for output frame `index` of `total` frames over `seconds`. */
  function framePlan(state,{seconds,index,total,loop=false,shutter=null}={}){
    const frames=Math.max(1,Math.round(total||frameCount(seconds)))
    const idx=clamp(Math.round(index||0),0,frames-1)
    const t=frameProgress(idx,frames,loop)
    if(!hasVideo(state))return {index:idx,total:frames,t,elapsed:t*seconds,mainSec:null,lcdSec:null,delaySec:null,phase:0,frozen:{lcd:false,main:false}}
    const elapsed=Math.max(0,Math.min(idx/FPS,Math.max(0,seconds-1/FPS)))
    const pos=mapElapsed(state,elapsed)
    const now=shutter?shutter.t0+idx/FPS:null
    const frozen=shutter&&shutter.valid?shutterStateAt(shutter,now):{lcd:false,main:false}
    return {index:idx,total:frames,t,elapsed,...pos,frozen}
  }
  /* Paused scrubbing lands on the last frame instead of wrapping to the start. */
  function scrubTime(item,frac){
    const t0=item?.trimStart??0
    const span=Math.max(0,spanOf(item))
    return t0+clamp(Number(frac)||0,0,1)*Math.max(0,span-1/FPS)
  }
  /* Rolling trim window: never longer than maxLive seconds, at least 0.5 s. */
  function applyTrim(item,which,value,maxLive=MAX_LIVE){
    const dur=Number.isFinite(item?.duration)&&item.duration>0?item.duration:0
    if(!dur)return null
    const minSpan=Math.min(.5,dur)
    let start=clamp(item.trimStart??0,0,Math.max(0,dur-minSpan))
    let end=clamp(item.trimEnd??dur,start+minSpan,dur)
    const v=Number(value)
    if(!Number.isFinite(v))return {trimStart:+start.toFixed(2),trimEnd:+end.toFixed(2)}
    if(which==='start'){
      start=clamp(v,0,dur-minSpan)
      if(end-start>maxLive)end=Math.min(dur,start+maxLive)
      if(end-start<minSpan)end=Math.min(dur,start+minSpan)
      if(end-start<minSpan)start=Math.max(0,end-minSpan)
    }else{
      end=clamp(v,start+minSpan,dur)
      if(end-start>maxLive)start=Math.max(0,end-maxLive)
      if(end-start<minSpan)start=Math.max(0,end-minSpan)
    }
    return {trimStart:+start.toFixed(2),trimEnd:+end.toFixed(2)}
  }
  return {FPS,MAX_LIVE,spanOf,primaryVideo,hasVideo,liveSeconds,clipSeconds,frameCount,frameProgress,framePlan,mapElapsed,scrubTime,applyTrim,shutterEligible,shutterConfig,shutterStateAt}
})()
if(typeof module!=='undefined')module.exports=Timeline
