import {paint} from './proof.js'

// Axis zero is corner A on site, rather than the top-left pixel. Round only
// the dimensions displayed to the painter. Each grid line uses exact metres.
export function makeGrid({geo,source,name,step}) {
  const w=geo.width, h=geo.length
  if(!Number.isFinite(step)||step<=0) throw new Error('请填写有效的方格边长。')
  if(Math.max(w,h)/step>80.000001) throw new Error('方格过密，请增大方格边长。')
  const ink='#172235', muted='#536276', blue='#315bfa', pale='#cbd5e3'
  const scale=Math.min(2560/w,2380/h)
  const canvas=document.createElement('canvas')
  const W=canvas.width=Math.max(1800,Math.round(w*scale+440))
  const H=canvas.height=Math.max(1040,Math.round(h*scale+620))
  const x0=(W-w*scale)/2, y0=(H-h*scale)/2, x1=W-x0, y1=H-y0
  const c=canvas.getContext('2d',{alpha:false})
  c.fillStyle='white'; c.fillRect(0,0,W,H)
  paint(c,source,geo,x0,y0,scale,1,1)
  const mm=v=>String(Math.round(v*10000)/10)
  const cells=length=>Math.max(1,Math.ceil((length-.0000499999)/step))
  const cols=cells(w), rows=cells(h)
  function label(value,x,y,size,color=ink,bold=false,align='left',max=W) {
    c.font=(bold?'bold ':'')+size+'px Arial,"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif'
    c.fillStyle=color; c.textBaseline='middle'; c.textAlign=align
    c.fillText(value,x,y,max)
  }
  function line(a,b,x,y,color,width) {
    c.beginPath(); c.moveTo(a,b); c.lineTo(x,y)
    c.strokeStyle=color; c.lineWidth=width; c.stroke()
  }
  const title=Array.from(String(name||'未命名作品').replace(/[\r\n\t]+/g,' '))
  const limit=Math.floor((W-655)/42)
  label('立境',68,77,62,blue,true)
  line(230,48,230,106,pale,3)
  label('现场手绘参考',266,77,50,ink,true)
  label(title.length>limit?title.slice(0,limit-1).join('')+'…':title.join(''),W-68,77,42,muted,false,'right',W-655)
  line(68,139,W-68,139,pale,3)
  label('成品宽 × 长',68,202,36,muted)
  label(mm(w)+' × '+mm(h)+' mm',273,202,39,ink,true,'left',W*.44-255)
  label('每格边长',W*.48,202,36,muted)
  label(mm(step)+' mm',W*.48+168,202,39,blue,true,'left',W*.23-145)
  label(cols+' 列  ×  '+rows+' 行',W-68,202,38,ink,true,'right')

  function axis(isX,length,n) {
    const spacing=step*scale, span=length*scale
    // Keep numbers legible while still drawing every line on dense sheets.
    const gap=isX?Math.max(110,mm(length).length*19+28):58
    const skip=[1,2,5,10,20,25,40,80].find(k=>k*spacing>=gap)||80
    for(let i=0;i<=n;i++){
      const edge=i===0||i===n
      const offset=i===n?span:i*spacing
      const value=mm(i===n?length:i*step)
      const annotated=edge || (i%skip===0 && span-offset>=gap)
      const major=i%5===0
      const x=isX?x0+offset:x0, y=isX?y0:y1-offset
      const ex=isX?x:x1, ey=isX?y1:y
      if(!edge){
        // Paired strokes leave the construction lines visible against both
        // pale concrete and black cutouts while preserving the illustration.
        line(x,y,ex,ey,'rgba(255,255,255,.74)',major?5:3.8)
        line(x,y,ex,ey,major?'rgba(40,78,164,.78)':'rgba(31,50,83,.58)',major?2.8:1.7)
      }
      const tick=annotated?18:10, tint=edge?blue:muted
      const stroke=annotated?3:2
      if(isX){
        line(x,y0-tick,x,y0,tint,stroke)
        line(x,y1,x,y1+tick,tint,stroke)
        if(!annotated) continue
        const align=span<gap?(i===0?'right':'left'):'center'
        label(value,x,y0-49,33,tint,edge,align)
        if(span>=gap) label(value,x,y1+49,33,tint,edge,'center')
      } else {
        line(x0-tick,y,x0,y,tint,stroke)
        line(x1,y,x1+tick,y,tint,stroke)
        if(!annotated||(!i&&span<gap)) continue
        label(value,x0-32,y,33,tint,edge,'right',163)
        label(value,x1+32,y,33,tint,edge,'left',163)
      }
    }
  }
  axis(true,w,cols)
  axis(false,h,rows)
  c.strokeStyle=ink; c.lineWidth=3.2
  c.strokeRect(x0,y0,x1-x0,y1-y0)
  for (const [x,dir,letter] of [[x0,-1,'A'],[x1,1,'B']]) {
    c.beginPath(); c.arc(x,y1,7,0,2*Math.PI); c.fillStyle=blue; c.fill()
    label(letter,x+dir*126,y1+54,47,blue,true,'center')
  }

  const lastW=mm(w-(cols-1)*step),lastH=mm(h-(rows-1)*step)
  line(68,H-184,W-68,H-184,pale,3)
  label('放线',68,H-123,37,blue,true)
  label('以左下角 A 为起点，向右量到 B，向上量长度。按格描绘，辅助线不入画。',175,H-123,36,ink,false,'left',W-245)
  label('边格',68,H-61,37,blue,true)
  label('最右一列宽 '+lastW+' mm，最上一行高 '+lastH+' mm。刻度单位为毫米，以标注尺寸为准。',175,H-61,36,ink,false,'left',W-245)
  return canvas
}
