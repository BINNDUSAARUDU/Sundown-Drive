// The beach runs along the west edge of the city, from south to north.
function buildCoast(b, world) {
  const tau = Math.PI * 2;
  let seed = 194823;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function between(min, max) {
    return min + (max - min) * random();
  }
  function pick(list) {
    return list[Math.floor(random() * list.length)];
  }
  function obstacle(x, z, w, d) {
    world.solids.push({ x, z, w, d });
  }
  // Return a point in a horizontal coordinate frame. The first axis follows
  // the object, the second is its right-hand side as seen from above.
  function oriented(x, z, y, forward, side, angle) {
    return [
      x + forward * Math.cos(angle) - side * Math.sin(angle), y,
      z + forward * Math.sin(angle) + side * Math.cos(angle)
    ];
  }

  const frondTints = [
    ['#376439', '#558448', '#698C46'], ['#385F38', '#4E7140', '#74914E'],
    ['#48693A', '#698845', '#839950'], ['#344F35', '#49663B', '#68824A'],
    ['#326046', '#4B7752', '#6A8C53']
  ];
  function palm(x, z, height) {
    const leanAngle = between(0, tau);
    const lean = height * between(0.055, 0.18);
    const foot = height * 0.031;
    function trunk(t) {
      const turn = leanAngle + 1.2 * Math.sin(t * Math.PI);
      const bow = lean * t * (1.4 - 0.4 * t);
      return [x + Math.cos(turn) * bow, height * t, z + Math.sin(turn) * bow];
    }
    const bark = ['#8B7765', '#85755F', '#968069', '#857362'];
    const radius = t => foot * (0.62 + 0.34 * (1 - t) + 0.36 * Math.exp(-12 * t));
    for (let i = 0; i < 7; i++) {
      const t = i / 7, next = (i + 1) / 7;
      b.beam(trunk(t), trunk(next), radius(t), radius(next), bark[i % 4], 0, 7);
    }
    for (let i = 1; i < 13; i++) {
      const t = i / 14;
      b.beam(trunk(t), trunk(t + 0.009), radius(t) + 0.015, radius(t), '#6B6254', 0, 6);
    }

    const crown = trunk(1);
    b.beam(trunk(0.94), [crown[0], crown[1] + 0.32, crown[2]],
      foot * 0.88, foot * 0.58, '#738151', 9, 8);
    const phase = between(0, tau);
    const spread = between(0.33, 0.45) * height;
    const palette = pick(frondTints);
    const count = 13;
    for (let f = 0; f < count; f++) {
      // Golden-angle phyllotaxis puts low, level and upright leaves on
      // different sides of the crown. Leaflets sweep towards each rachis tip.
      const angle = phase + f * 2.39996323 + between(-0.14, 0.14);
      const level = f % 3;
      const reach = spread * [1.06, 1, 0.65][level] * between(0.85, 1.15);
      const arch = reach * [0.28, 0.40, 0.68][level] * between(0.82, 1.12);
      const slope = reach * [-0.54, -0.12, 0.47][level] * between(0.85, 1.15);
      const twist = between(-0.33, 0.33);
      const bladeWidth = reach * between(0.122, 0.185);
      const dry = level === 0 && f === 3 && random() < 0.32;
      const tints = dry ? ['#837A44', '#A39452', '#92844B'] : palette;
      function point(t, side, drop) {
        const dir = angle + twist * t * t;
        return oriented(crown[0], crown[2],
          crown[1] + 0.15 + arch * Math.sin(t * Math.PI) + slope * t * t - drop,
          reach * t, side, dir);
      }
      let priorLeft = point(0, -0.035, 0), priorRight = point(0, 0.035, 0);
      const segments = 8;
      for (let k = 0; k < segments; k++) {
        const t = k / segments, next = (k + 1) / segments;
        const width = bladeWidth * Math.pow(Math.sin((0.025 + 0.94 * (t + 0.06)) * Math.PI), 0.62);
        const core = (1 - next) * 0.055;
        const newLeft = point(next, -core, 0), newRight = point(next, core, 0);
        if (k === segments - 1) b.tri(priorLeft, priorRight, newLeft, tints[2], 9);
        else b.quad(priorLeft, priorRight, newRight, newLeft, tints[2], 9);
        for (const sign of [-1, 1]) {
          const sweep = (1 - t * 0.6) * 0.11;
          const stagger = sign === -1 ? 0.014 : 0;
          b.tri(point(t + stagger, 0, 0),
            point(Math.min(1, next + sweep + stagger), sign * width, width * (0.25 + 0.32 * t)),
            point(next + stagger * (1 - next), sign * core, 0),
            tints[(k + (sign > 0 ? 1 : 0)) % 4 === 0 ? 0 : 1], 9);
        }
        priorLeft = newLeft; priorRight = newRight;
      }
    }
    obstacle(x, z, foot * 2.4, foot * 2.4);
  }

  const blocks = world.zs;
  for (let i = 0; i < blocks.length - 1; i++) {
    const start = blocks[i], end = blocks[i + 1], length = end - start;
    // The promenade was landscaped; the beach side has looser, unequal groups.
    for (let j = 0; j < 5; j++) {
      const z = start + (j + 0.48) * length / 5 + between(-3, 3);
      palm(between(-18.6, -16.7), z, between(7.5, 10.8));
    }
    for (let j = 0; j < 2; j++) {
      const z = start + length * (0.20 + j * 0.53) + between(-6, 6);
      palm(between(-30, -26.8), z, between(6.3, 9.7));
    }
    for (let j = 0; j < 2; j++) {
      const z = start + length * (0.24 + j * 0.48) + between(-3, 3);
      palm(between(12.4, 13.3), z, between(7.5, 10.6));
    }
    if (i % 2 === 0) palm(69, start + length * between(0.28, 0.71), between(6.6, 8.8));
  }

  function lamp(x, z, direction, height = 7.4) {
    const metal = '#526068', arm = '#667275';
    b.beam([x, 0.12, z], [x, 0.54, z], 0.23, 0.18, '#657374', 0, 8);
    b.beam([x, 0.5, z], [x, height - 1.1, z], 0.115, 0.073, metal, 3, 7);
    const bend = (dx, y) => [x + dx * direction, y, z];
    const points = [bend(0, height - 1.12), bend(0.08, height - 0.57),
      bend(0.45, height - 0.16), bend(1.09, height + 0.06), bend(2.04, height + 0.08)];
    for (let k = 0; k < points.length - 1; k++) {
      b.beam(points[k], points[k + 1], 0.077, 0.074, arm, 3, 6);
    }
    b.box(x + 2.17 * direction, height + 0.07, z, 0.83, 0.14, 0.34, metal);
    b.box(x + 2.19 * direction, height - 0.018, z, 0.61, 0.035, 0.22, '#FFE6B6', 17);
    world.fixtures.push([x+2.19*direction,height-.018,z]);
    obstacle(x, z, 0.38, 0.38);
  }

  function bench(x, z) {
    const wood = '#A87551';
    for (const dz of [-0.80, 0.80]) {
      b.box(x, 0.30, z + dz, 0.57, 0.45, 0.12, '#59625F', 0);
      b.beam([x + 0.26, 0.42, z + dz], [x + 0.36, 1.12, z + dz], 0.036, 0.032, '#52605D', 3, 6);
    }
    for (let k = -1; k <= 1; k++) {
      b.box(x + k * 0.164, 0.55, z, 0.15, 0.09, 2.13, wood);
      b.box(x + 0.30 + k * 0.017, 0.91 + k * 0.128, z, 0.075, 0.10, 2.13, wood);
    }
    obstacle(x, z, 0.60, 2.13);
  }

  for (let i = 0; i < blocks.length - 1; i++) {
    const start = blocks[i];
    lamp(-12.45, start + 17, 1);
    lamp(-12.45, start + 65, 1);
    lamp(12.1, start + 44, -1);
    lamp(69.8, start + 51, 1, 7.7);
    bench(-24.5, start + 29);
    bench(-24.5, start + 78);
    // Break the seawall at intersections and at mid-block beach entrances.
    for (const [lo, hi] of [[6, 45], [51, 94]]) {
      const length = hi - lo, z = start + (lo + hi) / 2;
      b.box(-25.9, 0.32, z, 0.32, 0.62, length, '#CFB9A4', 10);
      b.box(-25.9, 0.65, z, 0.44, 0.09, length, '#E1D1B5', 10);
      obstacle(-25.9, z, 0.34, length);
      for (const dz of [lo, hi]) b.box(-25.9, 0.45, start + dz, 0.65, 0.9, 0.68, '#D8C6AC', 10);
    }
  }

  function hut(x, z, wall, stripe) {
    const cream = '#E8DFBF', shade = '#765F54';
    for (const dx of [-1.20, 1.20]) {
      for (const dz of [-1.5, 1.5]) b.box(x + dx, 0.78, z + dz, 0.19, 1.56, 0.19, shade);
      b.beam([x + dx, 0.18, z - 1.5], [x + dx, 1.38, z + 1.5], 0.062, 0.062, shade, 0, 5);
    }
    b.box(x, 1.54, z, 3.3, 0.22, 4.25, cream);
    b.box(x + 0.26, 2.32, z, 2.20, 1.38, 3.03, wall);
    b.box(x + 0.26, 3.2, z, 2.23, 0.46, 3.04, '#496C73', 2);
    for (const dx of [-0.85, 0.26, 1.37]) {
      for (const dz of [-1.53, 1.53]) b.box(x + dx, 3.20, z + dz, 0.075, 0.48, 0.07, cream);
    }
    for (const dz of [-0.51, 0.51]) b.box(x - 0.86, 3.20, z + dz, 0.08, 0.48, 0.07, cream);
    b.box(x + 0.22, 3.52, z, 3.55, 0.16, 4.16, stripe);
    b.box(x + 0.22, 3.64, z, 3.73, 0.11, 4.29, cream);
    b.box(x + 0.26, 2.06, z, 2.23, 0.15, 3.07, stripe);
    b.box(x - 1.58, 2.1, z, 0.06, 0.07, 4.14, cream);
    for (const dz of [-1.97, -0.68, 0.68, 1.97])
      b.box(x - 1.58, 1.90, z + dz, 0.058, 0.50, 0.06, cream);
    for (let s = 0; s < 7; s++) {
      b.box(x + 0.5, 0.15 + s * 0.21, z + 4.05 - s * 0.31, 1.02, 0.11, 0.4, cream);
    }
    b.beam([x + 1.0, 0.9, z + 4.26], [x + 1.0, 2.21, z + 2.05], 0.05, 0.05, cream, 0, 5);
    b.beam([x + 1.05, 3.65, z - 1.1], [x + 1.05, 5.15, z - 1.1], 0.037, 0.028, '#AFB4A9', 3, 5);
    b.tri([x + 1.07, 5.1, z - 1.1], [x + 1.13, 4.85, z + 0.05], [x + 1.06, 4.66, z - 1.1], stripe);
    obstacle(x, z + 0.8, 3.35, 5.9);
  }
  hut(-33, -261, '#79AEAD', '#E59777');
  hut(-34, 70, '#A0B8A0', '#D77963');
  hut(-32.4, 317, '#CFA298', '#70A6A5');

  function umbrella(x, z) {
    const color = pick(['#D98262', '#629F9B', '#BC9C62', '#C88D86']);
    const height = between(1.8, 2.31), radius = between(1.1, 1.58);
    const phase = between(0, tau);
    b.beam([x, -0.06, z], [x, height + 0.3, z], 0.038, 0.03, '#917A62', 0, 6);
    for (let i = 0; i < 10; i++) {
      const a = phase + tau * i / 10, next = a + tau / 10, mid = (a + next) / 2;
      const outer = angle => oriented(x, z, height - 0.23, radius, 0, angle);
      const droop = oriented(x, z, height - 0.3, radius * 1.015, 0, mid);
      const upper = angle => oriented(x, z, height + 0.15, radius * 0.52, 0, angle);
      const tint = i % 2 ? '#E4D6B1' : color;
      b.tri([x, height + 0.27, z], upper(a), upper(next), tint);
      b.quad(upper(a), outer(a), outer(next), upper(next), tint);
      b.tri(outer(a), droop, outer(next), tint);
    }
    const angle = phase + between(-0.4, 0.4);
    for (const side of [-0.30, 0.36]) {
      const px = x + Math.cos(angle) * 1.45, pz = z + Math.sin(angle) * 1.45;
      const chair = (s, w, y) => oriented(px, pz, y, s, w + side, angle);
      b.quad(chair(-0.7, -0.21, 0.22), chair(0.36, -0.21, 0.25), chair(0.36, 0.21, 0.25), chair(-0.7, 0.21, 0.22), '#DBC9A4');
      b.quad(chair(0.36, -0.21, 0.25), chair(0.75, -0.21, 0.58), chair(0.75, 0.21, 0.58), chair(0.36, 0.21, 0.25), '#E8D9B9');
      b.beam(chair(0.5, 0, 0.03), chair(0.45, 0, 0.34), 0.025, 0.025, '#6C7470', 3, 5);
    }
  }
  for (let i = 0; i < 28; i++) {
    const z = -393 + i * 28 + between(-6.2, 6.2);
    if (Math.abs(z + 153) < 10 || [-261, 70, 317].some(h => Math.abs(h - z) < 8)) continue;
    umbrella(between(-45, -36), z);
  }

  function pier(z) {
    const left = -121, right = -27, mid = (left + right) / 2;
    const length = right - left, width = 3.55, beam = '#806E63', wood = '#A08C77';
    b.box(mid, 1.04, z, length, 0.21, width, wood);
    b.box(mid, 0.87, z - width / 2, length, 0.21, 0.18, beam);
    b.box(mid, 0.87, z + width / 2, length, 0.21, 0.18, beam);
    for (const dz of [-1.68, 1.68]) {
      b.box(mid, 1.96, z + dz, length, 0.10, 0.13, '#D4C3A7');
      b.box(mid, 1.62, z + dz, length, 0.06, 0.08, '#9D8A77');
      for (let x = left; x < right; x += 4) {
        b.box(x, 1.54, z + dz, 0.095, 0.88, 0.11, beam);
      }
      for (let x = left; x < right; x += 8) {
        b.beam([x, -2.3, z + dz], [x, 1.09, z + dz], 0.22, 0.20, '#6A645C', 0, 6);
      }
    }
    for (let x = left + 0.3; x < right; x += 0.95) {
      b.box(x, 1.151, z, 0.022, 0.009, width * 0.98, '#867969');
    }
    b.box(left + 1, 1.04, z, 7.5, 0.23, 7.8, wood);
    for (const dx of [-2.2, 2.9]) for (const dz of [-2.8, 2.8]) {
      b.box(left + 1 + dx, 2.64, z + dz, 0.15, 3.25, 0.15, '#CCBDA5');
    }
    const roof = [left + 1.2, 5.64, z];
    const corners = [[left - 2.9,4.2,z - 3.8],[left + 5.2,4.2,z - 3.8],
      [left + 5.2,4.2,z + 3.8],[left - 2.9,4.2,z + 3.8]];
    for (let i = 0; i < 4; i++) b.tri(corners[i], corners[(i + 1) % 4], roof, '#698A84');
    obstacle(mid, z, length, width);
  }
  pier(-153);

  function sailboat(x, z, scale, angle) {
    const p = (f, s, y) => oriented(x, z, y * scale, f * scale, s * scale, angle);
    const deck = [[-2.65,-0.42],[-0.8,-0.84],[1.15,-0.66],[2.95,0],[1.15,0.66],[-0.8,0.84],[-2.65,0.42]];
    const hull = pick(['#EBDFCA','#C8CFBC','#DED5BB']);
    for (let i = 0; i < deck.length; i++) {
      const a = deck[i], c = deck[(i + 1) % deck.length];
      b.quad(p(a[0], a[1], 0.54), p(c[0], c[1], 0.54), p(c[0] * 0.92, c[1] * 0.81, -0.08), p(a[0] * 0.92, a[1] * 0.81, -0.08), hull);
      b.tri(p(0,0,0.52), p(c[0],c[1],0.54), p(a[0],a[1],0.54), '#B89E80');
    }
    b.beam(p(0.25,0,0.46), p(0.25,0,7.10), 0.042 * scale, 0.022 * scale, '#8F8B79', 0, 6);
    b.beam(p(0.25,0,1.51), p(-2.44,0.36,1.47), 0.04 * scale, 0.03 * scale, '#8C8173', 0, 6);
    b.tri(p(0.21,0.03,6.94), p(0.21,0.03,1.52), p(-0.98,0.41,2.6), '#ECE1C6');
    b.tri(p(0.21,0.03,6.94), p(-0.98,0.41,2.6), p(-2.43,0.36,1.49), '#E8D7B8');
    b.tri(p(-2.43,0.36,1.49), p(-0.98,0.41,2.6), p(0.21,0.03,1.52), '#D7CCB6');
    b.tri(p(0.35,0,6.50), p(2.87,0.03,0.78), p(0.83,-0.37,1.46), '#E4C9A6');
  }
  sailboat(-95, 97, 1.4, 0.31);
  sailboat(-183, -91, 2.02, -0.76);
  sailboat(-124, 308, 1.23, 1.1);
  sailboat(-138, -319, 1.75, 0.45);
}
