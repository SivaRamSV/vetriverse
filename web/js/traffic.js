// Vehicles: better-shaped autos, a TNSTC-style bus and scooters. They drive the whole road network:
// at a junction they may turn into the other road, at a dead end they turn around. They keep left
// and wait for anyone standing in front of them.
(function (T) {
  const { V, C, M } = T;

  function auto(d) {
    const yellow = C('#f7c21a'), black = C('#16161a'), green = C('#1f6b3c'), chrome = C('#c9ccd1');
    d.box(2.0, 0.28, 1.2, -0.1, 0.42, 0, green);                       // floor pan
    d.box(1.25, 0.75, 1.24, -0.55, 0.95, 0, yellow);                   // passenger body
    d.box(1.25, 0.06, 1.26, -0.55, 0.62, 0, black);                    // stripe
    d.box(0.7, 0.62, 1.0, 0.55, 0.88, 0, yellow);                      // front cowl
    d.ball(0.42, 0.88, 0.86, 0, yellow, 0.75, 1.0, 1.2, 10);           // rounded nose
    d.cyl(0.11, 0.11, 0.05, 1.18, 1.0, 0, C('#fff7d9'), 0, Math.PI / 2, 12);   // headlight
    d.box(0.05, 0.72, 1.02, 0.86, 1.55, 0, C('#a9c9dc'), 0, 0, -0.12); // windscreen
    d.box(0.08, 0.05, 1.1, 0.95, 1.92, 0, black);
    // the canvas hood: a curved roof made of a half cylinder lying along the length
    d.cyl(0.66, 0.66, 1.95, -0.25, 1.62, 0, black, 0, Math.PI / 2, 14);
    d.box(1.95, 0.5, 1.34, -0.25, 1.38, 0, black);
    d.box(0.06, 0.55, 1.2, -1.2, 1.32, 0, black);                       // back of the hood
    for (const k of [-1, 1]) d.cyl(0.025, 0.025, 0.9, 0.86, 1.5, k * 0.58, black);
    d.box(0.55, 0.12, 1.0, -0.6, 0.98, 0, C('#2a2a2a'));                // rear seat
    d.box(0.08, 0.35, 0.9, -0.88, 1.2, 0, C('#2a2a2a'));
    d.box(0.05, 0.05, 0.62, 0.55, 1.28, 0, chrome);                     // handlebar
    for (const k of [-1, 1]) d.box(0.12, 0.08, 0.02, 0.9, 1.65, k * 0.62, chrome);   // mirrors
    const wheel = (x, z) => { d.cyl(0.25, 0.25, 0.16, x, 0.25, z, black, Math.PI / 2, 0, 16); d.cyl(0.11, 0.11, 0.17, x, 0.25, z, chrome, Math.PI / 2, 0, 10); };
    wheel(1.0, 0); wheel(-0.85, 0.6); wheel(-0.85, -0.6);
    d.box(0.25, 0.2, 0.4, -1.22, 0.55, 0, black);                       // tail
    return { len: 2.7, wid: 1.35, hgt: 2.0 };
  }
  function bus(d) {
    const cream = C('#efe9d8'), red = C('#b8261f'), glass = C('#2b3a46'), black = C('#151515');
    d.box(10.2, 2.4, 2.5, 0, 1.75, 0, cream);
    d.box(10.24, 0.7, 2.54, 0, 0.85, 0, red);
    d.box(10.24, 0.12, 2.54, 0, 2.98, 0, red);
    for (let i = 0; i < 8; i++) for (const k of [-1, 1]) d.box(0.95, 0.8, 0.04, -3.9 + i * 1.08, 2.15, k * 1.27, glass);
    d.box(0.06, 1.15, 2.25, 5.12, 2.1, 0, glass);                       // windscreen
    d.box(0.08, 0.35, 1.6, 5.13, 2.85, 0, black);                       // destination board
    d.box(0.08, 1.9, 0.9, 4.2, 1.45, 1.27, glass);                      // door
    for (const k of [-1, 1]) d.cyl(0.12, 0.12, 0.05, 5.13, 0.95, k * 0.95, C('#fff7d9'), 0, Math.PI / 2, 10);
    d.box(10.3, 0.16, 2.6, 0, 0.45, 0, black);
    for (const x of [3.4, -3.4]) for (const k of [-1, 1]) { d.cyl(0.5, 0.5, 0.3, x, 0.5, k * 1.12, black, Math.PI / 2, 0, 16); d.cyl(0.22, 0.22, 0.31, x, 0.5, k * 1.12, C('#bfbfbf'), Math.PI / 2, 0, 10); }
    return { len: 10.3, wid: 2.6, hgt: 3.1 };
  }
  function scooter(d) {
    const blue = C('#2a5ab3'), black = C('#151515');
    d.box(1.3, 0.3, 0.42, 0, 0.5, 0, blue); d.box(0.2, 0.75, 0.36, 0.55, 0.85, 0, blue);
    d.box(0.6, 0.12, 0.4, -0.25, 0.75, 0, black); d.box(0.05, 0.05, 0.6, 0.62, 1.25, 0, C('#c9ccd1'));
    for (const x of [0.58, -0.55]) d.cyl(0.22, 0.22, 0.12, x, 0.22, 0, black, Math.PI / 2, 0, 14);
    return { len: 1.6, wid: 0.6, hgt: 1.3 };
  }
  const SHAPES = { auto, bus, scooter };

  T.Traffic = class {
    constructor(scene, town, built, ctx) {
      this.scene = scene; this.built = built; this.ctx = ctx; this.list = []; this.rnd = T.random(99);
      const road = built.road;
      for (const spec of town.traffic || []) {
        if (!built.roads[spec.road]) continue;
        const total = road.length(spec.road);
        spec.vehicles.forEach((kind, i) => {
          const v = this.make(kind);
          v.road = spec.road; v.d = total * (i + 0.5) / spec.vehicles.length; v.dir = i % 2 ? -1 : 1;
          v.speed = kind === 'bus' ? 5.5 : 6 + this.rnd() * 3; v.turned = -1;
          this.list.push(v);
        });
      }
      for (const pb of (town.parked_buses === false ? [] : [])) {   // parked buses are off until there is a proper bus model
        const v = this.make('bus'); v.root.position = pb.at.add(V(0, v.hgt / 2, 0)); this.turnTo(v, -pb.yaw); v.parked = true;
      }
    }
    // Physics owns a rotation quaternion on the vehicle, so rotation.y is ignored: always turn with this.
    turnTo(v, yaw) { v.yaw = yaw; v.root.rotationQuaternion = BABYLON.Quaternion.RotationYawPitchRoll(yaw, 0, 0); }
    make(kind) {
      const b = new T.Batch(), d = T.drawer(b, BABYLON.Matrix.Identity()), size = SHAPES[kind](d);
      const body = b.build(kind, this.scene, this.ctx.townMat);
      body.receiveShadows = true; this.ctx.shadows.addShadowCaster(body);
      const root = BABYLON.MeshBuilder.CreateBox(kind + 'Root', { width: size.len, height: size.hgt, depth: size.wid }, this.scene);
      root.isVisible = false; root.isPickable = false;
      body.parent = root; body.position.y = -size.hgt / 2;
      if (this.ctx.physics) {
        const agg = new BABYLON.PhysicsAggregate(root, BABYLON.PhysicsShapeType.BOX, { mass: 0 }, this.scene);
        agg.body.setMotionType(BABYLON.PhysicsMotionType.ANIMATED); agg.body.disablePreStep = false;
      }
      let driver = null;
      if (kind !== 'bus' && this.ctx.people) {
        driver = this.ctx.people.make(kind === 'scooter' ? 'shirt' : 'random');
        driver.holder.parent = root;
        // seated: feet sink below the floor so the head sits at a driver's height (there is no sitting animation yet)
        driver.holder.position = kind === 'scooter' ? V(-0.2, -size.hgt / 2 - 0.42, 0) : V(0.3, -size.hgt / 2 - 0.3, 0);
        driver.holder.rotation.y = Math.PI / 2;
      }
      const v = { kind, root, body, len: size.len, hgt: size.hgt, driver };
      this.turnTo(v, 0);
      return v;
    }
    update(dt, you) {
      const road = this.built.road;
      for (const v of this.list) {
        const total = road.length(v.road), w = this.built.roads[v.road].width;
        const fwd = road.dir(v.road, v.d).scale(v.dir), pos = v.root.position;
        const to = you.subtract(pos); to.y = 0;
        const ahead = BABYLON.Vector3.Dot(to, fwd), across = Math.abs(BABYLON.Vector3.Dot(to, V(-fwd.z, 0, fwd.x)));
        // wait for people in front, and for the vehicle ahead on the same road
        let speed = v.speed;
        if (ahead > 0 && ahead < v.len / 2 + 3.5 && across < 1.8) speed = 0;
        for (const o of this.list) if (o !== v && o.road === v.road && o.dir === v.dir) { const gap = (o.d - v.d) * v.dir; if (gap > 0 && gap < (v.len + o.len) / 2 + 2.5) speed = Math.min(speed, 0); }
        v.d += v.dir * speed * dt;
        // junctions: sometimes turn into the crossing road
        for (let j = 0; j < this.built.junctions.length; j++) {
          if (j === v.turned) continue;
          const J = this.built.junctions[j], mine = J.roads.find(r => r[0] === v.road);
          if (!mine || Math.abs(mine[1] - v.d) > 1.2) continue;
          v.turned = j;
          if (this.rnd() < 0.45) {
            const other = J.roads.find(r => r[0] !== v.road);
            v.road = other[0]; v.d = other[1];
            const len = road.length(v.road);
            v.dir = v.d < 6 ? 1 : v.d > len - 6 ? -1 : (this.rnd() < 0.5 ? 1 : -1);
            v.d += v.dir * 2;
          }
          break;
        }
        // the end of a road: turn around (the sea end and the hill end are dead ends)
        const len = road.length(v.road);
        if (v.d > len - 1) { v.d = len - 1; v.dir = -1; v.turned = -1; }
        if (v.d < 1) { v.d = 1; v.dir = 1; v.turned = -1; }
        const f = road.dir(v.road, v.d).scale(v.dir), left = V(-f.z, 0, f.x);
        const target = road.point(v.road, v.d).add(left.scale(w / 4)).add(V(0, v.hgt / 2, 0));
        pos.copyFrom(BABYLON.Vector3.Lerp(pos, target, Math.min(1, dt * 10)));
        const yaw = Math.atan2(-f.z, f.x);   // the models face +X
        let diff = yaw - v.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.turnTo(v, v.yaw + diff * Math.min(1, dt * 6));
        if (v.driver) T.animate(v.driver, 0);
      }
    }
  };
})(window.T);
