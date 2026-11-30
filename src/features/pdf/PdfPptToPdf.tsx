import React from "react";
import { Presentation } from "lucide-react";
import { OfficeToPdf } from "./OfficeToPdf";
import { tr } from "@/i18n";

export const PdfPptToPdf: React.FC = () => (
  <OfficeToPdf
    kind="ppt"
    icon={<Presentation className="w-5 h-5" />}
    title={tr("PowerPoint ke PDF")}
    desc={tr("Konversi .pptx menjadi PDF")}
    outName="slides"
    points={[
      tr("Satu slide = satu halaman, ukuran slide asli dipertahankan."),
      tr("Teks, bentuk, gambar, dan warna latar ikut terbawa."),
      tr("Teks di PDF tetap bisa dipilih dan dicari."),
      tr("Animasi, video, dan grafik khusus tidak ikut — dilaporkan jujur."),
    ]}
  />
);
