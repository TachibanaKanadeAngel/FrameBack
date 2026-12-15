const Output = (() => {
  const hasWebCodecs=()=>typeof VideoEncoder==='function' && typeof VideoFrame==='function'
  function videoType(){
    if(!window.MediaRecorder?.isTypeSupported || !HTMLCanvasElement.prototype.captureStream)return null
    return ['video/mp4;codecs=avc1.42E028','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm']
      .find(type=>MediaRecorder.isTypeSupported(type))
  }
  const sizes=(state,width,video)=>Framing.size(state,video?Math.min(1080,width):width,video)
  const isVideo=format=>format==='video'||format==='motion'
  const h264Codecs=['avc1.64002a','avc1.4d0032','avc1.4d002a','avc1.42E028','avc1.42001f']
  const hasSourceVideo=s=>Timeline.hasVideo(s)
  const primarySourceVideo=s=>s?.photos?.main?.kind==='video'?s.photos.main:(s?.pair&&s.photos?.lcd?.kind==='video'?s.photos.lcd:null)
  /* Timeout retries once; a second failure names the stream instead of drawing a stale frame. */
  async function seekVideoEl(v,timeSec,label){
    if(!v)return
    if(!v.paused)v.pause()
    const dur=Number.isFinite(v.duration)&&v.duration>0?v.duration:Math.max(1,timeSec+.1)
    const target=Math.max(0,Math.min(Math.max(0,dur-1/30),timeSec))
    if(!v.seeking&&Math.abs(v.currentTime-target)<1e-3 && v.readyState>=2)return
    for(let attempt=0;attempt<2;attempt++){
      const ok=await new Promise(resolve=>{
        let done=false
        const finish=result=>{if(done)return;done=true;v.removeEventListener('seeked',onSeek);clearTimeout(guard);resolve(result)}
        const onSeek=()=>finish(true)
        const guard=setTimeout(()=>finish(v.readyState>=2&&Math.abs(v.currentTime-target)<=.02),650)
        v.addEventListener('seeked',onSeek,{once:true})
        try{v.currentTime=target}catch{finish(false)}
      })
      if(ok)return
    }
    throw new Error((label||'视频')+'定位到 '+target.toFixed(2)+' 秒超时，请关闭窗口后改选 720 宽或更短片段再试。')
  }
  async function seekPlan(state,plan){
    if(!plan)return
    const main=state.photos?.main,lcd=state.photos?.lcd
    const seeks=[]
    if(main?.kind==='video'&&plan.mainSec!=null)seeks.push(seekVideoEl(main.video,plan.mainSec,'主视频'))
    if(state.pair&&lcd?.kind==='video'&&plan.lcdSec!=null)seeks.push(seekVideoEl(lcd.video,plan.lcdSec,'屏中视频'))
    if(plan.delaySec!=null&&main?.delayImage)seeks.push(seekVideoEl(main.delayImage,plan.delaySec,'时差视频'))
    await Promise.all(seeks)
  }

  const u16=n=>[(n>>>8)&255,n&255]
  const u32=n=>[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]
  const fourcc=s=>[s.charCodeAt(0),s.charCodeAt(1),s.charCodeAt(2),s.charCodeAt(3)]
  const ascii=s=>Array.from(s,c=>c.charCodeAt(0))
  function join(...parts){
    let total=0
    for(const p of parts)total+=p.length
    const out=new Uint8Array(total)
    let off=0
    for(const p of parts){out.set(p,off);off+=p.length}
    return out
  }
  const box=(type,...parts)=>{
    const body=join(...parts)
    return join(u32(8+body.length),fourcc(type),body)
  }
  const fullBox=(type,ver,flags,...parts)=>box(type,[ver,(flags>>>16)&255,(flags>>>8)&255,flags&255],...parts)

  function muxMp4(chunks,avcC,width,height,fps=30){
    const timescale=30000,step=Math.round(timescale/fps),duration=chunks.length*step
    const matrix=join(u32(0x00010000),u32(0),u32(0),u32(0),u32(0x00010000),u32(0),u32(0),u32(0),u32(0x40000000))
    const ftyp=box('ftyp',fourcc('isom'),u32(512),fourcc('isom'),fourcc('iso2'),fourcc('avc1'),fourcc('mp41'))
    const mvhd=fullBox('mvhd',0,0,u32(0),u32(0),u32(timescale),u32(duration),u32(0x00010000),u16(0x0100),new Uint8Array(10),matrix,new Uint8Array(24),u32(2))
    const tkhd=fullBox('tkhd',0,3,u32(0),u32(0),u32(1),u32(0),u32(duration),new Uint8Array(8),u16(0),u16(0),u16(0),u16(0),matrix,u32(width<<16),u32(height<<16))
    const mdhd=fullBox('mdhd',0,0,u32(0),u32(0),u32(timescale),u32(duration),u16(0x55c4),u16(0))
    const hdlr=fullBox('hdlr',0,0,u32(0),fourcc('vide'),new Uint8Array(12),ascii('VideoHandler\0'))
    const vmhd=fullBox('vmhd',0,1,new Uint8Array(8))
    const dinf=box('dinf',fullBox('dref',0,0,u32(1),fullBox('url ',0,1)))
    const avc1=box('avc1',new Uint8Array(6),u16(1),new Uint8Array(16),u16(width),u16(height),
      u32(0x00480000),u32(0x00480000),u32(0),u16(1),new Uint8Array(32),u16(0x0018),u16(0xffff),box('avcC',avcC))
    const stsd=fullBox('stsd',0,0,u32(1),avc1)
    const stts=fullBox('stts',0,0,u32(1),u32(chunks.length),u32(step))
    const keys=[]
    const stsz=new Uint8Array(8+chunks.length*4)
    const szView=new DataView(stsz.buffer)
    szView.setUint32(4,chunks.length)
    let mdatBytes=0
    for(let i=0;i<chunks.length;i++){
      if(chunks[i].isKey)keys.push(i+1)
      const len=chunks[i].data.length
      szView.setUint32(8+i*4,len)
      mdatBytes+=len
    }
    const stss=new Uint8Array(4+keys.length*4)
    const ssView=new DataView(stss.buffer)
    ssView.setUint32(0,keys.length)
    for(let i=0;i<keys.length;i++)ssView.setUint32(4+i*4,keys[i])
    const stsc=fullBox('stsc',0,0,u32(1),u32(1),u32(1),u32(1))
    const stco=new Uint8Array(4+chunks.length*4)
    const coView=new DataView(stco.buffer)
    coView.setUint32(0,chunks.length)
    const buildMoov=()=>box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,
      box('minf',vmhd,dinf,box('stbl',stsd,stts,fullBox('stss',0,0,stss),stsc,fullBox('stsz',0,0,stsz),fullBox('stco',0,0,stco))))))
    const draft=buildMoov()
    let offset=ftyp.length+draft.length+8
    for(let i=0;i<chunks.length;i++){
      coView.setUint32(4+i*4,offset)
      offset+=chunks[i].data.length
    }
    const moov=buildMoov()
    const mdatHeader=join(u32(8+mdatBytes),fourcc('mdat'))
    return new Blob([ftyp,moov,mdatHeader,...chunks.map(c=>c.data)],{type:'video/mp4'})
  }

  async function encodeWebCodecs(canvas,renderFrame,totalFrames,progress){
    if(!hasWebCodecs())return null
    const w=canvas.width,h=canvas.height,fps=Timeline.FPS
    const bitrate=Math.min(9000000,Math.max(3200000,Math.round(w*h*6)))
    let config=null
    for(const codec of h264Codecs){
      try{
        const res=await VideoEncoder.isConfigSupported({
          codec,width:w,height:h,bitrate,framerate:fps,avc:{format:'avc'}
        })
        if(res?.supported){config=res.config;break}
      }catch{}
    }
    if(!config)return null
    const chunks=[]
    let avcC=null,failed=null
    const encoder=new VideoEncoder({
      output:(chunk,meta)=>{
        const data=new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        const desc=meta?.decoderConfig?.description
        if(desc && !avcC){
          avcC=desc instanceof ArrayBuffer?new Uint8Array(desc.slice(0)):
            new Uint8Array(desc.buffer.slice(desc.byteOffset,desc.byteOffset+desc.byteLength))
        }
        chunks.push({data,isKey:chunk.type==='key'})
      },
      error:err=>{failed=err}
    })
    try{
      encoder.configure(config)
      const total=Math.max(1,Math.round(totalFrames||1))
      const frameUs=Math.round(1000000/fps)
      for(let i=0;i<total;i++){
        if(failed)throw failed
        await renderFrame(i,total)
        const vf=new VideoFrame(canvas,{timestamp:i*frameUs,duration:frameUs})
        try{encoder.encode(vf,{keyFrame:i%fps===0})}finally{vf.close()}
        progress(Math.round((i+1)/total*100))
        while(encoder.encodeQueueSize>=6 && !failed)await new Promise(r=>setTimeout(r,4))
        await new Promise(r=>setTimeout(r,0))
      }
      await encoder.flush()
      if(failed)throw failed
      if(!avcC || !chunks.length)return null
      return muxMp4(chunks,avcC,w,h,fps)
    }catch{
      return null
    }finally{
      try{if(encoder.state!=='closed')encoder.close()}catch{}
    }
  }

  function record(canvas,renderFrame,totalFrames,seconds,mime,progress){
    return new Promise((resolve,reject)=>{
      const stream=canvas.captureStream(30)
      let rec,frame,timer,done=false
      const duration=seconds*1000
      const total=Math.max(1,totalFrames||1)
      const chunks=[]
      function visibility(){
        if(document.hidden)finish(new Error('录制已中断，请保持页面在前台并重试。'))
      }
      function finish(error){
        if(done)return
        done=true
        document.removeEventListener('visibilitychange',visibility)
        cancelAnimationFrame(frame)
        clearTimeout(timer)
        if(rec?.state==='recording')rec.stop()
        stream.getTracks().forEach(track=>track.stop())
        if(error)reject(error)
        else if(!chunks.length)reject(new Error('没有录制到画面，请改用图片导出'))
        else resolve(new Blob(chunks,{type:rec.mimeType||mime}))
      }
      try{
        rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:7500000})
        rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
        rec.onerror=()=>finish(new Error('当前编码器无法录制，请尝试其他浏览器'))
        rec.onstop=()=>finish()
        function stop(){
          cancelAnimationFrame(frame)
          if(rec.state!=='inactive')rec.stop()
        }
        rec.start()
        document.addEventListener('visibilitychange',visibility)
        const start=performance.now()
        let next=0,busyFrame=false
        function animate(now){
          try{
            const elapsed=Math.max(0,now-start)
            const t=Math.min(1,elapsed/duration)
            if(!busyFrame&&(elapsed>=next||t===1)){
              busyFrame=true
              const idx=t>=1?total-1:Math.min(total-1,Math.floor(elapsed*30/1000))
              next=(Math.floor(elapsed*30/1000)+1)*1000/30
              Promise.resolve(renderFrame(idx,total)).then(()=>{
                busyFrame=false
                progress(Math.round((idx+1)/total*100))
                if(t>=1)stop()
                else frame=requestAnimationFrame(animate)
              },finish)
              return
            }
            if(t>=1 && !busyFrame)stop()
            else frame=requestAnimationFrame(animate)
          }catch(error){
            finish(error)
          }
        }
        timer=setTimeout(()=>finish(new Error('录制超时，请保持页面在前台并重试。')),duration+12000)
        frame=requestAnimationFrame(animate)
      }catch(error){finish(error)}
    })
  }
  async function produce(state,width,format,progress=()=>{}){
    const video=isVideo(format)
    const canvas=Paper.surface(...sizes(state,width,video))
    let tempDelay=null,shutterOff=false
    try{
      if(video){
        const liveVid=hasSourceVideo(state)
        const motion=format==='motion'?(state.motion||Motion.setup()):null
        if(motion){state._shutterDisabled=true;state._compositeDisabled=true;shutterOff=true}
        const seconds=Timeline.clipSeconds(state,format,motion?.duration||3)
        const total=Timeline.frameCount(seconds)
        const loop=!!(motion&&motion.shot==='loop')
        if(liveVid&&!state.pair&&Math.abs(state.lcdDelay||0)>.01&&!state.photos.main.delayImage&&state.photos.main.url){
          await new Promise(resolve=>{
            const v=document.createElement('video')
            v.muted=true;v.playsInline=true;v.preload='auto';v.crossOrigin='anonymous'
            let settled=false
            const finish=assign=>{if(settled)return;settled=true;if(assign){tempDelay=v;state.photos.main.delayImage=v}else{v.removeAttribute('src');v.load()}resolve()}
            v.onloadeddata=()=>finish(true);v.onerror=()=>finish(false)
            setTimeout(()=>finish(v.readyState>=2),1500)
            v.src=state.photos.main.url
          })
        }
        const film=motion?Film.create(canvas,state,motion):null
        const shutterCfg=liveVid&&format==='video'?Timeline.shutterConfig(state):null
        if(shutterCfg&&shutterCfg.valid&&shutterCfg.mode!=='sync'&&state.shutter){
          const mainVid=state.photos.main.video
          await seekVideoEl(mainVid,shutterCfg.markSec,'快门帧')
          state.shutter={...state.shutter,frame:Paper.snapshot(mainVid,2048),frameAt:shutterCfg.markSec}
        }
        const renderFrame=async(index,totalFrames)=>{
          if(liveVid){
            const plan=Timeline.framePlan(state,{seconds,index,total:totalFrames,loop,shutter:shutterCfg})
            await seekPlan(state,plan)
            state._clockNow=plan.elapsed
            if(shutterCfg)state._shutterNow=plan.mainSec
            if(film)film(plan.t);else Paper.draw(canvas,state,null)
          }else{
            const t=Timeline.frameProgress(index,totalFrames,loop)
            state._clockNow=t*seconds
            if(film)film(t);else Paper.draw(canvas,state,t)
          }
        }
        await renderFrame(0,total)
        const mp4=await encodeWebCodecs(canvas,renderFrame,total,progress)
        if(mp4){mp4.exportMode='webcodecs';return mp4}
        const mime=videoType()
        if(!mime)throw new Error('这个浏览器不支持视频录制')
        const blob=await record(canvas,renderFrame,total,seconds,mime,progress)
        blob.exportMode='recorder'
        return blob
      }
      Paper.draw(canvas,state)
      return await new Promise((resolve,reject)=>canvas.toBlob(blob=>{
        if(blob)resolve(blob)
        else reject(new Error('编码失败，请尝试较小尺寸'))
      },'image/'+format,.964))
    }finally{
      if(tempDelay){
        try{if(state.photos.main.delayImage===tempDelay)delete state.photos.main.delayImage}catch{state.photos.main.delayImage=null}
        tempDelay.pause();tempDelay.removeAttribute('src');tempDelay.load()
      }
      try{if('_shutterNow' in state)delete state._shutterNow}catch{}
      try{if('_clockNow' in state)delete state._clockNow}catch{}
      if(shutterOff){try{delete state._shutterDisabled;delete state._compositeDisabled}catch{}}
      if(video && hasSourceVideo(state)){
        const p=primarySourceVideo(state)
        if(p?.video)seekVideoEl(p.video,p.trimStart??0).catch(()=>{})
      }
      canvas.width=canvas.height=1
    }
  }
  const licenses={
    'CC0':'publicdomain/zero/1.0',
    'CC BY 2.0':'licenses/by/2.0',
    'CC BY 4.0':'licenses/by/4.0',
    'CC BY-SA 3.0':'licenses/by-sa/3.0',
    'CC BY-SA 4.0':'licenses/by-sa/4.0'
  }
  function credits(s,finder=false){
    const items=[]
    function add(credit,change){
      if(!credit)return
      const {file,author,license}=credit
      items.push({title:file.replaceAll('_',' '),author,license,change,
        source:'https://commons.wikimedia.org/wiki/File:'+file,
        terms:'https://creativecommons.org/'+licenses[license]+'/'})
    }
    if(!finder)add(s.model.credit,'机背裁切、校正与屏幕合成')
    if(s.pair)add(s.photos.lcd.credit,'屏中照裁切与合成')
    if(!finder||!s.pair)add(s.photos.main.credit,'照片裁切与合成')
    return items
  }
  function showCredits(s,finder){
    const items=credits(s,finder)
    const panel=document.getElementById('credits')
    panel.hidden=!items.length
    panel.open=false
    const host=document.getElementById('sources')
    host.replaceChildren()
    const link=(text,url)=>{
      const a=document.createElement('a')
      a.href=url
      a.textContent=text
      a.target='_blank'
      a.rel='noopener noreferrer'
      return a
    }
    const lines=[]
    for(const {title,author,license,source,terms,change} of items){
      const row=document.createElement('p')
      row.append(link(title,source),' · '+author+' / ',link(license,terms),' · '+change)
      host.append(row)
      lines.push([title+' · '+author+' / '+license,source,terms,change].join('\n'))
    }
    const copy=document.getElementById('copy-credits')
    copy.textContent='复制署名与来源'
    copy.onclick=async()=>{
      const text=lines.join('\n\n')
      try{
        await navigator.clipboard.writeText(text)
        copy.textContent='已复制署名与来源'
      }catch{window.prompt('复制署名与来源',text)}
    }
  }
  function connect(state) {
    const el=id=>document.getElementById(id)
    const dialog=el('save'),width=el('width'),create=el('create'),hint=el('save-hint')
    const formats=dialog.querySelectorAll('[data-value]')
    const mime=videoType()
    const capCache=new Map()
    let capability={checking:false,webcodecs:false,key:'',ticket:0}
    function probeH264(w,h){
      if(!hasWebCodecs())return Promise.resolve(false)
      const key=w+'x'+h
      const cached=capCache.get(key)
      if(cached)return cached
      const task=(async()=>{
        for(const codec of h264Codecs){
          try{
            const res=await VideoEncoder.isConfigSupported({
              codec,width:w,height:h,bitrate:Math.min(9000000,Math.max(3200000,Math.round(w*h*6))),framerate:30,avc:{format:'avc'}
            })
            if(res?.supported)return true
          }catch{}
        }
        return false
      })()
      capCache.set(key,task)
      return task
    }
    function currentCapability(video){
      if(!video||!hasWebCodecs())return {checking:false,webcodecs:false,key:'',ticket:capability.ticket}
      const [w,h]=sizes(state(),+width.value,true)
      const key=w+'x'+h
      const cached=capCache.get(key)
      if(typeof cached==='boolean')return {checking:false,webcodecs:cached,key,ticket:capability.ticket}
      if(capability.checking&&capability.key===key)return capability
      capability={checking:true,webcodecs:false,key,ticket:capability.ticket+1}
      const ticket=capability.ticket
      probeH264(w,h).then(ok=>{
        capCache.set(key,ok)
        if(capability.ticket!==ticket)return
        capability={checking:false,webcodecs:ok,key,ticket}
        if(dialog.open)sync()
      })
      return capability
    }
    let format='jpeg',url,busy=false
    const selectedWidth={photo:width.value,video:'1080'}
    function updateSizes(video){
      const key=video?'video':'photo'
      if(width.dataset.kind===key)selectedWidth[key]=width.value
      else{
        width.dataset.kind=key
        const values=video?[720,1080]:[1080,2048,3200]
        width.replaceChildren(...values.map(value=>new Option('',value)))
        width.value=selectedWidth[key]
      }
      for(const option of width.options){
        const [w,h]=sizes(state(),+option.value,video)
        option.textContent=w+' × '+h+' px'
      }
    }
    function release(){
      if(url)URL.revokeObjectURL(url)
      url=null
      el('output').removeAttribute('src')
      el('movie').removeAttribute('src')
      el('result').hidden=true
    }
    function sync(){
      release()
      const video=isVideo(format)
      const s=state()
      const liveVid=hasSourceVideo(s)
      const motion=format==='motion'?(s.motion||Motion.setup()):null
      showCredits(s,motion?.shot==='finder')
      el('motion-edit').hidden=!motion
      el('save-video-btn').textContent=liveVid?'实况 MP4':'3 秒快门'
      updateSizes(video)
      const cap=currentCapability(video)
      const checking=video&&cap.checking
      const noEncoder=video&&!checking&&!cap.webcodecs&&!mime
      const hardware=!!(mime||hasWebCodecs())
      width.disabled=video&&noEncoder
      for(const button of formats){
        button.setAttribute('aria-pressed',button.dataset.value===format)
        button.disabled=isVideo(button.dataset.value)&&!hardware
      }
      const seconds=Timeline.clipSeconds(s,format,motion?.duration||3)
      const clipLabel=Number.isInteger(seconds)?String(seconds):seconds.toFixed(2)
      const [fw,fh]=sizes(s,+width.value,video)
      const srcSpan=liveVid?Timeline.spanOf(Timeline.primaryVideo(s)):0
      const repeatNote=liveVid&&format==='motion'&&motion&&srcSpan>0&&seconds>srcSpan+1/30?'（素材较短，将按原速重复）':''
      const shot=motion?Motion.shots[motion.shot]+' · '+Motion.presets[motion.preset].label+' · ':(liveVid?'实况同步 · ':'')
      const mimeLabel=mime&&mime.startsWith('video/mp4')?'MP4':'WebM'
      const scfg=liveVid&&format==='video'?Timeline.shutterConfig(s):null
      let shutterNote=''
      if(liveVid&&s.shutter){
        if(format==='motion')shutterNote='（动态短片不使用定格）'
        else if(scfg?.valid&&scfg.mode!=='sync')shutterNote=scfg.mode==='lcd'?'（留住这一秒：屏内停在 '+scfg.markSec.toFixed(2)+'s）':'（留住这一秒：屏外停在 '+scfg.markSec.toFixed(2)+'s）'
        else if(scfg?.valid&&scfg.mode==='sync')shutterNote='（同步对比：不使用定格）'
        else shutterNote='（快门标记无效，本片按同步导出）'
      }
      const actorNote=liveVid&&s.composite&&format==='motion'?'（动态短片暂不使用角色前景）':''
      hint.textContent=
        checking?'正在检测当前尺寸的编码支持…':
        noEncoder?'当前浏览器可预览动效、保存照片，暂不支持视频录制。':
        video?(cap.webcodecs?
          shot+shutterNote+actorNote+'将逐帧合成 '+clipLabel+' 秒 30fps 无声 MP4（'+fw+'×'+fh+'）'+repeatNote+'。':
          shot+shutterNote+actorNote+'将实时录制约 '+clipLabel+' 秒无声 '+mimeLabel+'（'+fw+'×'+fh+'），请保持页面在前台'+repeatNote+'。'):
        '生成后可下载，手机也可长按预览图保存。'
      create.hidden=noEncoder
      create.disabled=checking
    }
    formats.forEach(button=>button.onclick=()=>{
      if(!busy){format=button.dataset.value;sync()}
    })
    width.onchange=sync
    function open(next=format){
      format=next
      sync()
      dialog.showModal()
    }
    el('export').onclick=()=>open(hasSourceVideo(state())?'video':format)
    el('motion-edit').onclick=()=>{
      if(busy)return
      dialog.close()
      el('animate').click()
    }
    dialog.oncancel=e=>{if(busy)e.preventDefault()}
    dialog.querySelector('.close').onclick=()=>{if(!busy)dialog.close()}
    dialog.onclose=release
    create.onclick=async()=>{
      if(busy)return
      busy=true
      const video=isVideo(format)
      el('motion-edit').disabled=true
      width.disabled=true
      create.disabled=true
      create.textContent='生成中…'
      try{
        const blob=await produce(state(),+width.value,format,n=>create.textContent='录制中 '+n+'%')
        url=URL.createObjectURL(blob)
        const ext=blob.type.includes('webm')?'webm':video?'mp4':format==='jpeg'?'jpg':'png'
        const link=el('download')
        link.href=url
        const motion=format==='motion'?(state().motion||Motion.setup()):null
        const suffix=motion?motion.shot+'-'+motion.duration+'s-':''
        link.download='FrameBack-'+state().model.id+'-'+suffix+Date.now()+'.'+ext
        link.textContent='保存 '+ext.toUpperCase()+'  ·  '+(blob.size/1048576).toFixed(2)+' MB'
        el('output').hidden=video
        el('movie').hidden=!video
        if(video)el('movie').loop=true
        el(video?'movie':'output').src=url
        el('result').hidden=false
        create.hidden=true
        hint.textContent=video
          ?(blob.exportMode==='recorder'
            ?'已实时录制 '+ext.toUpperCase()+'（逐帧合成不可用时时长可能有 ±1 帧偏差）。可先播放预览，再保存到设备。'
            :'已逐帧合成 '+ext.toUpperCase()+'。可以先播放预览，再保存到设备。')
          :'手机上也可以长按下方图片保存。'
      }catch(error){
        hint.textContent=error.name==='SecurityError'?'请打开单文件离线版，或通过 HTTP 加载页面后再导出。':error.message
      }finally{
        busy=false
        el('motion-edit').disabled=false
        create.disabled=false
        create.textContent='生成作品'
        width.disabled=false
      }
    }
    return open
  }
  return {connect,produce,videoType,credits,muxMp4}
})()
