const CameraRack=(()=>{
  const byId=id=>document.getElementById(id)
  const kindOf=model=>model.src?'photo':'vector'
  const screen=s=>{
    const item=s.photos[s.pair?'lcd':'main']
    return item.thumbCanvas||item.image
  }
  const previewWidth=288

  function card(model){
    const button=document.createElement('button')
    button.dataset.model=model.id
    button.title=model.fullName+(model.lens?' · '+model.lens:'')
    button.setAttribute('aria-label',model.fullName+(model.src?' 实拍':' 插画'))
    const label=document.createElement('span')
    label.textContent=model.name
    button.append(Paper.surface(previewWidth,190),label)
    return button
  }

  function vectorPreview(model){
    const scale=previewWidth/model.width
    const image=Paper.surface(previewWidth,model.height*scale)
    const g=image.getContext('2d')
    g.scale(scale,scale)
    FrameModels.draw(g,model)
    return image
  }

  function connect(state,loadImage,choose,cancel){
    const strip=byId('bodies'),wall=byId('wall'),proofs=byId('proofs')
    const brand=byId('wall-brand'),kinds=byId('kinds').children
    const previous=byId('rack-prev'),next=byId('rack-next')
    const models=FrameModels.collection
    const cards=new Map()
    let selected,lastScreen,lastLook,view='body'

    function arrows(){
      previous.disabled=strip.scrollLeft<=1
      next.disabled=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-1
    }
    function showKind(kind){
      for(const tab of kinds)tab.setAttribute('aria-pressed',tab.dataset.kind===kind)
      for(const [model,entry] of cards)entry.button.hidden=kindOf(model)!==kind
      const active=cards.get(selected)?.button
      strip.scrollLeft=active&&!active.hidden?active.offsetLeft-(strip.clientWidth-active.offsetWidth)/2:0
      arrows()
    }
    function sync(){
      const s=state()
      if(screen(s)!==lastScreen||s.look!==lastLook){
        lastScreen=screen(s)
        lastLook=s.look
        for(const {button,mini} of cards.values()){
          if(mini)Paper.previewBody(button.firstChild,mini,lastScreen,lastLook)
        }
      }
      if(s.model===selected)return
      selected=s.model
      for(const [model,{button}] of cards)button.setAttribute('aria-pressed',model===selected)
      byId('custom').setAttribute('aria-pressed',!!selected.custom)
      if(!selected.custom)showKind(kindOf(selected))
    }
    function paintProof(entry){
      const proof=entry.proof
      if(!proof||!entry.mini)return
      const canvas=proof.firstChild
      if(view==='body'){
        canvas.getContext('2d').drawImage(entry.button.firstChild,0,0)
      }else{
        const s={...state(),model:entry.mini}
        ;[canvas.width,canvas.height]=Framing.size(s,previewWidth)
        Paper.draw(canvas,s)
      }
    }
    function buildWall(){
      cancel()
      proofs.replaceChildren()
      proofs.dataset.view=view
      for(const [model,entry] of cards){
        entry.proof=null
        if(brand.value&&model.brand!==brand.value)continue
        const proof=card(model)
        entry.proof=proof
        proof.lastChild.textContent=model.brand+' '+model.name
        const tag=document.createElement('small')
        tag.textContent=model.src?'实拍':'插画'
        proof.append(tag)
        proof.setAttribute('aria-pressed',model===selected)
        proof.onclick=()=>pick(model,proof)
        proofs.append(proof)
        paintProof(entry)
      }
      proofs.scrollTop=0
      byId('wall-hint').textContent=proofs.childElementCount+' 款机身 · '+
        (view==='body'?'预览屏中照，点选机身应用到作品':'按当前构图试拍，点选机身保留全部调整')
    }
    async function pick(model,button){
      button.setAttribute('aria-busy','true')
      const applied=await choose(model)
      button.removeAttribute('aria-busy')
      if(applied&&wall.open){
        showKind(kindOf(model))
        wall.close()
      }
    }
    function addModel(model){
      const button=card(model),entry={button,mini:null,proof:null}
      button.onclick=()=>pick(model,button)
      strip.append(button)
      cards.set(model,entry)
      if(!model.thumb){
        entry.mini={...model,image:vectorPreview(model)}
        return
      }
      // Keep low-resolution previews separate from the full-size export cache.
      loadImage(model.thumb).then(image=>{
        entry.mini={...model,image}
        Paper.previewBody(button.firstChild,entry.mini,lastScreen,lastLook)
        paintProof(entry)
      },()=>{
        button.title=model.fullName+' · 缩略图不可用，点击加载原图'
      })
    }
    for(const model of [...models.filter(m=>m.src),...models.filter(m=>!m.src)])addModel(model)
    for(const tab of kinds){
      const kind=tab.dataset.kind
      tab.querySelector('small').textContent=models.filter(m=>kindOf(m)===kind).length
      tab.onclick=()=>{cancel();showKind(kind)}
    }
    for(const name of [...new Set(models.map(m=>m.brand))].sort())brand.add(new Option(name,name))
    brand.onchange=buildWall
    for(const btn of byId('wall-view').children){
      btn.onclick=()=>{
        view=btn.dataset.view
        for(const option of btn.parentElement.children)option.setAttribute('aria-pressed',btn===option)
        buildWall()
      }
    }
    byId('try-all').onclick=()=>{
      brand.value=''
      buildWall()
      wall.showModal()
    }
    wall.querySelector('.close').onclick=()=>wall.close()
    wall.onclose=()=>{
      cancel()
      for(const entry of cards.values())entry.proof=null
      proofs.replaceChildren()
    }
    strip.onscroll=arrows
    previous.onclick=()=>strip.scrollBy({left:-strip.clientWidth*.85,behavior:'smooth'})
    next.onclick=()=>strip.scrollBy({left:strip.clientWidth*.85,behavior:'smooth'})
    if(window.ResizeObserver)new ResizeObserver(arrows).observe(strip)
    else window.addEventListener('resize',arrows)
    return sync
  }
  return {connect}
})()
