(function () {
'use strict';
const ES = window.EnemySystem;
if (!ES || typeof ES.registerType !== 'function') return;
const { rand, clamp, dist, lerp, stepAngle } = ES.utils;
const TAU = Math.PI * 2;
function hs(a, b) { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }
const TUNE = {
hp: 520, armor: 0.2, radius: 28, detectRange: 340, loseRange: 470, slamRange: 88,
chaseSpeed: 74, patrolSpeed: 34, rageAt: 0.5, rageBoost: 1.34,
slamWindup: 0.46, slamWindupRage: 0.38, slamHit: 0.22, slamCd: 0.95, slamRadius: 104, slamDmg: 26, slamSlow: 2.2,
throwWindup: 0.42, throwWindupRage: 0.34, throwRelease: 0.18, throwCd: 2.4, throwCdRage: 1.5,
throwSpeed: 470, throwFlightMin: 0.4, throwFlightMax: 0.85, throwDmg: 22, throwSlow: 2.8, throwRange: 380,
shardCountSlam: 16, shardCountThrow: 10, shardMin: 55, shardMax: 210, shardRadius: 22, shardDmg: 9, shardSlow: 1.4
};
const projectiles = [];
const shockwaves = [];
const iceSpikes = [];
const iceShards = [];
const shardHitKeys = new Map();
const slowByPlayer = new Map();
let fxSeq = 0;
const seenFxSeq = new Set();

function isHostSafe() {
return typeof ES.isHost === 'function' ? !!ES.isHost() : true;
}
function rememberSeq(key) {
if (!key) return false;
if (seenFxSeq.has(key)) return true;
seenFxSeq.add(key);
if (seenFxSeq.size > 256) {
const first = seenFxSeq.values().next().value;
seenFxSeq.delete(first);
}
return false;
}
function isFiniteNum(v) {
return typeof v === 'number' && isFinite(v);
}
function findNearestIsland(wx, wy, maxExtra = 180) {
if (typeof islands === 'undefined' || !Array.isArray(islands)) return null;
let best = null, bestD = Infinity;
for (const isl of islands) {
if (!isl) continue;
const ip = ES.getIslandPos(isl);
const d = dist(wx, wy, ip.x, ip.y);
const limit = (isl.r || 180) + maxExtra;
if (d <= limit && d < bestD) { bestD = d; best = isl; }
}
return best;
}
function resolveIslandSafe(islId, wx, wy) {
if (islId != null && typeof ES.findIslandById === 'function') {
const byId = ES.findIslandById(islId);
if (byId) return byId;
}
if (isFiniteNum(wx) && isFiniteNum(wy)) return findNearestIsland(wx, wy);
return null;
}
function attachIslandCoords(obj, islId, x, y) {
const isl = resolveIslandSafe(islId, x, y);
const ip = isl ? ES.getIslandPos(isl) : null;
obj.islId = isl && ES.islandKey ? String(ES.islandKey(isl)) : (islId != null ? String(islId) : null);
if (ip && isFiniteNum(x) && isFiniteNum(y)) {
obj.lx = x - ip.x;
obj.ly = y - ip.y;
}
}
function resolveWorldPos(obj) {
const isl = resolveIslandSafe(obj.islId, obj.x, obj.y);
if (isl && isFiniteNum(obj.lx) && isFiniteNum(obj.ly)) {
const ip = ES.getIslandPos(isl);
return { x: ip.x + obj.lx, y: ip.y + obj.ly };
}
return { x: obj.x, y: obj.y };
}
function withWorldTransform(ctx, fn) {
const cw = typeof W === 'number' && isFinite(W) ? W : ctx.canvas.width;
const ch = typeof H === 'number' && isFinite(H) ? H : ctx.canvas.height;
const zoom = typeof ZOOM === 'number' && isFinite(ZOOM) ? ZOOM : 1;
const sh = typeof shake === 'number' && shake > 0 ? shake : 0;
ctx.save();
ctx.translate(cw / 2 + (Math.random() - 0.5) * sh, ch / 2 + (Math.random() - 0.5) * sh);
ctx.scale(zoom, zoom);
ctx.translate(-cw / 2, -ch / 2);
try { fn(); } finally { ctx.restore(); }
}

function getAllPlayersSafe() {
if (typeof allP === 'function') {
const list = allP();
if (Array.isArray(list) && list.length) return list.filter(Boolean);
}
if (typeof RaftNet !== 'undefined' && RaftNet && typeof RaftNet.allP === 'function') {
const list = RaftNet.allP();
if (Array.isArray(list) && list.length) return list.filter(Boolean);
}
if (typeof players !== 'undefined' && Array.isArray(players) && players.length) {
return players.filter(Boolean);
}
return typeof ME !== 'undefined' && ME ? [ME] : [];
}
function getIslandOrigin(mob, isl) {
if (isl && typeof ES.getIslandPos === 'function') return ES.getIslandPos(isl);
return { x: (mob.x || 0) - (mob.lx || 0), y: (mob.y || 0) - (mob.ly || 0) };
}
function getLocalBodyPos(mob, ip) {
if (isFiniteNum(mob.lx) && isFiniteNum(mob.ly)) return { x: mob.lx, y: mob.ly };
return { x: (mob.x || 0) - ip.x, y: (mob.y || 0) - ip.y };
}
function nearestPlayerOnIsland(mob, isl, maxRange) {
let best = null, bestD = Infinity;
const ip = ES.getIslandPos(isl);
const islRadius = (isl.r || 180) + 120;
for (const p of getAllPlayersSafe()) {
if (!p || p.dead || p.eaten) continue;
if (!isFiniteNum(p.x) || !isFiniteNum(p.y)) continue;
const onIsl = dist(ip.x, ip.y, p.x, p.y) <= islRadius ||
ES.isPointOnLand(isl, p.x, p.y, -56) ||
(typeof islandAt === 'function' && islandAt(p.x, p.y) === isl);
if (!onIsl) continue;
const d = dist(mob.x, mob.y, p.x, p.y);
if (d <= maxRange && d < bestD) { bestD = d; best = p; }
}
return best ? { player: best, dist: bestD } : null;
}
function emitGolemFx(ev) {
if (!isHostSafe() || !ev) return;
const fseq = `${Date.now()}_${++fxSeq}`;
rememberSeq(fseq);
const payload = Object.assign({ fseq }, ev);
if (typeof ES.pushEvent === 'function') ES.pushEvent(payload);
else if (typeof window.pushEnemyEvent === 'function') window.pushEnemyEvent(payload);
}
function playGolemSfx(name, vol, x, y, relay) {
if (typeof sfxAt === 'function') sfxAt(name, null, vol == null ? 1 : vol, x, y, 'mob', !!relay);
else if (typeof sfx === 'function') sfx(name, null, vol == null ? 1 : vol);
}
function polyPath(ctx, cx, cy, pts, rot = 0, scaleX = 1, scaleY = 1) {
const ca = Math.cos(rot), sa = Math.sin(rot);
ctx.beginPath();
for (let i = 0; i < pts.length; i++) {
const px = pts[i][0] * scaleX, py = pts[i][1] * scaleY;
const rx = cx + px * ca - py * sa, ry = cy + px * sa + py * ca;
if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
}
ctx.closePath();
}
function drawIceShard(ctx, x, y, angle, len, wid, hurt) {
ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
const grad = ctx.createLinearGradient(0, -len * 0.5, 0, len * 0.6);
if (hurt) { grad.addColorStop(0, '#ffd6d6'); grad.addColorStop(1, '#fb7185'); }
else { grad.addColorStop(0, '#f0f9ff'); grad.addColorStop(0.55, '#67e8f9'); grad.addColorStop(1, '#0284c7'); }
ctx.fillStyle = grad; ctx.strokeStyle = hurt ? '#9f1239' : '#0c4a6e'; ctx.lineWidth = 1.3;
ctx.beginPath();
ctx.moveTo(0, -len); ctx.lineTo(wid * 0.65, -len * 0.15); ctx.lineTo(wid * 0.4, len * 0.35);
ctx.lineTo(0, len * 0.15); ctx.lineTo(-wid * 0.4, len * 0.35); ctx.lineTo(-wid * 0.65, -len * 0.15);
ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
}
function drawIceBoulder(ctx, x, y, radius, rot, glowBlur = 16) {
ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = glowBlur;
const ig = ctx.createRadialGradient(-radius * 0.3, -radius * 0.3, 1.5, 0, 0, radius);
ig.addColorStop(0, '#ffffff'); ig.addColorStop(0.5, '#7dd3fc'); ig.addColorStop(1, '#0369a1');
ctx.fillStyle = ig; ctx.beginPath();
for (let i = 0; i < 7; i++) {
const a = (i / 7) * TAU, rad = radius * (i % 2 === 0 ? 1.05 : 0.72);
if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
}
ctx.closePath(); ctx.fill();
ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
}
function computeGolemHandPose(mob) {
const c = mob.custom || {};
const t = c.t || 0, gait = c.gait || 0, stride = c.stride || 0;
const slamLift = c.slamLift || 0, throwCharge = c.throwCharge || 0, throwFollow = c.throwFollow || 0, throwSide = c.throwSide || 1;
const ca = Math.cos(mob.angle || 0), sa = Math.sin(mob.angle || 0);
const ax = c.strideAX || 0, ay = c.strideAY || 0;
const bob = Math.abs(Math.sin(stride)) * 4.5 * gait + Math.sin(t * 2.2) * 1.4;
const sway = Math.sin(stride) * 0.08 * gait;
const bodyOriginX = ax * 2.2 * gait;
const bodyOriginY = -18 - bob + ay * 1.4 * gait;
const getArmPose = (side) => {
const isThrowHand = side === throwSide;
const windPull = isThrowHand ? throwCharge : throwCharge * 0.25;
const releaseSwing = isThrowHand ? throwFollow : -throwFollow * 0.2;
const lift = slamLift * 20 + (isThrowHand ? throwCharge * 16 : throwCharge * 6);
const shoulderX = side * 22, shoulderY = -20;
const elbowX = side * (34 - windPull * 5 + releaseSwing * 6) + ca * (releaseSwing * 14 - windPull * 5);
const elbowY = -12 - lift + sa * (releaseSwing * 8);
const fistX = side * (39 - windPull * 11 + releaseSwing * 4) + ca * (8 * (1 - slamLift) - windPull * 14 + releaseSwing * 28);
const fistY = 11 - lift * 1.25 + sa * (5 - windPull * 8 + releaseSwing * 20) - (isThrowHand ? windPull * 6 : 0);
const fistZ = (isThrowHand ? 8 + windPull * 18 + releaseSwing * 12 : 2) + Math.max(0, slamLift) * 10;
const cs = Math.cos(sway), ss = Math.sin(sway);
const rotPt = (px, py) => ({ x: bodyOriginX + px * cs - py * ss, y: bodyOriginY + px * ss + py * cs });
const shoulder = rotPt(shoulderX, shoulderY), elbow = rotPt(elbowX, elbowY), fist = rotPt(fistX, fistY);
return { shoulder, elbow, fist, z: fistZ, gripX: fist.x + ca * (isThrowHand ? 4 + windPull * 5 : 2), gripY: fist.y + sa * (isThrowHand ? 4 + windPull * 5 : 2) - fistZ * 0.45 };
};
const activeArm = getArmPose(throwSide), otherArm = getArmPose(-throwSide);
return {
bodyOriginX, bodyOriginY, sway, throwSide,
arms: { [throwSide]: activeArm, [-throwSide]: otherArm },
bodyX: activeArm.gripX, bodyY: activeArm.gripY, z: activeArm.z,
worldX: mob.x + activeArm.gripX, worldY: mob.y + activeArm.gripY
};
}
function animateSnowGolem(mob, dt) {
const c = mob.custom;
if (!c.throwSide) c.throwSide = 1;
if (Math.hypot(c.strideAX || 0, c.strideAY || 0) < 0.5) {
c.strideAX = Math.cos(mob.angle || 0); c.strideAY = Math.sin(mob.angle || 0);
}
if (dt > 0) {
const isl = ES.findIslandById(mob.islandId);
const ip = getIslandOrigin(mob, isl);
const body = getLocalBodyPos(mob, ip);
c.t = (c.t || 0) + dt;
const hasPrev = isFiniteNum(c.prevLx) && isFiniteNum(c.prevLy);
const dx = hasPrev ? (body.x - c.prevLx) : 0;
const dy = hasPrev ? (body.y - c.prevLy) : 0;
c.prevLx = body.x; c.prevLy = body.y;
const moveLen = Math.hypot(dx, dy);
const speed = moveLen / dt;
const jumped = hasPrev && moveLen > 140;
const inWalkState = mob.state === 'chase' || mob.state === 'patrol';
const canWalk = inWalkState && !jumped && speed > 6 && speed < 420;
if (jumped) { c.walking = false; c.pendX = 0; c.pendY = 0; c.stopT = 0; c.gait = 0; }
else if (!canWalk) { c.stopT = (c.stopT || 0) + dt; if (c.stopT > 0.12) { c.walking = false; c.pendX = 0; c.pendY = 0; } }
else {
c.stopT = 0;
if (!c.walking) {
c.pendX = (c.pendX || 0) + dx; c.pendY = (c.pendY || 0) + dy;
const pl = Math.hypot(c.pendX, c.pendY);
if (pl >= 2) { c.strideAX = c.pendX / pl; c.strideAY = c.pendY / pl; c.walking = true; c.stride = 0; c.pendX = 0; c.pendY = 0; }
} else if (moveLen > 1e-4) {
const tax = dx / moveLen, tay = dy / moveLen;
const dot = c.strideAX * tax + c.strideAY * tay;
const k = clamp(dt * (dot < 0.2 ? 20 : 12), 0, 1);
const nx = lerp(c.strideAX, tax, k), ny = lerp(c.strideAY, tay, k);
const nl = Math.hypot(nx, ny);
if (nl > 1e-4) { c.strideAX = nx / nl; c.strideAY = ny / nl; } else { c.strideAX = tax; c.strideAY = tay; }
}
}
if (Math.abs(c.strideAX) > 0.2) c.moveDir = c.strideAX >= 0 ? 1 : -1;
const stepping = !!c.walking && canWalk;
c.gait = lerp(c.gait || 0, stepping ? 1 : 0, clamp(dt * 9, 0, 1));
if (stepping) {
const prevHalf = Math.floor((c.stride || 0) / Math.PI);
c.stride = (c.stride || 0) + dt * clamp(speed * 0.13, 2.8, 9.4);
const nextHalf = Math.floor(c.stride / Math.PI);
if (nextHalf !== prevHalf) {
playGolemSfx('golem_step', 0.95, mob.x, mob.y, false);
if (typeof burstAt === 'function') {
const side = (nextHalf % 2 === 0) ? 1 : -1;
burstAt(mob.x + side * 16 + c.strideAX * 9, mob.y + 14 + c.strideAY * 6, '#e0f2fe', 3, 42, 0.26);
}
}
if (c.stride > 1e5) c.stride %= TAU;
}
const enraged = mob.hp <= mob.maxHp * TUNE.rageAt;
c.rage = lerp(c.rage || 0, enraged ? 1 : 0, clamp(dt * 3.4, 0, 1));
const slamDur = c.slamWindDur || TUNE.slamWindup;
const slamTarget = mob.state === 'slam_windup' ? 1 : (mob.state === 'slam_hit' ? -0.55 : 0);
c.slamLift = lerp(c.slamLift || 0, slamTarget, clamp(dt * (mob.state === 'slam_hit' ? 24 : 4.6 / slamDur), 0, 1));
const throwDur = c.throwWindDur || TUNE.throwWindup;
c.throwCharge = lerp(c.throwCharge || 0, mob.state === 'throw_windup' ? 1 : 0, clamp(dt * (4.6 / throwDur), 0, 1));
c.throwFollow = lerp(c.throwFollow || 0, mob.state === 'throw_release' ? 1 : 0, clamp(dt * 20, 0, 1));
}
const handPose = computeGolemHandPose(mob);
c.handWorldX = handPose.worldX; c.handWorldY = handPose.worldY; c.handZ = handPose.z;
c.handLocalX = handPose.bodyX; c.handLocalY = handPose.bodyY;
}
function drawSnowGolem(ctx, mob, X, Y) {
const c = mob.custom || {};
const t = c.t || 0, hurt = mob.hitFlash > 0, rage = c.rage || 0, gait = c.gait || 0, stride = c.stride || 0;
const throwCharge = c.throwCharge || 0, throwSide = c.throwSide || 1;
const ca = Math.cos(mob.angle || 0), sa = Math.sin(mob.angle || 0);
const ax = isFiniteNum(c.strideAX) ? c.strideAX : 1, ay = isFiniteNum(c.strideAY) ? c.strideAY : 0;
const pose = computeGolemHandPose(mob);
const rockDark = hurt ? '#7f1d1d' : '#1e2c3a', rockMid = hurt ? '#be123c' : '#33485e', rockLite = hurt ? '#fda4af' : '#4b6580';
const snowHi = hurt ? '#ffe4e6' : '#f1f9ff', snowMid = hurt ? '#fecdd3' : '#c8e4f8';
const coreGlow = rage > 0.5 ? '#38bdf8' : '#67e8f9';
ctx.save(); ctx.translate(X, Y);
if (mob.state === 'slam_windup') {
const dur = c.slamWindDur || TUNE.slamWindup, p = clamp(1 - mob.stateTimer / dur, 0, 1), r = TUNE.slamRadius;
ctx.save(); ctx.strokeStyle = `rgba(103, 232, 249, ${0.35 + p * 0.6})`; ctx.lineWidth = 2.5 + p * 2.5;
ctx.setLineDash([10, 7]); ctx.beginPath(); ctx.ellipse(0, 6, r, r * 0.82, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
ctx.fillStyle = `rgba(56, 189, 248, ${0.08 + p * 0.16})`; ctx.beginPath(); ctx.ellipse(0, 6, r * p, r * 0.82 * p, 0, 0, TAU); ctx.fill(); ctx.restore();
}
ctx.fillStyle = 'rgba(4, 12, 20, 0.45)'; ctx.beginPath(); ctx.ellipse(0, 8, 34, 21, 0, 0, TAU); ctx.fill();
const legPts = [[-11, -6], [11, -6], [13, 12], [-9, 14]];
for (const side of [-1, 1]) {
const phase = stride + (side > 0 ? Math.PI : 0);
const swing = -Math.cos(phase) * 9.2 * gait, lift = Math.max(0, Math.sin(phase)) * 7.2 * gait;
const groundX = side * 16 + ax * swing, groundY = 4 + ay * swing * 0.7;
const tilt = pose.sway * 0.5 - ax * 0.14 * gait * Math.cos(phase);
ctx.fillStyle = `rgba(4, 12, 20, ${clamp(0.3 - lift * 0.022, 0.08, 0.3).toFixed(3)})`;
ctx.beginPath(); ctx.ellipse(groundX, groundY + 13, 11 - lift * 0.35, 4.6 - lift * 0.16, 0, 0, TAU); ctx.fill();
polyPath(ctx, groundX, groundY - lift, legPts, tilt, 1, 1);
ctx.fillStyle = rockMid; ctx.fill(); ctx.strokeStyle = rockDark; ctx.lineWidth = 2; ctx.stroke();
ctx.fillStyle = snowMid; ctx.beginPath(); ctx.ellipse(groundX, groundY - lift - 5, 10, 4, tilt, 0, TAU); ctx.fill();
}
ctx.save(); ctx.translate(pose.bodyOriginX, pose.bodyOriginY); ctx.rotate(pose.sway);
drawIceShard(ctx, -28, -22, -0.68, 22, 11, hurt); drawIceShard(ctx, 28, -22, 0.68, 22, 11, hurt); drawIceShard(ctx, 0, -44, 0.04, 18, 9, hurt);
const torsoPts = [[-28, -16], [-18, -32], [0, -37], [18, -32], [28, -16], [23, 8], [8, 16], [-8, 16], [-23, 8]];
polyPath(ctx, 0, -8, torsoPts, 0, 1.06, 1.04);
const torsoGrad = ctx.createLinearGradient(-28, -42, 28, 12);
torsoGrad.addColorStop(0, rockLite); torsoGrad.addColorStop(0.55, rockMid); torsoGrad.addColorStop(1, rockDark);
ctx.fillStyle = torsoGrad; ctx.fill(); ctx.strokeStyle = '#0d1722'; ctx.lineWidth = 2.4; ctx.stroke();
const snowPts = [[-25, -24], [-14, -37], [0, -41], [14, -37], [25, -24], [15, -18], [4, -23], [-5, -17], [-16, -22]];
polyPath(ctx, 0, -6, snowPts, 0, 1, 0.9); ctx.fillStyle = snowHi; ctx.fill();
const pulse = 0.65 + 0.35 * Math.sin(t * (rage > 0.5 ? 12.5 : 4.5));
ctx.save(); ctx.shadowColor = coreGlow; ctx.shadowBlur = 14 + pulse * 10 + throwCharge * 12; ctx.strokeStyle = coreGlow; ctx.lineWidth = 2.4 + throwCharge * 1.4;
ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(-6, -13); ctx.lineTo(3, -5); ctx.lineTo(-2, 5); ctx.moveTo(0, -24); ctx.lineTo(7, -14); ctx.lineTo(3, -5); ctx.stroke();
ctx.restore(); ctx.restore();
for (const side of [-1, 1]) {
const arm = pose.arms[side], sh = arm.shoulder, el = arm.elbow, fi = arm.fist;
ctx.strokeStyle = '#0d1722'; ctx.lineWidth = 15; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(el.x, el.y); ctx.lineTo(fi.x, fi.y); ctx.stroke();
ctx.strokeStyle = rockMid; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(el.x, el.y); ctx.lineTo(fi.x, fi.y); ctx.stroke();
ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(el.x, el.y); ctx.lineTo(fi.x, fi.y); ctx.stroke();
const fistPts = [[-10, -8], [0, -12], [10, -7], [9, 8], [-9, 9]];
polyPath(ctx, fi.x, fi.y, fistPts, side * 0.25 + pose.sway, 1, 1);
ctx.fillStyle = rockLite; ctx.fill(); ctx.strokeStyle = '#0d1722'; ctx.lineWidth = 2; ctx.stroke();
ctx.fillStyle = snowHi; ctx.beginPath(); ctx.ellipse(fi.x, fi.y - 6, 7, 3.2, pose.sway, 0, TAU); ctx.fill();
if (side === throwSide && mob.state === 'throw_windup' && throwCharge > 0.04) {
const br = 4.5 + throwCharge * 9.5;
drawIceBoulder(ctx, arm.gripX, arm.gripY, br, t * 7.4, 12 + throwCharge * 14);
for (let k = 0; k < 3; k++) {
const a = t * 9 + (k * TAU) / 3, rOrb = br + 5 + Math.sin(t * 12 + k) * 2;
ctx.fillStyle = 'rgba(224, 242, 254, 0.9)'; ctx.beginPath(); ctx.arc(arm.gripX + Math.cos(a) * rOrb, arm.gripY + Math.sin(a) * rOrb * 0.75, 1.8, 0, TAU); ctx.fill();
}
}
}
const headLookX = pose.bodyOriginX + clamp(ca * 4, -4, 4), headLookY = pose.bodyOriginY - 18 + clamp(sa * 3, -3, 3);
polyPath(ctx, headLookX, headLookY, [[-13, -8], [0, -16], [13, -8], [10, 9], [-10, 9]], pose.sway, 1, 1);
ctx.fillStyle = rockMid; ctx.fill(); ctx.strokeStyle = '#0d1722'; ctx.lineWidth = 2; ctx.stroke();
ctx.save(); ctx.shadowColor = coreGlow; ctx.shadowBlur = 12; ctx.fillStyle = '#e0f2fe';
ctx.beginPath(); ctx.ellipse(headLookX - 5 + ca * 2, headLookY + 1, 2.8, 1.8, -0.25, 0, TAU); ctx.ellipse(headLookX + 5 + ca * 2, headLookY + 1, 2.8, 1.8, 0.25, 0, TAU); ctx.fill();
ctx.restore();
ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)'; ctx.lineWidth = 1.6;
ctx.beginPath(); ctx.moveTo(ca * 26, sa * 20); ctx.lineTo(ca * 34, sa * 26); ctx.stroke();
ctx.restore();
if (mob.hp < mob.maxHp) {
const bw = 78, bh = 7, bx = X - bw / 2, by = Y - 80;
ctx.fillStyle = 'rgba(4, 12, 20, 0.8)'; ctx.fillRect(bx, by, bw, bh);
const barGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
barGrad.addColorStop(0, '#38bdf8'); barGrad.addColorStop(1, rage > 0.5 ? '#f43f5e' : '#a5f3fc');
ctx.fillStyle = barGrad; ctx.fillRect(bx, by, bw * clamp(mob.hp / mob.maxHp, 0, 1), bh);
ctx.strokeStyle = rage > 0.5 ? 'rgba(244, 63, 94, 0.7)' : 'rgba(186, 230, 253, 0.45)'; ctx.lineWidth = 1; ctx.strokeRect(bx, by, bw, bh);
}
}
function spawnIceShards(x, y, count, minD, maxD, seed, fromNet, islId, mainHit) {
for (let i = 0; i < count; i++) {
const a = hs(seed, i * 3 + 1) * TAU;
const d = minD + (maxD - minD) * Math.pow(hs(seed, i * 3 + 2), 0.8);
const flight = 0.35 + hs(seed, i * 3 + 3) * 0.35;
const sp = d / flight;
const sh = {
x, y, z: 8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 270 * flight,
rot: rand(0, TAU), vrot: rand(-9, 9), len: rand(9, 16), wid: rand(4, 7),
life: flight + 0.35, settled: false, waveKey: seed, mainHit, fromNet: !!fromNet
};
attachIslandCoords(sh, islId, x, y);
iceShards.push(sh);
}
}
function spawnSlamEffect(x, y, radius, dmg, ownerId, fromNet, islId, sd) {
const cx = x, cy = y;
playGolemSfx('golem_slam', 1.15, cx, cy, false);
const sw = { x: cx, y: cy, r: 10, maxR: radius, alpha: 0.95, life: 0.42, maxLife: 0.42 };
attachIslandCoords(sw, islId, cx, cy);
shockwaves.push(sw);
for (let i = 0; i < 9; i++) {
const a = (i / 9) * TAU + rand(-0.15, 0.15), d = rand(radius * 0.45, radius * 0.95);
const sxp = cx + Math.cos(a) * d, syp = cy + Math.sin(a) * d * 0.82;
const sp = { x: sxp, y: syp, h: 0, maxH: rand(18, 34), w: rand(6, 11), angle: rand(-0.2, 0.2), life: 1.05, maxLife: 1.05 };
attachIslandCoords(sp, islId, sxp, syp);
iceSpikes.push(sp);
}
if (typeof burstAt === 'function') {
burstAt(cx, cy, '#e0f2fe', 18, 175, 0.55);
burstAt(cx, cy, '#38bdf8', 12, 145, 0.5);
}
const mainHit = new Set();
if (!fromNet && isHostSafe()) {
for (const pl of getAllPlayersSafe()) {
if (!pl || pl.dead || pl.eaten) continue;
if (dist(pl.x, pl.y, cx, cy) <= radius + (pl.r || 12)) {
const pid = pl.id != null ? pl.id : 'me';
mainHit.add(pid);
slowByPlayer.set(pid, { left: TUNE.slamSlow });
ES.hurtPlayer(dmg, cx, cy, '🧊 Сокрушительный удар голема!', pl);
}
}
}
spawnIceShards(cx, cy, TUNE.shardCountSlam, TUNE.shardMin, TUNE.shardMax, sd || Math.floor(rand(1, 99999)), fromNet, islId, mainHit);
}
function spawnIceChunk(opts, fromNet) {
const sx = opts.startX ?? opts.x, sy = opts.startY ?? opts.y;
const tx = opts.targetX, ty = opts.targetY;
const flightTime = opts.flightTime || clamp(dist(sx, sy, tx, ty) / TUNE.throwSpeed, TUNE.throwFlightMin, TUNE.throwFlightMax);
playGolemSfx('golem_throw', 1.05, sx, sy, false);
const proj = {
x: sx, y: sy, startX: sx, startY: sy, targetX: tx, targetY: ty,
vx: (tx - sx) / flightTime, vy: (ty - sy) / flightTime,
z: opts.z || 34, age: 0, flightTime,
dmg: fromNet ? 0 : (opts.dmg || TUNE.throwDmg),
slow: opts.slow || TUNE.throwSlow, radius: opts.radius || 12,
rot: rand(0, TAU), vrot: rand(-11, 11), ownerId: opts.ownerId, fromNet: !!fromNet, sd: opts.sd || Math.floor(rand(1, 99999))
};
attachIslandCoords(proj, opts.islId, sx, sy);
projectiles.push(proj);
}
function stepWorldEffects(dt, isHost) {
for (let i = projectiles.length - 1; i >= 0; i--) {
const p = projectiles[i];
p.age += dt;
const isl = resolveIslandSafe(p.islId, p.x, p.y);
const ip = isl ? ES.getIslandPos(isl) : null;
if (ip && isFiniteNum(p.lx) && isFiniteNum(p.ly)) {
p.lx += p.vx * dt; p.ly += p.vy * dt;
p.x = ip.x + p.lx; p.y = ip.y + p.ly;
} else {
p.x += p.vx * dt; p.y += p.vy * dt;
if (ip) { p.lx = p.x - ip.x; p.ly = p.y - ip.y; }
}
p.rot += p.vrot * dt;
const prog = clamp(p.age / p.flightTime, 0, 1);
p.z = Math.sin(prog * Math.PI) * 72 + (1 - prog) * 38;
if (p.age >= p.flightTime) {
playGolemSfx('golem_slam', 0.85, p.x, p.y, false);
if (typeof burstAt === 'function') {
burstAt(p.x, p.y, '#7dd3fc', 16, 155, 0.55);
burstAt(p.x, p.y, '#f0f9ff', 12, 110, 0.45);
}
const sw = { x: p.x, y: p.y, r: 6, maxR: 48, alpha: 0.8, life: 0.3, maxLife: 0.3 };
attachIslandCoords(sw, p.islId, p.x, p.y);
shockwaves.push(sw);
if (typeof shake === 'number') shake = Math.max(shake, 8);
const mainHit = new Set();
if (isHost && !p.fromNet && p.dmg > 0) {
for (const pl of getAllPlayersSafe()) {
if (!pl || pl.dead || pl.eaten) continue;
if (dist(pl.x, pl.y, p.x, p.y) <= 44 + (pl.r || 12)) {
const pid = pl.id != null ? pl.id : 'me';
mainHit.add(pid);
slowByPlayer.set(pid, { left: p.slow });
ES.hurtPlayer(p.dmg, p.x, p.y, '❄️ Ледяной валун разлетелся!', pl);
}
}
}
spawnIceShards(p.x, p.y, TUNE.shardCountThrow, 45, 150, p.sd, p.fromNet, p.islId, mainHit);
projectiles.splice(i, 1);
}
}
for (let i = shockwaves.length - 1; i >= 0; i--) {
const sw = shockwaves[i];
sw.life -= dt;
const t = 1 - Math.max(0, sw.life / sw.maxLife);
sw.r = lerp(12, sw.maxR, t);
sw.alpha = (1 - t) * 0.85;
if (sw.life <= 0) shockwaves.splice(i, 1);
}
for (let i = iceSpikes.length - 1; i >= 0; i--) {
const sp = iceSpikes[i];
sp.life -= dt;
const prog = 1 - Math.max(0, sp.life / sp.maxLife);
sp.h = prog < 0.25 ? lerp(0, sp.maxH, prog / 0.25) : lerp(sp.maxH, 0, (prog - 0.25) / 0.75);
if (sp.life <= 0) iceSpikes.splice(i, 1);
}
for (let i = iceShards.length - 1; i >= 0; i--) {
const sh = iceShards[i];
sh.life -= dt;
if (sh.life <= 0) { iceShards.splice(i, 1); continue; }
if (!sh.settled) {
sh.vz -= 540 * dt;
const isl = resolveIslandSafe(sh.islId, sh.x, sh.y);
const ip = isl ? ES.getIslandPos(isl) : null;
if (ip && isFiniteNum(sh.lx) && isFiniteNum(sh.ly)) {
sh.lx += sh.vx * dt; sh.ly += sh.vy * dt; sh.x = ip.x + sh.lx; sh.y = ip.y + sh.ly;
} else {
sh.x += sh.vx * dt; sh.y += sh.vy * dt;
if (ip) { sh.lx = sh.x - ip.x; sh.ly = sh.y - ip.y; }
}
sh.z += sh.vz * dt; sh.rot += sh.vrot * dt;
if (sh.z <= 0) {
sh.z = 0; sh.settled = true;
if (typeof burstAt === 'function') burstAt(sh.x, sh.y, '#bae6fd', 4, 55, 0.3);
if (isHost && !sh.fromNet) {
for (const pl of getAllPlayersSafe()) {
if (!pl || pl.dead || pl.eaten) continue;
const pid = pl.id != null ? pl.id : 'me';
if (sh.mainHit && sh.mainHit.has(pid)) continue;
const key = sh.waveKey + ':' + pid;
if (shardHitKeys.has(key)) continue;
if (dist(pl.x, pl.y, sh.x, sh.y) <= TUNE.shardRadius + (pl.r || 12)) {
shardHitKeys.set(key, 2);
const cur = slowByPlayer.get(pid);
slowByPlayer.set(pid, { left: Math.max(cur ? cur.left : 0, TUNE.shardSlow) });
ES.hurtPlayer(TUNE.shardDmg, sh.x, sh.y, '🧊 Ледяной осколок голема!', pl);
}
}
}
}
}
}
for (const [k, v] of shardHitKeys) { if (v - dt <= 0) shardHitKeys.delete(k); else shardHitKeys.set(k, v - dt); }
}
function drawOverlayEffects(ctx) {
const toSx = (v) => (typeof sx === 'function' ? sx(v) : v);
const toSy = (v) => (typeof sy === 'function' ? sy(v) : v);
withWorldTransform(ctx, () => {
for (const sp of iceSpikes) {
const pos = resolveWorldPos(sp);
ctx.save(); ctx.translate(toSx(pos.x), toSy(pos.y)); ctx.rotate(sp.angle);
const gr = ctx.createLinearGradient(0, 0, 0, -sp.h);
gr.addColorStop(0, '#0284c7'); gr.addColorStop(0.6, '#7dd3fc'); gr.addColorStop(1, '#ffffff');
ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(-sp.w * 0.5, 0); ctx.lineTo(0, -sp.h); ctx.lineTo(sp.w * 0.5, 0); ctx.closePath(); ctx.fill();
ctx.restore();
}
for (const sw of shockwaves) {
const pos = resolveWorldPos(sw);
ctx.strokeStyle = `rgba(125, 211, 252, ${sw.alpha})`; ctx.lineWidth = 4;
ctx.beginPath(); ctx.ellipse(toSx(pos.x), toSy(pos.y), sw.r, sw.r * 0.82, 0, 0, TAU); ctx.stroke();
}
for (const p of projectiles) {
const pos = resolveWorldPos(p);
ctx.fillStyle = 'rgba(2, 132, 199, 0.35)';
ctx.beginPath(); ctx.ellipse(toSx(pos.x), toSy(pos.y + 4), p.radius * 1.15, p.radius * 0.72, 0, 0, TAU); ctx.fill();
drawIceBoulder(ctx, toSx(pos.x), toSy(pos.y - p.z), p.radius, p.rot, 14);
}
for (const sh of iceShards) {
const pos = resolveWorldPos(sh);
if (sh.z > 1) {
ctx.fillStyle = 'rgba(2, 132, 199, 0.3)';
ctx.beginPath(); ctx.ellipse(toSx(pos.x), toSy(pos.y + 3), sh.wid, sh.wid * 0.5, 0, 0, TAU); ctx.fill();
}
drawIceShard(ctx, toSx(pos.x), toSy(pos.y - sh.z), sh.rot, sh.len, sh.wid, false);
}
});
}
const prevOverlay = window.drawOverlay;
if (typeof prevOverlay === 'function' && !prevOverlay._snowGolemFx) {
let drawing = false;
const wrapped = function () {
const res = prevOverlay.apply(this, arguments);
if (!drawing && typeof g !== 'undefined' && g) {
drawing = true;
try { drawOverlayEffects(g); } catch (_) {}
drawing = false;
}
return res;
};
wrapped._snowGolemFx = true;
window.drawOverlay = wrapped;
}
ES.registerType('snow_golem', {
biomes: ['snow'], hp: TUNE.hp, armor: TUNE.armor, radius: TUNE.radius,
detectRange: TUNE.detectRange, loseRange: TUNE.loseRange, slamRange: TUNE.slamRange,
animate: animateSnowGolem, draw: drawSnowGolem,
populate(isl, spawnMob, h) {
if (!isHostSafe()) return;
if (!isl || isl.bio !== 'snow' || (isl.r || 180) < 150) return;
const key = h.islandKey ? h.islandKey(isl) : String(isl.id != null ? isl.id : '');
if (ES.mobs.some(m => m && !m.dead && m.type === 'snow_golem' && String(m.islandId) === key)) return;
const spot = h.rand(0, TAU), r = (isl.r || 180) * 0.35;
spawnMob('snow_golem', isl, Math.cos(spot) * r, Math.sin(spot) * r * 0.84);
},
create() {
return {
t: rand(0, 10), stride: 0, gait: 0, rage: 0, slamLift: 0, throwCharge: 0, throwFollow: 0, throwSide: 1,
prevLx: null, prevLy: null, moveDir: 1, strideAX: 0, strideAY: 0, walking: false, pendX: 0, pendY: 0, stopT: 0,
slamWindDur: TUNE.slamWindup, throwWindDur: TUNE.throwWindup, handLocalX: 0, handLocalY: 0, handWorldX: 0, handWorldY: 0, handZ: 0,
throwCd: 1.6, patrolAngle: rand(-Math.PI, Math.PI), aimX: 0, aimY: 0
};
},
serialize(mob) {
const c = mob.custom || {}, pose = computeGolemHandPose(mob);
return {
throwSide: c.throwSide || 1, throwCharge: +((c.throwCharge || 0).toFixed(2)), throwFollow: +((c.throwFollow || 0).toFixed(2)),
handLocalX: Math.round(pose.bodyX), handLocalY: Math.round(pose.bodyY), handZ: Math.round(pose.z),
aimX: Math.round(c.aimX || 0), aimY: Math.round(c.aimY || 0),
sax: +((c.strideAX || 0).toFixed(2)), say: +((c.strideAY || 0).toFixed(2)), md: c.moveDir || 1,
swd: +((c.slamWindDur || TUNE.slamWindup).toFixed(2)), twd: +((c.throwWindDur || TUNE.throwWindup).toFixed(2))
};
},
applySnap(mob, snap) {
if (!snap) return;
const c = mob.custom || (mob.custom = {});
if (snap.throwSide === 1 || snap.throwSide === -1) c.throwSide = snap.throwSide;
if (typeof snap.throwCharge === 'number') c.throwCharge = snap.throwCharge;
if (typeof snap.throwFollow === 'number') c.throwFollow = snap.throwFollow;
if (typeof snap.aimX === 'number') c.aimX = snap.aimX;
if (typeof snap.aimY === 'number') c.aimY = snap.aimY;
if (typeof snap.swd === 'number' && snap.swd > 0.05) c.slamWindDur = snap.swd;
if (typeof snap.twd === 'number' && snap.twd > 0.05) c.throwWindDur = snap.twd;
if (Math.hypot(c.strideAX || 0, c.strideAY || 0) < 0.5 && typeof snap.sax === 'number' && typeof snap.say === 'number') {
c.strideAX = snap.sax; c.strideAY = snap.say;
}
if (!c.moveDir && (snap.md === 1 || snap.md === -1)) c.moveDir = snap.md;
},
clientTick(mob, dt) {
const c = mob.custom || (mob.custom = {});
c.t = (c.t || 0) + dt;
},
globalUpdate(dt, ctx) {
stepWorldEffects(dt, ctx.isHost);
if (!ctx.isHost) return;
for (const p of getAllPlayersSafe()) {
const pid = p && p.id != null ? p.id : 'me', st = slowByPlayer.get(pid);
if (!st) continue;
if (!p || p.dead || p.eaten) { slowByPlayer.delete(pid); continue; }
st.left -= dt;
if (st.left <= 0) { slowByPlayer.delete(pid); continue; }
if (typeof p.vx === 'number') p.vx *= Math.max(0.52, 1 - dt * 1.4);
if (typeof p.vy === 'number') p.vy *= Math.max(0.52, 1 - dt * 1.4);
}
},
update(mob, dt, def) {
if (!isHostSafe()) return;
const isl = ES.findIslandById(mob.islandId);
if (!isl || isl.bio !== 'snow') { mob.dead = true; return; }
const c = mob.custom, ip = ES.getIslandPos(isl);
const islId = ES.islandKey ? String(ES.islandKey(isl)) : String(mob.islandId);
mob.x = ip.x + mob.lx; mob.y = ip.y + mob.ly;
c.throwCd = Math.max(0, (c.throwCd || 0) - dt);
mob.attackCd = Math.max(0, (mob.attackCd || 0) - dt);
mob.stateTimer -= dt;
const enraged = mob.hp <= mob.maxHp * TUNE.rageAt;
const found = nearestPlayerOnIsland(mob, isl, def.loseRange);
const target = found ? found.player : null, d = found ? found.dist : Infinity;
const reachable = !!target && ES.playerSurface(target) !== 'water';
const toPlayer = target ? Math.atan2(target.y - mob.y, target.x - mob.x) : mob.angle;
if (mob.state === 'idle') {
if (reachable && d <= def.detectRange) { mob.state = 'chase'; mob.stateTimer = 4; return; }
if (mob.stateTimer <= 0) { c.patrolAngle = rand(-Math.PI, Math.PI); mob.state = 'patrol'; mob.stateTimer = rand(1.8, 3.0); }
} else if (mob.state === 'patrol') {
if (reachable && d <= def.detectRange) { mob.state = 'chase'; return; }
const moved = ES.moveMob(mob, isl, Math.cos(c.patrolAngle), Math.sin(c.patrolAngle), TUNE.patrolSpeed, dt, { turnRate: 3.2 });
if (!moved || mob.stateTimer <= 0) { mob.state = 'idle'; mob.stateTimer = rand(1.0, 2.0); }
} else if (mob.state === 'chase') {
if (!reachable || d > def.loseRange) { mob.state = 'idle'; mob.stateTimer = 1.2; return; }
mob.angle = stepAngle(mob.angle, toPlayer, 5.4 * dt);
if (d <= def.slamRange + mob.radius && mob.attackCd <= 0) {
c.slamWindDur = enraged ? TUNE.slamWindupRage : TUNE.slamWindup;
mob.state = 'slam_windup'; mob.stateTimer = c.slamWindDur;
playGolemSfx('golem_windup', 0.9, mob.x, mob.y, true);
if (typeof burstAt === 'function') burstAt(mob.x, mob.y - 26, '#bae6fd', 8, 70, 0.4);
return;
}
if (d > def.slamRange + 28 && d <= TUNE.throwRange && c.throwCd <= 0) {
c.throwWindDur = enraged ? TUNE.throwWindupRage : TUNE.throwWindup;
mob.state = 'throw_windup'; mob.stateTimer = c.throwWindDur;
c.throwSide = c.throwSide === 1 ? -1 : 1; c.aimX = target.x; c.aimY = target.y;
playGolemSfx('golem_windup', 0.85, mob.x, mob.y, true);
return;
}
ES.moveMob(mob, isl, Math.cos(toPlayer), Math.sin(toPlayer), TUNE.chaseSpeed * (enraged ? TUNE.rageBoost : 1), dt, { turnRate: 5.4 });
} else if (mob.state === 'slam_windup') {
if (target) mob.angle = stepAngle(mob.angle, toPlayer, 3.6 * dt);
if (mob.stateTimer <= 0) {
mob.state = 'slam_hit'; mob.stateTimer = TUNE.slamHit; mob.attackCd = TUNE.slamCd;
if (typeof shake === 'number') shake = Math.max(shake, 14);
const slamSd = Math.floor(rand(1, 99999));
spawnSlamEffect(mob.x, mob.y + 4, TUNE.slamRadius, TUNE.slamDmg, mob.id, false, islId, slamSd);
emitGolemFx({ e: 'golem_slam', islId, x: Math.round(mob.x), y: Math.round(mob.y + 4), r: TUNE.slamRadius, ownerId: mob.id, sd: slamSd });
}
} else if (mob.state === 'slam_hit') {
if (mob.stateTimer <= 0) { mob.state = 'chase'; mob.stateTimer = 2.0; }
} else if (mob.state === 'throw_windup') {
if (target) {
mob.angle = stepAngle(mob.angle, toPlayer, 5.5 * dt);
c.aimX = lerp(c.aimX ?? target.x, target.x, clamp(dt * 6.5, 0, 1));
c.aimY = lerp(c.aimY ?? target.y, target.y, clamp(dt * 6.5, 0, 1));
}
const handPose = computeGolemHandPose(mob);
if (Math.random() < 0.5 && typeof burstAt === 'function') burstAt(mob.x + handPose.bodyX, mob.y + handPose.bodyY, '#bae6fd', 1, 35, 0.28);
if (mob.stateTimer <= 0) {
mob.state = 'throw_release'; mob.stateTimer = TUNE.throwRelease; c.throwFollow = 1;
c.throwCd = enraged ? TUNE.throwCdRage : TUNE.throwCd;
const tx = c.aimX, ty = c.aimY, sxp = mob.x + handPose.bodyX, syp = mob.y + handPose.bodyY;
const flightTime = clamp(dist(sxp, syp, tx, ty) / TUNE.throwSpeed, TUNE.throwFlightMin, TUNE.throwFlightMax);
const throwSd = Math.floor(rand(1, 99999));
spawnIceChunk({ islId, x: sxp, y: syp, startX: sxp, startY: syp, targetX: tx, targetY: ty, z: handPose.z, flightTime, dmg: TUNE.throwDmg, slow: TUNE.throwSlow, ownerId: mob.id, sd: throwSd }, false);
if (typeof burstAt === 'function') burstAt(sxp, syp, '#7dd3fc', 10, 110, 0.4);
emitGolemFx({ e: 'golem_throw', islId, sx: Math.round(sxp), sy: Math.round(syp), tx: Math.round(tx), ty: Math.round(ty), z: Math.round(handPose.z), flightTime: +flightTime.toFixed(2), ownerId: mob.id, sd: throwSd });
}
} else if (mob.state === 'throw_release') {
if (mob.stateTimer <= 0) { mob.state = 'chase'; mob.stateTimer = 2.0; }
}
},
onDeath(mob, attacker) {
ES.giveLoot([{ k: 'stone', n: 5 }, { k: 'glass', n: 2 }], attacker);
this.onDeathVisual(mob);
},
onDeathVisual(mob) {
playGolemSfx('golem_slam', 1.0, mob.x, mob.y, false);
if (typeof burstAt === 'function') { burstAt(mob.x, mob.y - 12, '#e0f2fe', 26, 190, 0.85); burstAt(mob.x, mob.y - 12, '#38bdf8', 20, 175, 0.75); }
if (typeof shake === 'number') shake = Math.max(shake, 12);
if (typeof toast === 'function') toast('❄️ Снежный голем рассыпался на осколки!');
}
});

const _applyEvent = ES.applyEvent;
if (typeof _applyEvent === 'function' && !_applyEvent._snowGolemHook) {
const wrappedEvent = function (ev) {
if (ev && ev.e === 'golem_slam') {
if (ev.fseq && rememberSeq(ev.fseq)) return true;
spawnSlamEffect(ev.x, ev.y, ev.r || TUNE.slamRadius, 0, ev.ownerId, true, ev.islId, ev.sd);
return true;
}
if (ev && ev.e === 'golem_throw') {
if (ev.fseq && rememberSeq(ev.fseq)) return true;
spawnIceChunk({
islId: ev.islId,
startX: ev.sx, startY: ev.sy,
targetX: ev.tx, targetY: ev.ty,
z: ev.z || 24,
flightTime: ev.flightTime,
ownerId: ev.ownerId,
sd: ev.sd
}, true);
return true;
}
return _applyEvent.apply(this, arguments);
};
wrappedEvent._snowGolemHook = true;
ES.applyEvent = wrappedEvent;
}
})();
