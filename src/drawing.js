import {clamp,dist} from './geo.mjs'
export function diagram(g) {
  const a=clamp(g.pitch,15,44)*Math.PI/180,full=Math.min(167/Math.cos(a),63/Math.sin(a))
  const x=129-Math.cos(a)*full*.48, y=81-Math.sin(a)*full, end=x+Math.cos(a)*full
  const r=Math.min(41,full*.32)
  const sy=(81-y)/65
  return `<svg viewBox="0 0 310 110" aria-hidden="true">
    <defs>
      <linearGradient id="fan" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#5385ff" stop-opacity=".18"/>
        <stop offset="100%" stop-color="#719aff" stop-opacity=".05"/>
      </linearGradient>
      <pattern id="pts" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".7" fill="#d8e2fa"/></pattern>
    </defs>
    <rect width="310" height="110" fill="url(#pts)"/>
    ${g.pitch<15||g.pitch>44?'<text x="298" y="15" font-size="10" text-anchor="end" fill="#6d7a99">示意图</text>':''}
    <path d="M13 81H295" stroke="#aabbe3" stroke-width="1.1"/>
    <path d="M${x} ${y}L${end-31} 81H${end+55}Z" fill="url(#fan)"/>
    <path d="M${x} ${y}H${x+Math.max(85,full*Math.cos(a))}" stroke="#a1b1d7" stroke-dasharray="3 3"/>
    <path d="M${x} ${y}l${r} 0A${r} ${r} 0 0 1 ${x+Math.cos(a)*r} ${y+Math.sin(a)*r}Z" fill="#dae5ff"/>
    <path d="M${x+r} ${y}A${r} ${r} 0 0 1 ${x+Math.cos(a)*r} ${y+Math.sin(a)*r}" stroke="#3a6bff" fill="none"/>
    <path d="M${x} ${y}V81" stroke="#829dd9" stroke-dasharray="3 3"/>
    <g transform="translate(${x} 81) scale(${Math.max(.32,sy)})">
      <g fill="#283a63" transform="translate(-5 -65)">
        <path d="M-5 -2Q-6 -7 0 -7Q5 -7 5 -3L5 -1L6 1Q7 2 5 2L5 4Q4 5 2 5L2 9L-4 8L-3 3Z"/>
        <path d="M-5 6Q1 4 4 9L5 19L4 30L-7 30L-7 21L-8 17Q-9 10 -5 6Z"/>
        <path d="M-7 28L4 28L5 41L4 60L8 63Q10 65 7 65L0 65L-1 48L-3 39L-4 49L-7 62L-4 63Q-2 65 -6 65H-12L-9 47Z"/>
        <path d="M-2 11L-1 24L3 35" stroke="#455b82" stroke-width="4" stroke-linecap="round" fill="none"/>
      </g>
    </g>
    <path d="M${x} ${y}L${end} 81" stroke="#2c5bf6" stroke-width="1.6"/>
    <path d="M${end-37} 81l16 -7h72l-12 7Z" fill="#6490fa" fill-opacity=".3" stroke="#2c5bf6" stroke-width="1.1"/>
    <path d="M${end-37} 81h76" stroke="#2c5bf6" stroke-width="2.5"/>
    <circle cx="${x}" cy="${y}" r="2.3" fill="#2c5bf6"/>
    <circle cx="${end}" cy="81" r="3.6" fill="#2c5bf6" stroke="white" stroke-width="1.2"/>
    <g stroke-width="1">
      <path d="M${x-22} ${y}V81m-3 -3l3 3 3-3M${x-25} ${y+3}l3 -3 3 3" stroke="#849acf" fill="none"/>
      <path d="M${x} 94H${end}m-4 -3l4 3 -4 3M${x+4} 91l-4 3 4 3" stroke="#849acf" fill="none"/>
    </g>
    <g font-family="Segoe UI,Arial,sans-serif" font-weight="600" font-size="12" fill="#2c5bf6">
     <text x="${x+r+8}" y="${y+clamp(a*17,2,16)}">${g.pitch.toFixed(1)}°</text>
     <rect x="${(x+end)/2-23}" y="85" width="46" height="17" fill="#f4f7fe"/>
     <text text-anchor="middle" x="${(x+end)/2}" y="98">${g.d.toFixed(2)} m</text>
     <text text-anchor="middle" transform="translate(${x-29},${(81+y)/2}) rotate(-90)">${g.h.toFixed(2)} m</text>
    </g>
    </svg>`
}
export function dimensions(proj,g){
  const [x,y,w,h]=proj.rect
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" stroke="#7382a0" stroke-width="1" fill="none" />
  <g fill="none" stroke="#6a7f9c" stroke-width="1">
    <path d="M${x} ${y-21}v11m0 -5h${w}m0 -6v11M${x+w+10} ${y}h11m-5 0v${h}m-6 0h11"/>
  </g>
  <g font-size="12.5" font-weight="600" text-anchor="middle" fill="#485672">
  <g transform="translate(${x+w/2} ${y-15})"><rect x="-40" y="-11" width="80" height="22" fill="#f1f3f8"/><text y="4">${g.width.toFixed(3)} m</text></g>
  <g transform="translate(${x+w+16} ${y+h/2})rotate(90)"><rect x="-40" y="-11" width="80" height="22" fill="#f1f3f8"/><text y="4">${g.length.toFixed(3)} m</text></g>
  <text x="${x}" y="${y+h+17}">A</text><text x="${x+w}" y="${y+h+17}">B</text>
  </g>`
}
export const mm=x=>(x*1000).toFixed(1).replace(/\.0$/,'')
const toSide=(v,a,b)=>Math.abs(v)<.00005?'0':(v<0?a:b)+' '+mm(Math.abs(v))
function measurements(g){
 const {width:w,length:l,eye:e,T}=g
 return [
  ['成品宽 × 长',mm(w)+' × '+mm(l)+' mm'],
  ['镜头离地',mm(g.h)+' mm'],
  ['俯角 / 水平偏角',g.pitch.toFixed(2)+'°  /  '+g.yaw.toFixed(1)+'°'],
  ['站位 P 到 A',mm(dist(e,[0,l]))+' mm'],
  ['站位 P 到 B',mm(dist(e,[w,l]))+' mm'],
  ['从 A 找站位 P',toSide(e[0],'向左','向右')+'，'+toSide(e[1]-l,'向上','向下')+' mm'],
  ['从 A 找瞄准点 T','向右 '+mm(T[0])+'，向上 '+mm(l-T[1])+' mm']
 ]
}
export function mapSheet(g,name,plan){
  const c=document.createElement('canvas')
  c.width=1500;c.height=1190
  const ctx=c.getContext('2d');ctx.scale(2,2)
  const ink='#17233a',blue='#2c5bf6',gray='#60708a',line='#d8e0ee'
  function txt(s,x,y,sz=14,color=ink,bold=false,align='left',max=670){
    ctx.fillStyle=color;ctx.font=(bold?'600 ':'')+sz+'px "Segoe UI","Microsoft YaHei",sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(s,x,y,max)
  }
  function path(pts,color,w=1,dash=[],fill){
    ctx.beginPath();for(const p of pts)ctx.lineTo(...p)
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([])
  }
  ctx.fillStyle='#fff';ctx.fillRect(0,0,750,595)
  txt('立境',28,35,22,blue,true);txt('铺装定位图',94,36,19,ink,true)
  txt(name,722,36,16,gray,false,'right',470)
  path([[28,65],[722,65]],line)
  const {width:w,length:l,eye:e,T}=g
  const x0=Math.min(0,e[0]),x1=Math.max(w,e[0]),y0=Math.min(0,e[1]),y1=Math.max(l,e[1])
  const k=Math.min(275/(x1-x0),318/(y1-y0))
  const at=([x,y])=>[192+k*(x-(x1+x0)/2),279+k*(y-(y1+y0)/2)]
  const A=at([0,l]),B=at([w,l]),P=at(e),Q=at(T)
  ctx.fillStyle='#f5f8fc';ctx.fillRect(24,82,338,397)
  path([[0,0],[w,0],[w,l],[0,l]].map(at),'#7c8ea7',1,[],'#fff')
  path(g.corners.map(at),blue,1.5,[],'#e1eaff')
  if(plan?.tiles.length>1){
    for(const t of plan.tiles.slice(1))path([at([t.xM,0]),at([t.xM,l])],'#7c8ea7',1,[3,2])
  }
  path([A,P,B],'#617c9c',1,[4,3]);path([P,Q],blue,1.6)
  for(const [a,label,dx,dy,col] of [[A,'A',-11,10,ink],[B,'B',11,10,ink],[Q,'T',11,-11,blue],[P,'P',0,17,blue]]){
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(...a,4.5,0,Math.PI*2);ctx.fill();txt(label,a[0]+dx,a[1]+dy,14,col,true,'center')
  }
  const rows=measurements(g)
  rows.forEach(([key,value],i)=>{
    let y=103+i*53
    txt(key,386,y,13,gray)
    txt(value,386,y+24,16,i>2?blue:ink,true,'left',335)
  })
  txt('左下角 A    ·    右下角 B    ·    站位 P    ·    瞄准点 T',28,509,14,ink,true)
  txt('按标注尺寸铺贴，保留透明留边。先用卷尺从 A、B 找到 P，再按方向核对位置。',28,541,14,gray)
  txt('把镜头放在 P 正上方，保持画面水平，对准 T。蓝色区域为原画四角范围，不是裁切线。',28,566,14,gray)
  return c
}
export function guideText(g,name,plan,dpi,overlap,source){
 const rows=measurements(g).map(p=>p.join('   ')).join('\r\n')
 return '\ufeff'+`立境   /   ${name}   /   铺装说明
以下尺寸均按实际地面计算。以图片上边为上方，左下角 A，右下角 B。
${rows}
站位到瞄准点的水平距离   ${mm(g.d)} mm
拍全原画所需最小取景角度   水平 ${(360*Math.atan(g.span/2)/Math.PI).toFixed(2)}°   垂直 ${(360*Math.atan(g.span/g.aspect/2)/Math.PI).toFixed(2)}°

喷绘文件   ${plan.w} × ${plan.h} 像素   /   ${dpi} DPI   /   透明 PNG
原图   ${source.width} × ${source.height} 像素。输出像素增多不会增加原图细节。
从左向右铺，共 ${plan.tiles.length} 幅，相邻两幅重叠 ${plan.tiles.length>1?mm(overlap):0} mm。
编号    起点距左边 mm    单幅宽 × 长 mm    像素
${plan.tiles.map(t=>String(t.index).padStart(2,'0')+'    '+mm(t.xM)+'    '+mm(t.widthM)+' × '+mm(g.length)+'    '+t.w+' × '+t.h).join('\n')}

按单幅标注的宽度和长度等尺寸输出。不要缩放到纸张、镜像或自动裁去透明边。文件不含底色、出血和裁切线。
先在平整场地按矩形外框定位并核对边长，所有分幅的上边对齐，按重叠图案拼合。异形裁切前，请先保留定位标记。
P 是眼睛或镜头在地面的投影。用到 A、B 的距离交会，按方向排除镜像位置。把镜头置于 P 正上方，对准 T，保持相机水平无侧倾。
建议先试印核对清晰度、色彩及透明区域。仅用于获准的安全展示场地，勿在行车道上制造视觉障碍。`.replace(/\r?\n/g,'\r\n')
}
