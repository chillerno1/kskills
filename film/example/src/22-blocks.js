// ============================================================================
// A prop the three scenes share: a 5 by 5 field of blocks. Each block is cool (given) or warm (changed).
// A film's own shared files sit between the kit (10 to 30) and the scenes (50): anything named 2x to 4x.
//   const B = k.blocks(k); scene.add(B.group);
//   B.set(i, warm 0..1, lift 0..1); B.commit();      i = row * 5 + column
//   B.cell(ray) -> index of the block a THREE.Ray points at, or -1
// ============================================================================
kit.blocks = function (k) {
  const { THREE, C, lerp } = k, N = 25, STEP = 1.3, H = .5;
  const group = new THREE.Group(), bx = k.boxes(N, { fog: .006, ambient: .16, diffuse: .55, rim: .5, edgeGain: .8 }); group.add(bx.mesh);
  const xOf = (i) => (i % 5 - 2) * STEP, zOf = (i) => (Math.floor(i / 5) - 2) * STEP;
  const top = new THREE.Plane(new THREE.Vector3(0, 1, 0), -H), hit = new THREE.Vector3();
  const api = {
    group, N, STEP, H, xOf, zOf, size: 5 * STEP,
    set(i, warm = 0, lift = 0, show = 1) {
      const s = .98 * show;
      bx.setPos(i, xOf(i), H * .5 * show + lift * 1.5, zOf(i)); bx.setScale(i, s, H * show, s);
      bx.setColor(i, lerp(C.cool[0], C.warm[0], warm), lerp(C.cool[1], C.warm[1], warm), lerp(C.cool[2], C.warm[2], warm), lerp(.1, 1.3, warm) * show);
    },
    commit() { bx.commit(); },
    cell(ray) {
      if (!ray.intersectPlane(top, hit)) return -1;
      const c = Math.round(hit.x / STEP) + 2, r = Math.round(hit.z / STEP) + 2;
      return c < 0 || c > 4 || r < 0 || r > 4 ? -1 : r * 5 + c;
    },
  };
  for (let i = 0; i < N; i++) api.set(i); api.commit();
  return api;
};
