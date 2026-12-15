/* Read and write shareable composition recipes.
   Never includes photos, layers, titles or EXIF. v=2 separates composition and motion keys. */
const Recipe=(()=>{
  const ALLOW={
    layout:['stack','side','float'],rotate:['auto','flat','vertical'],
    watermark:['classic','studio','film','overlay','frost','none'],
    look:['none','warm','cool','mono','airy'],lookScope:['lcd','all'],
    wmSource:['main','lcd','body','pair'],backdrop:['lcd','main','solid']
  }
  const RATIOS=[0,1,0.8,0.75,0.5625,1.5,16/9]
  const PARAMS=['v','layout','wm','ratio','rotate','look','scope','source','hud','palette','exif','date','bg','color','blur','grain','soft','border','split','delay',
    'bgBlur','seam','shadow','gloss','grid','fit','focus','main','lcd','body','inset']
  const hasRecipe=params=>PARAMS.some(p=>params.has(p))
  function apply(state,params){
    const v2=params.get('v')==='2'
    const legacyMotion=!v2&&params.has('shot')
    const map={layout:'layout',rotate:'rotate',wm:'watermark',look:'look',scope:'lookScope',source:'wmSource',bg:'backdrop'}
    for(const [param,key] of Object.entries(map)){
      const value=params.get(param)
      if(value&&ALLOW[key].includes(value))state[key]=value
    }
    const rawRatio=params.get('ratio')
    if(rawRatio!==null&&rawRatio!==''){
      const n=Number(rawRatio)
      if(Number.isFinite(n)){
        const matched=RATIOS.find(x=>Math.abs(x-n)<1e-3)
        if(matched!==undefined)state.ratio=matched
      }
    }
    if(params.has('split')){const n=Number(params.get('split'));if(Number.isFinite(n))state.split=Framing.clamp(n/100,.3,.7)}
    if(v2){
      if(params.has('bgBlur')){const n=Number(params.get('bgBlur'));if(Number.isFinite(n))state.blur=Framing.clamp(n/100,0,1)}
      if(params.has('seam'))state.soft=params.get('seam')!=='0'
    }else if(!legacyMotion){
      // Old links without motion parameters carry composition blur/soft under the legacy names.
      if(params.has('blur')){const n=Number(params.get('blur'));if(Number.isFinite(n))state.blur=Framing.clamp(n/100,0,1)}
      if(params.has('soft'))state.soft=params.get('soft')!=='0'
    }
    if(params.has('delay')){const n=Number(params.get('delay'));if(Number.isFinite(n))state.lcdDelay=Framing.clamp(n,-2,2)}
    const color=params.get('color')
    if(color&&/^#[0-9a-f]{6}$/i.test(color))state.color=color.toLowerCase()
    for(const [param,key] of [['hud','hud'],['palette','paletteStrip'],['exif','exif'],['date','wmDate'],['grain','grain'],['shadow','shadow'],['gloss','gloss']]){
      if(params.has(param))state[key]=params.get(param)!=='0'
    }
    if(params.has('grid'))state.grid=params.get('grid')==='1'
    const fit=params.get('fit')
    if(['auto','cover','contain'].includes(fit))state.fit=fit
    const parseView=(raw,zoomKey)=>{
      if(!raw)return null
      const p=raw.split(',').map(Number)
      if(p.length!==3||p.some(n=>!Number.isFinite(n)))return null
      return {x:Framing.clamp(p[0],-1,1),y:Framing.clamp(p[1],-1,1),z:zoomKey==='body'?Session.zoom('body',p[2]):Framing.clamp(p[2],1,4)}
    }
    for(const [key,zoomKey] of [['main','pic'],['lcd','pic'],['body','body'],['inset','body']]){
      const view=parseView(params.get(key),zoomKey)
      if(view)state[key]=view
    }
    const focusRaw=params.get('focus')
    if(focusRaw){
      const p=focusRaw.split(',').map(Number)
      if(p.length===2&&p.every(n=>Number.isFinite(n)))state.focus={x:Framing.clamp(p[0],.13,.87),y:Framing.clamp(p[1],.16,.84)}
    }
    state.motion=Motion.readRecipe(params)
    return {v2,legacyMotion}
  }
  function write(state,url){
    const q=url.searchParams
    q.set('cam',state.model.id)
    q.set('v','2')
    q.set('layout',state.layout)
    if(state.ratio)q.set('ratio',String(+state.ratio.toFixed(4)))
    if(state.rotate!=='auto')q.set('rotate',state.rotate)
    q.set('wm',state.watermark)
    if(state.wmSource!=='main')q.set('source',state.wmSource)
    if(!state.exif)q.set('exif','0')
    if(!state.wmDate)q.set('date','0')
    if(state.look!=='none'){
      q.set('look',state.look)
      if(state.lookScope!=='lcd')q.set('scope',state.lookScope)
    }
    if(!state.hud)q.set('hud','0')
    if(state.paletteStrip)q.set('palette','1')
    if(state.backdrop!=='lcd')q.set('bg',state.backdrop)
    if(state.backdrop==='solid')q.set('color',state.color)
    if(Math.round(state.blur*100)!==79)q.set('bgBlur',String(Math.round(state.blur*100)))
    if(!state.grain)q.set('grain','0')
    if(!state.soft)q.set('seam','0')
    if(!state.shadow)q.set('shadow','0')
    if(!state.gloss)q.set('gloss','0')
    if(state.grid)q.set('grid','1')
    if(state.fit!=='auto')q.set('fit',state.fit)
    if(state.border!==!['none','overlay','frost'].includes(state.watermark))q.set('border',state.border?'1':'0')
    if(Math.round(state.split*100)!==53)q.set('split',String(Math.round(state.split*100)))
    if(Math.abs(state.lcdDelay||0)>.01)q.set('delay',String(+Number(state.lcdDelay).toFixed(2)))
    const viewParam=v=>[+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(3)].join(',')
    if(state.main.x!==0||state.main.y!==0||state.main.z!==1)q.set('main',viewParam(state.main))
    if(state.lcd.x!==0||state.lcd.y!==0||state.lcd.z!==1)q.set('lcd',viewParam(state.lcd))
    const d=Session.bodyView(state.layout),now=state.layout==='float'?state.inset:state.body
    if(now.x!==d.x||now.y!==d.y||now.z!==d.z)q.set(state.layout==='float'?'inset':'body',viewParam(now))
    if(state.focus.x!==.5||state.focus.y!==.5)q.set('focus',[+state.focus.x.toFixed(3),+state.focus.y.toFixed(3)].join(','))
    if(state.motion)Motion.writeRecipe(q,state.motion)
    return url
  }
  return {hasRecipe,apply,write,ALLOW,PARAMS}
})()
if(typeof module!=='undefined')module.exports=Recipe
