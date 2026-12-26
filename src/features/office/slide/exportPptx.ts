// Ekspor .pptx asli (OOXML) dari model Slide Studio: teks (font, ukuran, tebal/miring/garis bawah, warna, rata),
// bentuk, garis, gambar, latar, dan catatan pembicara. 1 unit slide = 1 pt (960×540 pt = 13,33×7,5 inci).
import JSZip from "jszip";
import { SLIDE_HEIGHT, SLIDE_WIDTH, preloadDeckImages, tableRowHeight, TABLE_PAD, type Deck, type Slide, type SlideElement, type TableElement } from "./slideModel";

const EMU = 12700;
const e = (n: number) => Math.round(n * EMU);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hex = (c: string | undefined, fb = "000000") => {
  const m = /^#?([0-9a-f]{6})$/i.exec((c || "").trim());
  if (m) return m[1].toUpperCase();
  const s = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec((c || "").trim());
  return s ? `${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase() : fb;
};
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function geom(el: SlideElement) {
  const x = Math.min(el.x, el.x + el.width), y = Math.min(el.y, el.y + el.height);
  return { x, y, w: Math.abs(el.width), h: Math.abs(el.height), flipH: el.width < 0, flipV: el.height < 0 };
}
const xfrm = (el: SlideElement) => {
  const g = geom(el);
  return `<a:xfrm${g.flipH ? ' flipH="1"' : ""}${g.flipV ? ' flipV="1"' : ""}><a:off x="${e(g.x)}" y="${e(g.y)}"/><a:ext cx="${Math.max(1, e(g.w))}" cy="${Math.max(1, e(g.h))}"/></a:xfrm>`;
};

function tableXml(el: TableElement, nid: number): string {
  const rh = tableRowHeight(el.fontSize);
  const cols = el.rows[0]?.length ?? 1;
  const cw = Math.round(el.width / cols);
  const border = (c: string) => ["lnL", "lnR", "lnT", "lnB"].map((t) => `<a:${t} w="12700"><a:solidFill><a:srgbClr val="${hex(c, "CBD5E1")}"/></a:solidFill></a:${t}>`).join("");
  const rows = el.rows
    .map((row, r) => {
      const head = el.header && r === 0;
      const fill = head ? hex(el.headerBg, "4F46E5") : el.zebra && r % 2 === 0 ? "F1F5F9" : "FFFFFF";
      const color = head ? hex(el.headerColor, "FFFFFF") : hex(el.color, "0F172A");
      const cells = row
        .map(
          (cell) =>
            `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="id-ID" sz="${Math.round(el.fontSize * 100)}"${head ? ' b="1"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${esc(el.fontFamily || "Arial")}"/></a:rPr><a:t>${esc(cell)}</a:t></a:r></a:p></a:txBody><a:tcPr marL="${e(TABLE_PAD)}" marR="${e(TABLE_PAD)}" marT="0" marB="0" anchor="ctr">${border(el.borderColor)}<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></a:tcPr></a:tc>`
        )
        .join("");
      return `<a:tr h="${e(rh)}">${cells}</a:tr>`;
    })
    .join("");
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${nid}" name="Tabel ${nid}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${e(el.x)}" y="${e(el.y)}"/><a:ext cx="${e(cw * cols)}" cy="${e(rh * el.rows.length)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="${el.header ? 1 : 0}" bandRow="0"/><a:tblGrid>${Array.from({ length: cols }, () => `<a:gridCol w="${e(cw)}"/>`).join("")}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

const TRANSITION_XML: Record<string, string> = {
  fade: "<p:fade/>",
  slideLeft: '<p:cover dir="l"/>',
  slideUp: '<p:cover dir="u"/>',
  push: '<p:push dir="l"/>',
  zoom: '<p:zoom dir="in"/>',
  wipe: '<p:wipe dir="r"/>',
};

/** Animasi masuk → <p:timing>. Muncul/Pudar/Sapu diekspor persis; efek "masuk dari…" dan Zoom diekspor sebagai Pudar (preset lain butuh kurva gerak khusus). */
function timingXml(slide: Slide, ids: Map<string, number>): string {
  const anims = slide.elements.filter((el) => el.anim && el.anim.type !== "none" && ids.has(el.id));
  if (!anims.length) return "";
  let ctn = 3;
  const next = () => ctn++;
  const effect = (el: SlideElement, nodeType: string, delay: number) => {
    const a = el.anim!;
    const spid = ids.get(el.id)!;
    const dur = a.type === "appear" ? 1 : a.duration ?? 500;
    const preset = a.type === "appear" ? 1 : a.type === "wipe" ? 22 : 10;
    const sub = a.type === "wipe" ? 8 : 0;
    const filter = a.type === "wipe" ? "wipe(left)" : "fade";
    const tgt = `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
    const set = `<p:set><p:cBhvr><p:cTn id="${next()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    const eff = a.type === "appear" ? "" : `<p:animEffect transition="in" filter="${filter}"><p:cBhvr><p:cTn id="${next()}" dur="${dur}"/>${tgt}</p:cBhvr></p:animEffect>`;
    return `<p:par><p:cTn id="${next()}" presetID="${preset}" presetClass="entr" presetSubtype="${sub}" fill="hold" grpId="0" nodeType="${nodeType}"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst><p:childTnLst>${set}${eff}</p:childTnLst></p:cTn></p:par>`;
  };
  // kelompokkan: klik → langkah; afterPrev → blok dalam langkah dengan delay kumulatif
  const steps: { inner: { delay: number; items: string[] }[] }[] = [];
  let lastStart = 0, lastDur = 0;
  anims.forEach((el, i) => {
    const a = el.anim!;
    const dur = a.type === "appear" ? 1 : a.duration ?? 500;
    if (a.trigger === "click" || !steps.length) {
      steps.push({ inner: [{ delay: 0, items: [] }] });
      lastStart = 0;
    } else if (a.trigger === "afterPrev") lastStart += lastDur;
    const step = steps[steps.length - 1];
    const node = a.trigger === "click" || i === 0 ? "clickEffect" : a.trigger === "afterPrev" ? "afterEffect" : "withEffect";
    let blk = step.inner.find((b) => b.delay === lastStart);
    if (!blk) { blk = { delay: lastStart, items: [] }; step.inner.push(blk); }
    blk.items.push(effect(el, node, 0));
    lastDur = dur;
  });
  const body = steps
    .map((st) => `<p:par><p:cTn id="${next()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>${st.inner.map((b) => `<p:par><p:cTn id="${next()}" fill="hold"><p:stCondLst><p:cond delay="${b.delay}"/></p:stCondLst><p:childTnLst>${b.items.join("")}</p:childTnLst></p:cTn></p:par>`).join("")}</p:childTnLst></p:cTn></p:par>`)
    .join("");
  const bld = anims.filter((el) => el.kind === "text" || el.kind === "shape").map((el) => `<p:bldP spid="${ids.get(el.id)}" grpId="0"${el.kind === "shape" ? ' animBg="1"' : ""}/>`).join("");
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${body}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${bld ? `<p:bldLst>${bld}</p:bldLst>` : ""}</p:timing>`;
}

async function toPng(dataUrl: string): Promise<{ bytes: Uint8Array; ext: "png" | "jpeg" }> {
  const toBytes = (u: string) => Uint8Array.from(atob(u.split(",")[1] || ""), (c) => c.charCodeAt(0));
  if (dataUrl.startsWith("data:image/png")) return { bytes: toBytes(dataUrl), ext: "png" };
  if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")) return { bytes: toBytes(dataUrl), ext: "jpeg" };
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("img")); i.src = dataUrl; });
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || 1; c.height = img.naturalHeight || 1;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return { bytes: toBytes(c.toDataURL("image/png")), ext: "png" };
}

function textBody(el: Extract<SlideElement, { kind: "text" }>): string {
  const algn = el.align === "center" ? "ctr" : el.align === "right" ? "r" : "l";
  const font = el.fontFamily || "Arial";
  const paras = el.text.split("\n").map((line) => {
    const rPr = `<a:rPr lang="id-ID" sz="${Math.round(el.fontSize * 100)}"${el.bold ? ' b="1"' : ""}${el.italic ? ' i="1"' : ""}${el.underline ? ' u="sng"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${hex(el.color, "0F172A")}"/></a:solidFill><a:latin typeface="${esc(font)}"/><a:cs typeface="${esc(font)}"/></a:rPr>`;
    const run = line ? `<a:r>${rPr}<a:t>${esc(line)}</a:t></a:r>` : "";
    return `<a:p><a:pPr algn="${algn}"><a:lnSpc><a:spcPct val="108000"/></a:lnSpc></a:pPr>${run}<a:endParaRPr lang="id-ID" sz="${Math.round(el.fontSize * 100)}"/></a:p>`;
  });
  return `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras.join("")}</p:txBody>`;
}

export async function deckToPptxBlob(deck: Deck): Promise<Blob> {
  const zip = new JSZip();
  const media: { name: string; bytes: Uint8Array }[] = [];
  const imgCache = await preloadDeckImages(deck);
  void imgCache;
  const slideCount = deck.slides.length;
  const hasNotes = deck.slides.some((s) => (s.notes ?? "").trim());

  // ── slide per slide ──
  for (let si = 0; si < slideCount; si++) {
    const slide: Slide = deck.slides[si];
    const rels: string[] = [`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`];
    const shapes: string[] = [];
    let id = 2;
    const idMap = new Map<string, number>();
    for (const el of slide.elements) {
      const nid = id++;
      idMap.set(el.id, nid);
      if (el.kind === "text") {
        shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${nid}" name="Teks ${nid}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(el)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>${textBody(el)}</p:sp>`);
      } else if (el.kind === "shape") {
        const stroke = el.stroke && (el.strokeWidth ?? 0) > 0 ? `<a:ln w="${e(el.strokeWidth!)}"><a:solidFill><a:srgbClr val="${hex(el.stroke)}"/></a:solidFill></a:ln>` : `<a:ln><a:noFill/></a:ln>`;
        if (el.shape === "line") {
          shapes.push(`<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${nid}" name="Garis ${nid}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(el)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${e(el.strokeWidth || 4)}"><a:solidFill><a:srgbClr val="${hex(el.fill)}"/></a:solidFill></a:ln></p:spPr></p:cxnSp>`);
        } else {
          shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${nid}" name="Bentuk ${nid}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(el)}<a:prstGeom prst="${el.shape === "ellipse" ? "ellipse" : "rect"}"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex(el.fill, "FFFFFF")}"/></a:solidFill>${stroke}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="id-ID"/></a:p></p:txBody></p:sp>`);
        }
      } else if (el.kind === "table") {
        shapes.push(tableXml(el, nid));
      } else if (el.kind === "image") {
        try {
          const { bytes, ext } = await toPng(el.src);
          const name = `image${media.length + 1}.${ext}`;
          media.push({ name, bytes });
          const rid = `rId${rels.length + 1}`;
          rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${name}"/>`);
          shapes.push(`<p:pic><p:nvPicPr><p:cNvPr id="${nid}" name="Gambar ${nid}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(el)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
        } catch {
          /* gambar rusak dilewati */
        }
      }
    }
    if ((slide.notes ?? "").trim()) rels.push(`<Relationship Id="rId${rels.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${si + 1}.xml"/>`);
    zip.file(`ppt/slides/slide${si + 1}.xml`, `${XML}<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex(slide.background, "FFFFFF")}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${slide.transition && TRANSITION_XML[slide.transition.type] ? `<p:transition spd="${(slide.transition.duration ?? 600) <= 400 ? "fast" : (slide.transition.duration ?? 600) >= 1000 ? "slow" : "med"}">${TRANSITION_XML[slide.transition.type]}</p:transition>` : ""}${timingXml(slide, idMap)}</p:sld>`);
    zip.file(`ppt/slides/_rels/slide${si + 1}.xml.rels`, `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`);
    if ((slide.notes ?? "").trim()) {
      const paras = (slide.notes ?? "").split("\n").map((l) => `<a:p><a:r><a:rPr lang="id-ID"/><a:t>${esc(l)}</a:t></a:r></a:p>`).join("");
      zip.file(`ppt/notesSlides/notesSlide${si + 1}.xml`, `${XML}<p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`);
      zip.file(`ppt/notesSlides/_rels/notesSlide${si + 1}.xml.rels`, `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${si + 1}.xml"/></Relationships>`);
    }
  }
  media.forEach((m) => zip.file(`ppt/media/${m.name}`, m.bytes));

  // ── master, layout, theme (minimal tetapi valid) ──
  const theme = (n: number) => `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Gamato${n}"><a:themeElements><a:clrScheme name="Gamato"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="0F172A"/></a:dk2><a:lt2><a:srgbClr val="F1F5F9"/></a:lt2><a:accent1><a:srgbClr val="4F46E5"/></a:accent1><a:accent2><a:srgbClr val="7C3AED"/></a:accent2><a:accent3><a:srgbClr val="0EA5E9"/></a:accent3><a:accent4><a:srgbClr val="10B981"/></a:accent4><a:accent5><a:srgbClr val="F59E0B"/></a:accent5><a:accent6><a:srgbClr val="EF4444"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Gamato"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Gamato"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  zip.file("ppt/theme/theme1.xml", theme(1));
  const grp = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;
  zip.file("ppt/slideMasters/slideMaster1.xml", `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${grp}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`);
  zip.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`);
  zip.file("ppt/slideLayouts/slideLayout1.xml", `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Kosong"><p:spTree>${grp}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  zip.file("ppt/slideLayouts/_rels/slideLayout1.xml.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`);
  if (hasNotes) {
    zip.file("ppt/theme/theme2.xml", theme(2));
    zip.file("ppt/notesMasters/notesMaster1.xml", `${XML}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${grp}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="id-ID"/></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:notesMaster>`);
    zip.file("ppt/notesMasters/_rels/notesMaster1.xml.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme2.xml"/></Relationships>`);
  }

  // ── presentation ──
  const slideIds = deck.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("");
  const notesRid = `rId${slideCount + 2}`;
  zip.file("ppt/presentation.xml", `${XML}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${hasNotes ? `<p:notesMasterIdLst><p:notesMasterId r:id="${notesRid}"/></p:notesMasterIdLst>` : ""}<p:sldIdLst>${slideIds}</p:sldIdLst><p:sldSz cx="${SLIDE_WIDTH * EMU}" cy="${SLIDE_HEIGHT * EMU}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  zip.file("ppt/_rels/presentation.xml.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${deck.slides.map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join("")}${hasNotes ? `<Relationship Id="${notesRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>` : ""}</Relationships>`);
  zip.file("docProps/core.xml", `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(deck.title || "Presentasi")}</dc:title><dc:creator>Gamato Piranti</dc:creator></cp:coreProperties>`);
  zip.file("_rels/.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  const exts = new Set(media.map((m) => m.name.split(".").pop()));
  zip.file("[Content_Types].xml", `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts.has("png") ? '<Default Extension="png" ContentType="image/png"/>' : ""}${exts.has("jpeg") ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ""}<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${hasNotes ? '<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>' : ""}${deck.slides.map((s, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>${(s.notes ?? "").trim() ? `<Override PartName="/ppt/notesSlides/notesSlide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>` : ""}`).join("")}</Types>`);

  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
