export const rad = Math.PI/180
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export const M=(A,B)=>A.map((_,i)=>{
  const j=i%3,k=i-j
  return A[k]*B[j]+A[k+1]*B[3+j]+A[k+2]*B[6+j]
})
export function inverse([a,b,c,d,e,f,g,h,i]) {
  const m=[e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d]
  const det=a*m[0]+b*m[3]+c*m[6]
  return m.map(x=>x/det)
}
export function at(H,x,y){
  const z=x*H[6]+y*H[7]+H[8]
  return [(x*H[0]+y*H[1]+H[2])/z,(x*H[3]+y*H[4]+H[5])/z]
}
// Planar coordinates in metres. +x goes right and +y towards paper bottom.
// Map ground to pinhole view at unit focal length, with y down in the image.
export function camera([tx,ty],yaw,pitch,S) {
  const sn=Math.sin(yaw*rad),cs=Math.cos(yaw*rad),sa=Math.sin(pitch*rad),ca=Math.cos(pitch*rad)
  return M([cs,sn,0,-sa*sn,sa*cs,0,ca*sn,-ca*cs,S],[1,0,-tx,0,1,-ty,0,0,1])
}
export function makeGeo({width,length,lock,d,h,yaw,aspect}) {
  const pitch=Math.atan2(h,d)/rad, S=Math.hypot(h,d),sa=h/S,ca=d/S
  const s=Math.sin(yaw*rad), c=Math.cos(yaw*rad)
  // q = half-height on the sensor in units of the horizon offset.
  // 0<q<1 puts every ray below the horizon. Nested rectangles guarantee
  // a monotone extent along *either* ground axis, including oblique views.
  const size=lock==='length'?length:width
  function footprint(q){
    const top=q*S/(ca*(1-q)),bot=-q*S/(ca*(1+q))
    const corners=[[-1,top],[1,top],[1,bot],[-1,bot]].map(([sign,z])=>{
      const x=sign*aspect*sa*Math.abs(z)
      return [c*x+s*z,s*x-c*z]
    })
    const X=corners.map(p=>p[0]),Y=corners.map(p=>p[1])
    const l=Math.min(...X),t=Math.min(...Y)
    return {width:Math.max(...X)-l,length:Math.max(...Y)-t,T:[-l,-t],eye:[-l-d*s,-t+d*c],corners:corners.map(([x,y])=>[x-l,y-t])}
  }
  let lo=0,hi=1
  for(let k=0;k<62;k++){
    const q=(lo+hi)*.5
    if(footprint(q)[lock]<size)lo=q
    else hi=q
  }
  const q=(hi+lo)*.5,g=footprint(q),span=2*q*h/d*aspect
  const H=M([1/span,0,.5,0,aspect/span,.5,0,0,1],camera(g.T,yaw,pitch,S))
  return {...g,H,pitch,S,span,yaw,aspect,h,d}
}
export const dist=(a,b)=>Math.hypot(a[0]-b[0], a[1]-b[1])
