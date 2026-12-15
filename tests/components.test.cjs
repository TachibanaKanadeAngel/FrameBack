const test=require('node:test')
const assert=require('node:assert/strict')
const Fox=require('../app/fox.js')
const Components=require('../app/components.js')
const Timeline=require('../app/timeline.js')
const close=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-6,(msg||'')+' '+a+' != '+b)

test('merged fox puppet preserves seamless loop, blink and zero-shake acting',()=>{
  const config={...Fox.initial(),blinks:[1.12,4.35]}
  for(const t of [-.12,0,1.12,4.35,5.95]){
    const a=Fox.pose(t,config),b=Fox.pose(t+Fox.length,config)
    for(const k in a)close(a[k],b[k],k)
  }
  const s={...config,blinks:[0]}
  assert.equal(Fox.pose(0,s).open,0)
  assert.equal(Fox.pose(.25,s).open,1)
  assert.ok(Fox.pose(5.95,s).open<.5)
  assert.equal(Fox.pose(0,{...config,blinks:[]}).open,1)
  const a=Fox.pose(0,{...config,shake:0}),b=Fox.pose(1,{...config,shake:0})
  assert.ok(!a.pan&&!b.pan&&!a.tilt&&!b.tilt)
  assert.notEqual(a.turn,b.turn)
  assert.notEqual(a.lift,b.lift)
  // External event tracks override only eye openness, keeping the same pose.
  assert.equal(Fox.pose(2,{...config,blinks:[],open:0}).open,0)
  assert.equal(Fox.pose(2,{...config,blinks:[],open:.35}).open,.35)
})

test('blink schedule places one natural blink 0.9 s after the shutter and keeps manual times',()=>{
  const comp={events:{blink:{times:[1.12,4.35],closed:.155,afterShutter:.9}}}
  const scheduled=Components.blinkSchedule(comp,{markRel:2.1,seconds:6})
  assert.deepEqual(scheduled.times,[1.12,3,4.35])
  assert.equal(scheduled.closed,.155)
  const without=Components.blinkSchedule({events:{blink:{times:[1.12,4.35],closed:.155,afterShutter:null}}},{markRel:2.1,seconds:6})
  assert.deepEqual(without.times,[1.12,4.35])
  // A conflicting manual blink near the auto blink is replaced, not doubled.
  const clash=Components.blinkSchedule({events:{blink:{times:[2.9,4.35],afterShutter:.9}}},{markRel:2.1,seconds:6})
  assert.deepEqual(clash.times,[3,4.35])
  // Auto blink beyond the clip end is skipped instead of firing after the video ends.
  const short=Components.blinkSchedule(comp,{markRel:5.8,seconds:6})
  assert.deepEqual(short.times,[1.12,4.35])
  // Smooth symmetric blink curve.
  close(Components.blinkOpen(3,[3],.155),0)
  close(Components.blinkOpen(3+.155,[3],.155),1)
  close(Components.blinkOpen(3+.0775,[3],.155),.5)
  assert.equal(Components.blinkOpen(2.5,[],.155),1)
})

test('a frozen shutter pose keeps the body still while blink events continue on the output clock',()=>{
  const comp={kind:'fox',events:{blink:{times:[1.12,4.35],closed:.155,afterShutter:.9}},fox:{wind:.68,shake:.38,spread:false}}
  const a=Components.foxState(comp,{poseTime:2.1,eventTime:2.7,markRel:2.1,seconds:6})
  const b=Components.foxState(comp,{poseTime:2.1,eventTime:3.0,markRel:2.1,seconds:6})
  assert.equal(a.pose.phase,b.pose.phase)
  assert.equal(a.pose.turn,b.pose.turn)
  assert.equal(a.pose.lift,b.pose.lift)
  assert.equal(a.open,1)
  assert.equal(b.open,0)
  // Without a frozen poseTime the body would have moved on by 0.9s.
  const moving=Components.foxState(comp,{poseTime:3.0,eventTime:3.0,markRel:2.1,seconds:6})
  assert.notEqual(moving.pose.phase,a.pose.phase)
  assert.equal(moving.open,0)
})

function recorder(){
  const draws=[],ops=[]
  const g={
    fillStyle:'',strokeStyle:'',lineWidth:1,lineCap:'',globalAlpha:1,
    save(){ops.push('save')},restore(){ops.push('restore')},beginPath(){},closePath(){},
    moveTo(){},lineTo(){},quadraticCurveTo(){},bezierCurveTo(){},arc(){},ellipse(){ops.push('ellipse')},
    roundRect(){},fill(){ops.push('fill')},stroke(){ops.push('stroke')},fillRect(){},
    rect(){},clip(){ops.push('clip')},translate(){ops.push('translate')},scale(a,b){ops.push(['scale',a,b])},
    rotate(){},transform(){ops.push('transform')},
    createLinearGradient(){return{addColorStop(){}}},
    drawImage(img,x,y,w,h){draws.push({img,x,y,w,h})}
  }
  return {g,draws,ops}
}

test('composite overlays every visible layer at once in z order with blink variants',()=>{
  const body={width:100,height:100,name:'body'},face={width:100,height:100,name:'faceOpen'},blink={width:100,height:100,name:'faceBlink'}
  const comp={kind:'custom',fit:'cover',reference:{width:100,height:100},events:{blink:{times:[1],closed:.1,afterShutter:null}},
    layers:[
      {id:'face',image:face,blinkImage:blink,z:5},
      {id:'body',image:body,z:1},
      {id:'hidden',image:body,z:9,hidden:true}
    ]}
  const region={x:10,y:20,w:200,h:200}
  const r1=recorder()
  const outOpen=Components.draw(r1.g,region,comp,{poseTime:.5,eventTime:.5})
  assert.deepEqual(outOpen.drawn.map(d=>d.id),['body','face'])
  assert.deepEqual(r1.draws.map(d=>d.img), [body,face])
  assert.ok(r1.ops.includes('clip'))
  // Inside the blink window all layers still draw; only the blink variant swaps.
  const r2=recorder()
  const outBlink=Components.draw(r2.g,region,comp,{poseTime:.5,eventTime:1})
  assert.deepEqual(outBlink.drawn.map(d=>d.id),['body','face'])
  assert.deepEqual(r2.draws.map(d=>d.img), [body,blink])
  assert.equal(outBlink.drawn[1].blinked,true)
  assert.equal(Components.hasContent(comp),true)
  assert.equal(Components.hasContent({...comp,layers:[{id:'x',image:body,hidden:true}]}),false)
  assert.equal(Components.hasContent(null),false)
  assert.equal(Components.hasContent({kind:'custom',layers:[]}),false)
})

test('parent / child layer transforms compose, reject cycles and stay centered on the region',()=>{
  const ref={width:100,height:100}
  const layers=[
    {id:'p',x:.5,scale:1},
    {id:'c',x:.2,parent:'p'},
    {id:'loopA',parent:'loopB'},
    {id:'loopB',parent:'loopA'}
  ]
  const mats=new Map(Components.resolveMatrices(layers,ref).map(x=>[x.layer.id,x.matrix]))
  close(mats.get('p')[4],50)
  close(mats.get('c')[4],70)
  // Cyclic parents fall back to identity instead of hanging.
  assert.equal(mats.get('loopA')[4],0)
  assert.equal(mats.get('loopB')[4],0)
  // Rotation and scale of the parent carry through to the child's position.
  const scaled=new Map(Components.resolveMatrices([{id:'p',scale:2},{id:'c',x:.5,parent:'p'}],ref).map(x=>[x.layer.id,x.matrix]))
  close(scaled.get('c')[4],100)
})

test('composite fox drawing stays inside the clipped region and records a frozen blink',()=>{
  const fox=Components.foxState({kind:'fox',fox:{wind:.5,shake:.3},events:{blink:{times:[],closed:.155,afterShutter:.9}}},{poseTime:2.1,eventTime:3.0,markRel:2.1,seconds:6})
  const r=recorder()
  const comp={kind:'fox',transform:{x:0,y:0,scale:1},fox:{wind:.5,shake:.3},events:{blink:{times:[],closed:.155,afterShutter:.9}}}
  const info=Components.draw(r.g,{x:0,y:0,w:300,h:300},comp,{poseTime:2.1,eventTime:3.0,markRel:2.1,seconds:6})
  assert.equal(info.kind,'fox')
  assert.equal(info.open,0)
  assert.ok(r.ops.includes('ellipse')&&r.ops.includes('fill')&&r.ops.includes('clip'))
  assert.ok(info.pose&&fox.open===0)
})
