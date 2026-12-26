// 장치 전체의 강체 시뮬레이션. Node(검증·설계)와 브라우저의 Worker에서 같은 코드가 돈다.
//
// 단위계는 CGS(cm, g, s). 책상 위의 장치라서 수치가 1 안팎에 머물러 정밀도가 좋다.
//
// 역할 분담
//   Rapier  … 상자·도미노·조인트·공끼리 등 일반적인 강체 접촉
//   직접 구현 … 공과 레일/깔때기(곡선 그대로 구속), 실과 도르래, 구름 저항, 공기 저항
//
// 매 스텝에 쓰는 연산은 + - * / sqrt뿐이다. JavaScript의 배정밀도 연산과 WebAssembly는
// 사양으로 결과가 정해져 있으므로, 어느 기기에서나 같은 궤적이 나온다.

import { Wire, Revolve } from './curves.js';

const AIR_DENSITY = 0.0012; // g/cm³
const DRAG_CD = 0.47; // 공의 항력 계수
const MAX_CONTACT = 10;

export class Sim {
  constructor(RAPIER, world, opts = {}) {
    this.RAPIER = RAPIER;
    this.def = world;
    this.g = world.gravity;
    this.dt = opts.dt ?? world.dt;
    // 중력만으로 움직이는 장치는 g를 바꿔도 궤적은 같고 시간만 √(g0/g)배가 된다(상사 법칙).
    // 충돌도 공기 저항(속력의 제곱)도 이 법칙을 따른다. 그래서 운동은 항상 기준 중력으로 풀고,
    // 경과 시간만 k배 빠르게 흘린다. 따르지 않는 것은 와전류(속력의 1제곱)와 전구의 발열이며,
    // 이 두 곳에만 k가 등장한다.
    // 근사: 속력에 비례하는 다른 감쇠(징·걸쇠·양동이 축의 마찰 linDamp/angDamp, 두루마리의 0.9/s)에는
    // k를 넣지 않았다. 곧 이 마찰들도 시간과 함께 k배로 달라진다고 가정한 셈이라, 다른 천체에서는
    // 흔들림이 잦아드는 빠르기가 실제와 조금 다르다(달에서 징의 20초 뒤 진폭이 약 0.44rad, 실제는 약 0.37rad).
    // 이 가정 덕분에 자석에 들어가기 전까지의 길이 어느 천체에서나 같다.
    this.k = Math.sqrt((opts.gravity ?? world.gravity) / world.gravity);
    this.base = 0; // 스텝 간격을 바꾼 시점까지의 시간
    this.tau = 0; // 기준 중력으로 잰 시간
    this.time = 0; // 실제로 흐른 시간 = tau / k
    this.stepCount = 0;
    this.air = opts.air ?? true;
    this.live = opts.live ?? false; // 직접 만지며 놀 때: 쓰러진 패도 건드리면 다시 움직인다
    this.hand = null; // 손가락으로 집고 있는 것
    this.pinned = false; // 출발 핀이 기록을 따라 움직이는 동안에는 여기서 움직이지 않는다
    this.tapeOn = null; // 접시의 공이 기록을 따라 움직이는 동안의 회로 개폐(null이면 그때의 공 위치로 정해진다)
    this.events = [];
    this.flags = {};
    this.melt = []; // 무언가에 부딪혀 다시 움직일 수 있게 해 줄 패
    this.energyPeak = 0; // 가장 기세 좋게 움직이는 물체의 속력의 제곱

    const physWorld = (this.w = new RAPIER.World({ x: 0, y: -this.g, z: 0 }));
    physWorld.timestep = this.dt;
    const params = physWorld.integrationParameters;
    params.lengthUnit = 1;
    params.numSolverIterations = world.solverIterations ?? 6;
    params.contact_natural_frequency = world.contactHz ?? 120;
    params.maxCcdSubsteps = 2;
    this.queue = new RAPIER.EventQueue(true);

    this.bodies = [];
    this.byId = new Map();
    this.colliderInfo = new Map();
    this.colliderCount = 0;
    this.balls = [];
    this.freezers = [];
    for (const def of world.bodies) this.#addBody(def);
    this.joints = (world.joints ?? []).map((j) => this.#addJoint(j));
    this.surfaces = [
      ...(world.wires ?? []).map((def) => new Wire(def)),
      ...(world.revolves ?? []).map((def) => new Revolve(def)),
    ];
    this.ropes = (world.ropes ?? []).map((ropeDef) => this.#addRope(ropeDef));
    this.cradles = (world.cradles ?? []).map((cradle) => ({
      ...cradle,
      b: cradle.balls.map((id) => this.byId.get(id)),
      hits: 0,
    }));
    this.movers = (world.movers ?? []).map((mover) => ({ ...mover, b: this.byId.get(mover.body) }));
    this.lamp = world.lamp
      ? { ...world.lamp, b: this.byId.get(world.lamp.ball), on: false, since: 0, T: 293, lit: false }
      : null;
    this.scroll = world.scroll ? { ...world.scroll, s: 0, v: 0, go: -1, done: false } : null;
    this.fields = world.fields ?? [];
    this.rules = world.rules ?? [];
    this.ruleDone = new Array(this.rules.length).fill(false);
    this.pairs = new Map();

    this.c = [];
    for (let i = 0; i < MAX_CONTACT; i++) {
      this.c.push({
        s: null,
        seg: 0,
        nx: 0,
        ny: 0,
        nz: 0,
        gap: 0,
        gapT: 0,
        rest: 0,
        lam: 0,
        tx: 0,
        ty: 0,
        tz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        sp: 0,
      });
    }
  }

  #addBody(def) {
    const { RAPIER, w: physWorld } = this;
    let desc;
    if (def.type === 'dynamic') desc = RAPIER.RigidBodyDesc.dynamic();
    else if (def.type === 'kinematic') desc = RAPIER.RigidBodyDesc.kinematicPositionBased();
    else desc = RAPIER.RigidBodyDesc.fixed();
    const pos = def.pos ?? [0, 0, 0],
      rot = def.rot ?? [0, 0, 0, 1];
    desc.setTranslation(pos[0], pos[1], pos[2]).setRotation({ x: rot[0], y: rot[1], z: rot[2], w: rot[3] });
    if (def.type === 'dynamic') {
      desc.setCanSleep(this.live || (def.canSleep ?? true));
      if (def.ccd) desc.setCcdEnabled(true);
      if (def.linDamp) desc.setLinearDamping(def.linDamp);
      if (def.angDamp) desc.setAngularDamping(def.angDamp);
      if (def.ball) desc.setGravityScale(0); // 공의 중력과 공기 저항은 직접 적분한다
      if (def.ball?.mass) {
        const { mass, r: radius, k: gyration } = def.ball,
          inertia = gyration * mass * radius * radius;
        desc.setAdditionalMassProperties(
          mass,
          { x: 0, y: 0, z: 0 },
          { x: inertia, y: inertia, z: inertia },
          { x: 0, y: 0, z: 0, w: 1 },
        );
      } // 속이 빈 공은 질량과 관성 모멘트를 직접 지정한다
      if (def.iters) desc.setAdditionalSolverIterations(def.iters);
    }
    const body = physWorld.createRigidBody(desc);
    const rec = { id: def.id, def, body, ball: null, index: this.bodies.length };
    for (const colDef of def.colliders ?? []) {
      const desc = this.#colliderDesc(colDef);
      const col = physWorld.createCollider(desc, body);
      this.colliderInfo.set(col.handle, { rec, c: colDef, n: ++this.colliderCount });
      if (rec.collider === undefined) rec.collider = col;
    }
    if (def.freeze) {
      // 작고 가벼운 패는 초속 4cm에 해당하는 충격량보다 약한 접촉 알림을 받지 않는다
      const lim = (body.mass() * 4) / this.dt;
      for (let i = 0; i < body.numColliders(); i++) body.collider(i).setContactForceEventThreshold(lim);
      this.freezers.push(rec);
      rec.still = 0;
    }
    if (this.live) {
      rec.frozen = rec.taped = false;
      rec.weight = def.ball?.mass ?? body.mass();
    }
    if (def.asleep && def.type === 'dynamic') body.sleep();
    if (def.ball) {
      const radius = def.ball.r,
        mass = def.ball.mass ?? body.mass(); // 직접 지정한 질량은 다음 한 스텝 전까지 body.mass()에 반영되지 않는다
      rec.ball = {
        R: radius,
        m: mass,
        I: (def.ball.k ?? 0.4) * mass * radius * radius, // 속이 찬 공은 2/5, 얇은 껍질은 2/3
        e: def.ball.e, // 철사나 접시에 부딪혔을 때의 반발 계수. 적혀 있지 않으면 면 쪽의 값을 쓴다
        drag: (0.5 * AIR_DENSITY * DRAG_CD * Math.PI * radius * radius) / mass,
        crr: def.ball.crr ?? 0.0012,
        touching: new Set(),
        prev: new Set(),
        force: 0,
        surf: 0,
        lastImpact: -1,
      };
      this.balls.push(rec);
    }
    this.bodies.push(rec);
    this.byId.set(def.id, rec);
    return rec;
  }

  #colliderDesc(col) {
    const { RAPIER } = this;
    const Desc = RAPIER.ColliderDesc;
    let desc;
    switch (col.shape) {
      case 'ball':
        desc = Desc.ball(col.r);
        break;
      case 'box':
        desc = col.round
          ? Desc.roundCuboid(
              col.size[0] / 2 - col.round,
              col.size[1] / 2 - col.round,
              col.size[2] / 2 - col.round,
              col.round,
            )
          : Desc.cuboid(col.size[0] / 2, col.size[1] / 2, col.size[2] / 2);
        break;
      case 'cyl':
        desc = Desc.cylinder(col.h / 2, col.r);
        break;
      case 'capsule':
        desc = Desc.capsule(col.h / 2, col.r);
        break;
      case 'cone':
        desc = Desc.cone(col.h / 2, col.r);
        break;
      case 'hull':
        desc = Desc.convexHull(Float32Array.from(col.pts));
        break;
      case 'mesh':
        desc = Desc.trimesh(
          Float32Array.from(col.verts),
          Uint32Array.from(col.tris),
          RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
        );
        break;
      default:
        throw new Error(`unknown shape ${col.shape}`);
    }
    const pos = col.pos ?? [0, 0, 0],
      rot = col.rot ?? [0, 0, 0, 1];
    desc.setTranslation(pos[0], pos[1], pos[2]).setRotation({ x: rot[0], y: rot[1], z: rot[2], w: rot[3] });
    desc.setDensity(col.density ?? 1);
    desc.setFriction(col.mu ?? 0.4);
    desc.setRestitution(col.e ?? 0.2);
    if (col.eMax) desc.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
    if (col.muMin) desc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    if (col.groups !== undefined) desc.setCollisionGroups(col.groups);
    if (col.sensor) desc.setSensor(true);
    if (!col.mute) desc.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
    // 공은 구름 저항 계산에 매 스텝의 접촉력을 쓴다. 그 밖에는 충돌음이 날 만한 세기만 수집한다
    desc.setContactForceEventThreshold(col.shape === 'ball' ? 0 : (col.quiet ?? 0));
    return desc;
  }

  #addJoint(j) {
    const { RAPIER, w: physWorld } = this;
    const recA = this.byId.get(j.a),
      recB = this.byId.get(j.b);
    if (!recA || !recB) throw new Error(`joint body missing ${j.a} ${j.b}`);
    const vec = (arr) => ({ x: arr[0], y: arr[1], z: arr[2] });
    let data;
    if (j.type === 'revolute') data = RAPIER.JointData.revolute(vec(j.anchorA), vec(j.anchorB), vec(j.axis));
    else if (j.type === 'prismatic') data = RAPIER.JointData.prismatic(vec(j.anchorA), vec(j.anchorB), vec(j.axis));
    else if (j.type === 'spherical') data = RAPIER.JointData.spherical(vec(j.anchorA), vec(j.anchorB));
    else if (j.type === 'fixed')
      data = RAPIER.JointData.fixed(vec(j.anchorA), { x: 0, y: 0, z: 0, w: 1 }, vec(j.anchorB), {
        x: 0,
        y: 0,
        z: 0,
        w: 1,
      });
    else throw new Error(`unknown joint ${j.type}`);
    if (j.limits) {
      data.limitsEnabled = true;
      data.limits = j.limits;
    }
    const joint = physWorld.createImpulseJoint(data, recA.body, recB.body, false);
    if (j.contacts === false) joint.setContactsEnabled(false);
    return { def: j, joint, a: recA, b: recB };
  }

  #addRope(def) {
    const recA = this.byId.get(def.a.body),
      recB = this.byId.get(def.b.body);
    const via = def.via;
    let fixed = 0;
    for (let i = 0; i + 1 < via.length; i++) {
      const dx = via[i + 1][0] - via[i][0],
        dy = via[i + 1][1] - via[i][1],
        dz = via[i + 1][2] - via[i][2];
      fixed += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    const rope = {
      def: def,
      a: recA,
      b: recB,
      E: via,
      fixed,
      L: def.length,
      tension: 0,
      lenA: 0,
      lenB: 0,
      wasTaut: false,
    };
    if (!(rope.L > 0)) {
      const state = this.#ropeState(rope);
      rope.L = state.total + (def.slack ?? 0);
    }
    return rope;
  }

  #anchorWorld(rec, local) {
    const pos = rec.body.translation(),
      rot = rec.body.rotation();
    const tx = 2 * (rot.y * local[2] - rot.z * local[1]),
      ty = 2 * (rot.z * local[0] - rot.x * local[2]),
      tz = 2 * (rot.x * local[1] - rot.y * local[0]);
    return {
      x: pos.x + local[0] + rot.w * tx + rot.y * tz - rot.z * ty,
      y: pos.y + local[1] + rot.w * ty + rot.z * tx - rot.x * tz,
      z: pos.z + local[2] + rot.w * tz + rot.x * ty - rot.y * tx,
    };
  }

  #ropeState(rope) {
    const endA = this.#anchorWorld(rope.a, rope.def.a.at),
      endB = this.#anchorWorld(rope.b, rope.def.b.at);
    const firstEye = rope.E[0],
      lastEye = rope.E[rope.E.length - 1];
    let ax = endA.x - firstEye[0],
      ay = endA.y - firstEye[1],
      az = endA.z - firstEye[2];
    let bx = endB.x - lastEye[0],
      by = endB.y - lastEye[1],
      bz = endB.z - lastEye[2];
    const lenA = Math.sqrt(ax * ax + ay * ay + az * az) || 1e-6,
      lenB = Math.sqrt(bx * bx + by * by + bz * bz) || 1e-6;
    ax /= lenA;
    ay /= lenA;
    az /= lenA;
    bx /= lenB;
    by /= lenB;
    bz /= lenB;
    return { A: endA, B: endB, ax, ay, az, bx, by, bz, la: lenA, lb: lenB, total: lenA + lenB + rope.fixed };
  }

  #solveRope(rope) {
    const { dt } = this;
    let wake = true;
    if (this.live) {
      // 균형을 이루어 멈춰 있는 동안에는 양 끝을 모두 재워 둔다
      const asleepA = rope.a.body.isSleeping(),
        asleepB = rope.b.body.isSleeping();
      if (asleepA && asleepB) return;
      wake = asleepA || asleepB;
    }
    const state = this.#ropeState(rope);
    rope.lenA = state.la;
    rope.lenB = state.lb;
    const stretch = state.total - rope.L;
    rope.tension = 0;
    if (stretch < -0.6) {
      rope.wasTaut = false;
      return;
    }
    const bodyA = rope.a.body,
      bodyB = rope.b.body;
    const velA = bodyA.isDynamic() ? bodyA.velocityAtPoint(state.A) : { x: 0, y: 0, z: 0 };
    const velB = bodyB.isDynamic() ? bodyB.velocityAtPoint(state.B) : { x: 0, y: 0, z: 0 };
    const gdt = this.g * dt;
    let cdot = 0,
      invMassSum = 0;
    if (bodyA.isDynamic()) {
      cdot += velA.x * state.ax + (velA.y - gdt) * state.ay + velA.z * state.az;
      invMassSum += this.#invMassAt(bodyA, state.A, state.ax, state.ay, state.az);
    }
    if (bodyB.isDynamic()) {
      cdot += velB.x * state.bx + (velB.y - gdt) * state.by + velB.z * state.bz;
      invMassSum += this.#invMassAt(bodyB, state.B, state.bx, state.by, state.bz);
    }
    if (invMassSum <= 0) return;
    const bias = stretch > 0 ? (0.15 * stretch) / dt : stretch / dt;
    let lam = (cdot + bias) / invMassSum;
    if (lam <= 0) {
      rope.wasTaut = false;
      return;
    }
    const cap = rope.def.maxTension ? rope.def.maxTension * dt : Infinity;
    if (lam > cap) lam = cap;
    rope.tension = lam / dt;
    if (!rope.wasTaut && cdot > 15)
      this.events.push({
        t: this.time,
        type: 'taut',
        id: rope.def.id,
        v: cdot,
        x: state.A.x,
        y: state.A.y,
        z: state.A.z,
      });
    rope.wasTaut = true;
    if (bodyA.isDynamic())
      bodyA.applyImpulseAtPoint({ x: -lam * state.ax, y: -lam * state.ay, z: -lam * state.az }, state.A, wake);
    if (bodyB.isDynamic())
      bodyB.applyImpulseAtPoint({ x: -lam * state.bx, y: -lam * state.by, z: -lam * state.bz }, state.B, wake);
  }

  /** 점 P를 방향 d로 밀었을 때의 유효 질량의 역수 */
  #invMassAt(body, point, dx, dy, dz) {
    const com = body.worldCom();
    const rx = point.x - com.x,
      ry = point.y - com.y,
      rz = point.z - com.z;
    const tx = ry * dz - rz * dy,
      ty = rz * dx - rx * dz,
      tz = rx * dy - ry * dx;
    const invInertia = body.effectiveWorldInvInertia();
    const el = invInertia.elements;
    // 대칭 행렬 [m11 m12 m13 m22 m23 m33]
    const ix = el[0] * tx + el[1] * ty + el[2] * tz,
      iy = el[1] * tx + el[3] * ty + el[4] * tz,
      iz = el[2] * tx + el[4] * ty + el[5] * tz;
    return body.invMass() + tx * ix + ty * iy + tz * iz;
  }

  #solveBall(rec) {
    const { dt } = this;
    const ball = rec.ball,
      body = rec.body;
    if (body.isSleeping() || !body.isEnabled() || !body.isDynamic()) {
      ball.surf = 0;
      return;
    }
    const pos = body.translation(),
      linVel = body.linvel(),
      angVel = body.angvel();
    const { R: radius, m: mass, I: inertia } = ball;
    let vx = linVel.x,
      vy = linVel.y,
      vz = linVel.z,
      wx = angVel.x,
      wy = angVel.y,
      wz = angVel.z;

    // 중력과 공기 저항
    vy -= this.g * dt;
    if (this.air) {
      const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const damp = 1 / (1 + ball.drag * speed * dt);
      vx *= damp;
      vy *= damp;
      vz *= damp;
    }
    // 와전류 브레이크: 자석이 늘어선 구간을 지나는 도체 공에는 속력에 비례하는 저항이 작용한다(렌츠의 법칙)
    if (rec.def.eddy) {
      for (const field of this.fields) {
        if (
          pos.x < field.lo[0] ||
          pos.x > field.hi[0] ||
          pos.y < field.lo[1] ||
          pos.y > field.hi[1] ||
          pos.z < field.lo[2] ||
          pos.z > field.hi[2]
        )
          continue;
        const brake = 1 / (1 + (field.rate / this.k) * rec.def.eddy * dt);
        vx *= brake;
        vy *= brake;
        vz *= brake;
        wx *= brake;
        wy *= brake;
        wz *= brake;
      }
    }
    // 직전 스텝에서 Rapier 쪽 면으로부터 받던 힘에 의한 구름 저항
    if (ball.force > 0) {
      const spinRate = Math.sqrt(wx * wx + wy * wy + wz * wz);
      const spinLoss = (ball.crr * radius * ball.force * dt) / inertia;
      const scale = spinRate > spinLoss ? 1 - spinLoss / spinRate : 0;
      wx *= scale;
      wy *= scale;
      wz *= scale;
    }

    // --- 접촉 후보를 모은다 ---
    let count = 0;
    const reach = radius + 0.35 + Math.sqrt(vx * vx + vy * vy + vz * vz) * dt;
    const tmp = ball.prev;
    ball.prev = ball.touching;
    ball.touching = tmp;
    ball.touching.clear();
    for (const surface of this.surfaces) {
      if (count >= MAX_CONTACT) break;
      if (!surface.near(pos.x, pos.y, pos.z, reach)) continue;
      const seg = surface.locate(pos.x, pos.y, pos.z);
      const gap = surface.eval(pos.x, pos.y, pos.z, radius, seg);
      if (gap > 0.35 + reach - radius) continue;
      const contact = this.c[count];
      contact.s = surface;
      contact.seg = seg;
      contact.gap = gap;
      contact.nx = surface.nx;
      contact.ny = surface.ny;
      contact.nz = surface.nz;
      const normalVel = vx * contact.nx + vy * contact.ny + vz * contact.nz;
      if (gap + normalVel * dt > 0.05) continue;
      // 파고든 것은 한 번에 바로잡지 않고 매 스텝 20%씩 되돌린다
      contact.gapT = gap < 0 ? gap * 0.8 : 0;
      contact.rest =
        !ball.prev.has(surface) && normalVel < -6
          ? -(ball.e === undefined ? surface.e : (ball.e + surface.e) / 2) * normalVel
          : 0;
      contact.vin = normalVel;
      contact.lam = contact.tx = contact.ty = contact.tz = contact.rx = contact.ry = contact.rz = contact.sp = 0;
      count++;
    }

    if (count > 0) {
      const rollMass = mass / (1 + (mass * radius * radius) / inertia);
      for (let iter = 0; iter < 14; iter++) {
        for (let i = 0; i < count; i++) {
          const contact = this.c[i],
            surface = contact.s;
          // 한 스텝 뒤의 위치에서 틈이 정확히 gapT가 되는 법선 충격량을 구한다(SHAKE 방식).
          // 휘어진 레일에서도 속도의 크기를 빼앗지 않는다.
          const gapNext = surface.eval(pos.x + vx * dt, pos.y + vy * dt, pos.z + vz * dt, radius, contact.seg);
          let den = contact.nx * surface.nx + contact.ny * surface.ny + contact.nz * surface.nz;
          if (den < 0.3) den = 0.3;
          let dLambda = (mass * (contact.gapT - gapNext)) / (dt * den);
          if (contact.rest > 0) {
            const dRest = mass * (contact.rest - (vx * contact.nx + vy * contact.ny + vz * contact.nz));
            if (dRest > dLambda) dLambda = dRest;
          }
          const newLambda = contact.lam + dLambda > 0 ? contact.lam + dLambda : 0;
          dLambda = newLambda - contact.lam;
          contact.lam = newLambda;
          vx += (dLambda * contact.nx) / mass;
          vy += (dLambda * contact.ny) / mass;
          vz += (dLambda * contact.nz) / mass;

          // 정지 마찰/운동 마찰(쿨롱). 접촉점의 속도 u = v + ω×(-R n)
          let ux = vx - radius * (wy * contact.nz - wz * contact.ny),
            uy = vy - radius * (wz * contact.nx - wx * contact.nz),
            uz = vz - radius * (wx * contact.ny - wy * contact.nx);
          const slipNormal = ux * contact.nx + uy * contact.ny + uz * contact.nz;
          ux -= slipNormal * contact.nx;
          uy -= slipNormal * contact.ny;
          uz -= slipNormal * contact.nz;
          let tx = contact.tx - rollMass * ux,
            ty = contact.ty - rollMass * uy,
            tz = contact.tz - rollMass * uz;
          const slipLen = Math.sqrt(tx * tx + ty * ty + tz * tz),
            lim = surface.mu * contact.lam;
          if (slipLen > lim) {
            const clamp = lim / slipLen;
            tx *= clamp;
            ty *= clamp;
            tz *= clamp;
          }
          const dx = tx - contact.tx,
            dy = ty - contact.ty,
            dz = tz - contact.tz;
          contact.tx = tx;
          contact.ty = ty;
          contact.tz = tz;
          vx += dx / mass;
          vy += dy / mass;
          vz += dz / mass;
          const spinPerImpulse = -radius / inertia;
          wx += spinPerImpulse * (contact.ny * dz - contact.nz * dy);
          wy += spinPerImpulse * (contact.nz * dx - contact.nx * dz);
          wz += spinPerImpulse * (contact.nx * dy - contact.ny * dx);

          // 구름 저항과 접점 둘레의 스핀 마찰
          const spinNormal = wx * contact.nx + wy * contact.ny + wz * contact.nz;
          let rx = contact.rx - inertia * (wx - spinNormal * contact.nx),
            ry = contact.ry - inertia * (wy - spinNormal * contact.ny),
            rz = contact.rz - inertia * (wz - spinNormal * contact.nz);
          const rollLen = Math.sqrt(rx * rx + ry * ry + rz * rz),
            rlim = surface.crr * radius * contact.lam;
          if (rollLen > rlim) {
            const clamp = rlim / rollLen;
            rx *= clamp;
            ry *= clamp;
            rz *= clamp;
          }
          wx += (rx - contact.rx) / inertia;
          wy += (ry - contact.ry) / inertia;
          wz += (rz - contact.rz) / inertia;
          contact.rx = rx;
          contact.ry = ry;
          contact.rz = rz;
          const slim = surface.spin * radius * contact.lam;
          let spinImpulse = contact.sp - inertia * spinNormal;
          if (spinImpulse > slim) spinImpulse = slim;
          else if (spinImpulse < -slim) spinImpulse = -slim;
          const dSpin = (spinImpulse - contact.sp) / inertia;
          contact.sp = spinImpulse;
          wx += dSpin * contact.nx;
          wy += dSpin * contact.ny;
          wz += dSpin * contact.nz;
        }
      }
      let total = 0,
        best = 0,
        bestSurface = null;
      for (let i = 0; i < count; i++) {
        const contact = this.c[i];
        if (contact.lam <= 0) continue;
        ball.touching.add(contact.s);
        total += contact.lam;
        if (contact.lam > best) {
          best = contact.lam;
          bestSurface = contact.s;
        }
        if (!ball.prev.has(contact.s) && -contact.vin > 9 && this.tau - ball.lastImpact > 0.012) {
          ball.lastImpact = this.tau;
          this.events.push({
            t: this.time,
            type: 'hit',
            a: rec.id,
            b: contact.s.id,
            sa: rec.def.sound,
            sb: contact.s.sound,
            j: mass * -contact.vin,
            x: pos.x,
            y: pos.y,
            z: pos.z,
          });
        }
      }
      ball.railForce = total / dt;
      ball.railSurf = bestSurface;
    } else {
      ball.railForce = 0;
      ball.railSurf = null;
    }

    body.setLinvel({ x: vx, y: vy, z: vz }, false);
    body.setAngvel({ x: wx, y: wy, z: wz }, false);
  }

  /**
   * 뉴턴의 요람.
   * 일반적인 솔버는 "서로 맞닿은 공의 줄"을 하나의 덩어리로 묶어 풀기 때문에, 끝의 하나만
   * 튀어 나가는 현상을 재현하지 못한다. 실물에서는 압축파가 한 쌍씩 차례로 전달되므로, 이웃한 두 공의
   * 충돌(운동량 보존+반발 계수)을 서로 다가가는 쌍이 없어질 때까지 차례대로 푼다.
   */
  #solveCradle(cradle) {
    const { dt } = this;
    const balls = cradle.b,
      count = balls.length;
    if (balls.every((rec) => rec.body.isSleeping() || !rec.body.isDynamic())) return;
    const pos = balls.map((rec) => rec.body.translation()),
      spin = balls.map((rec) => rec.body.angvel().z),
      was = [...spin];
    const L = cradle.L,
      piv = cradle.pivots;
    // 진자의 각속도만 상태량으로 둔다. 공 중심의 속도는 ω × (공 중심 - 받침점)
    const vel = (i) => [-spin[i] * (pos[i].y - piv[i][1]), spin[i] * (pos[i].x - piv[i][0])];
    let peak = 0;
    for (let sweep = 0; sweep < 40; sweep++) {
      let any = false;
      for (let i = 0; i + 1 < count; i++) {
        let nx = pos[i + 1].x - pos[i].x,
          ny = pos[i + 1].y - pos[i].y;
        const dist = Math.sqrt(nx * nx + ny * ny);
        nx /= dist;
        ny /= dist;
        const velA = vel(i),
          velB = vel(i + 1);
        const closing = (velA[0] - velB[0]) * nx + (velA[1] - velB[1]) * ny;
        const gap = dist - 2 * cradle.r;
        if (closing <= 1e-4 || gap - closing * dt > 0.0008) continue;
        const bounce = closing > 2 ? cradle.e : 0;
        // 법선 방향 충격량 J에 대한 진자 i의 응답 dω = J·(팔 × n)/I
        const armI = -(pos[i].y - piv[i][1]) * nx + (pos[i].x - piv[i][0]) * ny;
        const armJ = -(pos[i + 1].y - piv[i + 1][1]) * nx + (pos[i + 1].x - piv[i + 1][0]) * ny;
        const impulse = ((1 + bounce) * closing) / (armI * armI + armJ * armJ);
        spin[i] -= impulse * armI;
        spin[i + 1] += impulse * armJ;
        if (closing > peak) peak = closing;
        any = true;
      }
      if (!any) break;
    }
    for (let i = 0; i < count; i++) {
      if (spin[i] === was[i]) continue;
      const velI = vel(i);
      const wake = !this.live || peak > 0.8 || balls[i].body.isSleeping();
      balls[i].body.setLinvel({ x: velI[0], y: velI[1], z: 0 }, wake);
      balls[i].body.setAngvel({ x: 0, y: 0, z: spin[i] }, wake);
    }
    if (peak > 4) {
      cradle.hits++;
      const mass = balls[0].body.mass();
      this.events.push({
        t: this.time,
        type: 'hit',
        a: balls[0].id,
        b: balls[1].id,
        sa: 'steel',
        sb: 'steel',
        cradle: true,
        j: 0.5 * mass * peak,
        x: pos[2].x,
        y: pos[2].y,
        z: pos[2].z,
      });
    }
  }

  #move(mover) {
    let phase = (this.tau - mover.t0) / mover.dur;
    if (phase < 0) phase = 0;
    else if (phase > 1) phase = 1;
    phase = phase * phase * (3 - 2 * phase);
    mover.b.body.setNextKinematicTranslation({
      x: mover.from[0] + (mover.to[0] - mover.from[0]) * phase,
      y: mover.from[1] + (mover.to[1] - mover.from[1]) * phase,
      z: mover.from[2] + (mover.to[2] - mover.from[2]) * phase,
    });
  }

  step() {
    const { dt } = this;
    if (!this.pinned) for (const mover of this.movers) this.#move(mover);
    if (this.hand) this.#hold(this.hand);
    for (const ball of this.balls) this.#solveBall(ball);
    for (const rope of this.ropes) this.#solveRope(rope);
    for (const cradle of this.cradles) this.#solveCradle(cradle);
    this.w.step(this.queue);
    this.stepCount++;
    this.tau = this.base + this.stepCount * dt;
    this.time = this.tau / this.k;

    for (const ball of this.balls) {
      ball.ball.force = 0;
      ball.ball.other = null;
    }
    this.queue.drainContactForceEvents((ev) => {
      const handle1 = ev.collider1(),
        handle2 = ev.collider2();
      const infoA = this.colliderInfo.get(handle1),
        infoB = this.colliderInfo.get(handle2);
      if (!infoA || !infoB) return;
      const force = ev.totalForceMagnitude();
      if (infoA.rec.ball) {
        infoA.rec.ball.force += force;
        infoA.rec.ball.other = infoB;
      }
      if (infoB.rec.ball) {
        infoB.rec.ball.force += force;
        infoB.rec.ball.other = infoA;
      }
      if (this.live) {
        if (infoA.rec.frozen || infoA.rec.taped) this.#knock(infoA.rec, infoB.rec, force * dt);
        if (infoB.rec.frozen || infoB.rec.taped) this.#knock(infoB.rec, infoA.rec, force * dt);
      }
      this.#impact(infoA, infoB, force * dt);
    });
    if (this.stepCount % 10 === 0) this.live ? this.#tend() : this.#freeze();
    this.#circuit(dt);
    this.#unroll(dt);
    for (let i = 0; i < this.rules.length; i++) if (!this.ruleDone[i]) this.#rule(i);
  }

  /** 쓰러져 완전히 멈춘 패는 이후 정지한 물체로 다룬다(정지 마찰로 움직이지 않는 것과 같다) */
  #freeze() {
    const lim = 0.8;
    for (let i = this.freezers.length - 1; i >= 0; i--) {
      const rec = this.freezers[i],
        body = rec.body;
      if (body.isSleeping()) continue;
      const rot = body.rotation();
      if (1 - 2 * (rot.x * rot.x + rot.z * rot.z) > 0.9) continue; // 아직 서 있다
      const vel = body.linvel(),
        angVel = body.angvel();
      const energy =
        vel.x * vel.x + vel.y * vel.y + vel.z * vel.z + angVel.x * angVel.x + angVel.y * angVel.y + angVel.z * angVel.z;
      rec.still = energy < lim ? rec.still + 1 : 0;
      if (rec.still < 14) continue;
      body.setBodyType(this.RAPIER.RigidBodyType.Fixed, false);
      this.freezers.splice(i, 1);
    }
  }

  // 직접 만지며 놀 때: 쓰러져 멈춘 패를 굳혀 두는 것은 같다. 다만 무언가 부딪히거나 받침이 빠지면 다시 움직이는 물체로 되돌린다
  // (그 대상을 melt에 담고, 어떻게 되돌릴지는 호출하는 쪽에서 정한다)
  fix(rec) {
    rec.frozen = true;
    rec.still = 0;
    rec.body.setBodyType(this.RAPIER.RigidBodyType.Fixed, false);
  }
  thaw(rec) {
    if (!rec.frozen) return;
    rec.frozen = false;
    rec.still = 0;
    rec.body.setBodyType(this.RAPIER.RigidBodyType.Dynamic, true);
    rec.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    rec.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  #knock(rec, by, impulse) {
    const weight = by.def.type === 'dynamic' && !by.frozen && !by.taped ? by.weight : 0;
    if (weight && impulse > rec.weight * 3 + weight * this.g * this.dt * 4) this.melt.push({ r: rec, by });
  }
  /** 10스텝마다 하는 순찰. 움직이는 물체에 닿아 있는 것은 깨우고, 쓰러져 멈춘 패는 굳힌다 */
  #tend() {
    const near = [];
    this.energyPeak = 0;
    for (const rec of this.bodies) {
      if (rec.def.type !== 'dynamic' || rec.frozen || rec.taped) continue;
      const body = rec.body;
      if (body.isSleeping() || !body.isDynamic() || !body.isEnabled()) continue;
      const vel = body.linvel(),
        angVel = body.angvel(),
        vel2 = vel.x * vel.x + vel.y * vel.y + vel.z * vel.z,
        angVel2 = angVel.x * angVel.x + angVel.y * angVel.y + angVel.z * angVel.z,
        energy = vel2 + angVel2 * (rec.arm ?? 1);
      if (energy > this.energyPeak) this.energyPeak = energy;
      if (energy > 0.5) near.push(rec);
      if (!rec.def.freeze) continue;
      const rot = body.rotation();
      rec.still =
        1 - 2 * (rot.x * rot.x + rot.z * rot.z) < 0.9 && vel2 + angVel2 < 0.8 && this.hand?.rec !== rec
          ? rec.still + 1
          : 0;
      if (rec.still >= 14) this.fix(rec);
    }
    for (const rec of near)
      for (let i = 0; i < rec.body.numColliders(); i++) {
        const collider = rec.body.collider(i);
        this.w.contactPairsWith(collider, (other) => {
          const touched = this.colliderInfo.get(other.handle)?.rec;
          if (
            !touched ||
            touched === rec ||
            touched.def.type !== 'dynamic' ||
            !(touched.frozen || touched.taped || touched.body.isSleeping())
          )
            return;
          let lean = false;
          const set = touched.frozen || touched.taped;
          this.w.contactPair(collider, other, (manifold, flip) => {
            if (manifold.numContacts() > 0 && (!set || manifold.normal().y * (flip ? -1 : 1) > 0.3)) lean = true;
          });
          if (lean) near.wake = [...(near.wake ?? []), [touched, rec]]; // 패는 기대고 있던 상대가 움직였을 때만
        });
      }
    for (const [target, source] of near.wake ?? [])
      target.frozen || target.taped ? this.melt.push({ r: target, by: source }) : target.body.wakeUp();
  }

  /** 접촉력이 솟는 순간을 "부딪힌 소리"로 잡아낸다 */
  #impact(infoA, infoB, impulse) {
    const key = infoA.n < infoB.n ? infoA.n * 1e6 + infoB.n : infoB.n * 1e6 + infoA.n;
    let rec = this.pairs.get(key);
    if (!rec) {
      rec = { t: -1, last: -1 };
      this.pairs.set(key, rec);
    }
    const fresh = this.tau - rec.last > 0.004;
    rec.last = this.tau;
    const massA = infoA.rec.def.type === 'dynamic' ? infoA.rec.body.mass() : Infinity,
      massB = infoB.rec.def.type === 'dynamic' ? infoB.rec.body.mass() : Infinity;
    const reduced = 1 / (1 / massA + 1 / massB);
    const deltaV = impulse / reduced;
    if (deltaV > (fresh ? 5 : 22) && this.tau - rec.t > 0.02) {
      rec.t = this.tau;
      const pos = (infoA.rec.def.type === 'dynamic' ? infoA : infoB).rec.body.translation();
      this.events.push({
        t: this.time,
        type: 'hit',
        a: infoA.rec.id,
        b: infoB.rec.id,
        sa: infoA.c.sound ?? infoA.rec.def.sound,
        sb: infoB.c.sound ?? infoB.rec.def.sound,
        na: infoA.c.note,
        nb: infoB.c.note,
        j: impulse,
        x: pos.x,
        y: pos.y,
        z: pos.z,
      });
    }
  }

  /**
   * 둘로 갈라진 구리 접시에 쇠구슬이 다리를 놓으면 회로가 닫히고 전구가 켜진다.
   * 필라멘트는 "전기로 데워지고 T⁴으로 복사해 식는" 열수지를 그대로 적분하므로,
   * 공이 굴러 접점이 끊기는 동안에는 깜빡이다가 안정된다.
   */
  #circuit(step) {
    const lamp = this.lamp,
      dt = step / this.k; // 발열은 실제 시간으로 진행한다
    if (!lamp) return;
    let pos = lamp.b.body.translation();
    const bridge = (rec, where) => {
      const dx = where.x - lamp.x,
        dz = where.z - lamp.z;
      return rec.ball.railForce > 0 && dx * dx < lamp.half * lamp.half && dz * dz < 9 && where.y < lamp.y;
    };
    let closed = this.tapeOn ?? bridge(lamp.b, pos);
    if (!closed && this.live)
      for (const ball of this.balls)
        if (ball.def.conduct) {
          const ballPos = ball.body.translation();
          if (bridge(ball, ballPos)) {
            closed = true;
            pos = ballPos;
            break;
          }
        } // 전기가 통하는 공이라면 어느 것이 다리를 놓아도 된다
    if (closed !== lamp.on) {
      lamp.on = closed;
      lamp.since = this.time;
      this.events.push({ t: this.time, type: 'circuit', on: closed, x: pos.x, y: pos.y, z: pos.z });
    }
    const temp = lamp.T,
      x = temp / 2700,
      ratio = 2700 / temp;
    // 저항은 T^1.2에 비례(x^1.2 = x·x^0.2를 제곱근으로 근사하지 않고, 거듭제곱을 피해 유리식으로 계산)
    const r02 = 0.62 + 0.48 * x - 0.1 * x * x;
    lamp.T = temp + (dt * 2700 * ((closed ? ratio / r02 : 0) - x * x * x * x)) / 0.21;
    if (lamp.T < 293) lamp.T = 293;
    if (!lamp.lit && closed && this.time - lamp.since > 0.1) {
      lamp.lit = true;
      this.flags.lit = this.time;
      this.events.push({ t: this.time, type: 'flag', flag: 'lit', x: pos.x, y: pos.y, z: pos.z });
      if (this.scroll) this.scroll.go = this.tau + 0.25;
    }
  }

  /** 두루마리: 축이 종이를 풀면서 떨어진다(병진과 회전의 운동 방정식. 요요와 같다) */
  #unroll(dt) {
    const scroll = this.scroll;
    if (!scroll || scroll.go < 0 || this.tau < scroll.go || scroll.done) return;
    const rest = scroll.len - scroll.s;
    const radius2 = scroll.core * scroll.core + (scroll.paper * rest) / Math.PI; // 남은 종이로 정해지는 감긴 반지름의 제곱
    const beta =
      (0.5 * (scroll.core * scroll.core * scroll.mCore + radius2 * scroll.mPaper * (rest / scroll.len))) /
      (radius2 * (scroll.mCore + scroll.mPaper * (rest / scroll.len)));
    scroll.v += (this.g / (1 + beta)) * dt;
    scroll.v *= 1 - 0.9 * dt;
    scroll.s += scroll.v * dt;
    if (scroll.s >= scroll.len) {
      scroll.s = scroll.len;
      if (scroll.v > 14) {
        this.events.push({
          t: this.time,
          type: 'hit',
          a: 'scroll',
          b: 'scroll',
          sa: 'scroll',
          sb: 'scroll',
          j: scroll.v * 6,
          x: scroll.x,
          y: scroll.y - scroll.len,
          z: scroll.z,
        });
        scroll.v *= -0.34;
      } else {
        scroll.v = 0;
        scroll.done = true;
      }
    }
  }

  // ------------------------------------------------------------ 직접 만지며 놀기 위한 진입점
  /** 강체를 추가한다. def는 world.bodies와 같은 형식 */
  add(def) {
    return this.#addBody(def);
  }
  /** 움직이지 않는 입체를 책상·벽과 같은 강체에 추가한다 */
  addFixed(list) {
    const rec = this.bodies[0];
    for (const item of list) {
      const col = this.w.createCollider(this.#colliderDesc(item), rec.body);
      this.colliderInfo.set(col.handle, { rec, c: item, n: ++this.colliderCount });
    }
  }
  remove(rec) {
    for (let i = 0; i < rec.body.numColliders(); i++) this.colliderInfo.delete(rec.body.collider(i).handle);
    if (this.hand?.rec === rec) this.hand = null;
    this.w.removeRigidBody(rec.body);
    this.byId.delete(rec.id);
    for (const list of [this.bodies, this.balls]) {
      const i = list.indexOf(rec);
      if (i >= 0) list.splice(i, 1);
    }
    if (this.pairs.size > 4000) this.pairs.clear();
  }
  setDt(dt) {
    if (dt === this.dt) return;
    this.base = this.tau;
    this.stepCount = 0;
    this.dt = dt;
    this.w.timestep = dt;
  }
  setTime(tau) {
    this.base = tau;
    this.stepCount = 0;
    this.tau = tau;
    this.time = tau / this.k;
  }
  /** 강체가 모두 멈춰 있을 때 시간만 흘린다(전구의 열과 두루마리는 계속 움직인다) */
  idle(ms) {
    for (let i = 0; i < ms; i++) {
      this.setTime(this.tau + 0.001);
      this.#circuit(0.001);
      this.#unroll(0.001);
    }
  }

  /**
   * 손가락으로 집는다. 매 스텝 손끝(target)을 향하는 속도를 목표로 하되, 낼 수 있는 힘에는 상한을 둔다.
   * 그래서 무거운 물체는 천천히 따라오고, 어딘가에 걸리면 멈춘다.
   */
  #hold(hand) {
    const { dt } = this,
      body = hand.rec.body,
      pos = body.translation(),
      vel = body.linvel();
    if (!body.isDynamic()) return;
    if (body.isSleeping()) body.wakeUp();
    if (hand.pin) {
      // 경첩이나 실로 매여 있는 물체는 건드린 지점을 끈다
      const anchor = this.#anchorWorld(hand.rec, hand.at),
        anchorVel = body.velocityAtPoint(anchor),
        ex = hand.target[0] - anchor.x,
        ey = hand.target[1] - anchor.y,
        ez = hand.target[2] - anchor.z,
        dist = Math.sqrt(ex * ex + ey * ey + ez * ez),
        gain = dist > 1e-6 ? Math.min(14, 160 / dist) : 0;
      let jx = ex * gain - anchorVel.x,
        jy = ey * gain - anchorVel.y,
        jz = ez * gain - anchorVel.z;
      const len = Math.sqrt(jx * jx + jy * jy + jz * jz);
      if (len < 1e-6) return;
      jx /= len;
      jy /= len;
      jz /= len;
      const j = Math.min(len / this.#invMassAt(body, anchor, jx, jy, jz), body.mass() * 12 * this.g * dt);
      body.applyImpulseAtPoint({ x: jx * j, y: jy * j, z: jz * j }, anchor, true);
      return;
    }
    const ex = hand.target[0] - pos.x,
      ey = hand.target[1] - pos.y,
      ez = hand.target[2] - pos.z,
      dist = Math.sqrt(ex * ex + ey * ey + ez * ez),
      gain = dist > 1e-6 ? Math.min(20, 300 / dist) : 0;
    let ax = ex * gain - vel.x,
      ay = ey * gain - vel.y + this.g * dt,
      az = ez * gain - vel.z;
    const len = Math.sqrt(ax * ax + ay * ay + az * az),
      lim = 26 * this.g * dt;
    if (len > lim) {
      ax *= lim / len;
      ay *= lim / len;
      az *= lim / len;
    }
    body.setLinvel({ x: vel.x + ax, y: vel.y + ay, z: vel.z + az }, true);
    const angVel = body.angvel(),
      damp = hand.rec.ball ? 1 - 3 * dt : 1 - 14 * dt;
    let wx = angVel.x * damp,
      wy = angVel.y * damp,
      wz = angVel.z * damp;
    if (hand.up) {
      // 패는 집고 있는 동안 똑바로 일어선다
      const rot = body.rotation(),
        yx = 2 * (rot.x * rot.y - rot.w * rot.z),
        yy = 1 - 2 * (rot.x * rot.x + rot.z * rot.z),
        yz = 2 * (rot.y * rot.z + rot.w * rot.x),
        twist = (yy < 0 ? -190 : 190) * dt;
      wx -= yz * twist;
      wz += yx * twist;
    }
    body.setAngvel({ x: wx, y: wy, z: wz }, true);
  }

  /** 상태 감시 */
  #rule(i) {
    const rule = this.rules[i];
    if (rule.type === 'touch') {
      const recA = this.byId.get(rule.a),
        recB = this.byId.get(rule.b);
      let hit = false;
      this.w.contactPair(recA.collider, recB.collider, () => {
        hit = true;
      });
      if (!hit) return;
    } else if (rule.type === 'bridge') {
      // 둘로 갈라진 구리 접시에 쇠구슬이 다리를 놓으면 회로가 닫힌다
      const rec = this.byId.get(rule.body),
        pos = rec.body.translation(),
        dx = pos.x - rule.x,
        dz = pos.z - rule.z;
      if (!(rec.ball.railForce > 0) || dx * dx + dz * dz > rule.within * rule.within) return;
    } else if (rule.type === 'below') {
      const pos = this.byId.get(rule.body).body.translation();
      if (pos[rule.axis ?? 'y'] > rule.value) return;
    } else if (rule.type === 'above') {
      const pos = this.byId.get(rule.body).body.translation();
      if (pos[rule.axis ?? 'y'] < rule.value) return;
    }
    this.ruleDone[i] = true;
    this.flags[rule.flag] = this.time;
    const at = this.byId.get(rule.body ?? rule.a).body.translation();
    this.events.push({ t: this.time, type: 'flag', flag: rule.flag, x: at.x, y: at.y, z: at.z });
  }

  /** 역학적 에너지(에르그). 병진·회전·위치로 나누어 돌려준다 */
  energy(filter) {
    let trans = 0,
      rot = 0,
      pot = 0;
    for (const rec of this.bodies) {
      if (rec.def.type !== 'dynamic' || (filter && !filter(rec))) continue;
      const body = rec.body,
        mass = body.mass(),
        vel = body.linvel(),
        angVel = body.angvel(),
        com = body.worldCom();
      // 속도는 반 스텝 어긋난 값이므로, 위치와 같은 시각으로 보정한 뒤 계산한다
      const vy = vel.y - 0.5 * this.g * this.dt;
      trans += 0.5 * mass * (vel.x * vel.x + vy * vy + vel.z * vel.z);
      if (rec.ball) rot += 0.5 * rec.ball.I * (angVel.x * angVel.x + angVel.y * angVel.y + angVel.z * angVel.z);
      else {
        const el = body.effectiveAngularInertia().elements;
        rot +=
          0.5 *
          (angVel.x * (el[0] * angVel.x + el[1] * angVel.y + el[2] * angVel.z) +
            angVel.y * (el[1] * angVel.x + el[3] * angVel.y + el[4] * angVel.z) +
            angVel.z * (el[2] * angVel.x + el[4] * angVel.y + el[5] * angVel.z));
      }
      pot += mass * this.g * com.y;
    }
    return { trans, rot, pot, total: trans + rot + pot };
  }

  free() {
    this.w.free();
    this.queue.free?.();
  }
}
