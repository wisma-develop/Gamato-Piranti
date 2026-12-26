import React from "react";
import { FileText } from "lucide-react";
import { OfficeToPdf } from "./OfficeToPdf";
import { tr } from "@/i18n";

export const PdfWordToPdf: React.FC = () => (
  <OfficeToPdf
    kind="word"
    icon={<FileText className="w-5 h-5" />}
    title={tr("Word ke PDF")}
    desc={tr("Konversi .docx menjadi PDF")}
    outName="word"
    points={[
      tr("Judul, daftar, tabel, gambar, warna & format teks ikut terbawa."),
      tr("Teks di PDF tetap bisa dipilih dan dicari (bukan gambar)."),
      tr("Mendukung aksara Unicode umum (Latin-Ext, Yunani, Sirilik, simbol)."),
      tr("Header/footer, grafik, dan SmartArt dilaporkan jujur bila tidak ikut."),
    ]}
  />
);
