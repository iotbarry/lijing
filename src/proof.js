// A self-contained A4 proof. All layout and registration marks use physical
// millimetres, independent of screen resolution and browser print settings.
const dpi = 240
const ink = '#172235', muted = '#536276', blue = '#315bfa', rule = '#c2cbd8'

function fit(w,l) {
  const choices = [[210,297],[297,210]].map(([W,L]) => {
    const required = Math.max(1,w*1000/(W-40),l*1000/(L-93))
    const step = required<=20 ? 1 : required<=40 ? 2 : required<=100 ? 5 : 10
    return {W,L,required,N:step*Math.ceil(required/step-1e-10)}
  })
  return choices.sort((a,b)=>a.required-b.required)[0]
}

// Pixel centres are mapped into the *physical* frame, not its rounded
// bitmap size. Alpha-weighted bilinear sampling over white paper prevents
// dark fringes around transparent cutouts. No source pixels are modified.
export function paint(c,source,geo,x,y,scale,sx,sy) {
  const a = Math.floor(x*sx), b = Math.floor(y*sy)
  const w = Math.ceil((x+geo.width*scale)*sx)-a
  const l = Math.ceil((y+geo.length*scale)*sy)-b
  const frame = c.createImageData(w,l)
  const dst = frame.data, sw = source.width, sh = source.height
  const src = source.getContext('2d').getImageData(0,0,sw,sh).data
  const H = geo.H
  dst.fill(255)
  for(let j=0; j<l; j++){
    const Y = ((j+b+.5)/sy-y)/scale
    const p = H[1]*Y+H[2],q = H[4]*Y+H[5],r = H[7]*Y+H[8]
    for(let i=0;i<w;i++){
      const X = ((i+a+.5)/sx-x)/scale
      const z = X*H[6]+r, u = (X*H[0]+p)/z, v = (X*H[3]+q)/z
      if(!(u>=0 && u<=1 && v>=0 && v<=1)) continue
      const U=Math.max(0,Math.min(sw-1,u*sw-.5)), V=Math.max(0,Math.min(sh-1,v*sh-.5))
      const x0=U|0, y0=V|0, dx=U-x0, dy=V-y0
      const I=(x0+sw*y0)*4, J=I+(x0<sw-1?4:0)
      const K=I+(y0<sh-1?sw*4:0), M=K+(J-I)
      const A=src[I+3]*(1-dx)*(1-dy)/255, B=src[J+3]*dx*(1-dy)/255
      const C=src[K+3]*(1-dx)*dy/255, D=src[M+3]*dx*dy/255
      const paper=255*(1-A-B-C-D)
      const out=4*(j*w+i)
      for (let k=0;k<3;k++) dst[out+k]=paper+src[I+k]*A+src[J+k]*B+src[K+k]*C+src[M+k]*D
    }
  }
  c.putImageData(frame,a,b)
}

// Embed the high-resolution artwork as a single DeviceRGB page. The media
// box is exactly A4, even though the raster dimensions are integer pixels.
async function asPDF(canvas,W,L) {
  const jpeg = await new Promise((resolve,reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(new Error('无法生成试印图，请重新打开页面后再试。')), 'image/jpeg', .97))
  if(jpeg.type !== 'image/jpeg') throw new Error('当前浏览器无法制作试印页，请换用新版浏览器。')
  const width=(W*72/25.4).toFixed(6), height=(L*72/25.4).toFixed(6)
  const data=[], offsets=[], enc=new TextEncoder()
  let pos=0
  function add(part) {
    const chunk = typeof part === 'string' ? enc.encode(part) : part
    data.push(chunk)
    pos += chunk.size ?? chunk.byteLength
  }
  function obj(body) {
    offsets.push(pos)
    add(offsets.length+' 0 obj\n'+body+'\nendobj\n')
  }
  add('%PDF-1.4\n%âãÏÓ\n')
  obj('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>')
  obj('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /XObject << /Proof 5 0 R >> >> /Contents 4 0 R >>')
  const ops='q\n'+width+' 0 0 '+height+' 0 0 cm\n/Proof Do\nQ\n'
  obj('<< /Length '+ops.length+' >>\nstream\n'+ops+'endstream')
  offsets.push(pos)
  add('5 0 obj\n<< /Type /XObject /Subtype /Image /Width '+canvas.width+' /Height '+canvas.height+
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.size+' >>\nstream\n')
  add(jpeg)
  add('\nendstream\nendobj\n')
  const xref=pos
  add('xref\n0 6\n0000000000 65535 f \n')
  for (const off of offsets) add(String(off).padStart(10,'0')+' 00000 n \n')
  add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n')
  return new Blob(data,{type:'application/pdf'})
}

export async function makeProof({geo,name,source,h=geo.h,d=geo.d,yaw=geo.yaw}) {
  const {W,L,N} = fit(geo.width,geo.length)
  const scale=1000/N, w=scale*geo.width, l=scale*geo.length
  const x=(W-w)/2, y=(L-27-l)/2
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(W*dpi/25.4)
  canvas.height=Math.round(L*dpi/25.4)
  const sx=canvas.width/W, sy=canvas.height/L
  const c=canvas.getContext('2d',{alpha:false})
  c.scale(sx,sy)
  c.fillStyle='#ffffff'
  c.fillRect(0,0,W,L)
  paint(c,source,geo,x,y,scale,sx,sy)

  function text(value,tx,ty,size=3.3,color=ink,bold=false,align='left',max=Infinity) {
    c.save()
    // Lay out the text at full raster resolution for small CJK glyphs.
    c.scale(1/sx,1/sy)
    c.font=(bold?'bold ':'')+(size*sy)+'px Arial,"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif'
    c.textAlign=align
    c.textBaseline='middle'
    c.fillStyle=color
    c.fillText(value,tx*sx,ty*sy,Number.isFinite(max)?max*sx:canvas.width)
    c.restore()
  }
  function line(x1,y1,x2,y2,color=ink,weight=.25) {
    c.beginPath(); c.moveTo(x1,y1); c.lineTo(x2,y2)
    c.strokeStyle=color; c.lineWidth=weight; c.stroke()
  }
  function pointer(px,py,dx,dy) {
    c.beginPath()
    c.moveTo(px+.55*dx,py+.55*dy)
    c.lineTo(px+2.8*dx-1.25*dy,py+2.8*dy+1.25*dx)
    c.lineTo(px+2.8*dx+1.25*dy,py+2.8*dy-1.25*dx)
    c.fillStyle=blue
    c.fill()
  }
  const mm=v=>Math.abs(v).toFixed(v!==0&&Math.abs(v)<.1?3:1)
  const short=Array.from(String(name||'未命名作品').replace(/[\r\n\t]+/g,' '))
  const maxChars = W>210 ? 32 : 12
  const title = short.length>maxChars ? short.slice(0,maxChars-1).join('')+'…' : short.join('')
  text('立境',12,14,5.3,blue,true)
  line(26,11.5,26,16.5,rule,.32)
  text('地面立体画 · A4 试印',29.5,14,3.9,ink,true)
  text(title,72,14,3.45,muted,false,'left',W-155)
  text('图框  '+mm(w)+' × '+mm(l)+' mm',W-39,14,3.25,muted,false,'right',40)
  text('1 : '+N,W-12,14,4.25,blue,true,'right',23)
  line(12,21,W-12,21,rule)

  // Marks stay outside the artwork. The labelled bottom corners on the
  // physical print remain the same references at any oblique angle.
  c.strokeStyle='#98a7bb'; c.lineWidth=.18
  c.setLineDash([1.25,1.05])
  c.strokeRect(x,y,w,l)
  c.setLineDash([])
  for (const dx of [-1,1]) for (const dy of [-1,1]){
    const px=dx<0?x:x+w,py=dy<0?y:y+l
    line(px+.4*dx,py,px+3*dx,py,ink,.28)
    line(px,py+.4*dy,px,py+3*dy,ink,.28)
  }
  const tx=x+geo.T[0]*scale, ty=y+geo.T[1]*scale
  pointer(tx,y,0,-1); pointer(tx,y+l,0,1)
  pointer(x,ty,-1,0); pointer(x+w,ty,1,0)
  for(const s of [-1,1]) {
    const px=W/2-5.6, py=(s<0?y:y+l)+s*7.1
    line(px,py-s*1.6,px,py+s*1.6,muted,.34)
    for (const dir of [-1,1]) line(px+dir*1.15,py+s*.42,px,py+s*1.6,muted,.34)
    text(s<0?'上边':'下边',px+2.8,py,3.1,muted)
  }
  text('A',Math.min(x-3.1,W/2-12),y+l+4.8,4.2,ink,true,'center')
  text('B',Math.max(x+w+3.1,W/2+12),y+l+4.8,4.2,ink,true,'center')

  const base=L-48
  line(12,base,W-12,base,rule)
  const X=geo.eye[0]*scale,Y=(geo.eye[1]-geo.length)*scale
  const metrics=[['镜头高度',h*scale],['定位点到 A',Math.hypot(X,Y)],['定位点到 B',Math.hypot(X-w,Y)]]
  metrics.forEach(([label,value],i)=>{
    const px=12+i*(W-74)/3
    text(label,px,base+6.3,3.1,muted)
    text(mm(value)+' mm',px,base+13.1,4.8,ink,true)
  })
  const start=W-62
  text('50 mm 校验尺',start,base+6.3,3.1,muted)
  line(start,base+14.5,start+50,base+14.5,ink,.36)
  for (let i=0; i<=50;i++) {
    const len = i%10===0 ? 3.7 : i%5===0 ? 2.5 : 1.4
    line(start+i,base+14.5,start+i,base+14.5-len,ink,i%10===0?.32:.17)
  }
  const move=[]
  if(Math.abs(X)>=.05) move.push((X<0?'向左 ':'向右 ')+mm(X)+' mm')
  if(Math.abs(Y)>=.05) move.push((Y<0?'向上 ':'向下 ')+mm(Y)+' mm')
  const inside=X>=0 && X<=w && Y>=-l && Y<=0
  const compact=h*scale<20 || Math.hypot(h,d)*scale<75
  const hint=compact?'拍摄受限时，可将图框、高度和距离等比放大。':inside?'定位点在图框内。':'纸张不够时可向外延伸量取。'
  const where=move.length?'从 A '+move.join('，再')+'，标出镜头正下方的定位点。'+hint:'镜头正下方的定位点与 A 重合。'
  const pitch=(Math.atan2(h,d)*180/Math.PI).toFixed(1)
  const heading=Math.abs(yaw)<.05?'朝图纸上方':'从图纸上方朝'+(yaw>0?'右':'左')+'转 '+mm(yaw)+'°'
  const steps=[
    ['打印','选择 100% 实际大小，关闭“适应纸张”。将纸平放，用直尺核对上方的 50 mm 校验尺。'],
    ['定位',where],
    ['取景',heading+'，向下俯 '+pitch+'°。左右保持水平，对准两对蓝色三角连线的交点。']
  ]
  steps.forEach(([k,v],i)=>{
    text(k,12,base+23+6.6*i,3.35,blue,true)
    text(v,23,base+23+6.6*i,3.28,ink,false,'left',W-35)
  })
  return asPDF(canvas,W,L)
}
