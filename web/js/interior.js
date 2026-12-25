// Inside the Annachi Kadai: a detailed supermarket, built right inside the shop on the bazaar street.
// The front is glass, so from the street you see the aisles, the lights and the people inside, and you
// simply walk in through the open doors. Aisles of products, the billing counter with Annachi, Vetri's
// big screen, Raja fetching and packing, shoppers moving between the shelves.
// Everything here is in the shop's own space: front at z = 0 facing the street, going back to z = 20.
(function (T) {
  const { V, C, M } = T;

  T.Interior = class {
    constructor(scene, ctx, people, frame) {
      this.scene = scene; this.ctx = ctx; this.people = people; this.rnd = T.random(555);
      const { shadows, addCollider, townMat, sign } = ctx, rnd = this.rnd, f = frame;
      this.f = f; this.inv = f.clone().invert();
      const L = (x, y, z) => BABYLON.Vector3.TransformCoordinates(V(x, y, z), f);
      this.L = L;
      const W = 16, D = 20, H = 4.2;
      this.W = W; this.D = D;
      const b = new T.Batch(), d = T.drawer(b, f, addCollider);
      const block = (w, dd, x, z) => addCollider(w, 2.4, dd, M(x, 1.2, z).multiply(f));   // goods and tables: too tall to jump onto
      const FLOOR = 0.055;   // the top of the tiles: feet stand here, not on the ground under them
      const ground = (w, dd, x, z) => addCollider(w, 0.4, dd, M(x, FLOOR - 0.2, z).multiply(f));
      ground(W, D, 0, D / 2); ground(11.2, 6.4, -W / 2 + 5.6, D + 3.1); ground(8.2, 6.2, 7.3, D + 3.17);   // the shop, the godown, the yard
      // floor tiles, walls, ceiling with light panels
      for (let x = 0; x < W; x += 1) for (let z = 0; z < D; z += 1)
        d.box(0.98, 0.05, 0.98, -W / 2 + x + 0.5, 0.025, z + 0.5, (x + z) % 2 ? C('#e9e4d8') : C('#d7cfbd'));
      const wall = C('#f3ead2');
      d.solid(0.3, H, D, -W / 2, H / 2, D / 2, wall); d.solid(0.3, H, D, W / 2, H / 2, D / 2, wall);
      // the back wall, with a door (x -3.9 to -2.1) into the godown
      d.solid(W / 2 - 3.9, H, 0.3, (-W / 2 - 3.9) / 2, H / 2, D, wall);
      d.solid(W / 2 + 2.1, H, 0.3, (W / 2 - 2.1) / 2, H / 2, D, wall);
      d.solid(1.8, H - 2.4, 0.3, -3.0, (H + 2.4) / 2, D, wall);
      for (const x of [-3.92, -2.08]) d.box(0.06, 2.4, 0.34, x, 1.2, D, C('#8d949a'));     // door frame
      d.box(1.9, 0.08, 0.34, -3.0, 2.42, D, C('#8d949a'));
      d.box(1.8, 0.35, 0.12, -3.0, 2.25, D - 0.2, C('#9aa3a8'));                         // rolled-up shutter
      // the godown: concrete floor, block walls, steel racks of cartons and sacks, a wide shutter to the yard
      {
        const GX0 = -W / 2, GX1 = 3.2, GZ0 = D + 0.15, GZ1 = D + 6.2, GH = 3.6, brick = C('#d8d2c4'), conc = C('#a7a299');
        this.godown = { x0: GX0, x1: GX1, z0: GZ0, z1: GZ1, h: GH };
        d.box(GX1 - GX0, 0.06, GZ1 - GZ0, (GX0 + GX1) / 2, 0.03, (GZ0 + GZ1) / 2, conc);
        d.solid(0.3, GH, GZ1 - GZ0, GX0 + 0.15, GH / 2, (GZ0 + GZ1) / 2, brick);            // left wall
        d.solid(GX1 - GX0, GH, 0.3, (GX0 + GX1) / 2, GH / 2, GZ1, brick);                   // back wall
        d.solid(0.3, GH, 2.3, GX1, GH / 2, GZ0 + 1.15, brick);                               // right wall, with the shutter
        d.solid(0.3, GH, GZ1 - GZ0 - 4.9, GX1, GH / 2, (GZ0 + 4.9 + GZ1) / 2, brick);
        d.box(0.3, GH - 2.8, 2.6, GX1, (GH + 2.8) / 2, GZ0 + 3.6, brick);
        d.box(0.36, 0.4, 2.6, GX1 - 0.05, 2.6, GZ0 + 3.6, C('#7f8a8f'));                     // shutter rolled up
        d.box(GX1 - GX0 + 0.3, 0.3, GZ1 - GZ0 + 0.3, (GX0 + GX1) / 2, GH + 0.15, (GZ0 + GZ1) / 2, C('#cfc8b8'));   // roof
        // racks along the back wall and the left wall
        const steel = C('#4a6fa5'), cardboard = [C('#b98a52'), C('#a87a46'), C('#c99a62')];
        const rack = (x0, x1, z, along) => {
          const len = along ? x1 - x0 : 0;
          for (const t of [0, 0.5, 1]) d.box(0.06, 2.6, 0.06, along ? x0 + (x1 - x0) * t : x0, 1.3, along ? z : z + t * (x1 - x0), steel);
          for (const y of [0.15, 1.0, 1.85]) {
            if (along) d.box(x1 - x0, 0.04, 0.7, (x0 + x1) / 2, y, z + 0.32, C('#c86a2a'));
            for (let k = 0; k < Math.floor((x1 - x0) / 0.5); k++) {
              if (rnd() < 0.15) continue;
              const cx = x0 + 0.28 + k * 0.5, h = 0.3 + rnd() * 0.25, col = cardboard[k % 3];
              if (along) { d.box(0.44, h, 0.5, cx, y + 0.02 + h / 2, z + 0.32, col); d.box(0.45, 0.05, 0.08, cx, y + 0.02 + h * 0.7, z + 0.06, C('#e6d9b8')); }
            }
          }
        };
        rack(GX0 + 0.5, -0.2, GZ1 - 0.85, true);
        for (let k = 0; k < 8; k++) {   // sacks stacked on pallets by the left wall
          const z = GZ0 + 0.8 + (k % 4) * 0.75, y = 0.2 + Math.floor(k / 4) * 0.36;
          if (k < 4) d.box(1.1, 0.12, 0.7, GX0 + 0.95, 0.06, z, C('#8a6a40'));
          d.box(0.95, 0.34, 0.6, GX0 + 0.95, y + 0.1, z, C(['#e9e0c8', '#d9c9a0', '#e6dcc0'][k % 3]));
        }
        block(1.2, 3.2, GX0 + 0.95, GZ0 + 1.9);
        addCollider(GX1 - 0.7 - GX0, 2.6, 0.8, M((GX0 + 0.5 - 0.2) / 2, 1.3, GZ1 - 0.55).multiply(f));
        d.box(0.6, 0.02, 0.6, -1.2, 0.07, GZ0 + 2.6, C('#6e5a3a'));                         // the spot where new cartons are put down
        // the yard outside the shutter, where the lorry backs in
        d.box(8.2, 0.05, 6.2, GX1 + 4.1, 0.02, (GZ0 + GZ1) / 2, C('#9a958c'));
      }
      // the glass front: frames here; the glass itself is a see-through mesh below
      for (const x of [-W / 2 + 0.15, -1.35, 1.35, W / 2 - 0.15]) d.box(0.18, H, 0.2, x, H / 2, 0, C('#cfd3d6'));
      d.box(W, 0.25, 0.22, 0, 0.12, 0, C('#cfd3d6')); d.box(W, 0.3, 0.22, 0, 2.75, 0, C('#cfd3d6'));
      d.box(W, H - 2.9, 0.22, 0, (H + 2.9) / 2, 0, C('#2f7a52'));
      for (const x of [-W / 4 - 0.6, W / 4 + 0.6]) addCollider(W / 2 - 1.5, 2.6, 0.2, M(x, 1.4, 0).multiply(f));
      d.box(W, 0.2, D, 0, H + 0.1, D / 2, C('#faf7ef'));
      for (let x = -5; x <= 5; x += 5) for (let z = 4; z <= 16; z += 6) d.box(1.6, 0.04, 0.5, x, H - 0.02, z, C('#ffffff'));
      d.box(2.2, 0.03, 1.2, 0, 0.06, 1.0, C('#8a3a2a'));          // doormat

      // aisles: shelves with packets, tins and bottles in rows
      const goods = ['#d9331f', '#f2a01a', '#2a6ad9', '#1a8a3a', '#7a2a6a', '#e6d24a', '#f2f2f2', '#0f7f7a', '#b3173a', '#f28c0d'];
      const stock = [];   // where each product sits: filled in below, drawn as real labelled packets
      const shelf = (x, z0, len) => {
        d.solid(0.9, 2.0, len, x, 1.0, z0 + len / 2, C('#9a8f80'));
        addCollider(1.66, 2.0, len + 0.1, M(x, 1.0, z0 + len / 2).multiply(f));   // the goods stick out on both sides: you can't walk into them
        for (const side of [-1, 1]) for (let row = 0; row < 4; row++) {
          const y = 0.35 + row * 0.48;
          d.box(0.34, 0.03, len, x + side * 0.62, y - 0.015, z0 + len / 2, C('#c9c2b4'));   // the shelf board
          d.box(0.02, 0.06, len, x + side * 0.79, y - 0.01, z0 + len / 2, C('#f2c230'));   // price strip
          const kinds = T.SHELF_ROWS[row], start = Math.floor(rnd() * kinds.length);
          let z = z0 + 0.12, g = 0;
          while (true) {
            const kind = kinds[(start + Math.floor(g / 4)) % kinds.length], P = T.PRODUCTS[kind];
            if (z + P.w > z0 + len - 0.08) break;
            for (let deep = 0; 0.47 + (deep + 1) * (P.d + 0.02) <= 0.8 && deep < 3; deep++)
              stock.push({ kind, x: x + side * (0.47 + P.d / 2 + deep * (P.d + 0.02)), y, z: z + P.w / 2, side });
            z += P.w + 0.025; g++;
          }
        }
      };
      shelf(-4.5, 6, 9); shelf(-1.2, 6, 9); shelf(2.1, 6, 9);
      // window displays, so the street sees colour through the glass
      for (const sx of [-1, 1]) for (let k = 0; k < 9; k++) {
        const x = sx * (W / 4 + 0.6) - 2.8 + k * 0.7;
        d.box(0.6, 0.5, 0.5, x, 0.5, 0.7, C('#e6dccb'));
        stock.push({ kind: ['rice', 'oil', 'tea', 'dal', 'biscuit', 'sunoil', 'sambar', 'appalam', 'coffee'][(k + (sx > 0 ? 4 : 0)) % 9], x, y: 0.75, z: 0.7, side: 0 });
      }
      for (const sx of [-1, 1]) block(6.3, 0.7, sx * (W / 4 + 0.6), 0.65);   // you can't walk on the window goods
      // the fridge with milk packets, and open sacks of rice and dal along the left wall
      { // the glass-door fridge in the left corner: milk, curd, butter and cold drinks, lit from inside
        const fx = -W / 2 + 0.6, steel = C('#c9d0d6'), white = C('#eef3f6');
        addCollider(0.9, 2.1, 4.5, M(fx, 1.05, 4.2).multiply(f));
        d.box(0.06, 2.1, 4.5, fx - 0.42, 1.05, 4.2, C('#f4fbff'));                 // the lit back
        for (const z of [1.99, 6.41]) d.box(0.9, 2.1, 0.06, fx, 1.05, z, white);   // sides
        d.box(0.92, 0.32, 4.54, fx, 2.0, 4.2, C('#1f5aa8'));                       // the blue header
        d.box(0.02, 0.08, 4.3, fx + 0.47, 2.0, 4.2, C('#ffffff'));
        d.box(0.9, 0.26, 4.5, fx, 0.13, 4.2, C('#3a4248'));                       // base with the motor grille
        for (let k = 0; k < 20; k++) d.box(0.02, 0.12, 0.03, fx + 0.46, 0.13, 2.2 + k * 0.2, C('#20262a'));
        for (const y of [0.6, 1.02, 1.44]) d.box(0.78, 0.025, 4.36, fx, y, 4.2, C('#dde8ef'));   // glass shelves
        for (let k = 0; k <= 4; k++) d.box(0.06, 1.62, 0.06, fx + 0.45, 1.05, 2.02 + k * 1.095, steel);   // door frames
        for (let k = 0; k < 4; k++) d.box(0.04, 0.5, 0.04, fx + 0.5, 1.1, 2.12 + k * 1.095, C('#8a9499'));  // handles
        const fridgeRows = [[0.27, ['milk', 'milk', 'curd']], [0.62, ['curd', 'butter', 'milk']], [1.04, ['colddrink', 'milk', 'butter']], [1.46, ['colddrink', 'colddrink', 'curd']]];
        for (const [y, kinds] of fridgeRows) {
          let z = 2.12, g = 0;
          while (z < 6.25) {
            const kind = kinds[Math.floor(g / 5) % kinds.length], P = T.PRODUCTS[kind];
            if (z + P.w > 6.3) break;
            for (let deep = 0; deep < 2; deep++) stock.push({ kind, x: fx + 0.25 - deep * (P.d + 0.03), y, z: z + P.w / 2, side: 1 });
            z += P.w + 0.03; g++;
          }
        }
        this.fridgeGlass = { x: fx + 0.46, z0: 2.0, z1: 6.4 };
      }
      // fresh vegetables up front: a tiered wooden stand with crates, coconuts and a banana bunch
      {
        const wood = C('#a0703f'), dark = C('#6e4a28');
        block(3.7, 1.55, -3.0, 3.8);
        for (const [y, z, h] of [[0.35, 3.35, 0.7], [0.6, 3.85, 1.2], [0.85, 4.3, 1.7]]) d.box(3.6, 0.06, 0.5, -3.0, y, z, wood);
        for (const x of [-4.75, -1.25]) d.box(0.08, 1.0, 1.3, x, 0.5, 3.8, dark);
        const veg = [['#d9331f', 0.05], ['#b5651d', 0.045], ['#c9a35a', 0.055], ['#3a8a2a', 0.022], ['#5a2a6a', 0.05], ['#f28c0d', 0.03], ['#7ab33a', 0.06], ['#e6d24a', 0.05]];
        //            tomato        onion         potato        green chilli   brinjal       carrot        cabbage       lemon
        let n = 0;
        for (const [y, z] of [[0.38, 3.35], [0.63, 3.85], [0.88, 4.3]]) for (let c = 0; c < 6; c++) {
          const cx = -4.45 + c * 0.58, [col, rad] = veg[n++ % veg.length];
          d.box(0.52, 0.12, 0.42, cx, y + 0.06, z, C('#8a5a30'));                 // the crate
          const per = Math.min(14, Math.floor(0.42 / (rad * 2)) * Math.floor(0.36 / (rad * 2)));
          for (let k = 0; k < per; k++) {
            const px = cx - 0.2 + rad + (k % Math.floor(0.42 / (rad * 2))) * rad * 2 + (rnd() - 0.5) * 0.01;
            const pz = z - 0.16 + rad + Math.floor(k / Math.floor(0.42 / (rad * 2))) * rad * 2;
            const tone = T.lerpColor(C(col), C('#ffffff'), rnd() * 0.12);
            if (rad < 0.03) d.box(0.012, 0.012, rad * 4, px, y + 0.13, pz, tone, 0, rnd() * 3);   // chillies
            else d.ball(rad, px, y + 0.12 + rad * 0.6, pz, tone, 1, col === '#7ab33a' ? 0.9 : 0.85, 1);
          }
        }
        for (let k = 0; k < 7; k++) d.ball(0.11, -1.0 + (k % 3) * 0.2, 0.12 + Math.floor(k / 3) * 0.16, 2.95 + (k % 2) * 0.18, C('#7a5230'), 1, 0.9, 1);   // coconuts
        d.cyl(0.015, 0.015, 1.4, -4.9, 1.6, 3.8, dark);                                   // banana hook
        for (let k = 0; k < 9; k++) d.cyl(0.03, 0.025, 0.2, -4.9 + Math.cos(k) * 0.12, 1.0 + Math.floor(k / 3) * 0.1, 3.8 + Math.sin(k) * 0.12, C('#e6c63a'), 0.5 * Math.cos(k), 0.5 * Math.sin(k), 6);
        d.box(1.8, 0.4, 0.04, -3.0, 2.15, 4.3, C('#1d7a3a'));   // board: காய்கறி · fresh vegetables (text added below)
        d.cyl(0.02, 0.02, 0.5, -3.7, 2.4, 4.3, dark); d.cyl(0.02, 0.02, 0.5, -2.3, 2.4, 4.3, dark);
      }
      // open sacks of rice and dal in front of the vegetables, with a steel scoop each
      {
        const fills = ['#f6f2e6', '#e9dcc0', '#c9734a', '#f2c94a', '#e6d9a0'];
        //              ponni         idli rice     red rice      toor dal      raw rice
        for (let k = 0; k < 5; k++) {
          const x = -4.4 + k * 0.7, z = 2.62;
          d.cyl(0.26, 0.3, 0.62, x, 0.31, z, C('#c9a86a'), 0, 0, 14);
          d.cyl(0.29, 0.27, 0.08, x, 0.64, z, C('#b8955a'), 0, 0, 14);                 // rolled-down rim
          d.cyl(0.25, 0.25, 0.02, x, 0.63, z, C(fills[k]), 0, 0, 14);
          d.ball(0.2, x, 0.6, z, C(fills[k]), 1, 0.35, 1, 8);
          d.box(0.08, 0.02, 0.18, x + 0.08, 0.69, z, C('#d0d4d8'), 0.4);
        }
        block(4.1, 0.95, -2.75, 2.75);   // and the coconuts beside them
      }
      for (let k = 0; k < 6; k++) {
        const z = 10 + k * 1.3;
        d.cyl(0.42, 0.46, 0.85, -W / 2 + 0.9, 0.43, z, C('#e6dbb8'), 0, 0, 12);
        d.cyl(0.4, 0.4, 0.05, -W / 2 + 0.9, 0.87, z, C(['#f2f2ea', '#e6c87a', '#d9a640', '#f2f2ea', '#c99a5a', '#f2e6c7'][k]), 0, 0, 12);
      }
      block(1.0, 7.5, -W / 2 + 0.85, 13.25);
      // the billing counter, with Vetri's screen facing the customer
      const wood = C('#80522e');
      d.solid(3.6, 1.05, 0.9, 4.6, 0.525, 3.2, wood); d.solid(0.9, 1.05, 2.4, 6.4, 0.525, 4.0, wood);
      block(3.7, 1.0, 4.6, 3.2); block(0.9, 2.4, 6.4, 4.0);
      d.box(3.7, 0.05, 1.0, 4.6, 1.08, 3.2, C('#d9e0db'));
      d.box(0.5, 0.12, 0.4, 3.4, 1.17, 3.2, C('#d9331f'));
      d.box(0.12, 0.2, 0.12, 5.3, 1.2, 3.2, C('#2a2a2a')); d.box(0.36, 0.03, 0.26, 5.3, 1.115, 3.2, C('#2a2a2a'));   // the tablet's stand
      for (let k = 0; k < 5; k++) d.cyl(0.12, 0.12, 0.3, 3.6 + k * 0.32, 1.26, 3.45, C('#f2a640'), 0, 0, 8);
      // the packing table at the back
      d.solid(3.2, 0.9, 1.0, 5.5, 0.45, 18.2, C('#9a7a54')); block(3.2, 1.0, 5.5, 18.2);
      for (let k = 0; k < 4; k++) d.box(0.4, 0.45, 0.3, 4.4 + k * 0.7, 1.12, 18.2, C(['#f2d27a', '#c9e6c0', '#f2c9a0', '#d0dff2'][k]));
      d.box(2.6, 1.6, 0.05, 5.5, 2.1, D - 0.2, C('#e6e0d0'));
      { // the bag rack: two shelves on a steel frame, and its board
        const steel = C('#8d949a'), board = C('#b98a52'), rx = W / 2 - 0.55;
        for (const z of [13.45, 16.25]) for (const x of [rx - 0.25, rx + 0.25]) d.box(0.05, 1.7, 0.05, x, 0.85, z, steel);
        for (const y of [0.42, 1.0, 1.6]) d.box(0.56, 0.04, 2.85, rx, y, 14.85, board);
        block(0.6, 2.9, rx, 14.85);
      }
      this.stockShelves(scene, f, stock);
      const mesh = b.build('shopInside', scene, townMat);
      mesh.receiveShadows = true; shadows.addShadowCaster(mesh); mesh.freezeWorldMatrix();
      mesh.metadata = { blocksCamera: true };

      sign(['காய்கறி', 'FRESH VEGETABLES'], 1.7, 0.36, '#1d7a3a', ['#ffffff', '#ffe27a'], M(-3.0, 2.15, 4.27).multiply(f), [0.15, 0.09]);
      { // the fridge's glass doors, slightly blue
        const g = this.fridgeGlass, fm = new BABYLON.StandardMaterial('fridgeGlass', scene);
        fm.diffuseColor = C('#cfe8f5'); fm.alpha = 0.18; fm.specularColor = C('#ffffff'); fm.specularPower = 180; fm.backFaceCulling = false;
        const pl = BABYLON.MeshBuilder.CreatePlane('fridgeDoors', { width: g.z1 - g.z0, height: 1.62 }, scene);
        pl.material = fm; pl.isPickable = false;
        const { q, p } = T.decompose(M(g.x, 1.05, (g.z0 + g.z1) / 2, 0, Math.PI / 2, 0).multiply(f)); pl.position = p; pl.rotationQuaternion = q;
        const cold = new BABYLON.PointLight('fridgeLight', L(g.x - 0.3, 1.2, (g.z0 + g.z1) / 2), scene);
        cold.diffuse = C('#dff2ff'); cold.intensity = 0.35; cold.range = 2.2;
      }
      // the glass
      const glassMat = new BABYLON.StandardMaterial('glass', scene);
      glassMat.diffuseColor = C('#bfe0ec'); glassMat.specularColor = C('#ffffff'); glassMat.specularPower = 200;
      glassMat.alpha = 0.16; glassMat.backFaceCulling = false;
      for (const x of [-W / 4 - 0.6, W / 4 + 0.6]) {
        const g = BABYLON.MeshBuilder.CreatePlane('glassPane', { width: W / 2 - 1.5, height: 2.45 }, scene);
        g.material = glassMat; g.isPickable = false;
        const { q, p } = T.decompose(M(x, 1.47, 0.02).multiply(f)); g.position = p; g.rotationQuaternion = q;
      }

      // aisle boards
      const boards = [[-4.5, 'அரிசி · மளிகை', 'RICE · GROCERY'], [-1.2, 'எண்ணெய் · OIL', 'OIL · SPICES'], [2.1, 'சோப்பு · SOAP', 'SOAP · CLEANING']];
      for (const [x, ta, en] of boards) {
        sign([ta, en], 1.6, 0.6, '#2f7a52', ['#ffffff', '#ffffff'], M(x, 3.1, 5.9).multiply(f), [0.22, 0.14]);
        sign([ta, en], 1.6, 0.6, '#2f7a52', ['#ffffff', '#ffffff'], M(x, 3.1, 15.1, 0, Math.PI, 0).multiply(f), [0.22, 0.14]);
      }
      sign(['அண்ணாச்சி கடை', 'ANNACHI KADAI'], 4, 1, '#fccc1f', ['#b3140f', '#26190d'], M(0, 3.3, D - 0.17, 0, Math.PI, 0).multiply(f), [0.4, 0.22]);
      sign(['இன்றைய ஆர்டர்கள்', "TODAY'S ORDERS · packed by Raja"], 2.4, 0.5, '#e6e0d0', ['#2a2a2a', '#5a5a5a'], M(5.5, 2.7, D - 0.23, 0, Math.PI, 0).multiply(f), [0.18, 0.12]);

      // Screens and tablets. Each screen is drawn on both faces of its case, readable from either side.
      const caseMat = new BABYLON.StandardMaterial('tabCase', scene); caseMat.diffuseColor = C('#161616'); caseMat.specularColor = C('#444444');
      const screen = (name, texW, texH, w, h, m, caseDepth = 0.03, bezel = 0.06, sides = [-1, 1]) => {
        const tex = new BABYLON.DynamicTexture(name, { width: texW, height: texH }, scene, true);
        const mat = new BABYLON.StandardMaterial(name + 'Mat', scene);
        mat.diffuseTexture = tex; mat.emissiveTexture = tex; mat.disableLighting = true;
        const shell = BABYLON.MeshBuilder.CreateBox(name + 'Case', { width: w + bezel, height: h + bezel, depth: caseDepth }, scene);
        shell.material = caseMat; shell.metadata = { tablet: name };
        { const { q, p } = T.decompose(m); shell.position = p; shell.rotationQuaternion = q; }
        shadows.addShadowCaster(shell);
        for (const side of sides) {
          const g = BABYLON.MeshBuilder.CreatePlane(name + 'Glass', {
            width: w, height: h, sideOrientation: BABYLON.Mesh.DOUBLESIDE,
            frontUVs: new BABYLON.Vector4(0, 0, 1, 1), backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene);
          g.material = mat; g.metadata = { tablet: name }; g.parent = shell; g.position.z = side * (caseDepth / 2 + 0.003);
        }
        return { tex, shell, at: BABYLON.Vector3.TransformCoordinates(V(0, 0, 0), m) };
      };
      // Annachi's tablet on the counter: what Vetri is doing. Raja's at the packing table. The delivery tablet by the rack.
      this.tablets = {
        annachi: screen('annachi', 800, 520, 0.74, 0.48, M(5.3, 1.52, 3.13, 0, 0, 0).multiply(f), 0.03, 0.06, [1]),   // faces Annachi, not the customer
        raja: screen('raja', 800, 520, 0.6, 0.39, M(6.75, 1.2, 17.95, 0.35, 0, 0).multiply(f)),
        delivery: screen('delivery', 800, 520, 0.74, 0.48, M(W / 2 - 0.2, 1.5, 12.6, 0, Math.PI / 2, 0).multiply(f)),
        godown: screen('godown', 800, 520, 0.74, 0.48, M(3.03, 1.5, D + 1.4, 0, Math.PI / 2, 0).multiply(f)),
      };
      this.tab = this.tablets.annachi.tex;
      { // the godown camera, high on the wall, looking at the shutter and the spot where new cartons are put down
        const body = BABYLON.MeshBuilder.CreateBox('cctv', { width: 0.32, height: 0.14, depth: 0.14 }, scene);
        const lens = BABYLON.MeshBuilder.CreateCylinder('cctvLens', { diameter: 0.09, height: 0.06, tessellation: 12 }, scene);
        const arm = BABYLON.MeshBuilder.CreateBox('cctvArm', { width: 0.04, height: 0.2, depth: 0.04 }, scene);
        const led = BABYLON.MeshBuilder.CreateSphere('cctvLed', { diameter: 0.025, segments: 6 }, scene);
        const white = new BABYLON.StandardMaterial('cctvMat', scene); white.diffuseColor = C('#eeeeea');
        const black = new BABYLON.StandardMaterial('cctvLensMat', scene); black.diffuseColor = C('#111111'); black.specularPower = 120;
        const red = new BABYLON.StandardMaterial('cctvLedMat', scene); red.emissiveColor = C('#ff2a2a'); red.disableLighting = true;
        body.material = white; arm.material = white; lens.material = black; led.material = red; this.cctvLed = led;
        const cam = new BABYLON.TransformNode('cctvNode', scene);
        for (const m of [body, lens, arm, led]) { m.parent = cam; m.isPickable = false; }
        lens.rotation.z = Math.PI / 2; lens.position.x = -0.19; led.position.set(-0.1, 0.05, 0.075); arm.position.set(0.12, 0.13, 0);
        const { q, p } = T.decompose(M(2.55, 3.15, D + 5.8, 0, -1.84, 0.4).multiply(f)); cam.position = p; cam.rotationQuaternion = q;   // back corner, aimed at the shutter where goods come in
        // where Vetri's voice comes from in the godown: the wall tablet
        this.vetriSpot = new BABYLON.TransformNode('vetriSpot', scene); this.vetriSpot.position = L(2.7, 0, D + 1.4);
      }
      // (the big wall screen behind the counter is gone: the tablets show the real Vetri screens instead)
      this.finishes(scene, f, W, D, H);

      // the rack by the right wall: packed bags wait here, in order, for the delivery boy
      this.rackSlots = [];
      for (const y of [0.46, 1.04]) for (let k = 0; k < 6; k++) this.rackSlots.push([W / 2 - 0.55, y, 13.75 + k * 0.45]);
      this.rackBags = this.rackSlots.map(([x, y, z]) => {
        const bag = this.makeBag(); bag.position = L(x, y, z);
        bag.rotationQuaternion = T.decompose(M(0, 0, 0, 0, Math.PI / 2, 0).multiply(f)).q; bag.setEnabled(false); return bag;
      });
      this.demoRack = 0;

      // lights inside, which also spill out onto the footpath through the glass
      for (const [x, z] of [[-4, 6], [3, 6], [-4, 14], [3, 14], [5, 4]]) {
        const l = new BABYLON.PointLight('shopLight', L(x, H - 0.4, z), scene);
        l.intensity = 0.55; l.range = 11; l.diffuse = C('#fff4e0');
      }

      // people inside
      const place = (look, name, x, z, fx, fz) => {
        const p = people.make(look, name); p.holder.position = L(x, 0.055, z);
        const dir = L(fx, 0, fz).subtract(p.holder.position); p.holder.rotation.y = Math.atan2(dir.x, dir.z); return p;
      };
      this.annachi = place('annachi', 'Annachi', 4.6, 4.3, 4.6, 0);
      this.raja = place('shopboy', 'Raja', 5.0, 17.3, 5.0, 19);
      this.customers = [place('saree', 'Lakshmi akka', -2.85, 9, -1.8, 9), place('veshti', '', -6.4, 11.3, -8, 11.3), place('random', '', 0.5, 12, 1.5, 12)];
      this.boy = place('mani', 'Mani', 6.6, 12.9, 8, 12.9);
      this.selvam = place('selvam', 'Selvam', -1.6, D + 3.0, -1.6, D + 6);
      this.driver = place('shirt', 'Lorry driver', 6.0, D + 5.4, 6.0, D + 3);
      this.driver.holder.setEnabled(false);
      this.lorry = this.makeLorry(); this.lorry.setEnabled(false);
      this.scooter = this.makeScooter();
      this.pile = []; this.selvamJob = { state: 'idle', t: 0, carton: null };
      this.lorryState = { state: 'gone', t: 0, x: 12 };
      this.demoLorry = { next: 60, until: 0 };
      this.bubbles = [];
      this.boyJob = { state: 'idle', path: [], t: 0, bag: null };
      // places in the aisles where a shopper stops to look at the shelves: [x, z, which way they face]
      const spots = [[-3.5, 7.5, -1], [-3.5, 11, -1], [-3.5, 14, -1], [-2.2, 8.5, 1], [-2.2, 12.5, 1], [-0.2, 9, -1],
        [-0.2, 13.5, -1], [1.1, 8, 1], [1.1, 12, 1], [3.15, 10, -1], [-6.4, 11.3, 0], [-6.4, 13.9, 0], [-6.3, 4.2, 0], [-3.4, 1.7, 0], [-2.0, 1.7, 0], [3.3, 1.6, 0]];
      this.spots = spots.map(([x, z, side]) => ({ x, z, face: side === 0 ? (z < 3 ? [x, 4] : [-8, z]) : [x + side * 2, z] }));
      this.shoppers = this.customers.map((p, i) => ({ p, target: this.spots[(i * 4) % this.spots.length], wait: 2 + i * 1.5, path: [] }));
      this.rajaSpots = [[5.0, 17.3], [-3.4, 16], [0, 16.2], [3.25, 15.6], [W / 2 - 1.3, 15.2]];
      this.rajaJob = { i: 0, wait: 3 };
      this.order = null;   // your order, while Raja fetches, packs and brings it
      this.goals = {};

      this.spawn = L(0, 0, 4.2);
      this.counter = L(4.6, 0, 2.2);
      this.outside = L(0, 0, -3.5);
      this.feed = []; this.t = 0; this.next = 2;
      this.drawScreen();
    }

    // Real-looking goods: one painted label sheet (Tamil and English names, a made-up local brand "Nila"),
    // and each product drawn as boxes or bottles wearing its label, many copies at once (thin instances).
    stockShelves(scene, f, stock) {
      const cells = Object.keys(T.PRODUCTS), N = 4;
      const atlas = new BABYLON.DynamicTexture('goodsLabels', { width: 1024, height: 1024 }, scene, true);
      const g = atlas.getContext(), S = 256;
      cells.forEach((key, i) => {
        const P = T.PRODUCTS[key], x0 = (i % N) * S, y0 = Math.floor(i / N) * S;
        const grd = g.createLinearGradient(x0, y0, x0, y0 + S); grd.addColorStop(0, P.bg[0]); grd.addColorStop(1, P.bg[1]);
        g.fillStyle = grd; g.fillRect(x0, y0, S, S);
        g.fillStyle = P.band; g.fillRect(x0, y0 + 18, S, 46);
        g.fillStyle = '#ffffff'; g.font = '700 28px Poppins, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(P.brand || 'NILA', x0 + S / 2, y0 + 42);
        g.fillStyle = P.emblem; g.beginPath(); g.arc(x0 + S / 2, y0 + 108, 30, 0, 7); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 4; g.stroke();
        g.fillStyle = P.ink; g.font = '700 34px "Noto Sans Tamil", "Tamil Sangam MN", sans-serif'; g.fillText(P.ta, x0 + S / 2, y0 + 165, S - 16);
        g.font = '600 22px Poppins, sans-serif'; g.fillText(P.en, x0 + S / 2, y0 + 200, S - 16);
        g.fillStyle = P.band; g.fillRect(x0 + 70, y0 + 220, S - 140, 26);
        g.fillStyle = '#ffffff'; g.font = '700 18px Poppins, sans-serif'; g.fillText(P.size, x0 + S / 2, y0 + 234);
        g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 3; g.strokeRect(x0 + 1.5, y0 + 1.5, S - 3, S - 3);
      });
      // one spare cell (the last) in plain white, for bottle caps
      g.fillStyle = '#f4f4f0'; g.fillRect(3 * S, 3 * S, S, S);
      atlas.update(); atlas.anisotropicFilteringLevel = 8;
      const mat = new BABYLON.StandardMaterial('goodsMat', scene);
      mat.diffuseTexture = atlas; mat.specularColor = C('#3a3a3a'); mat.specularPower = 50;
      const uv = i => new BABYLON.Vector4((i % N) / N, 1 - (Math.floor(i / N) + 1) / N, (i % N + 1) / N, 1 - Math.floor(i / N) / N);
      const cap = uv(15);
      cells.forEach((key, i) => {
        const P = T.PRODUCTS[key], here = stock.filter(o => o.kind === key);
        if (!here.length) return;
        const mesh = P.bottle
          ? BABYLON.MeshBuilder.CreateCylinder('goods_' + key, { height: P.h, diameterTop: P.w * 0.7, diameterBottom: P.w, tessellation: 14, faceUV: [cap, uv(i), cap] }, scene)
          : BABYLON.MeshBuilder.CreateBox('goods_' + key, { width: P.w, height: P.h, depth: P.d, wrap: true, faceUV: [uv(i), uv(i), uv(i), uv(i), cap, cap] }, scene);
        mesh.material = mat; mesh.isPickable = false; mesh.receiveShadows = true;
        const buf = new Float32Array(here.length * 16);
        here.forEach((o, n) => {
          const turn = o.side > 0 ? -Math.PI / 2 : o.side < 0 ? Math.PI / 2 : Math.PI;
          T.M(o.x, o.y + P.h / 2, o.z, 0, turn + (Math.random() - 0.5) * 0.12, 0).multiply(f).copyToArray(buf, n * 16);
        });
        mesh.thinInstanceSetBuffer('matrix', buf, 16, true);
      });
    }

    // Real surfaces: a glossy vitrified-tile floor, walls with a glazed tile dado and painted plaster above,
    // a ceiling with glowing LED panels, and wood-grain on the counter. All drawn once into textures here.
    finishes(scene, f, W, D, H) {
      const place = (mesh, m) => { const { q, p } = T.decompose(m.multiply(f)); mesh.position = p; mesh.rotationQuaternion = q; mesh.isPickable = false; };
      const canvasTex = (name, w, h, paint) => {
        const t = new BABYLON.DynamicTexture(name, { width: w, height: h }, scene, true);
        paint(t.getContext(), w, h); t.update(); t.anisotropicFilteringLevel = 8; return t;
      };
      const rnd = T.random(91);
      // floor: 60 cm vitrified tiles, slight shade differences, thin grout, polished
      const tile = canvasTex('floorTile', 512, 512, (g, w, h) => {
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          const v = 228 + Math.floor(rnd() * 14);
          g.fillStyle = `rgb(${v},${v - 4},${v - 14})`; g.fillRect(i * 256, j * 256, 256, 256);
          for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(150,130,110,${0.03 + rnd() * 0.05})`; g.beginPath(); g.arc(i * 256 + rnd() * 256, j * 256 + rnd() * 256, 2 + rnd() * 9, 0, 7); g.fill(); }
        }
        g.strokeStyle = '#a89c8a'; g.lineWidth = 3; for (const x of [0, 256, 512]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(w, x); g.stroke(); }
      });
      tile.uScale = W / 1.2; tile.vScale = D / 1.2;
      const floorMat = new BABYLON.StandardMaterial('shopFloor', scene);
      floorMat.diffuseTexture = tile; floorMat.specularColor = C('#ffffff'); floorMat.specularPower = 90; floorMat.roughness = 0.2;
      const floor = BABYLON.MeshBuilder.CreateGround('shopFloorTiles', { width: W - 0.3, height: D - 0.3 }, scene);
      floor.material = floorMat; floor.receiveShadows = true; place(floor, M(0, 0.056, D / 2));
      // walls: glazed tiles to 1.2 m with a border, plaster above
      const wallTex = canvasTex('shopWall', 512, 512, (g, w, h) => {
        const dado = Math.round(h * (1.2 / H));
        g.fillStyle = '#f4ecd6'; g.fillRect(0, 0, w, h - dado);
        for (let k = 0; k < 1400; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '160,140,110'},0.05)`; g.fillRect(rnd() * w, rnd() * (h - dado), 3, 3); }
        g.fillStyle = '#2f7a6e'; g.fillRect(0, h - dado - 10, w, 10);
        const ts = dado / 4;
        for (let y = h - dado; y < h; y += ts) for (let x = 0; x < w; x += ts) {
          const v = 200 + Math.floor(rnd() * 20); g.fillStyle = `rgb(${v - 40},${v},${v - 10})`; g.fillRect(x + 1, y + 1, ts - 2, ts - 2);
          g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 3, y + 3, ts * 0.5, 3);
        }
      });
      const wallMat = new BABYLON.StandardMaterial('shopWallMat', scene);
      wallMat.diffuseTexture = wallTex; wallMat.specularColor = C('#555555'); wallMat.specularPower = 40;
      const wall = (len, m) => {
        const t = wallTex.clone(); t.uScale = len / 4; t.vScale = 1;
        const mat = wallMat.clone('shopWallMat'); mat.diffuseTexture = t;
        const pl = BABYLON.MeshBuilder.CreatePlane('shopWallSkin', { width: len, height: H, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
        pl.material = mat; pl.receiveShadows = true; place(pl, m);
      };
      wall(D - 0.3, M(-W / 2 + 0.17, H / 2, D / 2, 0, Math.PI / 2, 0));
      wall(D - 0.3, M(W / 2 - 0.17, H / 2, D / 2, 0, Math.PI / 2, 0));
      wall(W / 2 - 4.05, M((-W / 2 + 0.15 - 3.9) / 2, H / 2, D - 0.17));
      wall(W / 2 + 1.95, M((W / 2 - 0.15 - 2.1) / 2, H / 2, D - 0.17));
      // ceiling: white board with LED panels that glow
      const ceilTex = canvasTex('shopCeiling', 1024, 1024, (g, w, h) => {
        g.fillStyle = '#f7f5ee'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#dedad0'; g.lineWidth = 2; for (let x = 0; x <= w; x += w / 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(w, x); g.stroke(); }
        for (const [cx, cy] of [[2, 2], [6, 2], [2, 6], [6, 6], [4, 4]]) { g.fillStyle = '#ffffff'; g.fillRect(cx * w / 8 - 48, cy * h / 8 - 48, 96, 96); g.strokeStyle = '#c9c4b8'; g.strokeRect(cx * w / 8 - 48, cy * h / 8 - 48, 96, 96); }
      });
      const glow = canvasTex('shopCeilingGlow', 1024, 1024, (g, w, h) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        for (const [cx, cy] of [[2, 2], [6, 2], [2, 6], [6, 6], [4, 4]]) { g.fillStyle = '#fff6e6'; g.fillRect(cx * w / 8 - 44, cy * h / 8 - 44, 88, 88); }
      });
      ceilTex.uScale = glow.uScale = 2; ceilTex.vScale = glow.vScale = 2.5;
      const ceilMat = new BABYLON.StandardMaterial('shopCeilMat', scene);
      ceilMat.diffuseTexture = ceilTex; ceilMat.emissiveTexture = glow; ceilMat.specularColor = C('#000000');
      const ceil = BABYLON.MeshBuilder.CreatePlane('shopCeiling', { width: W - 0.3, height: D - 0.3, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      ceil.material = ceilMat; place(ceil, M(0, H - 0.01, D / 2, Math.PI / 2, 0, 0));
      // wood grain on the counter fronts
      const wood = canvasTex('counterWood', 512, 256, (g, w, h) => {
        g.fillStyle = '#7a4a28'; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 2) { g.strokeStyle = `rgba(${rnd() < 0.5 ? '40,20,8' : '160,100,60'},${0.08 + rnd() * 0.12})`; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + y * 0.3) * 2.5); g.stroke(); }
        g.fillStyle = 'rgba(0,0,0,0.25)'; for (let x = 0; x < w; x += 128) g.fillRect(x, 0, 3, h);
      });
      const woodMat = new BABYLON.StandardMaterial('counterWoodMat', scene);
      woodMat.diffuseTexture = wood; woodMat.specularColor = C('#3a2a1a'); woodMat.specularPower = 30;
      for (const [w2, h2, x, z, ry] of [[3.6, 1.04, 4.6, 2.74, 0], [2.4, 1.04, 5.94, 4.0, Math.PI / 2]]) {
        const pl = BABYLON.MeshBuilder.CreatePlane('counterFront', { width: w2, height: h2, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
        pl.material = woodMat; place(pl, M(x, h2 / 2, z, 0, ry, 0));
      }
      // a soft reflection of the lights in the polished floor
      floorMat.reflectionTexture = null;
    }

    // How far the camera may go from `target` along world direction `dir` and still be inside the shop's walls,
    // floor and ceiling (with a small margin), so indoors you never see through a wall or the street behind it.
    cameraRoom(target, dir, want) {
      const o = BABYLON.Vector3.TransformCoordinates(target, this.inv), d = BABYLON.Vector3.TransformNormal(dir, this.inv);
      const m = 0.35, g = this.godown;
      let lo = [-this.W / 2 + m, 0.35, 0.45], hi = [this.W / 2 - m, 4.2 - 0.3, this.D - m];
      if (o.z > this.D - 0.6) { lo = [g.x0 + m, 0.35, Math.abs(o.x + 3) < 1.2 ? this.D - 1.5 : g.z0 + m]; hi = [g.x1 - m, g.h - 0.3, g.z1 - m]; }   // in the godown (or its door)
      const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
      let t = want;
      for (let k = 0; k < 3; k++) {
        if (dd[k] > 1e-6) t = Math.min(t, (hi[k] - oo[k]) / dd[k]);
        else if (dd[k] < -1e-6) t = Math.min(t, (lo[k] - oo[k]) / dd[k]);
      }
      return Math.max(0, t);
    }

    // are you inside the shop?
    contains(p) {
      const q = BABYLON.Vector3.TransformCoordinates(p, this.inv), g = this.godown;
      return (q.z > 0.4 && q.z < this.D && Math.abs(q.x) < this.W / 2) || (q.z >= this.D - 0.2 && q.z < g.z1 && q.x > g.x0 && q.x < g.x1);
    }

    stageLorry() {   // the guided tour: a lorry comes now, in your own view of the town (the real shop's stock isn't touched)
      if (this.staged || (this.live && this.views && this.views.lorry && this.views.lorry.here)) return;
      this.staged = true; this.demoLorry.until = this.t + 24; this.demoLorry.next = this.t + 180;
      const sj = this.selvamJob;
      if (sj.state === 'idle' && this.selvam.holder.isEnabled()) { this.selvam.holder.position = this.L(1.6, 0.055, this.D + 1.6); this.goals.selvam = null; }   // he is already at the godown when it backs in
    }
    drawScreen() { this.drawTablets(); }
    // The three tablets, as small summaries you can read from close by. Click one (or press T) for its full view.
    drawTablets() {
      const v = this.views, live = this.live && v;
      // Each tablet's face looks like the Vetri app (teal bar, cream page) with one live line and a big button
      // inviting you to open the full screen. The full, real app opens when you click it or press T.
      const draw = (key, role, big, small) => {
        const t = this.tablets[key].tex, g = t.getContext(), TW = 800, TH = 520;
        g.fillStyle = '#fff4e0'; g.fillRect(0, 0, TW, TH);
        g.fillStyle = '#1f6f78'; g.fillRect(0, 0, TW, 92);
        g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillStyle = '#ffffff'; g.font = '700 34px Poppins, sans-serif'; g.fillText('Annachi Kadai', 28, 46);
        g.textAlign = 'right'; g.fillStyle = '#ffc93c'; g.font = '700 30px Poppins, sans-serif'; g.fillText(role, TW - 28, 46);
        g.textAlign = 'center';
        g.fillStyle = '#2b2118'; g.font = '700 46px "Noto Sans Tamil", Poppins, sans-serif'; g.fillText(big, TW / 2, 172, TW - 60);
        g.fillStyle = '#6f6359'; g.font = '500 28px "Noto Sans Tamil", Poppins, sans-serif'; g.fillText(small, TW / 2, 232, TW - 60);
        // the button
        const bx = 110, by = 300, bw = TW - 220, bh = 120, r = 28;
        g.fillStyle = '#c99a1e'; g.beginPath(); g.roundRect(bx, by + 8, bw, bh, r); g.fill();
        g.fillStyle = '#ffc93c'; g.beginPath(); g.roundRect(bx, by, bw, bh, r); g.fill();
        g.strokeStyle = '#2b2118'; g.lineWidth = 5; g.stroke();
        g.fillStyle = '#2b2118'; g.font = '700 44px Poppins, sans-serif'; g.fillText('Click to open  →', TW / 2, by + bh / 2);
        g.fillStyle = '#6f6359'; g.font = '500 22px Poppins, sans-serif'; g.fillText(live ? (T.isTouch ? 'live · tap to open' : 'live · or press T when you are close') : 'start the town brain to see it live', TW / 2, TH - 40);
        t.update();
      };
      if (!live) {
        draw('godown', 'Godown · stock', 'Lorry bill and stock', 'what came in, what is low');
        draw('annachi', "Owner's screen", 'Vetri at work', 'every order Vetri bills, live');
        draw('raja', 'Packing screen', "Raja's pick list", 'what to pack, from which shelf');
        draw('delivery', 'Delivery screen', 'The bag rack', 'bags waiting, and out on the road');
        return;
      }
      const a = v.annachi, rj = v.raja, dl = v.delivery, lo = v.lorry || {};
      draw('godown', 'Godown · stock', lo.here ? `Lorry here · ${lo.done.length} of ${lo.done.length + lo.left.length} in` : 'Lorry not here',
        lo.here ? 'Vetri reads the bill and counts on camera' : (v.low && v.low[0] ? `Lowest: ${v.low[0].name} (${v.low[0].percent}%)` : ''));
      draw('annachi', "Owner's screen", `${a.orders_today} orders · ${a.sales_today} today`,
        a.needs_you.length ? `${a.needs_you.length} need${a.needs_you.length > 1 ? '' : 's'} your okay` : a.now);
      draw('raja', 'Packing screen', rj.packing ? `Packing ${rj.packing.order}` : 'Nothing to pack',
        rj.packing ? `${rj.packing.lines.filter(l => l.state === 'packed').length} of ${rj.packing.lines.length} items · for ${rj.packing.name}`
          : rj.waiting.length ? `${rj.waiting.length} waiting` : 'Raja is free');
      draw('delivery', 'Delivery screen', `${dl.rack.length} bag${dl.rack.length === 1 ? '' : 's'} on the rack`,
        dl.on_road.length ? `${dl.on_road.length} out on the road with Mani` : 'Mani is in the shop');
    }

    // the brain's latest views of the shop (or null when it isn't running)
    setViews(v) { this.views = v; this.drawTablets(); }

    say(text, color) { this.feed.push({ text, color }); this.drawScreen(); }

    walk(p, to, dt, speed = 0.9) {   // to: [x, z] in the shop's space
      const target = this.L(to[0], 0, to[1]), pos = p.holder.position, d = target.subtract(pos); d.y = 0;
      const dist = d.length();
      if (dist < 0.08) { T.animate(p, 0); return true; }
      pos.addInPlace(d.normalize().scale(Math.min(dist, speed * dt)));
      let diff = Math.atan2(d.x, d.z) - p.holder.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      p.holder.rotation.y += diff * Math.min(1, dt * 6);
      T.animate(p, speed);
      return false;
    }
    face(p, at, dt) {
      const d = this.L(at[0], 0, at[1]).subtract(p.holder.position);
      let diff = Math.atan2(d.x, d.z) - p.holder.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      p.holder.rotation.y += diff * Math.min(1, dt * 3);
    }
    local(p) { const q = BABYLON.Vector3.TransformCoordinates(p, this.inv); return [q.x, q.z]; }
    // The wholesaler's lorry: an open-backed goods lorry, rear toward the godown. Built facing +x in the shop's frame.
    makeLorry() {
      const sc = this.scene, b = new T.Batch(), d = T.drawer(b, BABYLON.Matrix.Identity());
      const blue = C('#2a5ab3'), yellow = C('#f2b81f'), dark = C('#1c1c1c'), steel = C('#8d949a');
      d.box(6.2, 0.3, 1.0, 3.1, 0.75, 0, dark);                                           // chassis
      d.box(4.1, 0.12, 2.3, 2.05, 0.95, 0, C('#6e4a28'));                                  // cargo floor
      for (const [w, h, dd, x, z] of [[4.1, 1.3, 0.08, 2.05, 1.12], [4.1, 1.3, 0.08, 2.05, -1.12], [0.08, 1.3, 2.3, 4.08, 0]]) d.box(w, h, dd, x, 1.65, z, blue);
      for (const z of [1.17, -1.17]) d.box(4.1, 0.14, 0.02, 2.05, 2.1, z, yellow);
      d.box(0.06, 0.5, 2.3, 0.04, 1.25, 0, blue);                                         // tailgate, down low
      d.box(1.9, 1.75, 2.3, 5.15, 1.82, 0, C('#e8742a'));                                  // cab
      d.box(0.04, 0.7, 2.0, 6.11, 2.2, 0, C('#a8cbd9'));                                   // windscreen
      for (const z of [1.16, -1.16]) d.box(0.9, 0.6, 0.02, 5.3, 2.2, z, C('#a8cbd9'));
      d.box(0.1, 0.35, 2.3, 6.15, 1.05, 0, steel);                                         // bumper
      d.box(1.9, 0.12, 2.32, 5.15, 2.75, 0, yellow);
      for (const x of [0.9, 2.9, 5.2]) for (const z of [1.0, -1.0]) d.cyl(0.48, 0.48, 0.32, x, 0.48, z, dark, Math.PI / 2, 0, 14);
      for (let k = 0; k < 5; k++) d.box(0.55, 0.45, 0.5, 0.9 + (k % 3) * 0.95, 1.25 + Math.floor(k / 3) * 0.46, (k % 2 ? 0.45 : -0.45), C('#b98a52'));   // cartons aboard
      const m = b.build('lorry', sc, this.ctx.townMat);
      const node = new BABYLON.TransformNode('lorryNode', sc); m.parent = node;
      node.rotationQuaternion = T.decompose(this.f).q;
      this.ctx.shadows.addShadowCaster(m);
      return node;
    }
    makeScooter() {
      const b = new T.Batch(), d = T.drawer(b, BABYLON.Matrix.Identity()), red = C('#c8321e'), dark = C('#1c1c1c');
      d.box(1.2, 0.2, 0.32, 0, 0.42, 0, red); d.box(0.5, 0.55, 0.36, 0.42, 0.7, 0, red); d.box(0.6, 0.12, 0.3, -0.15, 0.82, 0, dark);
      d.box(0.06, 0.6, 0.06, 0.62, 0.95, 0, C('#8d949a')); d.box(0.06, 0.06, 0.6, 0.62, 1.25, 0, dark);
      for (const x of [-0.45, 0.6]) d.cyl(0.22, 0.22, 0.12, x, 0.22, 0, dark, Math.PI / 2, 0, 12);
      d.box(0.4, 0.3, 0.4, -0.45, 1.0, 0, C('#f2c230'));                                   // delivery box
      const m = b.build('scooter', this.scene, this.ctx.townMat);
      const node = new BABYLON.TransformNode('scooterNode', this.scene); m.parent = node;
      const { q, p } = T.decompose(T.M(4.6, 0, this.godown.z1 - 0.3, 0, 0.3, 0).multiply(this.f)); node.position = p; node.rotationQuaternion = q;
      return node;
    }
    cartonMat() {
      if (!this._carton) { this._carton = new BABYLON.StandardMaterial('cartonMat', this.scene); this._carton.diffuseColor = C('#b98a52'); this._carton.specularColor = C('#222222'); }
      return this._carton;
    }
    // Something a person says out loud. It shows as a bubble over their head, only while you are close by.
    speak(who, text) { this.bubbles.push({ who, text, t: this.t }); if (this.bubbles.length > 12) this.bubbles.shift(); }
    speaker(who) {
      if (who === 'vetri') return this.vetriSpot;
      if (who === 'vetri_counter') return this.counterSpot || (this.counterSpot = Object.assign(new BABYLON.TransformNode('counterSpot', this.scene), { position: this.L(5.3, 0.25, 3.13) }));
      const p = { annachi: this.annachi, raja: this.raja, mani: this.boy, selvam: this.selvam, driver: this.driver }[who];
      return p && p.holder.isEnabled() ? p.holder : null;
    }

    // A yellow cloth bag (manjappai), the way a Tamil shop hands over groceries.
    makeBag() {
      const sc = this.scene, bag = new BABYLON.TransformNode('bag', sc);
      const cloth = new BABYLON.StandardMaterial('bagCloth', sc); cloth.diffuseColor = C('#f2c230'); cloth.specularColor = C('#222222');
      const body = BABYLON.MeshBuilder.CreateBox('bagBody', { width: 0.34, height: 0.36, depth: 0.14 }, sc);
      body.material = cloth; body.parent = bag; body.position.y = 0.18;
      const top = BABYLON.MeshBuilder.CreateBox('bagTop', { width: 0.3, height: 0.08, depth: 0.12 }, sc);
      const goods = new BABYLON.StandardMaterial('bagGoods', sc); goods.diffuseColor = C('#e9e2cf');
      top.material = goods; top.parent = bag; top.position.y = 0.38;
      for (const x of [-0.09, 0.09]) {
        const h = BABYLON.MeshBuilder.CreateTorus('bagHandle', { diameter: 0.16, thickness: 0.018, tessellation: 16 }, sc);
        h.material = cloth; h.parent = bag; h.rotation.x = Math.PI / 2; h.rotation.y = Math.PI / 2; h.position.set(x, 0.42, 0); h.scaling.z = 1.6;
      }
      for (const m of bag.getChildMeshes()) { m.isPickable = false; this.ctx.shadows.addShadowCaster(m); }
      return bag;
    }

    // Your bill went to Vetri: Raja picks the items from the shelves, packs them at the back table,
    // brings the bag to the counter, and you take it when you come close.
    serve(name) {
      if (this.order) { this.order.more = true; return; }
      if (this.myBag) { this.myBag.dispose(); this.myBag = null; }
      const bag = this.makeBag(); bag.setEnabled(false);
      const say = (t, c = '#ffd166') => () => this.say(t, c);
      const steps = [
        { go: [3.2, 15.8] }, { go: [3.25, 12] }, { wait: 1.6, face: [1, 12], then: say('Raja is picking your items') },
        { go: [3.25, 8] }, { wait: 1.6, face: [1, 8] },
        { go: [3.2, 15.8] }, { go: [5.0, 17.3] },
        { wait: 0.1, face: [5.0, 19], then: () => { bag.setEnabled(true); bag.parent = null; bag.position = this.L(5.0, 0.9, 18.2); bag.scaling.setAll(0.2); this.order.packing = true; } },
        { wait: 4.5, face: [5.0, 19], then: () => { this.order.packing = false; bag.scaling.setAll(1); this.say(`Packed · Raja is bringing ${name}'s bag`, '#b5f0b0'); } },
        { wait: 0.1, then: () => { bag.parent = this.raja.holder; bag.position.set(0.22, 0.62, 0.22); bag.rotationQuaternion = null; bag.rotation.set(0, 0, 0); } },
        { go: [3.2, 15.8] }, { go: [3.2, 5.2] }, { go: [3.6, 4.2] },
        { wait: 0.8, face: [3.6, 0], then: () => {
          bag.parent = null; bag.position = this.L(3.7, 1.1, 3.2); bag.rotation.y = 0;
          this.order.onCounter = true; this.say('Your bag is on the counter · walk up to take it', '#b5f0b0');
        } },
        { wait: 1.5, face: [3.6, 0] },
      ];
      this.order = { bag, steps, i: 0, t: 0 };
      this.say(`${name}'s order · Raja is on it`, '#ffd166');
    }

    // a route that keeps to the walkways (z 5.2 at the front, z 15.8 at the back) instead of going through shelves,
    // and goes round the billing counter (x 2.8 to 6.9, z 2.7 to 5.2) by the gap at x 1.0, never over it
    route(from, to) {
      const out = p => p[1] < 2.7, front = 1.8, gap = 1.0;
      if (out(from) && out(to)) return [[from[0], front], [to[0], front], to];
      const lane = out(from) || out(to) ? 5.2 : (from[1] + to[1]) / 2 < 10.5 ? 5.2 : 15.8;
      const path = [];
      if (out(from)) path.push([from[0], front], [gap, front], [gap, lane]); else path.push([from[0], lane]);
      if (out(to)) path.push([gap, lane], [gap, front], [to[0], front], to); else path.push([to[0], lane], to);
      return path;
    }
    // a path between any two points in the shop, the godown and the yard, through the doors
    nav(from, to) {
      const zone = p => p[1] <= this.D ? 'shop' : p[0] > this.godown.x1 ? 'yard' : 'godown';
      const a = zone(from), b = zone(to), inDoor = [-3.0, this.D - 0.6], outDoor = [-3.0, this.D + 1.0], shutter = [this.godown.x1 - 0.7, this.godown.z0 + 3.6], yardIn = [this.godown.x1 + 0.8, this.godown.z0 + 4.8];
      if (a === b) return a === 'shop' ? this.route(from, to) : [to];
      const path = [];
      if (a === 'shop') path.push(...this.route(from, inDoor), outDoor);
      if (a === 'yard') path.push(yardIn, shutter);
      if (b === 'shop') path.push(...(a === 'godown' || a === 'yard' ? [outDoor, inDoor] : []), ...this.route(inDoor, to));
      else if (b === 'yard') path.push(shutter, yardIn, to);
      else path.push(to);
      return path;
    }
    // where each choice takes a worker, and which way they face there
    placeFor(w, m) {
      const g = this.godown, shelf = { rice: [-3.5, 8], sugar: [-3.5, 11], dal: [-2.2, 8.5], oil: [1.1, 12], tea: [-0.2, 9], coffee: [-0.2, 13.5],
        sambar: [-0.2, 9], soap: [1.1, 8], biscuit: [1.1, 8], milk: [-6.3, 4.2], curd: [-6.3, 4.2], butter: [-6.3, 4.2], salt: [-2.2, 12.5], rava: [-2.2, 12.5] };
      const off = { raja: -1.6, mani: -0.6, selvam: -2.6 }[w];
      const pick = name => { const k = Object.keys(shelf).find(k => (name || '').toLowerCase().includes(k)); return shelf[k || 'rice']; };
      switch (m.action) {
        case 'packing_table': return { at: [5.0, 17.3], face: [5.0, 19] };
        case 'help_packing': return { at: w === 'mani' ? [6.4, 17.3] : [3.8, 17.3], face: [w === 'mani' ? 6.4 : 3.8, 19] };
        case 'wait_at_rack': return { at: [6.6, 12.9], face: [8, 13.5] };
        case 'help_front': return { at: [off, 2.0], face: [off, 4] };
        case 'help_counter': return { at: [3.4, 4.4], face: [3.4, 0] };
        case 'refill_shelf': { const p = pick(m.item); return { at: p, face: p[0] < -5 ? [-8, p[1]] : [p[0] + (p[0] > -2.85 && p[0] < 0.45 ? -1 : 1) * 1, p[1]] }; }
        case 'godown': return { at: [-3.4, g.z0 + 2.9], face: [-3.4, g.z1] };
        case 'help_godown': return { at: [-4.6, g.z0 + 2.6], face: [-6, g.z0 + 2.6] };
        case 'meet_lorry': return { at: [g.x1 + 1.2, g.z0 + 0.9], face: [g.x1 + 4, g.z0 + 3] };
        case 'check_scooter': return { at: [4.0, g.z1 - 0.7], face: [4.6, g.z1 - 0.3] };
        case 'tea_break': return { at: { raja: [5.6, g.z0 + 0.8], mani: [6.4, g.z0 + 0.9], selvam: [7.2, g.z0 + 0.8] }[w], face: [6.4, g.z0 + 3] };
        case 'talk_to': {
          const other = { raja: this.raja, mani: this.boy, selvam: this.selvam }[m.with];
          if (!other || !other.holder.isEnabled()) return null;
          const q = this.local(other.holder.position); return { at: [q[0] + 0.9, q[1]], face: q };
        }
      }
      return null;
    }
    // walk a free worker to where their own decision takes them
    follow(w, p, dt) {
      const m = this.views && this.views.minds && this.views.minds[w];
      const st = this.goals[w] || (this.goals[w] = { key: '', path: [], face: null });
      if (!m || m.action === 'busy') return false;
      const key = m.action + m.item + m.with + m.at;
      if (key !== st.key) {
        const place = this.placeFor(w, m);
        st.key = key;
        if (place) { st.path = this.nav(this.local(p.holder.position), place.at); st.face = place.face; }
      }
      if (st.path.length) { if (this.walk(p, st.path[0], dt, 1.2)) st.path.shift(); }
      else { T.animate(p, 0); if (st.face) this.face(p, st.face, dt); }
      return true;
    }

    update(dt, you, holder) {
      this.t += dt;
      for (const s of this.shoppers) {
        if (s.wait > 0) {
          s.wait -= dt; T.animate(s.p, 0); this.face(s.p, s.target.face, dt);
          if (s.wait <= 0) {
            let next; do { next = this.spots[Math.floor(this.rnd() * this.spots.length)]; } while (next === s.target);
            s.path = this.route(this.local(s.p.holder.position), [next.x, next.z]); s.target = next;
          }
          continue;
        }
        if (s.path.length && this.walk(s.p, s.path[0], dt)) s.path.shift();
        if (!s.path.length) s.wait = 4 + this.rnd() * 6;
      }
      const o = this.order;
      if (o) {
        if (o.packing) o.bag.scaling.setAll(Math.min(1, o.bag.scaling.x + dt * 0.18));
        if (o.onCounter && holder && you && BABYLON.Vector3.Distance(you, o.bag.position) < 1.9) {   // you take your bag
          o.bag.parent = holder; o.bag.position.set(0.3, 0.55, 0.12); o.bag.rotation.set(0, 0, 0);
          this.myBag = o.bag; o.onCounter = false;
          this.say('Bag handed over · Nandri, vaanga!', '#b5f0b0');
        }
        const st = o.steps[o.i];
        if (st) {
          let finished;
          if (st.go) finished = this.walk(this.raja, st.go, dt, 1.4);
          else { o.t += dt; T.animate(this.raja, 0); if (st.face) this.face(this.raja, st.face, dt); finished = o.t >= st.wait; }
          if (finished) { o.t = 0; o.i++; if (st.then) st.then(); }
        } else if (!o.onCounter) {   // done: back to the packing table
          this.order = null; this.rajaJob = { i: 0, wait: 0 };
        } else { T.animate(this.raja, 0); this.face(this.raja, [3.6, 0], dt); }
      }
      const j = this.rajaJob;
      if (o) { /* Raja is busy with your order */ }
      else if (this.live && this.views && this.views.minds && this.follow('raja', this.raja, dt)) { /* his own choice */ }
      else if (j.wait > 0) { j.wait -= dt; T.animate(this.raja, 0); this.face(this.raja, j.i === 0 ? [5.5, 19] : j.i === 4 ? [8, 15.2] : [this.rajaSpots[j.i][0] - 1, this.rajaSpots[j.i][1]], dt); }
      else if (this.walk(this.raja, this.rajaSpots[j.i], dt, 1.3)) { j.i = j.i === 0 ? 1 + Math.floor(this.rnd() * 4) : 0; j.wait = j.i === 0 ? 2 : 4; }
      // bags waiting on the rack: the real queue when the brain runs
      const dl = this.live && this.views ? this.views.delivery : null;
      const onRack = Math.max(dl ? dl.rack.filter(o => !o.counter).length : this.demoRack, this.tourBags || 0);   // the guided tour always has a few bags to show
      this.rackBags.forEach((bag, i) => bag.setEnabled(i < onRack));
      // Mani, the delivery boy: waits by the rack; when orders go out he takes the bags out of the door,
      // and comes back when the deliveries are done
      const bj = this.boyJob, toDoor = [[6.6, 15.8], [-3.0, 15.8], [-3.0, 19.4], [-3.0, 21.2], [2.0, 24.8], [3.8, 25.4], [4.3, 26.0]];
      if (bj.state === 'idle') {
        if (!(this.live && this.views && this.views.minds && this.follow('mani', this.boy, dt))) { T.animate(this.boy, 0); this.face(this.boy, [8, 13.5], dt); }
        const go = dl ? dl.on_road.some(o => o.by !== 'selvam') : (this.demoRack >= 3 && (bj.t += dt) > 6);
        if (go) {
          bj.t = 0; bj.state = 'out'; bj.path = this.nav(this.local(this.boy.holder.position), toDoor[0]).concat(toDoor.slice(1)); this.goals.mani = null;
          bj.bag = this.makeBag(); bj.bag.parent = this.boy.holder; bj.bag.position.set(0.24, 0.6, 0.18);
          if (!dl) this.demoRack = 0;
          this.say('Mani is out on deliveries', '#8fd3ff'); this.speak('mani', 'Bags ready. Delivery-ku kelamburen!');
        }
      } else if (bj.state === 'out' || bj.state === 'back') {
        if (bj.path.length && this.walk(this.boy, bj.path[0], dt, 1.5)) bj.path.shift();
        if (!bj.path.length) {
          if (bj.state === 'out') { bj.state = 'away'; bj.t = 0; this.boy.holder.setEnabled(false); this.scooter.setEnabled(false); if (bj.bag) { bj.bag.dispose(); bj.bag = null; } }
          else bj.state = 'idle';
        }
      } else if (bj.state === 'away') {
        bj.t += dt;
        const back = dl ? !dl.on_road.some(o => o.by !== 'selvam') && bj.t > 8 : bj.t > 35;
        if (back) { bj.state = 'back'; bj.path = toDoor.slice().reverse().slice(1).concat([[6.6, 12.9]]); this.boy.holder.setEnabled(true); this.scooter.setEnabled(true); this.say('Mani is back from deliveries', '#b5f0b0'); }
      }

      // the wholesale lorry backs up to the godown shutter; Selvam carries cartons in and tells Vetri on his tablet
      const ls = this.lorryState, dlo = this.demoLorry;
      if (this.staged && this.t > dlo.until && ls.state === 'gone') this.staged = false;
      const lv = this.live && this.views && !this.staged ? this.views.lorry : null;
      if (!lv) { if (this.t > dlo.next) { dlo.until = this.t + 40; dlo.next = this.t + 180; this.speak('driver', 'Annachi kadai load vandhachu! Bill idho anna.'); setTimeout(() => this.speak('selvam', 'Bill photo eduthutten. Vetri, paathukko.'), 1800); } }
      const lorryHere = lv ? lv.here : this.t < dlo.until;
      const g = this.godown, rearX = g.x1 + 0.4, lz = (g.z0 + g.z1) / 2 + 0.3;
      if (lorryHere && (ls.state === 'gone' || ls.state === 'leaving')) { ls.state = 'arriving'; this.lorry.setEnabled(true); if (this.onHonk) this.onHonk(this.L(rearX, 0, lz)); }
      if (!lorryHere && (ls.state === 'parked' || ls.state === 'arriving')) { ls.state = 'leaving'; this.driver.holder.setEnabled(false); }
      if (ls.state === 'arriving') { ls.x = Math.max(0, ls.x - dt * 3.2); if (ls.x === 0) { ls.state = 'parked'; this.driver.holder.setEnabled(true); } }
      if (ls.state === 'leaving') { ls.x += dt * 3.5; if (ls.x > 12) { ls.state = 'gone'; this.lorry.setEnabled(false); } }
      if (ls.state !== 'gone') { this.lorry.position = this.L(rearX + ls.x, 0, lz); }
      const sj = this.selvamJob, door = [rearX - 1.0, lz], drop = [-1.2, g.z0 + 2.6];
      const selvamOut = dl && dl.on_road.some(o => o.by === 'selvam');
      if (selvamOut && (sj.state === 'idle' || sj.state === 'home')) {
        sj.state = 'delivering'; sj.path = this.nav(this.local(this.selvam.holder.position), [4.3, this.godown.z1 - 0.2]); this.goals.selvam = null;
        sj.bag = this.makeBag(); sj.bag.parent = this.selvam.holder; sj.bag.position.set(0.24, 0.6, 0.18);
      }
      if (sj.state === 'delivering') {
        if (sj.path.length) { if (this.walk(this.selvam, sj.path[0], dt, 1.4)) sj.path.shift(); }
        else if (this.selvam.holder.isEnabled()) { this.selvam.holder.setEnabled(false); if (sj.bag) { sj.bag.dispose(); sj.bag = null; } }
        if (!selvamOut) { this.selvam.holder.setEnabled(true); sj.state = 'idle'; }
      }
      const atTablet = lv && (lv.phase === 'review' || lv.phase === 'done');
      if (ls.state === 'parked' && !atTablet) {
        if (sj.state === 'idle' || sj.state === 'toDrop' && !sj.carton) { sj.state = 'toLorry'; sj.path = this.nav(this.local(this.selvam.holder.position), door); this.goals.selvam = null; }
        if (sj.state === 'toLorry' && sj.path && sj.path.length > 1) { if (this.walk(this.selvam, sj.path[0], dt, 1.3)) sj.path.shift(); }
        else if (sj.state === 'toLorry' && this.walk(this.selvam, door, dt, 1.2)) {
          sj.state = 'toDrop'; sj.carton = BABYLON.MeshBuilder.CreateBox('carton', { width: 0.45, height: 0.32, depth: 0.4 }, this.scene);
          sj.carton.material = this.cartonMat(); sj.carton.parent = this.selvam.holder; sj.carton.position.set(0, 1.05, 0.32); sj.carton.isPickable = false;
        }
      }
      if (sj.state === 'toDrop' && sj.carton && this.walk(this.selvam, drop, dt, 1.0)) {
        const n = this.pile.length;
        sj.carton.parent = null; sj.carton.position = this.L(drop[0] + (n % 2) * 0.47 - 0.23, 0.22 + Math.floor(n / 4) * 0.33, drop[1] + (Math.floor(n / 2) % 2) * 0.42 - 0.21);
        sj.carton.rotationQuaternion = T.decompose(this.f).q;
        if (n < 8) this.pile.push(sj.carton); else sj.carton.dispose();
        sj.carton = null; sj.state = ls.state === 'parked' && !(lv && lv.phase !== 'unloading') ? 'toLorry' : 'home';
        if (!lv) this.speak('vetri', ['Camera-la paathen: 20 kg ponni, bill-oda sari. Stock update aachu.', 'Sakkarai 10 kg vandhuduchu, bill-la irukku. Update pannitten.', 'Ennai 12 bottle, sari. Stock-la sethutten.'][n % 3]);
      }
      if ((ls.state !== 'parked' || atTablet) && sj.state === 'toLorry') sj.state = 'home';
      if (atTablet && !sj.carton && sj.state !== 'tablet') { sj.state = 'tablet'; sj.path = this.nav(this.local(this.selvam.holder.position), [2.45, this.D + 1.4]); this.goals.selvam = null; }
      if (sj.state === 'tablet') {
        if (sj.path && sj.path.length) { if (this.walk(this.selvam, sj.path[0], dt, 1.1)) sj.path.shift(); }
        else { T.animate(this.selvam, 0); this.face(this.selvam, [4, this.D + 1.4], dt); }
        if (!atTablet) sj.state = 'idle';
      }
      if (sj.state === 'home') sj.state = 'idle';
      if (sj.state === 'idle') { if (!(this.live && this.views && this.views.minds && this.follow('selvam', this.selvam, dt))) { T.animate(this.selvam, 0); this.face(this.selvam, [-1.6, g.z1], dt); } sj.t += dt;
        if (this.pile.length && ls.state === 'gone' && sj.t > 25) { this.pile.forEach(c => c.dispose()); this.pile = []; } } else sj.t = 0;
      if (this.driver.holder.isEnabled()) { T.animate(this.driver, 0); this.face(this.driver, [rearX - 1, lz], dt); this.driver.holder.position = this.L(rearX + 2.6, 0.05, lz + 1.6); }

      const near = you && BABYLON.Vector3.Distance(you, this.counter) < 4;
      if (near) { const d = you.subtract(this.annachi.holder.position); let diff = Math.atan2(d.x, d.z) - this.annachi.holder.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff)); this.annachi.holder.rotation.y += diff * Math.min(1, dt * 3); }
      else this.face(this.annachi, Math.sin(this.t * 0.2) > 0 ? [4.6, 0] : [5.4, 3], dt);
      T.animate(this.annachi, 0);
      if (!this.live && this.t > this.next) {
        const orders = [
          ['WhatsApp · Lakshmi akka: vazhakkam, paal rendu packet', 'Billed O121 · ₹198 · Raja to pack'],
          ['WhatsApp · Ravi: 2 kg ponni, 1 kg sugar, oil 1 L', 'Billed O122 · ₹301 · deliver before 6 pm'],
          ['WhatsApp · Fathima: 1 kg rava, 2 thengai, urgent', 'Billed O123 · ₹125 · urgent'],
          ['WhatsApp · Kumar: sunflower oil 5 L', 'Only 3 L left · asked Annachi, offered groundnut oil'],
        ];
        const o = orders[Math.floor(this.t / 9) % orders.length];
        this.say('› ' + o[0], '#bfe8d0');
        setTimeout(() => this.say('  ' + o[1], o[1].startsWith('Only') ? '#ffb4a2' : '#ffd166'), 2500);
        this.next = this.t + 9; this.demoRack = Math.min(this.rackSlots.length, this.demoRack + 1);
      }
    }
  };
})(window.T);
