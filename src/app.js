import {makeGeo,clamp,rad} from './geo.mjs'
import {renderer} from './render.js'
import {diagram,dimensions,mapSheet,guideText,mm} from './drawing.js'
import {planPrint,startPrint} from './print.js'
import {makeProof} from './proof.js'
import {makeGrid} from './grid.js'
const $=id=>document.getElementById(id), all=q=>[...document.querySelectorAll(q)]
const icon=s=>ICONS[s]||''
all('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i))
const clean=s=>String(s||'').replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e]/g,'').trim().slice(0,40)||'未命名画面'
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const num=(v,places=2)=>Number(v.toFixed(places))
const titles={orca:'虎鲸跃海',bridge:'熔岩吊桥',cat:'探头橘猫'}
const materials=['广场砖','沥青地','纯色地面']
const assets={}, initial={d:3,h:1.6,yaw:0,width:3.6,length:4,lock:'width',pin:false,id:'orca',name:titles.orca}
let state={...initial}, geometry,source,current,custom,fitTimer,paintId,job,importNo=0
let view={mode:'live',turn:0,lift:0,pan:[0,0],zoom:1,kind:0,shadows:true,lens:0}
const modal=$('modal'),stage=$('stage'),art=$('art'),draw=renderer(art,schedule)
const undo=[],redo=[]
const cfg=[
  ['d','观看距离','m',.2,12,.05,.1,100,'站位到原画中心在地面上的水平距离。改变距离时，保留最后输入的视点高度或俯视角度。'],
  ['h','视点高度','m',.2,3,.01,.05,30,'眼睛或手机镜头离地面的垂直高度。改变高度时，保持观看距离不变。'],
  ['pitch','俯视角度','°',1,85,.1,.05,89.8,'从水平线向下看画面中心的角度。输入俯角后，改变距离会自动计算所需的镜头高度。再次修改高度即可解除固定。'],
  ['yaw','水平偏角','°',-90,90,1,-180,180,'以地面图向上为 0°，正值向右转，负值向左转。只改变站位朝向，不旋转原图。']
]
function toast(msg){
  let t=$('toast')
  ;(modal.open?modal:document.body).append(t)
  t.textContent=msg;t.hidden=false
  clearTimeout(fitTimer);fitTimer=setTimeout(()=>t.hidden=true,3100)
}
function info(title,text){
  show(title,'<p>'+text+'</p>','<button id="ok" class="primary">知道了</button>')
  $('ok').onclick=closeModal
}
function show(title,body,foot='',wide=false){
  $('toast').hidden=true
  $('modalTitle').textContent=title
  $('body').innerHTML=body;$('foot').innerHTML=foot;modal.classList.toggle('wide',wide)
  if(!modal.open)modal.showModal()
  $('body').scrollTop=0
}
function closeModal(){
  if(job){job.cancel();job=null}
  modal.close();$('toast').hidden=true;document.body.append($('toast'))
  $('body').replaceChildren();$('foot').replaceChildren()
}
modal.oncancel=e=>{e.preventDefault();closeModal()}
modal.onclick=e=>{
  if(e.target!==modal)return
  const r=modal.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()
}
$('close').onclick=closeModal
function saveFile(blob,file){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download=file
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),90000)
}
function imgLoad(url){
  return new Promise((resolve,reject)=>{
    const image=new Image()
    image.onload=()=>resolve(image)
    image.onerror=()=>reject(new Error('未能读出图片，请选择有效的 PNG、JPG、WebP 或 BMP。'))
    image.src=url
  })
}
function toCanvas(img){
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height
  if(!c.width||!c.height||c.width*c.height>64000000||Math.max(c.width,c.height)>16384)throw new Error('原图过大，请使用不超过 6400 万像素、单边不超过 16384 像素的图片。')
  const ctx=c.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(img,0,0)
  if(ctx.isContextLost?.())throw new Error('当前设备无法打开这张大图，请先缩小原图。')
  return c
}
function refreshSource(){
  if(current?.id===state.id&&current?.custom===state.custom)return
  if(state.custom) custom=state.custom
  current={id:state.id,custom:state.custom}
  source=state.custom?.canvas||toCanvas(assets[state.id])
  $('imageName').textContent=state.custom?.name||titles[state.id]
  $('res').textContent=source.width+' × '+source.height+' px'
  const ids=custom?['custom', ...Object.keys(titles)]:Object.keys(titles)
  $('thumbs').classList.toggle('withCustom',Boolean(custom))
  $('thumbs').innerHTML=ids.map(id=>`<button data-img="${id}" title="${esc(id==='custom'?custom.name:titles[id])}" aria-label="${esc(id==='custom'?custom.name:titles[id])}" class="thumb ${state.id===id?'on':''}">${icon('check')}</button>`).join('')+`<button id="add" class="thumb add">${icon('plus')}上传</button>`
  all('[data-img]').forEach(b=>{
    const id=b.dataset.img
    const i=new Image();i.src=id==='custom'?custom.thumb:IMGS[id];i.alt='';b.prepend(i)
    b.style.backgroundImage='url('+IMGS.floor+')'
    b.onclick=()=>{
      if(state.id===id)return
      changeImage(id,id==='custom'?custom:null)
    }
  })
  $('examples').hidden=!custom
  $('examples').onclick=library
  $('add').onclick=()=>$('upload').click()
}
function library(){
  show('选择画面',`<div class="thumbs" id="library">${Object.keys(titles).map(id=>'<button data-choice="'+id+'" class="thumb" title="'+titles[id]+'"><img alt="'+titles[id]+'" src="'+IMGS[id]+'"></button>').join('')}<button class="thumb add" id="more">${icon('plus')}上传</button></div><p class="muted">支持 PNG、JPG、WebP、BMP。也可以直接把图片拖入画面或粘贴。</p>`)
  all('[data-choice]').forEach(b=>b.onclick=()=>{changeImage(b.dataset.choice,null);closeModal()})
  $('more').onclick=()=>{closeModal();$('upload').click()}
}
function changeImage(id,custom){
  push()
  state={...state,id,custom,name:custom?.name||titles[id]}
  choose('live');update()
}
function fromCanvas(c,name){
  const th=document.createElement('canvas')
  const k=180/Math.max(c.width,c.height)
  th.width=Math.max(1,c.width*k);th.height=Math.max(1,c.height*k)
  th.getContext('2d').drawImage(c,0,0,th.width,th.height)
  return {canvas:c,thumb:th.toDataURL('image/png'),name:clean(name)}
}
function push(){
  undo.push({...state});redo.length=0
  let total=0,seen=new Set()
  for(let i=undo.length-1;i>=0;i--){
    const c=undo[i].custom?.canvas
    if(c&&!seen.has(c)){total+=c.width*c.height;seen.add(c)}
    if(total>85000000||undo.length-i>60){undo.splice(0,i+1);break}
  }
}
function move(a,b){
 if(!a.length)return
 b.push({...state});state=a.pop();resetPosition();update()
}
$('undoMob').onclick=$('undo').onclick=()=>move(undo,redo);$('redoMob').onclick=$('redo').onclick=()=>move(redo,undo)
$('resetView').onclick=()=>{push();Object.assign(state,{h:initial.h,d:initial.d,yaw:0,pin:false});resetPosition();update()}
$('reset').onclick=()=>{push();state={...initial};custom=null;current=null;choose('live');mat(0);view.shadows=$('shadows').checked=true;setLens(0);update()}
function drawOnce(){
 paintId=0
 if(!source||!geometry)return
 const W=stage.clientWidth,H=stage.clientHeight
 if(!W||!H)return
 const proj=draw(geometry,view,source,assets,W,H)
 $('lines').innerHTML=view.mode==='ground'?dimensions(proj,geometry):''
 const orbit=view.turn!==0||view.lift!==0
 $('viewHint').hidden=view.mode!=='live'||orbit
 $('recenter').hidden=!orbit
 $('zoom').textContent=Math.round(view.zoom*100)+'%'
 $('minus').disabled=view.zoom<=.25;$('plus').disabled=view.zoom>=5
}
function schedule(){
 if(!paintId)paintId=requestAnimationFrame(drawOnce)
}
new ResizeObserver(schedule).observe(stage)
function update(){
 refreshSource()
 geometry=makeGeo({...state,aspect:source.width/source.height})
 $('name').textContent=state.name
 $('name').title=state.name
 $('undoMob').disabled=$('undo').disabled=!undo.length;$('redoMob').disabled=$('redo').disabled=!redo.length
 $('diagram').innerHTML=diagram(geometry)
 $('pinned').hidden=!state.pin
 $('lensInfo').innerHTML='拍全原画至少需要<br>水平 '+(2*Math.atan(geometry.span/2)/rad).toFixed(1)+'° · 垂直 '+(2*Math.atan(geometry.span/geometry.aspect/2)/rad).toFixed(1)+'°'
 for(const [id,,,min,max] of cfg){
   const v=geometry[id],r=$('r'+id)
   r.value=v
   r.style.setProperty('--v',clamp((v-min)/(max-min)*100,0,100)+'%')
   $(id).value=id==='yaw'?num(v,1):v.toFixed(id==='pitch'?1:id==='h'&&Math.abs(num(v)-v)>.0005?3:2)
 }
 for(const id of ['width','length'])$(id).value=geometry[id].toFixed(3)
 $('area').innerHTML=icon('link')+'固定'+(state.lock==='width'?'宽度':'长度')+'，'+(state.lock==='width'?'长度':'宽度')+'随视角计算　·　'+(geometry.width*geometry.length).toFixed(2)+' m²'
 schedule()
}
function edit(id,v,record=true){
 const s={...state}
 let [lo,hi]=cfg.find(t=>t[0]===id)?.slice(6,8)||[.05,100]
 if(id==='pitch'){
   lo=Math.atan2(.05,state.d)/rad;hi=Math.atan2(30,state.d)/rad
 }
 if(id==='d'&&state.pin){
   lo=Math.max(lo,.05*state.d/state.h);hi=Math.min(hi,30*state.d/state.h)
 }
 if(!Number.isFinite(v)||v<lo-1e-8||v>hi+1e-8){
   toast('请输入 '+Math.ceil(lo*100)/100+' 到 '+Math.floor(hi*100)/100+' 之间的数值')
   update();return
 }
 if(id==='pitch'){s.h=s.d*Math.tan(v*rad);s.pin=true}
 else s[id]=v
 if(id==='d'&&s.pin)s.h=state.h*v/state.d
 if(id==='h')s.pin=false
 if(id==='width'||id==='length') s.lock=id
 if(record)push()
 state=s;view.turn=view.lift=0;view.pan=[0,0];update()
}
function setBox(id){
 const el=$(id)
 el.onfocus=()=>el.select()
 el.onchange=()=>edit(id,el.valueAsNumber)
 el.onkeydown=e=>{
   if(e.key==='Enter')el.blur()
   if(e.key==='Escape'){update();el.blur()}
 }
 el.onblur=()=>{if(el.value==='')update()}
}
$('sliders').innerHTML=cfg.map(([id,label,unit,min,max,step,low,high,tip])=>`<div class="ctrl">
<div class="row"><span class="field"><label for="${id}">${label}</label><button data-tip="${id}" class="info" title="${tip}" aria-label="${label}说明">${icon('info-circle')}</button></span>
<label class="number"><input id="${id}" type="number" inputmode="decimal" min="${low}" max="${high}" step="${unit==='m'?.01:.1}"><span class="${unit==='°'?'deg':''}">${unit}</span></label></div>
<input type="range" id="r${id}" min="${min}" max="${max}" step="${step}" aria-label="调节${label}"></div>`).join('')
for(const [id,label,,,,,,,tip] of cfg){
  setBox(id)
  document.querySelector('[data-tip="'+id+'"]').onclick=()=>info(label,tip)
  const r=$('r'+id)
  let active=false
  r.oninput=()=>{
    let v=+r.value
    if(id==='pitch')v=clamp(v,Math.atan2(.05,state.d)/rad,Math.atan2(30,state.d)/rad)
    edit(id,v,!active);active=true
  }
  r.onchange=r.onblur=()=>active=false
}
setBox('width');setBox('length')
document.querySelector('[data-tip="pitch"]').insertAdjacentHTML('afterend','<button class="blue" id="pinned" title="点击解除俯角固定" hidden>已固定 ×</button>')
$('pinned').onclick=()=>{push();state.pin=false;update()}
function resetPosition(){
 Object.assign(view,{turn:0,lift:0,pan:[0,0],zoom:1});schedule()
}
function choose(mode){
 view.mode=mode
 all('[data-mode]').forEach(b=>{b.classList.toggle('selected',b.dataset.mode===mode);b.setAttribute('aria-pressed',b.dataset.mode===mode)})
 $('groundPicker').hidden=mode!=='live'
 $('lensPick').hidden=mode!=='live'
 $('gridBtn').hidden=$('guideBtn').hidden=mode!=='ground'
 $('cropBtn').hidden=mode!=='orig'
 resetPosition()
}
all('[data-mode]').forEach(b=>b.onclick=()=>choose(b.dataset.mode))
function changeZoom(z){
 const nz=clamp(z,.25,5)
 view.pan=view.pan.map(v=>v*nz/view.zoom)
 view.zoom=nz;schedule()
}
$('minus').onclick=()=>changeZoom(view.zoom/1.2);$('plus').onclick=()=>changeZoom(view.zoom*1.2)
$('zoom').onclick=$('recenter').onclick=art.ondblclick=resetPosition
$('full').onclick=()=>{
 const on=stage.classList.toggle('focusView')
 $('full').innerHTML=icon(on?'minimize':'maximize')
 $('full').title=on?'退出全屏 (Esc)':'全屏预览'
 $('full').setAttribute('aria-label',$('full').title)
}
art.onwheel=e=>{e.preventDefault();changeZoom(view.zoom*Math.exp(-e.deltaY*.0015))}
let drag=null,touches=new Map(),pinch=null
const gap=()=>{const [[x,y],[u,v]]=[...touches.values()];return Math.hypot(x-u,y-v)}
art.onpointerdown=e=>{
 art.setPointerCapture(e.pointerId)
 touches.set(e.pointerId,[e.clientX,e.clientY])
 if(touches.size>=2){pinch=[gap(),view.zoom];drag=null;return}
 drag={x:e.clientX,y:e.clientY,...view,move:e.shiftKey||e.button===2||view.mode!=='live'}
}
art.oncontextmenu=e=>e.preventDefault()
art.onpointermove=e=>{
 if(!touches.has(e.pointerId))return
 touches.set(e.pointerId,[e.clientX,e.clientY])
 if(touches.size>=2&&pinch){changeZoom(pinch[1]*gap()/Math.max(1,pinch[0]));return}
 if(!drag)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(drag.move)view.pan=[clamp(drag.pan[0]+dx,-stage.clientWidth*view.zoom*.5,stage.clientWidth*view.zoom*.5),clamp(drag.pan[1]+dy,-stage.clientHeight*view.zoom*.5,stage.clientHeight*view.zoom*.5)]
 else{
   view.turn=drag.turn+dx*150/stage.clientWidth
   view.lift=clamp(drag.lift+dy*95/stage.clientHeight,Math.min(4,geometry.pitch)-geometry.pitch,89.6-geometry.pitch)
 }
 schedule()
}
art.onpointerup=art.onpointercancel=art.onlostpointercapture=e=>{touches.delete(e.pointerId);drag=null;pinch=null}
art.onkeydown=e=>{
 if(view.mode==='live'&&['ArrowLeft','ArrowRight'].includes(e.key)){view.turn+=e.key==='ArrowLeft'?-5:5;schedule()}
 if(e.key==='Home')resetPosition()
}
function menus(){
 $('lensMenu').hidden=$('matMenu').hidden=$('projectMenu').hidden=true
}
function setLens(deg){
 view.lens=deg
 $('lensBtn').classList.toggle('on',!!deg)
 $('lensBtn').title=deg?'水平取景 '+deg+'°':'取景范围'
 all('[data-lens]').forEach(b=>b.classList.toggle('on',+b.dataset.lens===deg))
 resetPosition()
}
all('[data-lens]').forEach(b=>b.onclick=()=>{
 const deg=+b.dataset.lens
 setLens(deg)
 toast(deg?'水平取景 '+deg+'°，可用相机按钮切回自动适配':'已切回自动适配')
})
for(const [btn,id] of [['matBtn','matMenu'],['projectBtn','projectMenu'],['lensBtn','lensMenu']])
 $(btn).onclick=e=>{const on=$(id).hidden;menus();$(id).hidden=!on;e.stopPropagation()}
document.addEventListener('click',e=>{if(!e.target.closest('#matMenu label'))menus()})
function mat(i){
 view.kind=i
 $('surface').style.backgroundImage=i===2?'none':'url('+IMGS[i?'asphalt':'floor']+')'
 $('surfaceText').textContent=materials[i]
 all('[data-mat]').forEach((b,j)=>{b.classList.toggle('on',i===j);b.firstElementChild.style.backgroundImage=j===2?'none':'url('+IMGS[j?'asphalt':'floor']+')'})
 schedule()
}
all('[data-mat]').forEach(b=>b.onclick=()=>mat(+b.dataset.mat))
$('shadows').onchange=e=>{view.shadows=e.target.checked;schedule()}


async function importFile(file,project=false){
 if(!file)return
 const id=++importNo
 try{
   if(file.size>100*1024*1024)throw new Error('文件大于 100 MB，请先压缩再导入。')
   if(project||/\.(lj|json)$/i.test(file.name)){
     let j
     try{j=JSON.parse(await file.text())}catch{throw new Error('方案文件不完整，请重新选择。')}
     const ok=j?.kind==='立境-1'&&['width','length'].includes(j.lock)&&
       [[j.d,.1,100],[j.h,.0499999,30.00001],[j.yaw,-180,180],[j.width,.05,100],[j.length,.05,100]].every(([x,a,b])=>Number.isFinite(x)&&x>=a&&x<=b)
     if(!ok||(!Object.hasOwn(titles,j.id)&&j.id!=='custom'))throw new Error('无法识别方案，请选择立境保存的 .lj 文件。')
     let data=null
     if(j.id==='custom'){
       if(typeof j.image!=='string'||!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(j.image))throw new Error('方案中的原图已损坏。')
       data=fromCanvas(toCanvas(await imgLoad(j.image)),j.fileName)
     }
     if(id!==importNo)return
     push()
     state={...Object.fromEntries(Object.keys(initial).map(k=>[k,j[k]])),name:clean(j.name),custom:data}
     state.pin=j.pin===true
     const pr=j.print
     if(pr&&['panels','one','proof'].includes(pr.mode)&&[10,20,30,50,72,100,120,150,200,300].includes(pr.dpi)&&Number.isFinite(pr.roll)&&pr.roll>=10&&pr.roll<=100000&&Number.isFinite(pr.overlap)&&pr.overlap>=0&&pr.overlap<pr.roll)
       opts={mode:pr.mode,dpi:pr.dpi,roll:pr.roll,overlap:pr.overlap}
     if([0,1,2].includes(j.material))mat(j.material)
     setLens([45,60,75,90].includes(j.lens)?j.lens:0)
     $('shadows').checked=view.shadows=j.shadows!==false
     choose('live');update();toast('已打开方案')
   }else{
     if(!/^image\/(jpeg|png|bmp|webp)$/i.test(file.type)&&!/\.(png|jpe?g|webp|bmp)$/i.test(file.name))throw new Error('请导入 PNG、JPG、WebP 或 BMP 图片。')
     const url=URL.createObjectURL(file)
     try{
       const img=await imgLoad(url)
       if(id!==importNo)return
       const data=fromCanvas(toCanvas(img),file.name.replace(/\.[^.]+$/,''))
       changeImage('custom',data)
     }finally{URL.revokeObjectURL(url)}
   }
 }catch(e){toast(e.message)}
}
$('upload').onchange=e=>{importFile(e.target.files[0]);e.target.value=''}
$('projectFile').onchange=e=>{importFile(e.target.files[0],true);e.target.value=''}
$('openProj').onclick=()=>$('projectFile').click()
for(const evt of ['dragover','drop','dragleave'])document.addEventListener(evt,e=>{
 e.preventDefault()
 if(evt==='dragleave'&&e.relatedTarget)return
 $('drop').hidden=evt!=='dragover'||modal.open
 if(evt==='drop'&&!modal.open)importFile(e.dataTransfer.files[0])
})
document.addEventListener('paste',e=>{if(!modal.open&&e.clipboardData.files[0])importFile(e.clipboardData.files[0])})
$('rename').onclick=()=>{
 show('重命名方案',`<input aria-label="方案名称" type="text" maxlength="40" id="newname" value="${esc(state.name)}">`,'<button class="primary" id="apply">确定</button>')
 $('newname').focus();$('newname').select()
 $('newname').onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')$('apply').click()}
 $('apply').onclick=()=>{push();state.name=clean($('newname').value);update();closeModal()}
}
function save(){
 const {custom,...data}=state
 const im=custom?.canvas.toDataURL('image/png')
 const proj=JSON.stringify({...data,kind:'立境-1',image:im,fileName:custom?.name,material:view.kind,shadows:view.shadows,lens:view.lens,print:opts})
 if(proj.length>104850000||im==='data:,'){toast('方案超过 100 MB，请先缩小原图。');return}
 saveFile(new Blob([proj],{type:'application/octet-stream'}),state.name+'.lj')
 toast('已生成方案文件，可拖回页面继续编辑')
}
$('save').onclick=$('saveProj').onclick=save
document.addEventListener('keydown',e=>{
 if(modal.open)return
 if(e.key==='Escape'){
   menus()
   if(stage.classList.contains('focusView'))$('full').click()
 }
 if(!(e.metaKey||e.ctrlKey)||e.target.tagName==='INPUT')return
 switch(e.key.toLowerCase()){
 case 's': e.preventDefault();save();break
 case 'z': e.preventDefault();$(e.shiftKey?'redo':'undo').click();break
 case 'y': e.preventDefault();$('redo').click();break
 case 'o': e.preventDefault();$('openProj').click();break
 }
})
function crop(){
 show('裁剪画面',`<div class="act"><button id="rect" class="on">${icon('rectangle')}矩形裁剪</button><button id="poly">${icon('polygon')}沿轮廓裁剪</button></div>
 <p class="muted" id="how"></p><div id="cropBox"><canvas id="editCanvas"></canvas></div>`,
 `<button id="backPt" class="textbtn">${icon('arrow-back-up')}撤回</button><button class="textbtn" id="clearPts">清空</button><div class="grow"></div><button id="applyCrop" class="primary">应用裁剪</button>`,true)
 const cv=$('editCanvas'),ctx=cv.getContext('2d'),ratio=Math.min(1360/source.width,innerHeight*.95/source.height)
 cv.width=Math.max(1,Math.round(ratio*source.width));cv.height=Math.max(1,Math.round(ratio*source.height))
 let poly=false,ps=[],start=null
 const point=e=>{
  const r=cv.getBoundingClientRect()
  return [clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)]
 }
 function paint(){
   const w=cv.width,h=cv.height
   $('applyCrop').disabled=ps.length<3
   $('backPt').disabled=!ps.length
   $('how').textContent=poly?'沿主体边缘依次点选，自动连接首尾。应用后保留轮廓内的画面，外部透明。':'在图上拖出矩形，框住你希望观众看到的部分。'
   ctx.clearRect(0,0,w,h);ctx.drawImage(source,0,0,w,h)
   if(!ps.length)return
   ctx.beginPath();for(const [x,y] of ps)ctx.lineTo(x*w,y*h)
   if(ps.length>2)ctx.closePath()
   ctx.save()
   ctx.lineWidth=6;ctx.strokeStyle='#17295260';ctx.stroke()
   ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.stroke()
   ctx.setLineDash([12,9]);ctx.strokeStyle='#315bfa';ctx.stroke()
   if(ps.length>2){
     ctx.rect(0,0,w,h);ctx.fillStyle='#040b226e';ctx.fill('evenodd')
   }
   ctx.restore()
   for(const [x,y] of ps){ctx.beginPath();ctx.arc(x*w,y*h,6,0,Math.PI*2);ctx.fillStyle='#315bfa';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke()}
 }
 $('rect').onclick=$('poly').onclick=e=>{
   poly=e.currentTarget.id==='poly';$('rect').classList.toggle('on',!poly);$('poly').classList.toggle('on',poly)
   ps=[];start=null;paint()
 }
 cv.onpointerdown=e=>{
   cv.setPointerCapture(e.pointerId)
   if(poly){ps.push(point(e));paint()}
   else {start=point(e);ps=[];paint()}
 }
 cv.onpointermove=e=>{
   if(!start)return
   const p=point(e);ps=[start,[p[0],start[1]],p,[start[0],p[1]]];paint()
 }
 cv.onpointerup=cv.onpointercancel=()=>start=null
 $('backPt').onclick=()=>{poly?ps.pop():ps=[];paint()}
 $('clearPts').onclick=()=>{ps=[];paint()}
 $('applyCrop').onclick=()=>{
   const X=ps.map(p=>p[0]*source.width),Y=ps.map(p=>p[1]*source.height)
   const x=Math.floor(Math.min(...X)),y=Math.floor(Math.min(...Y)),w=Math.ceil(Math.max(...X))-x,h=Math.ceil(Math.max(...Y))-y
   const area=ps.reduce((s,p,i)=>s+X[i]*Y[(i+1)%ps.length]-Y[i]*X[(i+1)%ps.length],0)
   if(w<3||h<3||Math.abs(area)<12){toast('请圈出更大的画面范围');return}
   const c=document.createElement('canvas');c.width=w;c.height=h
   const cx=c.getContext('2d',{willReadFrequently:true})
   cx.beginPath();ps.forEach((_,i)=>cx.lineTo(X[i]-x,Y[i]-y));cx.closePath();cx.clip('evenodd');cx.drawImage(source,-x,-y)
   const name=state.name
   changeImage('custom',fromCanvas(c,name));closeModal()
 }
 paint()
}
$('cropBtn').onclick=$('crop').onclick=crop
$('help').onclick=$('helpMob').onclick=()=>show('程序猿白瑞 街头立体画生成系统',`
<div class="docLinks">
  <a href="https://github.com/iotbarry/lijing" target="_blank" rel="noopener noreferrer">项目源码</a>
  <a href="https://bairui.iot-time.com/lijing/lijing-source.zip" download="lijing-source.zip">下载源码</a>
  <a href="https://bairui.iot-time.com/lijing/lijing.html" download="lijing.html">离线使用</a>
</div>
<h3>1　准备观众要看到的画面</h3>
<p>选一张示例，或上传、拖入、粘贴自己的图。优先用带透明背景、已有明暗和立体感的原画。使用现场照片时，点「裁剪」沿作品轮廓圈选，去掉周围的环境。画面里遮挡的内容无法补回。</p>
<h3>2　量站位，定尺寸</h3>
<p>从眼睛或镜头正下方量到想瞄准的画面中心，填入水平距离。再输入离地高度，或直接填俯角来计算高度。水平偏角以展开图朝上为零，向右为正。需要斜看时再调整。</p>
<p>输入可用宽度或长度，另一边会自动计算，以保持观看比例。尺寸包括透明留边。最后修改的那一边会固定。</p>
<h3>3　换个角度检查</h3>
<p>默认把原画放到合适大小，方便检查还原效果。点右下角的相机，选择固定取景角度，就能看到同一镜头下作品随距离变化的大小。取景不足时画面可能超出边缘。这个选择只影响预览。</p>
<p>拖动预览可绕着作品看，双击回到设定位置。滚轮或双指缩放，按住 Shift 拖动可平移。选「地面展开」看喷绘形状，灰白方格表示透明。模拟地面与树影仅供预览。</p>
<h3>4　先试印，再铺装</h3>
<p>准备在地上手绘时，选择「地面展开」下的「手绘网格」。按图上标出的间距从左下角画方格，逐格描出图案。</p>
<p>在「导出喷绘图」选择 A4 试印，按实际大小打印，用 50 毫米刻度核对。大图可以整张或分幅导出，按定位图的成品尺寸输出，保留透明边。镜头放在 P 点正上方，保持相机不歪斜，对准 T 点。</p>
<div class="note">这是平面透视错视，最适合从一个固定位置单眼观看或拍照。工具会还原原图已有的空间感，不能把普通平面图自动变成三维物体。选择平整、获准的展示场地，避开通行车道。</div>
<p class="muted">图片在本机处理。点击「保存方案」下载文件，之后从作品名菜单重新打开。</p>`,'<button class="primary" id="gotIt" onclick="document.getElementById(\'close\').click()">知道了</button>',true)
async function init(){
 try{
   await Promise.all(Object.keys(IMGS).map(async k=>{assets[k]=await imgLoad(IMGS[k])}))
   mat(0);choose('live');update();drawOnce()
   $('loading').hidden=true
 }catch(e){console.error(e);$('loading').textContent='无法载入画面，请使用新版浏览器重新打开。'}
}
init()


async function getBlob(c,type='image/png'){
 return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('图片生成失败，请调低输出精度后重试。')),type))
}
function locate(){
 const c=mapSheet(geometry,state.name)
 show('铺装定位',`<img id="map" alt="站位、瞄准点和铺装四角尺寸图"><p class="muted">按图中的毫米数放样。A、B 是整幅喷绘图外框的左下角和右下角，包括留白。</p>`,`<button id="mapDownload" class="primary">${icon('download')}保存定位图</button>`,true)
 $('map').src=c.toDataURL()
 $('mapDownload').onclick=async()=>saveFile(await getBlob(c),state.name+'-定位图.png')
}
$('guideBtn').onclick=$('locate').onclick=locate
$('gridBtn').onclick=()=>{
  const max=Math.max(geometry.width,geometry.length)
  const units=[.005,.01,.02,.025,.05,.1,.2,.25,.3,.5,1,2,3,5,10,20,50,100,200,500,1000]
    .filter(v=>max/v<=80.000001&&v<=max*1.001)
  if(!units.length)units.push(max/10)
  const def=units.find(v=>max/v<=16)||units.at(-1)
  const choices=units.map(v=>'<option '+(v===def?'selected ':'')+'value="'+v+'">'+mm(v)+' mm</option>').join('')
  show('手绘网格','<div id="gridRow" class="row"><label for="step">每格边长</label><select id="step">'+choices+'</select></div><img id="gridImg" alt="带实地尺寸的手绘参考"><p class="muted">从左下角 A 向右、向上量。边缘不足一格时以图中尺寸为准。网格只用于描画定位，不会印进喷绘图。</p>','<button class="primary" id="gridDown">'+icon('download')+'下载网格图</button>',true)
  let ref
  function plot(){
    ref=makeGrid({geo:geometry,source,name:state.name,step:Number($('step').value)})
    $('gridImg').src=ref.toDataURL('image/jpeg',.90)
  }
  $('step').onchange=plot;plot()
  $('gridDown').onclick=async()=>{
    const n=mm(+$('step').value)
    saveFile(await getBlob(ref),state.name+'-手绘网格-'+n+'mm.png')
  }
}
let opts={mode:'panels',dpi:50,roll:1500,overlap:20}
function openExport(){
 const g=geometry
 const {width,length}=g
 show('导出喷绘图',`
 <div class="act"><button data-exp="panels">分幅拼接</button><button data-exp="one">整张图片</button><button data-exp="proof">A4 试印</button></div>
 <div class="row" style="margin:15px 0 10px"><span>铺装宽 × 长</span><strong>${mm(width)} × ${mm(length)} mm</strong></div>
 <div id="pixelFields">
 <label class="label" for="dpi">输出精度</label>
 <select id="dpi">${[10,20,30,50,72,100,120,150,200,300].map(v=>`<option value="${v}">${v} DPI${v===10?'　·　快速校样':''}</option>`).join('')}</select>
 <div id="paper" class="row"><label><span class="label">可印幅宽 (mm)</span><input id="roll" type="number" min="10" max="100000" step="1" value="${opts.roll}"></label>
 <label><span class="label">每道接缝重叠 (mm)</span><input id="overlap" type="number" min="0" step="1" value="${opts.overlap}"></label></div></div>
 <div id="summary" class="note"></div>
 <div id="rolls" class="muted"></div>
 <p id="quality" class="muted"></p>
 <p id="err" class="warn" hidden role="alert"></p>
 `,`<button id="snapshot" class="soft">${icon('photo')}保存效果图</button><div class="grow"></div><button id="generate" class="primary"></button>`)
 $('dpi').value=opts.dpi
 function sync(){
   const sheets=opts.mode==='panels', proof=opts.mode==='proof'
   all('[data-exp]').forEach(b=>b.classList.toggle('on',b.dataset.exp===opts.mode))
   $('pixelFields').hidden=proof
   $('paper').hidden=!sheets
   $('quality').hidden=proof
   $('rolls').textContent=''
   $('err').hidden=true
   $('generate').disabled=false
   $('generate').innerHTML=icon('download')+(proof?'下载试印 PDF':sheets?'导出分幅包':'导出 PNG')
   if(proof){
     $('summary').innerHTML='自动把整幅地面图缩到一张 A4 纸上，标出等比例的站位、镜头高度和瞄准点。<br>请按实际大小打印，核对纸上的 50 mm 校验尺后再试拍。'
     return
   }
   const roll=$('roll').valueAsNumber,overlap=$('overlap').valueAsNumber
   const dpi=opts.dpi=+$('dpi').value
   function error(s){
     $('generate').disabled=true;$('err').textContent=s;$('err').hidden=false
     $('quality').textContent='';$('summary').textContent='请调整输出参数。'
   }
   if(sheets){
     if(!(roll>=10&&roll<=100000&&overlap>=0&&overlap<roll))return error('请检查可印幅宽，接缝重叠必须小于幅宽。')
     opts.roll=roll;opts.overlap=overlap
   }
   const plan=planPrint({width,length,dpi,roll:sheets?roll/1000:0,overlap:sheets?overlap/1000:0})
   if(plan.error)return error(plan.error)
   $('summary').innerHTML='整图 '+plan.w.toLocaleString('en-US')+' × '+plan.h.toLocaleString('en-US')+' px<br>'+(sheets?'共 '+plan.tiles.length+' 幅，打包为 ZIP，附定位图和拼接尺寸表。':'透明 PNG，已写入打印精度。定位图请单独保存。')
   if(sheets)$('rolls').textContent='各幅宽度　'+plan.tiles.slice(0,5).map(t=>mm(t.widthM)).join(' / ')+(plan.tiles.length>5?' / … / '+mm(plan.tiles.at(-1).widthM):'')+' mm'
   $('quality').textContent='仅导出地面画面，透明边距保留。按标注尺寸输出，关闭自动裁边。'+(plan.w>source.width*2||plan.h>source.height*2?'原图 '+source.width+' × '+source.height+' px，放大不会增加细节，建议先看小样。':'')
   if(plan.totalPixels>160e6){$('err').hidden=false;$('err').textContent='这是大幅文件，建议用电脑导出，并留出足够的存储空间。'}
 }
 all('[data-exp]').forEach(b=>b.onclick=()=>{opts.mode=b.dataset.exp;sync()})
 for(const id of ['dpi','roll','overlap'])$(id).oninput=sync
 $('snapshot').onclick=async()=>{
   const off=document.createElement('canvas')
   const sz=1600
   const rv=renderer(off,()=>{})
   const v={...view,mode:'live',turn:0,lift:0,pan:[0,0],zoom:1,lens:0}
   rv(g,v,source,assets,sz,Math.round(clamp(sz/g.aspect*1.09,820,2000)))
   saveFile(await getBlob(off),state.name+'-设定视角.png')
   off.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
   toast('已保存设定位置的预览图，不用于喷绘')
 }
 $('generate').onclick=async()=>{
  sync()
  if($('generate').disabled)return
  const proof=opts.mode==='proof',sheets=opts.mode==='panels'
  const name=state.name,opts2={width,length,dpi:opts.dpi,roll:sheets?opts.roll/1000:0,overlap:sheets?opts.overlap/1000:0}
  const plan=planPrint(opts2)
  const file=name+'-'+(proof?'A4试印.pdf':sheets?'分幅喷绘.zip':'地面图-'+mm(width)+'x'+mm(length)+'mm.png')
  show('生成文件','<p id="msg">准备画面…</p><div class="progress"><span id="progress" style="width:2%"></span></div><p class="muted">完成前请保持页面打开。</p>','<button id="stop" class="soft">取消导出</button>')
  let stopped=false
  const wait={cancel(){stopped=true}}
  job=wait
  $('stop').onclick=closeModal
  function onProgress(n,s){
    if(!$('msg'))return
    $('msg').textContent=s+'　'+Math.round(n*100)+'%';$('progress').style.width=n*100+'%'
  }
  try{
   let blob
   await new Promise(r=>setTimeout(r,30))
   if(stopped)return
   if(proof){
     blob=await makeProof({geo:g,name,source})
   }else{
     let extras
     if(sheets)extras={
      '铺装定位图.png':new Uint8Array(await (await getBlob(mapSheet(g,name,plan))).arrayBuffer()),
      '喷绘与拼接尺寸.txt':new TextEncoder().encode(guideText(g,name,plan,opts.dpi,opts2.overlap,source))
     }
     if(stopped)return
     const bitmap=source.getContext('2d').getImageData(0,0,source.width,source.height)
     const task=startPrint({...opts2,bitmap,H:g.H,name,extras,onProgress})
     wait.cancel=()=>{stopped=true;task.cancel()}
     blob=await task.promise
   }
   if(stopped)return
   job=null;saveFile(blob,file)
   show('文件已生成',`<p>${esc(file)}</p><p class="muted">${(blob.size/1048576).toFixed(2)} MB　·　已发起下载。如果浏览器没有自动保存，可以再次下载。</p>`,
     '<button class="soft" id="again">再次下载</button><button class="primary" id="done">完成</button>')
   $('done').onclick=closeModal
   $('again').onclick=()=>saveFile(blob,file)
  }catch(e){
    if(stopped||e.name==='AbortError')return
    job=null
    show('导出未完成','<p>'+esc(e.message)+'</p>','<button class="primary" id="retry">返回设置</button>')
    $('retry').onclick=openExport
  }
 }
 sync()
}
$('export').onclick=openExport
