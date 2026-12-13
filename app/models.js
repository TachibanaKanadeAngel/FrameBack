/* Camera backs and their LCD bounds, in local design units. */
const FrameModels = (() => {
  const vectors = [
    {id:'x100vi', brand:'FUJIFILM',   name:'X100VI',    fullName:'FUJIFILM X100VI',     lens:'FUJINON 23mm f/2',    accent:'#ef542d', metal:'silver',   shell:'#252628', height:572, window:[83,184,520,341],  finder:'corner', style:'fuji',       aliases:['tide']},
    {id:'q3',     brand:'LEICA',      name:'Q3',        fullName:'LEICA Q3',            lens:'SUMMILUX 28mm f/1.7', accent:'#d9232e', metal:'graphite', shell:'#1d1e20', height:562, window:[120,166,536,352], finder:'corner', style:'leica',      aliases:['plum']},
    {id:'zf',     brand:'NIKON',      name:'Zf',        fullName:'NIKON Zf',            lens:'NIKKOR Z 40mm f/2',   accent:'#d8a33a', metal:'graphite', shell:'#222725', height:668, window:[68,260,534,350],  finder:'arch',   style:'nikon',      aliases:['pine']},
    {id:'gr3',    brand:'RICOH',      name:'GR III',    fullName:'RICOH GR III',        lens:'GR LENS 28mm f/2.8',  accent:'#3ca35c', metal:'black',    shell:'#191a1d', height:516, window:[58,108,636,358],  finder:'flat',   style:'ricoh',      aliases:['ink']},
    {id:'a7c2',   brand:'SONY',       name:'α7C II',    fullName:'SONY α7C II',         lens:'FE 40mm f/2.5 G',     accent:'#e85a24', metal:'silver',   shell:'#222428', height:566, window:[86,174,526,344],  finder:'corner', style:'sony',       aliases:['sand']},
    {id:'s5m2',   brand:'LUMIX',      name:'S5M2',      fullName:'LUMIX S5M2',          lens:'LUMIX S 50mm f/1.8',  accent:'#d93025', metal:'slate',    shell:'#1e2126', height:678, window:[108,274,494,348], finder:'arch',   style:'lumix',      aliases:['slate']},
    {id:'x2d',    brand:'HASSELBLAD', name:'X2D 100C',  fullName:'HASSELBLAD X2D 100C', lens:'XCD 55V f/2.5',       accent:'#ff6a26', metal:'titanium', shell:'#26292e', height:642, window:[64,212,594,386],  finder:'arch',   style:'hasselblad', aliases:['polar']},
    {id:'r6m2',   brand:'CANON',      name:'EOS R6 II', fullName:'CANON EOS R6 II',     lens:'RF 50mm f/1.8 STM',   accent:'#cc1f26', metal:'graphite', shell:'#1c1d20', height:672, window:[88,266,514,350],  finder:'arch',   style:'canon',      aliases:[]}
  ].map(item=>({...item,width:920}))

  const photos = [
    {id:'xe1',brand:'FUJIFILM',name:'X-E1',fullName:'FUJIFILM X-E1',accent:'#158358',height:667,window:[157,251,517,382],
      src:'assets/cam-xe1.webp',thumb:'assets/mini-xe1.webp',
      credit:{author:'Atorero',license:'CC BY-SA 3.0',file:'Fujifilm-X-E1-back.jpg'}},
    {id:'ts3',brand:'LUMIX',name:'TS3',fullName:'LUMIX DMC-TS3',accent:'#df552a',height:704,window:[149,154,587,435],
      src:'assets/cam-ts3.webp',thumb:'assets/mini-ts3.webp',
      credit:{author:'Maksim Sidorov',license:'CC BY-SA 3.0',file:'Panasonic_Lumix_DMC-TS3_(orange,_back_view).JPG'}},
    {id:'m10',brand:'LEICA',name:'M10',fullName:'LEICA M10',accent:'#d9232e',height:705,window:[241,310,612,374],
      src:'assets/cam-m10.webp',thumb:'assets/mini-m10.webp',
      credit:{author:'BUTTON74',license:'CC BY-SA 4.0',file:'M10_Back.jpg'}},
    {id:'a7m2',brand:'SONY',name:'α7 II',fullName:'SONY α7 II',lens:'FE 55mm f/1.8 ZA',accent:'#e85a24',height:773,window:[129,355,552,360],
      src:'assets/cam-a7m2.webp',thumb:'assets/mini-a7m2.webp',
      credit:{author:'© Roman Eisele',license:'CC BY-SA 4.0',file:'Sony_A7II_(ILCE-7M2)_-_rear_view.jpg'}},
    {id:'ep1',brand:'OLYMPUS',name:'E-P1',fullName:'OLYMPUS PEN E-P1',accent:'#2c789c',height:688,window:[105,230,582,398],
      src:'assets/cam-ep1.webp',thumb:'assets/mini-ep1.webp',
      credit:{author:'Julien Min GONG',license:'CC BY 2.0',file:'Bfishadow_Olympus_E-P1_back.jpg'}},
    {id:'wx80',brand:'SONY',name:'WX80',fullName:'SONY Cyber-shot DSC-WX80',accent:'#e85a24',height:670,window:[92,182,664,448],
      src:'assets/cam-wx80.webp',thumb:'assets/mini-wx80.webp',
      credit:{author:'Potatoman435',license:'CC BY-SA 4.0',file:'Sony_Cyber-Shot_DSC-WX80_Back.jpg'}},
    {id:'grd2',brand:'RICOH',name:'GRD II',fullName:'RICOH GR DIGITAL II',accent:'#3ca35c',height:596,window:[32,135,542,411],
      src:'assets/cam-grd2.webp',thumb:'assets/mini-grd2.webp',
      credit:{author:'Shunsuke Kobayashi',license:'CC BY 2.0',file:'Ricoh_GR_Digital_II_rear.jpg'}},
    {id:'gh5',brand:'LUMIX',name:'GH5',fullName:'LUMIX DC-GH5',accent:'#df552a',height:476,window:[38,239,346,201],
      src:'assets/cam-gh5.webp',thumb:'assets/mini-gh5.webp',
      credit:{author:'Bautsch',license:'CC0',file:'Panasonic.Lumix.DC-GH5.back.jpg'}},
    {id:'ixus50',brand:'CANON',name:'IXUS 50',fullName:'CANON Digital IXUS 50',accent:'#cc1f26',height:722,window:[62,241,538,400],
      src:'assets/cam-ixus50.webp',thumb:'assets/mini-ixus50.webp',
      credit:{author:'Duke of W4',license:'CC BY-SA 3.0',file:'Canon_Digital_IXUS_50_rear.jpg'}},
    {id:'z6m2',brand:'NIKON',name:'Z 6II',fullName:'NIKON Z 6II',lens:'NIKKOR Z 24-70mm f/4 S',accent:'#d8a33a',height:761,window:[132,364,586,329],
      src:'assets/cam-z6m2.webp',thumb:'assets/mini-z6m2.webp',
      credit:{author:'Thilo Parg / Wikimedia Commons',license:'CC BY-SA 4.0',file:'Nikon_Z_6II_4.jpg'}},
    {id:'em5m2',brand:'OLYMPUS',name:'E-M5 II',fullName:'OLYMPUS OM-D E-M5 II',lens:'M.ZUIKO 12-40mm f/2.8',accent:'#2c789c',height:736,window:[116,266,668,436],
      src:'assets/cam-em5m2.webp',thumb:'assets/mini-em5m2.webp',
      credit:{author:'Eric Gaba (Sting)',license:'CC BY-SA 4.0',file:'Olympus_OM-D_E-M5_Mk_II_back.jpg'}},
    {id:'k7',brand:'PENTAX',name:'K-7',fullName:'PENTAX K-7',accent:'#238667',height:884,window:[119,453,520,367],
      src:'assets/cam-k7.webp',thumb:'assets/mini-k7.webp',
      credit:{author:'Christian Fischer',license:'CC BY-SA 3.0',file:'PentaxK7_3.jpg'}},
    {id:'j25',brand:'FUJIFILM',name:'J25',fullName:'FUJIFILM FinePix J25',accent:'#158358',height:675,window:[66,62,742,556],
      src:'assets/cam-j25.webp',thumb:'assets/mini-j25.webp',
      credit:{author:'Simon Speed',license:'CC0',file:'FujifilmJ25Back.JPG'}},
    {id:'x1',brand:'LEICA',name:'X1',fullName:'LEICA X1',accent:'#d9232e',height:549,window:[204,125,502,350],
      src:'assets/cam-x1.webp',thumb:'assets/mini-x1.webp',
      credit:{author:'Almonroth',license:'CC BY-SA 3.0',file:'Leica_X1_back.jpg'}},
    {id:'f1',brand:'LUMIX',name:'F1',fullName:'LUMIX DMC-F1',accent:'#df552a',height:543,window:[123,188,340,258],
      src:'assets/cam-f1.webp',thumb:'assets/mini-f1.webp',
      credit:{author:'Solomon203',license:'CC BY-SA 3.0',file:'Panasonic_Lumix_DMC-F1_back.jpg'}},
    {id:'5d2',brand:'CANON',name:'5D II',fullName:'CANON EOS 5D Mark II',lens:'EF 50mm f/1.4 USM',accent:'#cc1f26',height:828,window:[155,332,446,345],
      src:'assets/cam-5d2.webp',thumb:'assets/mini-5d2.webp',
      credit:{author:'Charles Lanteigne',license:'CC BY-SA 3.0',file:'Canon_EOS_5D_Mark_II_back.jpg'}},
    {id:'ixus132',brand:'CANON',name:'IXUS 132',fullName:'CANON Digital IXUS 132',accent:'#cc1f26',height:654,window:[63,108,663,499],
      src:'assets/cam-ixus132.webp',thumb:'assets/mini-ixus132.webp',
      credit:{author:'Nxr-at',license:'CC BY-SA 4.0',file:'Canon_Digital_IXUS_132_Rear.jpg'}},
    {id:'z30',brand:'NIKON',name:'Z30',fullName:'NIKON Z30',lens:'NIKKOR Z DX 16-50mm',accent:'#d8a33a',height:777,window:[113,408,610,342],
      src:'assets/cam-z30.webp',thumb:'assets/mini-z30.webp',
      credit:{author:'Phiarc',license:'CC BY-SA 4.0',file:'Nikon_Z30_rear.jpg'}},
    {id:'t33',brand:'SONY',name:'T33',fullName:'SONY Cyber-shot DSC-T33',accent:'#e85a24',height:689,window:[74,133,623,457],
      src:'assets/cam-t33.webp',thumb:'assets/mini-t33.webp',
      credit:{author:'DavidIvar',license:'CC BY-SA 4.0',file:'SONY-Cyber-shot-dsc-T33-back.jpg'}},
    {id:'eos40d',brand:'CANON',name:'EOS 40D',fullName:'CANON EOS 40D',accent:'#cc1f26',height:856,window:[67,365,488,358],
      src:'assets/cam-eos40d.webp',thumb:'assets/mini-eos40d.webp',
      credit:{author:'Charles Lanteigne',license:'CC BY-SA 3.0',file:'Canon_EOS_40D_back.jpg'}}
  ].map(item=>({...item,width:1100}))
  const collection=[...vectors,...photos]

  function find(id){
    if(!id)return collection[0]
    const key=String(id).toLowerCase()
    return collection.find(m=>m.id===key||m.aliases?.includes(key))||collection[0]
  }

  const metals = {
    silver:['#5e6063','#deddd9','#aaa9a6','#ecebe6','#999a9b'],
    graphite:['#111315','#414347','#25262b','#34373a','#0d0e11'],
    titanium:['#282c31','#5e646c','#40454c','#50565f','#1f2328'],
    slate:['#172027','#6f7983','#43505a','#57636f','#161b23'],
    black:['#0d0e10','#323539','#15181c','#25292b','#0d0e10']
  }
  const textures = new Map()
  function leather(ctx, color) {
    if (!textures.has(color)) {
      const swatch=document.createElement('canvas')
      swatch.width=swatch.height=96
      const g=swatch.getContext('2d')
      g.fillStyle=color
      g.fillRect(0,0,96,96)
      let seed=45
      const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
      for(let i=0;i<1800;i++) {
        const x=rand()*96,y=rand()*96
        g.fillStyle='rgba(0,0,0,.19)'
        g.fillRect(x,y,1+rand()*2,1.9)
        g.fillStyle='rgba(255,255,255,.095)'
        g.fillRect(x,y+2,1.7,.9)
      }
      textures.set(color,swatch)
    }
    return ctx.createPattern(textures.get(color),'repeat')
  }
  function draw(c,m) {
    if(m.src || m.image){if(m.image)c.drawImage(m.image,0,0,m.width,m.height);return}
    const metal=metals[m.metal]||metals.graphite
    const [sx,sy,sw,sh]=m.window
    const h=m.height
    const roof=m.finder==='arch'?117:38
    const band=sy-37
    const pale=m.metal==='silver'
    const ink=pale?'#191b1f':'#edece6'
    const accent=m.accent||'#ef542d'
    function blend(x,y,u,v,colors){
      const grad=c.createLinearGradient(x,y,u,v)
      colors.forEach((color,i)=>grad.addColorStop(i/(colors.length-1),color))
      return grad
    }
    function block(x,y,w,h,r,paint,stroke,width=1){
      c.beginPath();c.roundRect(x,y,w,h,r)
      if(paint){c.fillStyle=paint;c.fill()}
      if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
    }
    function disc(x,y,r,paint){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=paint;c.fill()
    }
    function label(text,x,y,size,color,font='Arial',align='center'){
      c.fillStyle=color;c.font='700 '+size+'px '+font
      c.textAlign=align;c.textBaseline='middle';c.fillText(text,x,y)
    }
    function button(x,y,r,text='',textColor='#dadad7'){
      disc(x,y+2,r+3,'#ffffff32')
      disc(x,y,r+3,'#08090a')
      disc(x,y,r,blend(x,y-r,x,y+r,['#696b6b','#252629','#101113']))
      disc(x,y+1,r-3,'#272829')
      if(text)label(text,x,y,Math.max(10,r*.54),textColor)
    }
    function dial(x,y,width,markColor=accent){
      block(x,y,width,43,7,blend(x,y,x+width,y,metal),'#141518',2)
      for(let i=5;i<width-4;i+=5){
        block(x+i,y+5,2,26,0,'#0008')
        block(x+i+2,y+5,1,26,0,'#fff5')
      }
      block(x+width*.52,y+1,7,11,0,markColor)
    }
    function wheel(x,y,r,centerText='OK',marks=['+','›','−','‹']){
      button(x,y,r,'')
      c.save();c.translate(x,y)
      for(let i=0;i<54;i++){
        c.rotate(Math.PI/27)
        block(-1,-r+3,2,9,0,'#929396')
      }
      c.restore()
      button(x,y,r*.48,centerText)
      for(const [k,mark] of marks.entries()){
        const th=(k-1)*Math.PI/2
        if(mark)label(mark,x+.68*r*Math.cos(th),y+.68*r*Math.sin(th),19,'#e5e5e2')
      }
    }
    function eye(x,y,w=132,round=false){
      if(round){
        const cx=x+w/2,cy=y+34,rad=48
        disc(cx,cy,rad+10,'#151619')
        disc(cx,cy,rad,'#070809')
        const glass=c.createRadialGradient(cx-12,cy-12,2,cx,cy,rad-10)
        ;['#8bb2aa','#354356','#291e30','#11161a'].forEach((v,i)=>glass.addColorStop(i/3,v))
        disc(cx,cy,rad-10,glass)
        block(cx-22,cy-22,26,4,2,'#ffffff63')
        return
      }
      block(x-11,y-11,w+22,89,17,'#151619','#434449',3)
      block(x,y,w,67,12,'#060708','#333638',4)
      const glass=c.createRadialGradient(x+w*.36,y+20,2,x+w*.5,y+34,49)
      ;['#8bb2aa','#354356','#291e30','#11161a'].forEach((v,i)=>glass.addColorStop(i/3,v))
      block(x+7,y+7,w-14,52,9,glass)
      block(x+14,y+11,w*.57,3,2,'#ffffff63')
    }
    c.save()
    const xControl=(sx+sw+887)/2
    const yControl=sy+sh*.54

    // Strap lugs
    for (const x of [0,876]) {
      block(x,band+2,44,47,17,'#686764','#272728',4)
      disc(x+22,band+25,12,'#161719')
    }
    // Top dials
    if(m.style==='fuji'||m.style==='nikon')dial(88,roof-27,149)
    if(m.style==='leica')dial(666,roof-26,138,'#d9232e')
    else if(m.style==='ricoh')dial(690,roof-20,118,'#3ca35c')
    else if(m.style==='hasselblad')dial(678,roof-24,126,'#ff6a26')
    else dial(662,roof-31,m.finder==='arch'?132:159)

    // Chassis body & leatherette grip
    block(27,roof,866,h-roof-10,m.style==='hasselblad'?28:39,blend(27,roof,893,roof,metal),'#17171a',4)
    block(28,roof+2,864,band-roof+19,24,blend(28,roof+1,28,band,[metal[1],metal[2],metal[3]]))
    block(47,roof+4,821,3,1,'#ffffff88')
    block(28,band-3,864,h-band-19,22,leather(c,m.shell),'#141516',3)
    block(28,band,864,h-band-21,18,blend(28,0,893,0,['#0007','#fff1','#0002','#0001','#0007']))
    block(41,h-28,836,10,5,'#0007')
    block(36,band,848,3,1,'#ffffff44')

    // Viewfinder & brand top deck
    if(m.finder==='arch'){
      c.beginPath()
      if(m.style==='canon'){
        c.moveTo(256,band-8);c.quadraticCurveTo(286,24,458,24);c.quadraticCurveTo(628,24,650,band-8)
      }else if(m.style==='hasselblad'){
        c.moveTo(270,band-8);c.lineTo(298,38);c.lineTo(622,38);c.lineTo(648,band-8)
      }else{
        c.moveTo(251,band-8);c.lineTo(276,roof-3);c.lineTo(348,25)
        c.lineTo(551,25);c.lineTo(614,roof);c.lineTo(644,band-8)
      }
      c.closePath()
      c.fillStyle=blend(260,0,645,0,['#17191e',metal[1],metal[2],metal[1],'#212327']);c.fill()
      block(335,10,230,18,6,'#292a2e')
      block(355,14,190,10,3,'#151517')
      block(315,54,272,155,35,'#141518','#464748',5)
      eye(366,92,172,m.style==='nikon')
      if(m.style==='nikon'){
        button(146,roof+54,27,'ISO')
        label('NIKON',164,band-22,19,ink,'Arial')
        label('Zf',734,band-22,22,accent,'Georgia')
      }else if(m.style==='lumix'){
        button(152,roof+56,24,'LVF')
        label('LUMIX',170,band-22,18,ink,'Arial')
        label('S5M2',712,band-22,17,ink,'Consolas,monospace')
      }else if(m.style==='hasselblad'){
        label('HASSELBLAD',164,band-22,15,ink,'Arial')
        label('X2D 100C',736,band-22,15,accent,'Consolas,monospace')
      }else if(m.style==='canon'){
        button(136,roof+54,21,'MENU')
        button(194,roof+54,21,'INFO')
        label('Canon',710,band-24,20,ink,'Georgia')
        label('EOS R6 II',710,band-4,12,'#a4a6aa','Consolas,monospace')
      }
    }else if(m.finder==='corner'){
      eye(89,roof+16,139)
      block(302,roof+6,67,10,3,'#0005')
      label(m.brand,456,(roof+band)/2,20,ink,'Arial')
      if(m.style==='leica'){
        disc(815,(roof+band)/2,18,'#d9232e')
        label('L',815,(roof+band)/2+1,14,'#fff','Georgia')
        label('Q3',724,(roof+band)/2,19,ink,'Arial')
      }else if(m.style==='sony'){
        label('α7C II',708,(roof+band)/2,18,ink,'Arial')
        button(815,(roof+band)/2,23)
        disc(815,(roof+band)/2,10,'#e23225')
      }else{
        label(m.name,704,(roof+band)/2,18,ink,'Consolas,monospace')
        button(815,(roof+band)/2,22,'Q')
      }
    }else{
      // Flat pocket body (Ricoh GR III)
      block(102,roof+12,64,6,3,'#18191b')
      for(let i=0;i<6;i++)disc(232+i*13,roof+16,2.8,'#888')
      label('RICOH',452,(roof+band)/2,18,ink,'Arial')
      label('GR III',648,(roof+band)/2,17,ink,'Consolas,monospace')
      block(734,roof+12,72,22,10,'#2a2c30','#4a4d52',2)
      label('ADJ',770,roof+23,11,'#e2e2df')
      disc(832,(roof+band)/2,7,accent)
    }

    // Top-right REC / Accent button on arch bodies
    if(m.finder==='arch' && band-roof>49){
      button(815,(roof+band)/2,24)
      disc(815,(roof+band)/2,11,accent)
    }

    // LCD bezel
    const framePaint=blend(sx,sy-29,sx,sy+sh+25,['#595c60','#101215','#414246'])
    block(sx-28,sy-27,sw+56,sh+54,22,framePaint,'#111315',5)
    block(sx-23,sy-22,sw+46,sh+44,17,'#191a1c','#090a0b',2)
    block(sx-7,sy-7,sw+14,sh+14,7,'#070809','#333538')

    // Right & left controls tailored per camera style
    const slim=sw>585
    const radius=slim?56:74
    if(m.style==='leica'){
      // Iconic Leica 3-button left column
      button(58,sy+82,20,'▶')
      button(58,sy+168,20,'FN')
      button(58,sy+254,20,'M')
      wheel(xControl+4,yControl+18,68,'',['▲','▶','▼','◀'])
      button(xControl+4,sy+42,24,'Fn')
    }else if(m.style==='hasselblad'){
      // Scandinavian ultra-minimal controls
      button(xControl+6,sy+56,22,'AF-D')
      button(xControl+6,sy+136,22,'▶')
      button(xControl+6,sy+216,22,'M')
      button(xControl+6,sy+296,22,'×')
      block(xControl-20,sy+sh-30,52,6,3,accent)
    }else if(m.style==='canon'){
      wheel(xControl+4,yControl+14,76,'SET',['▲','▶','▼','◀'])
      button(xControl-34,sy+28,21,'AF')
      button(xControl+44,sy+28,21,'Q')
      button(xControl-34,sy+sh-20,20,'▶')
      button(xControl+44,sy+sh-20,20,'🗑')
      block(xControl-36,yControl-96,72,6,3,accent)
    }else if(m.style==='ricoh'){
      wheel(xControl+4,yControl+14,56,'OK',['ISO','WB','✦','⏱'])
      button(xControl-26,sy+32,19,'▶')
      button(xControl+36,sy+32,19,'Fn')
      button(xControl+36,sy+sh-22,19,'DISP')
    }else{
      wheel(xControl+5,yControl,radius)
      button(xControl-35,sy+30,22)
      c.beginPath();c.moveTo(xControl-39,sy+24);c.lineTo(xControl-29,sy+30)
      c.lineTo(xControl-39,sy+36);c.fillStyle='#eee';c.fill()
      button(xControl+44,sy+30,22,m.style==='fuji'?'DISP':'Fn')
      button(xControl-35,sy+sh-21,21,'M')
      button(xControl+44,sy+sh-21,21,m.style==='nikon'?'i':'Q')
      block(xControl-41,yControl-radius-33,82,7,4,'#090a0d')
      block(xControl+27,yControl-radius-32,12,4,2,accent)
      if(sx>100) for(let i=0;i<4;i++)button(56,sy+58+67*i,17,['+','−','AF','Q'][i])
    }
    c.restore()
  }
  return {collection,draw,find}
})()
if(typeof module!=='undefined')module.exports=FrameModels
