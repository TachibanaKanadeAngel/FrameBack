const Output = (() => {
  function videoType(){
    if(!window.MediaRecorder?.isTypeSupported || !HTMLCanvasElement.prototype.captureStream)return null
    return ['video/mp4;codecs=avc1.42E028','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm']
      .find(type=>MediaRecorder.isTypeSupported(type))
  }
  const sizes=(state,width,video)=>Framing.size(state,video?Math.min(1080,width):width,video)
  function record(canvas,state,mime,progress){
    return new Promise((resolve,reject)=>{
      const stream=canvas.captureStream(30)
      let rec,frame,timer
      const chunks=[]
      function finish(error){
        cancelAnimationFrame(frame)
        clearTimeout(timer)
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
        const start=performance.now()
        function animate(now){
          try{
            const t=Framing.clamp((now-start)/3000,0,1)
            Paper.draw(canvas,state,t)
            progress(Math.round(t*100))
            if(t>=1)stop()
            else frame=requestAnimationFrame(animate)
          }catch(error){
            finish(error)
          }
        }
        timer=setTimeout(stop,3050)
        frame=requestAnimationFrame(animate)
      }catch(error){finish(error)}
    })
  }
  async function produce(state,width,format,progress){
    const video=format==='video'
    const canvas=Paper.surface(...sizes(state,width,video))
    try{
      Paper.draw(canvas,state,video?0:null)
      if(video){
        const mime=videoType()
        if(!mime)throw new Error('这个浏览器不支持快门视频')
        return await record(canvas,state,mime,progress)
      }
      return await new Promise((resolve,reject)=>canvas.toBlob(blob=>{
        if(blob)resolve(blob)
        else reject(new Error('编码失败，请尝试较小尺寸'))
      },'image/'+format,.964))
    }finally{
      canvas.width=canvas.height=1
    }
  }
  function connect(state) {
    const el=id=>document.getElementById(id)
    const dialog=el('save'),width=el('width'),create=el('create'),hint=el('save-hint')
    const formats=dialog.querySelectorAll('[data-value]')
    const mime=videoType()
    let format='jpeg',url,busy=false
    function release(){
      if(url)URL.revokeObjectURL(url)
      url=null
      el('output').removeAttribute('src')
      el('movie').removeAttribute('src')
      el('result').hidden=true
    }
    function sync(){
      release()
      const video=format==='video'
      for(const option of width.options){
        const [w,h]=sizes(state(),+option.value,video)
        option.textContent=w+' × '+h+' px'
      }
      width.disabled=video
      for(const button of formats){
        button.setAttribute('aria-pressed',button.dataset.value===format)
        button.disabled=button.dataset.value==='video'&&!mime
      }
      hint.textContent=video?'将录制约 3 秒无声 '+(mime.startsWith('video/mp4')?'MP4':'WebM')+'，请保持页面在前台。':
        (mime?'生成后可下载，手机也可长按预览图保存。':'此浏览器支持照片导出，暂不支持快门录制。')
      create.hidden=false
    }
    formats.forEach(button=>button.onclick=()=>{
      if(!busy){format=button.dataset.value;sync()}
    })
    width.onchange=sync
    el('export').onclick=()=>{sync();dialog.showModal()}
    dialog.oncancel=e=>{if(busy)e.preventDefault()}
    dialog.querySelector('.close').onclick=()=>{if(!busy)dialog.close()}
    dialog.onclose=release
    create.onclick=async()=>{
      if(busy)return
      busy=true
      const video=format==='video'
      width.disabled=true
      create.disabled=true
      create.textContent='生成中…'
      try{
        const blob=await produce(state(),+width.value,format,n=>create.textContent='录制中 '+n+'%')
        url=URL.createObjectURL(blob)
        const ext=blob.type.includes('webm')?'webm':video?'mp4':format==='jpeg'?'jpg':'png'
        const link=el('download')
        link.href=url
        link.download='FrameBack-'+state().model.id+'-'+Date.now()+'.'+ext
        link.textContent='保存 '+ext.toUpperCase()+'  ·  '+(blob.size/1048576).toFixed(2)+' MB'
        el('output').hidden=video
        el('movie').hidden=!video
        el(video?'movie':'output').src=url
        el('result').hidden=false
        create.hidden=true
        hint.textContent=video?'可以先播放预览，再保存到设备。':'手机上也可以长按下方图片保存。'
      }catch(error){
        hint.textContent=error.name==='SecurityError'?'请打开单文件离线版，或通过 HTTP 加载页面后再导出。':error.message
      }finally{
        busy=false
        create.disabled=false
        create.textContent='生成作品'
        width.disabled=video
      }
    }
  }
  return {connect,produce,videoType}
})()
