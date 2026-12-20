import {M,inverse,at,camera,clamp} from './geo.mjs'
export function projection(g,view,W,H) {
  const mobile=W<620, py=H*.5+2,px=W*.5
  let z=view.zoom, mx=px+view.pan[0],my=py+view.pan[1]
  if(view.mode==='ground'){
    const scale=Math.max(.000001,Math.min((W-(mobile?100:172))/g.width,(H-(H<470?162:216))/g.length)*z)
    const x=mx-g.width*scale/2,y=my-g.length*scale/2
    return {G:[1/scale,0,-x/scale,0,1/scale,-y/scale,0,0,1],rect:[x,y,g.width*scale,g.length*scale],scale}
  }
  if(view.mode==='orig'){
    const w=z*Math.min(W*.82,(H-(H<470?118:160))*g.aspect),h=w/g.aspect
    return {rect:[mx-w/2,my-h/2,w,h]}
  }
  const angle=g.yaw+view.turn, pitch=clamp(g.pitch+view.lift,.5,89.8)
  // Move round the aim point. For wide prints keep the most distant corners in front.
  let C=camera(g.T,angle,pitch,g.S)
  const depth=Math.min(...g.corners.map(([x,y])=>C[6]*x+C[7]*y+C[8]))
  if(depth<g.S*.12) C[8]+=g.S*.12-depth
  const box=g.corners.map(p=>at(C,...p)),ex=Math.max(...box.map(p=>Math.abs(p[0]))),ey=Math.max(...box.map(p=>Math.abs(p[1])))
  let f=Math.min(W*(mobile?.86:.78)/(2*ex), (H-(H<470?114:174))/(2*ey))*z
  if(view.lens)f=W*.5/Math.tan(view.lens*Math.PI/360)*z
  const G=inverse(M([f,0,mx,0,f,my,0,0,1],C))
  return {G,angle,pitch}
}
function makeGL(canvas){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true})
  if(!gl)return
  function shader(type,code){
    const s=gl.createShader(type)
    gl.shaderSource(s, '#version 300 es\n'+code);gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    return s
  }
  const p=gl.createProgram()
  gl.attachShader(p,shader(gl.VERTEX_SHADER,`
    void main(){
      vec2 t=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
      gl_Position=vec4(t,0.,1.);
    }`))
  gl.attachShader(p,shader(gl.FRAGMENT_SHADER,`
    precision highp float;
    uniform mat3 G, U;
    uniform float flatMode,kind,shadows,rho;
    uniform vec4 bound;
    uniform vec2 res;
    uniform sampler2D art,stone,shade;
    out vec4 frag;
    void main(){
      vec2 s=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/rho;
      vec3 q=G*vec3(s,1.0);
      vec2 xy=q.xy/max(.000001,q.z);
      vec3 v=U*vec3(s,1.0);
      vec2 uv=v.xy/max(.000001,v.z);
      vec2 edge=min(uv,1.-uv);
      vec4 a=texture(art,uv);
      a*=smoothstep(-.5,.5,min(edge.x/max(1.e-8,fwidth(uv.x)),edge.y/max(1.e-8,fwidth(uv.y))));
      if(v.z<=0.||q.z<=0.)a=vec4(0.);
      vec3 col;
      if(flatMode>.5){
        float t=mod(floor(s.x/10.)+floor(s.y/10.),2.);
        col=vec3(.986-.047*t);
        if(any(lessThan(s,bound.xy))||any(greaterThan(s,bound.xy+bound.zw))){
          float spot=1.-smoothstep(.65,1.14,length(mod(s+10.,20.)-10.));
          col=vec3(.945,.953,.97)-spot*.095;a=vec4(0.);
        }
      } else {
        col=texture(stone,xy/(kind<.5?2.45:1.7)+vec2(.085,.062)).rgb;
        if(kind<.5)col=mix(col*vec3(.99,1.,1.017),vec3(.81,.808,.802),.12);
        else if(kind>1.5)col=vec3(.835,.844,.862);
        if(q.z<=0.) col=vec3(.83,.855,.88);
      }
      col=a.rgb+col*(1.-a.a);
      if(flatMode<.5){
        vec2 st=s*rho/res;
        float sh=(1.-texture(shade,st).r)*shadows;
        col*=1.-vec3(.58,.53,.435)*sh;
        col*=1.045-.16*dot(st-.5,st-.5);
      }
      frag=vec4(col,1.);
    }`))
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p))
  gl.useProgram(p)
  const loc=k=>gl.getUniformLocation(p,k),cache=[]
  function bind(img,i,key,repeat=false){
    if(cache[i]?.img===img)return
    if(cache[i])gl.deleteTexture(cache[i].tex)
    const tex=gl.createTexture()
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
    const max=Math.min(8192,gl.getParameter(gl.MAX_TEXTURE_SIZE))
    let src=img
    if(Math.max(img.width,img.height)>max){
      const c=document.createElement('canvas'),k=max/Math.max(img.width,img.height)
      c.width=Math.max(1,Math.round(k*img.width));c.height=Math.max(1,Math.round(k*img.height))
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);src=c
    }
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.uniform1i(loc(key),i); cache[i]={img,tex}
  }
  function mat(k,m){gl.uniformMatrix3fv(loc(k),false,new Float32Array([m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]]))}
  return ({G,U,rect,flat,kind,shadows,source,stone,shade,rho})=>{
    gl.viewport(0,0,canvas.width,canvas.height)
    bind(source,0,'art');bind(stone,1,'stone',true);bind(shade,2,'shade')
    mat('G',G);mat('U',U)
    gl.uniform2f(loc('res'),canvas.width,canvas.height);gl.uniform4f(loc('bound'),...rect)
    for(const [k,v] of Object.entries({kind,rho,shadows:+shadows,flatMode:+flat}))gl.uniform1f(loc(k),v)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
}
// CPU fallback for browsers without hardware acceleration.
function makeCPU(canvas){
  const cache=new WeakMap(),ctx=canvas.getContext('2d')
  function pixels(img){
    if(!cache.has(img)){
      const c=document.createElement('canvas'),s=Math.min(1,2400/Math.max(img.width,img.height))
      c.width=Math.max(1,img.width*s);c.height=Math.max(1,img.height*s)
      const x=c.getContext('2d');x.drawImage(img,0,0,c.width,c.height)
      cache.set(img,x.getImageData(0,0,c.width,c.height))
    }
    return cache.get(img)
  }
  return ({G:A,U:B,rect:[l,t,r,b],flat,kind,shadows,source,stone,shade,rho})=>{
    const im=pixels(source),f=pixels(stone),mask=pixels(shade),W=canvas.width,H=canvas.height,out=ctx.createImageData(W,H),s=out.data,m=kind?1.7:2.45
    for(let i=0;i<H;i++){
      const y=(i+.5)/rho, si=Math.floor(y*rho/H*mask.height)*mask.width
      for(let j=0;j<W;j++){
        const x=(j+.5)/rho,k=(i*W+j)*4, D=A[6]*x+A[7]*y+A[8],L=B[6]*x+B[7]*y+B[8]
        const u=(B[0]*x+B[1]*y+B[2])/L,v=(B[3]*x+B[4]*y+B[5])/L
        const a=4*((v*im.height|0)*im.width+(u*im.width|0))
        const op=L>0&&D>0&&u>=0&&u<1&&v>=0&&v<1?im.data[a+3]/255:0
        let fi=0,light=1,bg=0
        if(flat)bg=(x>=l&&x<=l+r&&y>=t&&y<=t+b)?251-12*((Math.floor(x/10)+Math.floor(y/10))%2):242
        else{
          const p=(A[0]*x+A[1]*y+A[2])/(D*m)+.085,q=(A[3]*x+A[4]*y+A[5])/(D*m)+.062
          fi=4*(((p-Math.floor(p))*f.width|0)+((q-Math.floor(q))*f.height|0)*f.width)
          if(kind===2||D<=0)bg=215
          light=1.045-.16*((j/W-.5)**2+(i/H-.5)**2)-(shadows?.50*(1-mask.data[4*(si+Math.floor(j/W*mask.width))]/255):0)
        }
        for(let n=0;n<3;n++)s[k+n]=(op*(op?im.data[a+n]:0)+(1-op)*(bg||f.data[fi+n]))*light
        s[k+3]=255
      }
    }
    ctx.putImageData(out,0,0)
  }
}
export function renderer(canvas,reload){
  let draw
  try{draw=makeGL(canvas)}catch(e){console.warn(e)}
  canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
  canvas.addEventListener('webglcontextrestored',()=>{draw=makeGL(canvas);reload()})
  const fallback=!draw
  if(fallback) draw=makeCPU(canvas)
  return (g,view,source,assets,W,H)=>{
    const rho=Math.min(2,Math.max(1,window.devicePixelRatio),Math.sqrt((fallback?1.6e6:6e6)/(W*H)))
    if(canvas.width!==Math.round(W*rho))canvas.width=Math.round(W*rho)
    if(canvas.height!==Math.round(H*rho))canvas.height=Math.round(H*rho)
    const proj=projection(g,view,W,H)
    const {G=[1,0,0,0,1,0,0,0,1],rect=[0,0,0,0]}=proj
    const [l,t,w,h]=rect
    const U=view.mode==='orig'?[1/w,0,-l/w,0,1/h,-t/h,0,0,1]:M(g.H,G)
    draw({G,U,rect,flat:view.mode!=='live',kind:view.kind,shadows:view.shadows,source,stone:view.kind===1?assets.asphalt:assets.floor,shade:assets.shade,rho})
    return proj
  }
}
