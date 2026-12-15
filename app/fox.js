// Original parametric puppet shared with FrameBack's composite foreground engine.
const Fox=(()=>{
  const tau=2*Math.PI,length=6
  const wrap=t=>((t%length)+length)%length
  const initial=()=>({wind:.68,shake:.38,spread:false,blinks:[1.12,4.35]})
  // Local drawing bounds of drawActor() around its own original origin.
  const bounds={x:-180,y:-300,w:560,h:820,cx:100,cy:110}
  function pose(t,settings){
    const at=wrap(t),phase=tau*at/length
    let open=1
    for(const k of settings.blinks||[]){
      const d=Math.abs(at-k)
      const u=Math.min(1,Math.min(d,length-d)/.155)
      open=Math.min(open,u*u*(3-2*u))
    }
    if(typeof settings.open==='number')open=Math.max(0,Math.min(1,settings.open))
    const wind=settings.wind
    return {phase,open,wind,lift:7*Math.sin(phase*2),turn:.105*Math.sin(phase-.45),
      pan:settings.shake*(19*Math.sin(phase)+22*Math.sin(phase*3-.7)),
      tilt:settings.shake*12*Math.sin(phase*2+.6),spread:Number(settings.spread)}
  }
  function oval(g,x,y,w,h,color,angle=0){
    g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,angle,0,tau);g.fill()
  }
  function path(g,color,coords){
    g.fillStyle=color;g.beginPath()
    for(const p of coords){
      if(p.length===6)g.bezierCurveTo(...p)
      else if(p.length===4)g.quadraticCurveTo(...p)
      else g.lineTo(...p)
    }
    g.closePath();g.fill()
  }
  function ribbon(g,p){
    const edge=[],back=[],stripe=[]
    for(let i=0;i<=42;i++){
      const s=i/42,x=214*s
      const y=s*39+s*p.wind*(50*Math.sin(p.phase*3-s*5)+21*Math.sin(5*p.phase-8*s))
      const width=18+s*8+Math.sin(s*6)*3
      edge.push([x,y-width]);back.unshift([x,y+width])
      stripe.push([x,y-width*.65])
    }
    path(g,'#f04336',edge.concat([[192,edge.at(-1)[1]+21]],back))
    path(g,'#ffb874',edge.slice(0,-4).concat(stripe.slice(0,-4).reverse()))
  }
  function drawFace(g,p){
    const white='#fff2ce',ink='#241c2c'
    for(const side of [-1,1]){
      g.save();g.scale(side,1);g.translate(p.spread*32,-p.spread*38)
      g.translate(84,-62);g.rotate(.065*p.wind*Math.sin(p.phase*3+side))
      path(g,'#5a3032',[[-57,-18],[25,-128,52,-98],[80,-58,50,65]])
      path(g,'#ea672b',[[-57,-18],[0,-79,30,-82],[65,-25,46,55]])
      path(g,'#873439',[[-35,-9],[15,-63,31,-66],[55,-12,37,37]])
      g.restore()
    }
    const coat=g.createLinearGradient(0,-102,0,105)
    coat.addColorStop(0,'#ffb348');coat.addColorStop(1,'#e75425')
    path(g,coat,[[0,-102],[-119,-102,-122,-8,-156,34],[-153,56,-45,120,0,108],
      [45,120,153,56,156,34],[122,-8,119,-102,0,-102]])
    for(const side of [-1,1]){
      g.save();g.scale(side,1)
      path(g,white,[[0,45],[43,24,99,34,152,14],[145,27,162,40],[132,62,125,63],[138,65],[80,108,0,113]])
      oval(g,92,50,18,6,'#f9876370',-.2)
      g.translate(59+p.spread*11,9-p.spread*17)
      g.strokeStyle=ink;g.lineWidth=6;g.lineCap='round'
      g.beginPath();g.moveTo(-15,-28);g.quadraticCurveTo(1,-36,13,-30);g.stroke()
      if(p.open>.12){
        oval(g,0,0,14,19*p.open,ink)
        oval(g,-4,-6*p.open,4,5*p.open,'#ffffff')
      }else{
        g.beginPath();g.moveTo(-15,1);g.quadraticCurveTo(0,7,15,0);g.stroke()
      }
      g.restore()
    }
    oval(g,0,63,47,30,white)
    path(g,ink,[[-19,47],[0,38,19,47],[16,64,0,66],[-16,64,-19,47]])
    g.lineWidth=4;g.strokeStyle=ink;g.beginPath();g.moveTo(-22,70);g.quadraticCurveTo(-12,79,0,67)
    g.quadraticCurveTo(12,79,22,70);g.stroke()
  }
  function drawActor(g,p){
    g.save()
    g.translate(382,371+p.lift*.35)
    g.save();g.translate(83+p.spread*54,p.spread*38);ribbon(g,p);g.restore()
    g.save();g.translate(0,38*p.spread)
    oval(g,0,197,133,217+p.lift,'#a94824')
    oval(g,-5,168,103,177+p.lift,'#ef792c')
    path(g,'#ffedcc',[[-81,48],[0,293,73,48]])
    for(const side of [-1,1]){
      g.save();g.scale(side,1)
      path(g,'#292637',[[61,22],[86,36],[46,144],[26,144]]);g.restore()
    }
    g.fillStyle='#262c36';g.beginPath();g.roundRect(-76,126,152,92,15);g.fill()
    g.fillStyle='#c0b9ab';g.fillRect(-76,141,152,17)
    for(const [radius,color] of [[43,'#10131d'],[35,'#696969'],[30,'#171820'],[20,'#27506a']])oval(g,0,174,radius,radius,color)
    oval(g,-8,166,6,6,'#a8dfdc');g.restore()
    oval(g,0,14,119,45,'#b1222b');oval(g,-3,2,121,43,'#f34732')
    oval(g,99,17,33,32,'#c3212b')
    g.translate(-4,-91+p.lift*.65-p.spread*45)
    g.rotate(p.turn);drawFace(g,p)
    g.restore()
  }
  return {length,initial,pose,drawActor,bounds}
})()
if(typeof module!=='undefined')module.exports=Fox
