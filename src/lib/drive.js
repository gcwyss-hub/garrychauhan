// The driving in the parking game. Metres and seconds. x is toward the camera side of the lot, z runs along the parked row.
import { SPOT, ROWX } from './lot.js'
export const CAR = { half: 2.2, side: 0.93, wheelbase: 2.64, lock: 0.62, top: 6.5, back: 3.2 }
export const TARGET = { x: ROWX, z: -2 * SPOT, half: 2.72, side: 1.32 }
export const PENALTY = 2
const BOX = { x0: -21.6, x1: 6, z0: -19, z1: 19 }, clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const parked = [-5, -4, -3, -1, 0, 1, 2, 4, 5].map(i => ({ x: ROWX, z: i * SPOT, h: 0 })), POLE = { x: -14.2, z: -16.4, r: 0.25 }

export const start = () => ({ x: -9.6, z: 7.2, h: -Math.PI / 2, v: 0, steer: 0, roll: 0, time: 0, bumps: 0, going: false, still: 0, done: false, hit: 0 })
export const corners = (c, half = CAR.half, side = CAR.side) => [[half, side], [half, -side], [-half, -side], [-half, side]].map(([a, b]) => [c.x + a * Math.cos(c.h) - b * Math.sin(c.h), c.z + a * Math.sin(c.h) + b * Math.cos(c.h)])

// two boxes touch unless some side has daylight between them
function touch(a, b) {
  for (const h of [a.h, b.h]) for (const [ux, uz] of [[Math.cos(h), Math.sin(h)], [-Math.sin(h), Math.cos(h)]]) {
    const run = p => { const d = p.map(([x, z]) => x * ux + z * uz); return [Math.min(...d), Math.max(...d)] }, [a0, a1] = run(corners(a)), [b0, b1] = run(corners(b))
    if (a1 < b0 || b1 < a0) return false
  }
  return true
}
// the end of the lot: there is nothing to see there, so it only stops the car
export const edge = c => corners(c).some(([x, z]) => x < BOX.x0 || x > BOX.x1 || z < BOX.z0 || z > BOX.z1)
export const blocked = c => edge(c) || bumped(c)
function bumped(c) {
  const dx = POLE.x - c.x, dz = POLE.z - c.z, a = clamp(dx * Math.cos(c.h) + dz * Math.sin(c.h), -CAR.half, CAR.half), b = clamp(-dx * Math.sin(c.h) + dz * Math.cos(c.h), -CAR.side, CAR.side)
  if (Math.hypot(c.x + a * Math.cos(c.h) - b * Math.sin(c.h) - POLE.x, c.z + a * Math.sin(c.h) + b * Math.cos(c.h) - POLE.z) < POLE.r) return true
  return parked.some(o => Math.abs(o.x - c.x) < 5.5 && Math.abs(o.z - c.z) < 5.5 && touch(c, o))
}
const LINE = 0.16   // a corner may sit on the line, like in real life
export const inSpot = c => corners(c).every(([x, z]) => Math.abs(x - TARGET.x) < TARGET.half + LINE && Math.abs(z - TARGET.z) < TARGET.side + LINE)
// stopped with most of the car in the spot, but a corner still out
export const almost = c => !c.done && !inSpot(c) && Math.abs(c.v) < 0.12 && Math.abs(c.x - TARGET.x) < 1.9 && Math.abs(c.z - TARGET.z) < 1
export const score = c => c.time + c.bumps * PENALTY

// one small step. input: gas -1 (back) to 1 (go), steer -1 (left) to 1 (right)
export function step(c, input, dt) {
  if (c.done) return c
  const gas = clamp(input.gas || 0, -1, 1), want = clamp(input.steer || 0, -1, 1) * CAR.lock
  if (gas) c.going = true
  if (c.going) c.time += dt
  c.hit = Math.max(0, c.hit - dt)
  c.steer += clamp(want - c.steer, -2.6 * dt, 2.6 * dt)
  if (gas) { const against = gas * c.v < 0; c.v += gas * (against ? 9 : 3.4) * dt } else c.v -= clamp(c.v, -4.2 * dt, 4.2 * dt)
  c.v = clamp(c.v, -CAR.back, CAR.top * (1 - 0.35 * Math.abs(c.steer) / CAR.lock))
  // the wheels steer at the front, so the back of the car follows
  const old = { x: c.x, z: c.z, h: c.h }, rear = [c.x - Math.cos(c.h) * CAR.wheelbase / 2, c.z - Math.sin(c.h) * CAR.wheelbase / 2]
  c.h += c.v / CAR.wheelbase * Math.tan(c.steer) * dt
  c.x = rear[0] + Math.cos(old.h) * c.v * dt + Math.cos(c.h) * CAR.wheelbase / 2; c.z = rear[1] + Math.sin(old.h) * c.v * dt + Math.sin(c.h) * CAR.wheelbase / 2; c.roll += c.v * dt / 0.36
  if (bumped(c)) { Object.assign(c, old); if (Math.abs(c.v) > 0.5 && !c.hit) { c.bumps++; c.hit = 0.7 } c.v *= -0.28 }
  else if (edge(c)) { Object.assign(c, old); c.v = 0 }
  c.still = inSpot(c) && Math.abs(c.v) < 0.12 && !gas ? c.still + dt : 0
  if (c.still > 0.3) { c.done = true; c.time -= c.still; c.v = 0 }
  return c
}
