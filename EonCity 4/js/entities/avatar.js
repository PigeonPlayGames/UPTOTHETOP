// entities/avatar.js — ChristianCroft.glb avatar and its pose retargeting
// Code moved verbatim from the single-file EonCity.html (former section 22_avatar)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, lerp, smooth } from '../core/utils.js';
import { game } from '../core/state.js';
import { scene } from '../core/renderer.js';
import { I } from '../core/input.js';
import { HG, humanMat } from './human.js';
import { player } from '../gameplay/player.js';
import { SPRAY } from '../gameplay/gangs.js';
// =====================================================================
//  PLAYER AVATAR — ChristianCroft.glb (Mixamo rig) as the main character.
//  The procedural Human stays as an invisible "pose brain" (all existing
//  gameplay / cutscene poses keep working); every frame its pose is
//  retargeted onto the Mixamo skeleton (mirrored so the gun hand is the
//  character's right), and the model's own Walking / Running clips are
//  blended in for locomotion (upper body handed back to the procedural
//  layer while aiming, shooting, punching, spraying or opening doors).
//  Also here: door opening/closing when getting in & out of vehicles,
//  punch combos, recoil, knock-down & get-up, falling and death.
// =====================================================================
const AV = { roll: -Math.PI / 2, url: 'ChristianCroft.glb', ready: false, bound: false, scale: 1.06, wLoco: 0, wUp: 0, run: 0 };
const _av = { inv: new THREE.Matrix4(), v: new V3(), a: new V3(), b: new V3(), up: new V3(), fw: new V3(), x: new V3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), m: new THREE.Matrix4(), dq: new THREE.Quaternion() };
const AV_LIMBS = {
  Left: { arm: 'armL', fore: 'foreL', leg: 'legL', knee: 'kneeL' },
  Right: { arm: 'armR', fore: 'foreR', leg: 'legR', knee: 'kneeR' },
};
function loadHeroAvatar() {
  let loader; try { loader = new GLTFLoader(); } catch (e) { return; }
  loader.load(AV.url, gltf => { try { setupAvatar(gltf); } catch (e) { console.warn('Eon City: could not set up ' + AV.url, e); } },
    undefined, () => console.warn('Eon City: ' + AV.url + ' not found next to the game; using the built-in character.'));
}
function setupAvatar(gltf) {
  const root = gltf.scene; root.scale.setScalar(AV.scale);
  const B = {};
  root.traverse(o => {
    if (o.isBone) B[o.name.replace(/^mixamorig[:_]?/, '')] = o;
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) { o.material.envMapIntensity = 1; } }
  });
  if (!B.Hips || !B.LeftArm || !B.RightUpLeg) { console.warn('Eon City: ' + AV.url + ' has no Mixamo skeleton'); return; }
  // bind data: local rotations, root-space rotations, bone axes (towards the child)
  const bind = {};
  const walk = (bone, parentR) => {
    const R = parentR.clone().multiply(bone.quaternion);
    const child = bone.children.find(c => c.isBone);
    bind[bone.name] = { q: bone.quaternion.clone(), p: bone.position.clone(), R, axis: child ? child.position.clone().normalize() : new V3(0, 1, 0) };
    for (const c of bone.children) if (c.isBone) walk(c, R);
  };
  walk(B.Hips, new THREE.Quaternion());
  AV.root = root; AV.B = B; AV.bind = bind; AV.hipsY = B.Hips.position.y;
  // locomotion clips (in place; drop any scale tracks)
  AV.mixer = new THREE.AnimationMixer(root); AV.act = {};
  for (const c of gltf.animations) {
    c.tracks = c.tracks.filter(t => !t.name.endsWith('.scale'));
    const a = AV.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); AV.act[c.name.toLowerCase()] = a;
  }
  AV.walk = AV.act.walking || AV.act.walk; AV.runA = AV.act.running || AV.act.run;
  // pistol in the right hand
  const gun = new THREE.Group(); const gm = new THREE.Mesh(HG.gun, humanMat); gm.castShadow = true; gun.add(gm);
  gm.position.set(0, 0.0, 0.0); gun.scale.setScalar(1 / AV.scale);
  B.RightHand.add(gun); AV.gun = gun;
  const hc = B.RightHand.children.find(c => c.isBone); AV.handAxis = hc ? hc.position.clone().normalize() : new V3(0, 1, 0);
  // sole heights at bind (for foot / ground contact)
  root.updateMatrixWorld(true); const wp = new V3();
  AV.soles = ['LeftFoot', 'RightFoot', 'LeftToe_End', 'RightToe_End'].filter(n => B[n]).map(n => { B[n].getWorldPosition(wp); return { b: B[n], h: wp.y }; });
  AV.footOff = 0;
  AV.muzzle = new THREE.Object3D(); AV.muzzle.position.set(0, -0.24, 0.035); gm.add(AV.muzzle);
  scene.add(root); root.visible = false;
  AV.ready = true;
}
const AV_HIDE = new THREE.MeshBasicMaterial({ visible: false });
function bindAvatar(h) {
  h.g.traverse(o => { if (o.isMesh) { o.material = AV_HIDE; o.castShadow = false; } });
  AV.procHipsY = 0.95 * (h.look.build || 1); AV.k = AV.hipsY / AV.procHipsY;
  AV.h = h; AV.bound = true;
}
// a point of the procedural rig, in its own (mirrored) character space
function avP(obj, x, y, z, out) { out.set(x, y, z); obj.localToWorld(out); out.applyMatrix4(_av.inv); out.x = -out.x; return out; }
function avFrame(obj, out) {
  const o = avP(obj, 0, 0, 0, _av.a), u = avP(obj, 0, 1, 0, _av.b).sub(o).normalize();
  _av.up.copy(u); const f = avP(obj, 0, 0, 1, _av.b).sub(o); f.addScaledVector(_av.up, -_av.up.dot(f)).normalize(); _av.fw.copy(f);
  _av.x.crossVectors(_av.up, _av.fw).normalize();
  _av.m.makeBasis(_av.x, _av.up, _av.fw); return out.setFromRotationMatrix(_av.m);
}
const AV_UPPER = new Set(['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand']);
const AVQ = { hips: new THREE.Quaternion(), chest: new THREE.Quaternion(), head: new THREE.Quaternion() };
function updateHeroAvatar(dt) {
  const h = player.human;
  if (!AV.ready || !h) return;
  if (!AV.bound || AV.h !== h) bindAvatar(h);
  const root = AV.root, B = AV.B, bind = AV.bind, p = player;
  root.visible = h.g.visible;
  if (!root.visible) return;
  const HLx = hooks.HL; root.position.copy(h.g.position); root.rotation.order = 'YXZ'; root.rotation.set(HLx ? HLx.pitch : 0, h.g.rotation.y, HLx ? HLx.roll : 0);
  h.g.updateMatrixWorld(true); _av.inv.copy(h.g.matrixWorld).invert();
  // ---- locomotion weights
  const sp = Math.hypot(p.vel.x, p.vel.z), st = game.state;
  const loco = (st === 'play' || st === 'lift') && !p.car && !p.plane && !p.para && !p.dead && p.knockT <= 0 && !(p.getUpT > 0) && !(p.entering && p.entering.phase !== 'run') && !p.swim && p.onGround && sp > 0.35;
  AV.wLoco = lerp(AV.wLoco, loco ? 1 : 0, 1 - Math.exp(-(p.onGround ? 10 : 22) * dt));
  const busyArms = (I.aim && p.weapon !== 'fist') || p.aimT > 0.3 || (p.weapon === 'fist' && p.fireT > 0) || p.exiting || !!SPRAY.tag || !!(p.entering && p.entering.phase !== 'run');
  AV.wUp = lerp(AV.wUp, busyArms || (HLx && HLx.fgK > 0.05) ? 1 : 0, 1 - Math.exp(-14 * dt));
  AV.lookW = h.bl ? clamp(h.bl.lookW, 0, 1) : 0; AV.armL = HLx ? HLx.upper : 0;   // head look and a hurt arm show through the walking clips
  AV.run = lerp(AV.run, smooth(2.6, 4.8, sp), 1 - Math.exp(-6 * dt));
  const useClips = AV.wLoco > 0.01 && AV.walk && AV.runA;
  if (useClips) {
    AV.walk.setEffectiveWeight(1 - AV.run); AV.runA.setEffectiveWeight(AV.run);
    const S = AV.scale; AV.walk.timeScale = clamp(sp / (1.45 * S / AV.walk.getClip().duration), 0.5, 2.2); AV.runA.timeScale = clamp(sp / (2.7 * S / AV.runA.getClip().duration), 0.6, 1.9);
    AV.mixer.update(dt);
  }
  // ---- procedural frames & points
  avFrame(h.hips, AVQ.hips); avFrame(h.chest, AVQ.chest); avFrame(h.headG, AVQ.head);
  const hipPos = avP(h.hips, 0, 0, 0, new V3()).multiplyScalar(AV.k);
  const pts = {};
  for (const side of ['Left', 'Right']) {   // mirrored: procedural L (−x) becomes the model's Left (+x)
    const L = AV_LIMBS[side], src = side === 'Left' ? 'L' : 'R';
    const arm = h['arm' + src], fore = h['fore' + src], leg = h['leg' + src], knee = h['knee' + src];
    pts[side] = {
      sh: avP(arm, 0, 0, 0, new V3()), el: avP(fore, 0, 0, 0, new V3()), wr: avP(fore, 0, -0.29, 0, new V3()),
      hip: avP(leg, 0, 0, 0, new V3()), kn: avP(knee, 0, 0, 0, new V3()), an: avP(knee, 0, -0.42, 0, new V3()), toe: avP(knee, 0, -0.46, 0.17, new V3()),
    };
  }
  // ---- solve top-down
  const R = {}, tmpQ = new THREE.Quaternion(), invP = new THREE.Quaternion();
  const finish = (name, localQ, parentR) => {
    const bone = B[name]; if (!bone) return;
    let w = AV.wLoco; if (AV_UPPER.has(name)) w *= 1 - AV.wUp;
    if (name === 'Head' || name === 'Neck') w *= 1 - AV.lookW * 0.85;
    else if (name === 'LeftArm' || name === 'LeftForeArm' || name === 'LeftHand') w *= 1 - AV.armL;
    if (useClips && w > 0.001) localQ.slerp(bone.quaternion, w);   // bone.quaternion currently holds the clip pose
    bone.quaternion.copy(localQ);
    R[name] = parentR.clone().multiply(localQ);
  };
  const byFrame = (name, F, parentR) => {
    const b = bind[(B[name] || {}).name]; if (!b) return;
    const q = F.clone().multiply(b.R); invP.copy(parentR).invert(); finish(name, invP.multiply(q), parentR);
  };
  const byDir = (name, dir, parentR) => {
    const bone = B[name]; if (!bone) return; const b = bind[bone.name];
    const Qr = parentR.clone().multiply(b.q), ax = b.axis.clone().applyQuaternion(Qr);
    if (dir.lengthSq() < 1e-8) { finish(name, b.q.clone(), parentR); return; }
    _av.dq.setFromUnitVectors(ax.normalize(), dir.clone().normalize());
    const q = _av.dq.clone().multiply(Qr); invP.copy(parentR).invert(); finish(name, invP.multiply(q), parentR);
  };
  const keep = (name, parentR) => { const bone = B[name]; if (!bone) return; finish(name, bind[bone.name].q.clone(), parentR); };
  const I0 = new THREE.Quaternion();
  byFrame('Hips', AVQ.hips, I0);
  // hips position: procedural (scaled) blended with the clip's bob
  { const hp = B.Hips.position, bp = bind[B.Hips.name].p, clipY = useClips ? hp.y : bp.y;
    const px = hipPos.x, py = hipPos.y, pz = hipPos.z;
    const w = AV.wLoco; hp.set(lerp(px, bp.x, w), lerp(py, clipY + (py - AV.hipsY) * 0.3, w), lerp(pz, bp.z, w)); }
  byFrame('Spine', _av.q.copy(AVQ.hips).slerp(AVQ.chest, 0.34), R.Hips);
  byFrame('Spine1', _av.q.copy(AVQ.hips).slerp(AVQ.chest, 0.68), R.Spine);
  byFrame('Spine2', AVQ.chest, R.Spine1);
  byFrame('Neck', _av.q.copy(AVQ.chest).slerp(AVQ.head, 0.45), R.Spine2);
  byFrame('Head', AVQ.head, R.Neck);
  for (const side of ['Left', 'Right']) {
    const P = pts[side];
    keep(side + 'Shoulder', R.Spine2);
    const sgn = Math.sign(P.sh.x) || (side === 'Left' ? 1 : -1);
    const ua = P.el.clone().sub(P.sh).normalize(), fa = P.wr.clone().sub(P.el).normalize();
    const bend = smooth(0.55, -0.2, ua.dot(fa));   // elbow bent (hands in front of the body): less spread, forearm further forward
    const down = clamp(-ua.y, 0, 1); ua.x += sgn * 0.3 * down * (1 - 0.65 * bend); ua.z += 0.03 * down + 0.1 * bend;
    const downF = clamp(-fa.y, 0, 1); fa.x += sgn * 0.16 * downF * (1 - bend); fa.z += 0.12 * bend;
    byDir(side + 'Arm', ua, R[side + 'Shoulder']);
    byDir(side + 'ForeArm', fa, R[side + 'Arm']);
    keep(side + 'Hand', R[side + 'ForeArm']);
    const th = P.kn.clone().sub(P.hip).normalize(), sh = P.an.clone().sub(P.kn).normalize();
    th.x += sgn * 0.085 * clamp(-th.y, 0, 1); sh.x -= sgn * 0.02 * clamp(-sh.y, 0, 1);
    byDir(side + 'UpLeg', th, R.Hips);
    byDir(side + 'Leg', sh, R[side + 'UpLeg']);
    byDir(side + 'Foot', P.toe.clone().sub(P.an), R[side + 'Leg']);
    keep(side + 'ToeBase', R[side + 'Foot']);
  }
  AV.gun.visible = h.gun.visible;
  // gun hand: roll the wrist so the palm faces in (thumb up) when the gun is raised
  if (AV.gun.visible) { const up = clamp(-(pts.Right.wr.y - pts.Right.sh.y) / 0.3 + 1, 0, 1); B.RightHand.quaternion.multiply(_av.dq.setFromAxisAngle(AV.handAxis, AV.roll * up)); }
  // ---- feet: never through the ground; planted when standing
  root.updateMatrixWorld(true);
  if (AV.soles.length && !p.swim) {
    const wp = _av.v; let low = 1e9;
    for (const S of AV.soles) { S.b.getWorldPosition(wp); low = Math.min(low, wp.y - root.position.y - S.h); }
    const standing = p.onGround && !p.dead && !(p.knockT > 0) && !(p.getUpT > 0) && AV.wLoco < 0.5 && !p.para && game.state === 'play';
    let target = Math.max(0, -low) ; if (standing) target = clamp(-low, -0.25, 0.4);
    const sitK = hooks.HL ? hooks.HL.sitK : 0;
    if (sitK > 0.01) { B.Hips.getWorldPosition(wp); target = lerp(target, root.position.y + 0.17 - wp.y, sitK); }
    AV.footOff = target > AV.footOff && sitK < 0.01 ? target : lerp(AV.footOff, target, 1 - Math.exp(-12 * dt));
    if (Math.abs(AV.footOff) > 0.001) { B.Hips.position.y += AV.footOff / AV.scale; root.updateMatrixWorld(true); }
  }
  // ---- gun: barrel along the hand, grip pointing down (upright)
  if (AV.gun.visible) {
    const hb = B.RightHand; hb.getWorldQuaternion(_av.q2);
    const bar = AV.handAxis.clone().applyQuaternion(_av.q2).normalize();
    const up = new V3(0, 1, 0).addScaledVector(bar, -bar.y); if (up.lengthSq() < 1e-4) up.set(0, 0, 1); up.normalize();
    const X = new V3().crossVectors(bar.clone().negate(), up).normalize();
    _av.m.makeBasis(X, bar.clone().negate(), up); _av.q.setFromRotationMatrix(_av.m);
    AV.gun.quaternion.copy(_av.q2.invert()).multiply(_av.q);
    AV.gun.position.copy(AV.handAxis).multiplyScalar(0.07); AV.gun.position.add(_av.b.copy(up).negate().multiplyScalar(0.0).applyQuaternion(_av.q2));
  }
}
function heroMuzzle(out) {
  if (!AV.ready || !AV.bound || !AV.root.visible) return false;
  AV.root.updateMatrixWorld(true); out.set(0, 0, 0); AV.muzzle.localToWorld(out); return true;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get heroMuzzle() { return heroMuzzle; } });

export { AV, _av, loadHeroAvatar, updateHeroAvatar };
