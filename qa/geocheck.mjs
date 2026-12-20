// Run from the project root: node qa/geocheck.mjs
// No production helpers: use a 3D pinhole camera, then intersect sight lines
// with the ground. Coordinates are metres right, toward paper bottom, and up.
import assert from 'node:assert/strict'
const sub = (a, b) => a.map((v, i) => v - b[i])
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
const unit = a => a.map(x => x / Math.hypot(...a))
const cross = ([x,y,z],[i,j,k]) => [y*k-z*j, z*i-x*k, x*j-y*i]
const square = [[0,0],[1,0],[1,1],[0,1]]
const probes = [...square, [.5,.5], [.5,0], [.5,1], [0,.5], [1,.5],
  [.037,.971], [.691,.117], [.422,.367], [.883,.738], [.2,.61], [.53,.001]]
const stats = {cases:0, rays:0, maxUvError:0, maxRelativeSizeError:0}

function verify(p, g, record=true) {
  const {width:w, length:l, T, eye, corners:c, H} = g
  assert.ok(w > 0 && l > 0 && Number.isFinite(w+l), 'Invalid sheet size')
  assert.equal(c.length, 4)
  assert.equal(H.length, 9)
  assert.ok([...H, ...T, ...eye, ...c.flat()].every(Number.isFinite), 'Non-finite geometry')
  function near(actual, expected, label, scale=1) {
    const error = Math.abs(actual-expected) / scale
    if (!(error < 2e-8)) assert.fail(label + ' got ' + actual + ', expected ' + expected + ', scaled error ' + error)
    if (record && label.startsWith('H.')) stats.maxUvError = Math.max(stats.maxUvError, error)
    if (record && label === 'locked size') stats.maxRelativeSizeError = Math.max(stats.maxRelativeSizeError, error)
  }
  near(g[p.lock], p[p.lock], 'locked size', p[p.lock])
  const angle = p.yaw * Math.PI / 180
  for (let i=0; i<2; i++) {
    const axis = c.map(q => q[i]), size = i ? l : w
    near(Math.min(...axis), 0, 'bbox min', size)
    near(Math.max(...axis), size, 'bbox max', size)
    near(T[i]-eye[i], p.d*(i ? -Math.cos(angle) : Math.sin(angle)), 'eye position', p.d)
  }
  const E = [eye[0],eye[1],p.h]
  const front = unit(sub([...T,0], E))
  const right = unit(cross([0,0,1],front))
  const down = unit(cross(right,front))
  const sensor = c.map(q => {
    const ray = sub([...q,0], E), z = dot(ray,front)
    assert.ok(z > 0, 'Corner hidden behind the camera')
    return [dot(ray,right)/z, dot(ray,down)/z]
  })
  // Measure the apparent width. Every other coordinate must agree with the
  // requested, centred rectangle in camera space, including its aspect ratio.
  const span = sensor[1][0] - sensor[0][0]
  assert.ok(span > 0, 'Left and right reversed')
  sensor.forEach(([x,y],i) => {
    near(.5+x/span, square[i][0], 'sensor u')
    near(.5+y*p.aspect/span, square[i][1], 'sensor v')
  })
  for (const [u,v] of probes) {
    const ray = front.map((f,i) => f + span*((u-.5)*right[i] + (v-.5)*down[i]/p.aspect))
    assert.ok(ray[2] < 0, 'Viewing ray reaches or crosses horizon')
    const [x,y] = E.map((e,i) => e - ray[i]*p.h/ray[2])
    const row = i => H[i]*x + H[i+1]*y + H[i+2]
    near(row(0)/row(6), u, 'H.u')
    near(row(3)/row(6), v, 'H.v')
  }
  if (record) { stats.cases++; stats.rays += probes.length }
}

// An exact 3:4:5 triangle and a unit-width, half-height virtual sensor.
const ref = {d:3,h:4,yaw:0,aspect:2,lock:'width',width:80/13,length:25/13+25/19}
const sample = {width:ref.width,length:ref.length,T:[40/13,25/13],eye:[40/13,64/13],
  corners:[[0,0],[80/13,0],[40/13+40/19,ref.length],[40/13-40/19,ref.length]],
  H:[1,-.3,0,0,1.3,0,0,-.6,80/13]}
verify(ref,sample,false)
assert.throws(() => verify(ref,{...sample,H:[1,-.299,0,...sample.H.slice(3)]},false),/H\.u/)
assert.throws(() => verify(ref,{...sample,eye:[40/13+.01,64/13]},false),/eye position/)
assert.throws(() => verify({...ref,aspect:1.99},sample,false),/sensor v/)
if (process.argv.includes('--self-test')) {
  console.log('Reference camera passed, 3 deliberately incorrect examples rejected.')
} else {
  const {makeGeo} = await import('../src/geo.mjs')
  function test(input) {
    const p = {...input}
    try { verify(p, makeGeo({...p})) }
    catch(e) { console.error('Reproduce with makeGeo(' + JSON.stringify(p) + ')'); throw e }
  }
  test(ref)
  for (const lock of ['width','length']) {
    for (const yaw of [0, .00001, -.00001, 30, -45, 60, -89.999, 90, -90, 140, 180, -180]) {
      for (const [width,length,d,h,aspect] of [[3,6,3,1.6,1.5], [10,.12,20,.25,.4],
        [.12,15,.35,4,4], [10,12,35,.3,5], [8,12,15,.45,.15], [.2,.3,20,1,1]]) {
        test({lock,yaw,width,length,d,h,aspect})
      }
    }
  }
  let seed = 0x534e4150
  const random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 2**32
  const range = (lo,hi) => lo*(hi/lo)**random()
  for (let i=0; i<3000; i++) test({lock:i%2?'width':'length', yaw:360*random()-180,
    d:range(.5,25), h:range(.3,5), width:range(.16,15),length:range(.16,15),aspect:range(.2,5)})
  console.log('Independent camera checks passed', stats)
}
