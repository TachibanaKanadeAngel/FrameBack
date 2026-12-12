/* Original fictional bodies. All positions here are in local design units. */
const FrameModels = (() => {
  const collection = [
    {id:'tide', name:'潮汐', metal:'silver', shell:'#292a2c', height:572, window:[83,184,520,341], finder:'corner'},
    {id:'pine', name:'松影', metal:'graphite', shell:'#33423b', height:655, window:[61,258,536,350], finder:'arch'},
    {id:'sand', name:'砂岩', metal:'brass', shell:'#935439', height:587, window:[130,179,505,347], finder:'corner'},
    {id:'polar',name:'极昼', metal:'milk', shell:'#e1ddd2', height:555, window:[56,119,607,382], finder:'flat'},
    {id:'slate',name:'岩灰', metal:'slate', shell:'#20242b', height:685, window:[121,282,475,346], finder:'arch'},
    {id:'plum', name:'绛果', metal:'graphite', shell:'#692c39', height:570, window:[100,178,548,340], finder:'corner'},
    {id:'ink',  name:'墨黑', metal:'black', shell:'#191a1d', height:518, window:[60,110,633,356], finder:'flat'}
  ].map(item=>({...item,width:920}))
  const metals = {
    silver:['#5e6063','#deddd9','#aaa9a6','#ecebe6','#999a9b'],
    graphite:['#111315','#414347','#25262b','#34373a','#0d0e11'],
    brass:['#583e2c','#ddbd84','#b39265','#d1b480','#755438'],
    milk:['#97948b','#fffdf6','#eae7db','#f7f6f1','#b5b5ab'],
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
    if(m.image){c.drawImage(m.image,0,0,m.width,m.height);return}
    const metal=metals[m.metal]
    const [sx,sy,sw,sh]=m.window
    const h=m.height
    const roof=m.finder==='arch'?117:38
    const band=sy-37
    const pale=['silver','milk','brass'].includes(m.metal)
    const dark=pale?'#191b1f':'#edece6'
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
    function label(text,x,y,size,color,font='Arial'){
      c.fillStyle=color;c.font='bold '+size+'px '+font
      c.textAlign='center';c.textBaseline='middle';c.fillText(text,x,y)
    }
    function button(x,y,r,text=''){
      disc(x,y+2,r+3,'#ffffff40')
      disc(x,y,r+3,'#08090a')
      disc(x,y,r,blend(x,y-r,x,y+r,['#696b6b','#252629','#101113']))
      disc(x,y+1,r-3,'#272829')
      if(text)label(text,x,y,Math.max(11,r*.56),'#dadad7')
    }
    function dial(x,y,width){
      block(x,y,width,43,7,blend(x,y,x+width,y,metal),'#141518',2)
      for(let i=5;i<width-4;i+=5){
        block(x+i,y+5,2,26,0,'#0008')
        block(x+i+2,y+5,1,26,0,'#fff6')
      }
      block(x+width*.52,y+1,7,11,0,'#fa542a')
    }
    function wheel(x,y,r){
      button(x,y,r,'')
      c.save();c.translate(x,y)
      for(let i=0;i<54;i++){
        c.rotate(Math.PI/27)
        block(-1,-r+3,2,9,0,'#929396')
      }
      c.restore()
      button(x,y,r*.48,'OK')
      for(const [k,mark] of ['+','›','−','‹'].entries()){
        const th=(k-1)*Math.PI/2
        label(mark,x+.68*r*Math.cos(th),y+.68*r*Math.sin(th),22,'#eee')
      }
    }
    function eye(x,y,w=132){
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
    for (const x of [0,876]) {
      block(x,band+2,44,47,17,'#686764','#272728',4)
      disc(x+22,band+25,12,'#161719')
    }
    if(m.finder!=='flat')dial(88,roof-27,149)
    dial(662,roof-31,m.finder==='arch'?132:159)
    block(27,roof,866,h-roof-10,39,blend(27,roof,893,roof,metal),'#17171a',4)
    block(28,roof+2,864,band-roof+19,24,blend(28,roof+1,28,band,[metal[1],metal[2],metal[3]]))
    block(47,roof+4,821,3,1,'#ffffff93')
    block(28,band-3,864,h-band-19,22,leather(c,m.shell),'#141516',3)
    block(28,band,864,h-band-21,18,blend(28,0,893,0,['#0007','#fff1','#0002','#0001','#0007']))
    block(41,h-28,836,10,5,'#0007')
    block(36,band,848,3,1,'#ffffff4e')
    if(m.finder==='arch'){
      c.beginPath();c.moveTo(251,band-8);c.lineTo(276,roof-3);c.lineTo(348,25)
      c.lineTo(551,25);c.lineTo(614,roof);c.lineTo(644,band-8);c.closePath()
      c.fillStyle=blend(260,0,635,0,['#17191e',metal[1],metal[2],metal[1],'#212327']);c.fill()
      block(335,8,230,20,6,'#292a2e')
      block(355,12,190,12,3,'#151517')
      block(315,55,272,155,35,'#141518','#464748',5)
      eye(366,94,172)
      button(151,roof+57,29,'ISO')
    }else if(m.finder==='corner'){
      eye(89,roof+16,139)
      block(302,roof+6,67,10,3,'#0005')
      label('F R A M E',467,(roof+band)/2,20,dark)
    }else{
      block(102,roof+12,64,6,3,'#18191b')
      for(let i=0;i<6;i++)disc(239+i*13,roof+16,2.9,dark)
    }
    if(band-roof>49) {
      button(815,(roof+band)/2,24)
      disc(815,(roof+band)/2,11,'#ef542d')
      label(m.id.toUpperCase(),704,(roof+band)/2,18,dark,'monospace')
    }
    const framePaint=blend(sx,sy-29,sx,sy+sh+25,['#595c60','#101215','#414246'])
    block(sx-28,sy-27,sw+56,sh+54,22,framePaint,'#111315',5)
    block(sx-23,sy-22,sw+46,sh+44,17,'#191a1c','#090a0b',2)
    block(sx-7,sy-7,sw+14,sh+14,7,'#070809','#333538')
    const slim=sw>600
    const radius=slim?57:74
    wheel(xControl+5,yControl,radius)
    button(xControl-35,sy+30,22)
    c.beginPath();c.moveTo(xControl-39,sy+24);c.lineTo(xControl-29,sy+30)
    c.lineTo(xControl-39,sy+36);c.fillStyle='#eee';c.fill()
    button(xControl+44,sy+30,22,'Fn')
    button(xControl-35,sy+sh-21,21,'M')
    button(xControl+44,sy+sh-21,21,'i')
    block(xControl-41,yControl-radius-33,82,7,4,'#090a0d')
    block(xControl+27,yControl-radius-32,12,4,2,'#ff6038')
    if(sx>110) for(let i=0;i<4;i++)button(57,sy+58+67*i,17,['+','−','A','Q'][i])
    c.restore()
  }
  return {collection,draw}
})()
if(typeof module!=='undefined')module.exports=FrameModels
