// Membuka jendela popup (atau Document Picture-in-Picture yang selalu di atas) lalu menyalin stylesheet halaman
// supaya komponen React yang di-portal ke sana tampil sama persis.

export interface PopupOpts { width: number; height: number; name: string; title: string; pip?: boolean }

interface DocPiP { requestWindow: (o: { width: number; height: number }) => Promise<Window> }

export const hasDocumentPip = (): boolean => typeof window !== "undefined" && "documentPictureInPicture" in window;

function copyStyles(to: Document): void {
  document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel="stylesheet"], style').forEach((n) => {
    const c = n.cloneNode(true) as HTMLLinkElement | HTMLStyleElement;
    if (c instanceof HTMLLinkElement) c.href = (n as HTMLLinkElement).href; // jadikan absolut
    to.head.appendChild(c);
  });
}

export async function openPopup(o: PopupOpts): Promise<Window | null> {
  let w: Window | null = null;
  try {
    if (o.pip && hasDocumentPip()) {
      w = await (window as unknown as { documentPictureInPicture: DocPiP }).documentPictureInPicture.requestWindow({ width: o.width, height: o.height });
    } else {
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - o.width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - o.height) / 2));
      w = window.open("", o.name, `popup=yes,width=${o.width},height=${o.height},left=${left},top=${top},resizable=yes`);
    }
  } catch {
    w = null;
  }
  if (!w) return null;
  const d = w.document;
  d.title = o.title;
  d.documentElement.lang = document.documentElement.lang;
  d.documentElement.className = document.documentElement.className; // ikut mode gelap
  d.body.style.margin = "0";
  d.body.className = document.body.className;
  copyStyles(d);
  return w;
}
