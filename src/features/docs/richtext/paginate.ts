// Paginasi visual Doc Studio: editor tampil sebagai lembar-lembar kertas terpisah.
// Pemisahan halaman otomatis disisipkan sebagai elemen penyela non-editable (data-autobreak):
//   • blok tingkat atas  → <div data-autobreak>
//   • baris tabel        → <tr data-autobreak>
//   • butir daftar       → <li data-autobreak> (display:block agar penomoran tidak bertambah)
//   • di tengah paragraf → <span data-autobreak> (display:block) pada awal baris yang meluber
// Penyela TIDAK ikut tersimpan (lihat cleanEditorHtml) dan dibaca parser ekspor sebagai penanda halaman,
// sehingga PDF terpotong di tempat yang sama dengan yang tampak di editor.

export interface PageGeom {
  /** tinggi kertas (px CSS) */
  P: number;
  /** jarak antar lembar (px) */
  G: number;
  /** margin atas / bawah (px) */
  mt: number;
  mb: number;
}

const EPS = 0.75;
const AUTO = "data-autobreak";
const TEXT_TAGS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "DIV"]);

/** HTML bersih tanpa penyela/atribut bantu paginasi (untuk riwayat undo, draf, snapshot). */
export function cleanEditorHtml(root: HTMLElement): string {
  if (!root.querySelector(`[${AUTO}], .gp-pgend, [data-pgtop]`)) return root.innerHTML;
  const c = root.cloneNode(true) as HTMLElement;
  c.querySelectorAll(`[${AUTO}], .gp-pgend`).forEach((e) => e.remove());
  c.querySelectorAll("[data-pgtop]").forEach((e) => e.removeAttribute("data-pgtop"));
  c.normalize();
  return c.innerHTML;
}

function cleanup(root: HTMLElement) {
  const parents = new Set<Node>();
  root.querySelectorAll(`span[${AUTO}]`).forEach((e) => e.parentNode && parents.add(e.parentNode));
  root.querySelectorAll(`[${AUTO}], .gp-pgend`).forEach((e) => e.remove());
  root.querySelectorAll("[data-pgtop]").forEach((e) => e.removeAttribute("data-pgtop"));
  parents.forEach((p) => p.normalize());
}

function yOf(el: HTMLElement, root: HTMLElement): number {
  let y = 0;
  let cur: HTMLElement | null = el;
  while (cur && cur !== root) {
    y += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
  }
  return y;
}

type Unit =
  | { kind: "block"; el: HTMLElement; text: boolean }
  | { kind: "row"; el: HTMLTableRowElement; cols: number }
  | { kind: "li"; el: HTMLElement }
  | { kind: "manual"; el: HTMLElement };

function collectUnits(root: HTMLElement): Unit[] {
  const units: Unit[] = [];
  const addList = (list: HTMLElement) => {
    for (const li of Array.from(list.children) as HTMLElement[]) {
      if (li.tagName !== "LI") continue;
      const nested = Array.from(li.children).filter((c) => c.tagName === "UL" || c.tagName === "OL") as HTMLElement[];
      if (nested.length) {
        // butir induk dianggap satu baris pendek; periksa butir bersarangnya satu per satu
        nested.forEach(addList);
      } else units.push({ kind: "li", el: li });
    }
  };
  for (const child of Array.from(root.children) as HTMLElement[]) {
    const tag = child.tagName;
    if (child.hasAttribute("data-pagebreak")) units.push({ kind: "manual", el: child });
    else if (tag === "UL" || tag === "OL") addList(child);
    else if (tag === "TABLE") {
      const table = child as HTMLTableElement;
      const cols = Math.max(1, ...Array.from(table.rows).map((r) => r.cells.length));
      Array.from(table.rows).forEach((r) => units.push({ kind: "row", el: r, cols }));
    } else units.push({ kind: "block", el: child, text: TEXT_TAGS.has(tag) && !!child.textContent?.trim() });
  }
  return units;
}

interface LineInfo {
  top: number; // koordinat editor (px layout, tanpa skala)
  height: number;
  node: Text | null;
  offset: number;
}

/** Baris-baris tampak dari sebuah paragraf (posisi awal baris untuk penyela di tengah paragraf). */
function getLines(el: HTMLElement, rootTop: number, scale: number): LineInfo[] {
  const lines: LineInfo[] = [];
  const cs = getComputedStyle(el);
  const fs = parseFloat(cs.fontSize) || 16;
  const lhRaw = parseFloat(cs.lineHeight);
  const lh = Number.isFinite(lhRaw) ? lhRaw : fs * 1.2;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let prevCenter = -1e9;
  let n = walker.nextNode() as Text | null;
  const range = document.createRange();
  while (n) {
    const data = n.data;
    for (let i = 0; i < data.length; i++) {
      if (/\s/.test(data[i]) && i > 0 && /\s/.test(data[i - 1])) continue;
      range.setStart(n, i);
      range.setEnd(n, i + 1);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      const r = rects[rects.length - 1];
      if (r.width === 0 && r.height === 0) continue;
      const center = ((r.top + r.bottom) / 2 - rootTop) / scale;
      if (Math.abs(center - prevCenter) > lh * 0.6) {
        lines.push({ top: center - lh / 2, height: lh, node: n, offset: i });
        prevCenter = center;
      }
    }
    n = walker.nextNode() as Text | null;
  }
  return lines;
}

function mkBlockSpacer(h: number): HTMLElement {
  const d = document.createElement("div");
  d.setAttribute(AUTO, "1");
  d.setAttribute("contenteditable", "false");
  d.style.cssText = `height:${Math.max(0, h)}px;margin:0;padding:0;pointer-events:none;`;
  return d;
}

/**
 * Menyusun ulang penyela halaman. Mengembalikan jumlah halaman.
 * `scale` = skala tampilan (transform) agar pengukuran berbasis getBoundingClientRect tetap benar.
 */
export function paginate(root: HTMLElement, g: PageGeom, scale = 1): number {
  cleanup(root);
  const step = g.P + g.G;
  const units = collectUnits(root);
  const rootTop = root.getBoundingClientRect().top;

  // ── pengukuran (satu kali reflow, tanpa penyela) ──
  const meas = units.map((u) => {
    const el = u.el;
    const cs = u.kind === "row" ? null : getComputedStyle(el);
    return {
      top: yOf(el, root),
      h: el.offsetHeight,
      mt: cs ? parseFloat(cs.marginTop) || 0 : 0,
      mb: cs ? parseFloat(cs.marginBottom) || 0 : 0,
      pt: cs ? parseFloat(cs.paddingTop) || 0 : 0,
      heading: /^H[1-6]$/.test(el.tagName),
    };
  });

  const ops: (() => void)[] = [];
  let cum = 0;
  let forceNext = false;
  let prevMb = 0;
  let lastBottom = 0;

  const pageTopOf = (k: number) => k * step + g.mt;
  const limitOf = (k: number) => k * step + g.P - g.mb;

  units.forEach((u, idx) => {
    const m = meas[idx];
    if (u.kind === "manual") {
      forceNext = true;
      prevMb = m.mb;
      lastBottom = m.top + cum + m.h;
      return;
    }
    let top = m.top + cum;
    let k = Math.max(0, Math.floor((top + EPS) / step));
    let pageTop = pageTopOf(k);
    let limit = limitOf(k);
    const atPageTop = top <= pageTop + 1;
    let needBreak = forceNext || top >= limit - 1;
    forceNext = false;
    let bottom = top + m.h;

    // paragraf yang meluber: pecah per baris bila bukan baris pertama
    if (!needBreak && bottom > limit + EPS) {
      const canSplitLines = (u.kind === "block" && u.text) || u.kind === "li";
      if (canSplitLines) {
        const lines = getLines(u.el, rootTop, scale);
        // posisi baris ditulis ulang relatif ke posisi asli (tanpa shift) lalu digeser oleh cum
        if (lines.length >= 2 && !(lines[0].top + cum + lines[0].height > limit + EPS)) {
          let shift = cum;
          for (let i = 1; i < lines.length; i++) {
            const lt = lines[i].top + shift;
            const kk = Math.max(0, Math.floor((lt + EPS) / step));
            const lim = limitOf(kk);
            if (lt + lines[i].height > lim + EPS || lt >= lim - 1) {
              const h = pageTopOf(kk + 1) - lt;
              const ln = lines[i];
              ops.push(() => {
                const t = ln.node!;
                let target: Node = t;
                if (ln.offset > 0) target = t.splitText(ln.offset);
                const sp = document.createElement("span");
                sp.setAttribute(AUTO, "1");
                sp.setAttribute("contenteditable", "false");
                sp.style.cssText = `display:block;height:${Math.max(0, h)}px;margin:0;padding:0;pointer-events:none;`;
                target.parentNode!.insertBefore(sp, target);
              });
              shift += h;
            }
          }
          cum = shift;
          lastBottom = bottom + cum;
          prevMb = m.mb;
          return;
        }
        needBreak = true; // baris pertama sudah meluber → pindahkan seluruh blok
      } else if (!atPageTop || m.h <= limit - pageTop) needBreak = true;
    }

    if (needBreak && !(atPageTop && !forceNext && top <= pageTop + 1 && !(top >= limit - 1))) {
      const nextTop = pageTopOf(k + 1);
      const h = nextTop - top - Math.min(prevMb, m.mt);
      const el = u.el;
      const kind = u.kind;
      const cols = u.kind === "row" ? u.cols : 1;
      ops.push(() => {
        let sp: HTMLElement;
        if (kind === "row") {
          sp = document.createElement("tr");
          sp.setAttribute(AUTO, "1");
          sp.setAttribute("contenteditable", "false");
          const td = document.createElement("td");
          td.colSpan = cols;
          td.style.cssText = `height:${Math.max(0, h)}px;padding:0;border:0;`;
          sp.appendChild(td);
        } else if (kind === "li") {
          sp = document.createElement("li");
          sp.setAttribute(AUTO, "1");
          sp.setAttribute("contenteditable", "false");
          sp.style.cssText = `display:block;list-style:none;height:${Math.max(0, h)}px;margin:0;padding:0;`;
        } else sp = mkBlockSpacer(h);
        el.parentNode!.insertBefore(sp, el);
      });
      cum += nextTop - top;
      top = nextTop;
      k += 1;
      pageTop = nextTop;
      limit = limitOf(k);
      bottom = top + m.h;
      // judul di puncak halaman: hilangkan jarak atas (sama seperti ekspor PDF)
      if (m.heading && m.pt > 0) {
        const el = u.el;
        ops.push(() => el.setAttribute("data-pgtop", "1"));
        cum -= m.pt;
        bottom -= m.pt;
      }
    } else if (atPageTop && m.heading && m.pt > 0 && idx === 0) {
      const el = u.el;
      ops.push(() => el.setAttribute("data-pgtop", "1"));
      cum -= m.pt;
      bottom -= m.pt;
    }
    prevMb = m.mb;
    lastBottom = bottom + 0;
  });

  ops.forEach((op) => op());

  // ── jumlah halaman & pengisi sampai dasar halaman terakhir ──
  const filler = document.createElement("div");
  filler.className = "gp-pgend";
  filler.setAttribute(AUTO, "1");
  filler.setAttribute("contenteditable", "false");
  filler.style.cssText = "margin:0;padding:0;height:0;";
  root.appendChild(filler);
  void lastBottom;
  const realEnd = yOf(filler, root);
  const pages = Math.max(1, Math.floor((realEnd - EPS) / step) + 1);
  filler.style.height = `${Math.max(0, pages * step - g.G - realEnd)}px`;
  return pages;
}
