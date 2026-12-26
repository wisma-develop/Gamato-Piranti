// Pelacakan vektor (marching squares + interpolasi sub-piksel) untuk SVG/PDF vektor sungguhan.
// Arah kontur konsisten (tinta selalu di kiri) sehingga lubang benar dengan aturan isi nonzero.

type P = [number, number];

// Segmen terarah per kasus sel; bit: tl=8 tr=4 br=2 bl=1; sisi: 0=atas 1=kanan 2=bawah 3=kiri
const CASES: [number, number][][] = [
  [], [[2, 3]], [[1, 2]], [[1, 3]], [[0, 1]], [[0, 1], [2, 3]], [[0, 2]], [[0, 3]],
  [[3, 0]], [[2, 0]], [[3, 0], [1, 2]], [[1, 0]], [[3, 1]], [[2, 1]], [[3, 2]], [],
];

function simplify(pts: P[], eps: number): P[] {
  if (pts.length < 8) return pts;
  const keep = new Uint8Array(pts.length);
  const mid = pts.length >> 1;
  keep[0] = keep[mid] = 1;
  const stack: [number, number][] = [[0, mid], [mid, pts.length]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], [bx, by] = pts[b % pts.length];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let best = -1, far = eps;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
      if (d > far) { far = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** `alpha` (w×h) → daftar kontur tertutup dalam koordinat piksel. */
export function traceContours(alpha: ArrayLike<number>, w: number, h: number, level = 128, eps = 0.35): P[][] {
  const W = w + 2, H = h + 2; // bantalan nol agar semua kontur tertutup
  const at = (x: number, y: number) => (x < 1 || y < 1 || x > w || y > h ? 0 : alpha[(y - 1) * w + x - 1]);
  const next = new Map<number, number>();
  const points = new Map<number, P>();
  const lerp = (a: number, b: number) => (a === b ? 0.5 : (level - a) / (b - a));
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const tl = at(x, y), tr = at(x + 1, y), br = at(x + 1, y + 1), bl = at(x, y + 1);
      const code = (tl >= level ? 8 : 0) | (tr >= level ? 4 : 0) | (br >= level ? 2 : 0) | (bl >= level ? 1 : 0);
      if (!code || code === 15) continue;
      const edge = (side: number): number => {
        // kunci sisi dibagi dengan sel tetangga: genap = horizontal, ganjil = vertikal
        const ex = side === 1 ? x + 1 : x, ey = side === 2 ? y + 1 : y;
        const vertical = side === 1 || side === 3;
        const key = (ey * W + ex) * 2 + (vertical ? 1 : 0);
        if (!points.has(key)) {
          const a = at(ex, ey), b = vertical ? at(ex, ey + 1) : at(ex + 1, ey);
          const t = lerp(a, b);
          // pusat piksel (ex,ey) berbantalan = (ex - 0.5, ey - 0.5) di ruang gambar asli
          points.set(key, vertical ? [ex - 0.5, ey - 0.5 + t] : [ex - 0.5 + t, ey - 0.5]);
        }
        return key;
      };
      for (const [from, to] of CASES[code]) next.set(edge(from), edge(to));
    }
  }
  const loops: P[][] = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const loop: P[] = [];
    let k: number | undefined = start;
    while (k !== undefined && next.has(k)) {
      loop.push(points.get(k)!);
      const n: number = next.get(k)!;
      next.delete(k);
      k = n;
    }
    if (loop.length > 2) loops.push(simplify(loop, eps));
  }
  return loops;
}

const f = (n: number) => String(Math.round(n * 100) / 100);
export const contoursToPath = (loops: P[][]) => loops.map((l) => `M${l.map(([x, y]) => `${f(x)} ${f(y)}`).join("L")}Z`).join("");
