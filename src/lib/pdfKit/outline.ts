// Bookmark (outline) PDF tingkat-tunggal lewat objek low-level pdf-lib.
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef } from "pdf-lib";

export function addOutline(doc: PDFDocument, entries: { title: string; pageIndex: number }[]): void {
  const items = entries.filter((e) => e.pageIndex >= 0 && e.pageIndex < doc.getPageCount());
  if (!items.length) return;
  const ctx = doc.context;
  const rootRef = ctx.nextRef();
  const refs: PDFRef[] = items.map(() => ctx.nextRef());
  items.forEach((e, i) => {
    const dict = ctx.obj({
      Title: PDFHexString.fromText(e.title),
      Parent: rootRef,
      Dest: [doc.getPage(e.pageIndex).ref, PDFName.of("Fit")],
    }) as PDFDict;
    if (i > 0) dict.set(PDFName.of("Prev"), refs[i - 1]);
    if (i < items.length - 1) dict.set(PDFName.of("Next"), refs[i + 1]);
    ctx.assign(refs[i], dict);
  });
  const root = ctx.obj({ Type: "Outlines", First: refs[0], Last: refs[refs.length - 1], Count: PDFNumber.of(items.length) });
  ctx.assign(rootRef, root);
  doc.catalog.set(PDFName.of("Outlines"), rootRef);
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
  void PDFArray; // (import dipertahankan untuk tipe)
}
