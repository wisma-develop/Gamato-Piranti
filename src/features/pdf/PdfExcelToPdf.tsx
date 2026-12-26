import React from "react";
import { BarChart3 } from "lucide-react";
import { OfficeToPdf } from "./OfficeToPdf";
import { tr } from "@/i18n";

export const PdfExcelToPdf: React.FC = () => (
  <OfficeToPdf
    kind="excel"
    icon={<BarChart3 className="w-5 h-5" />}
    title={tr("Excel ke PDF")}
    desc={tr("Konversi .xlsx / .csv menjadi PDF")}
    outName="excel"
    points={[
      tr("Semua lembar (sheet) yang terlihat ikut dikonversi."),
      tr("Format angka, tanggal, warna, border, dan sel gabungan dipertahankan."),
      tr("Mendukung .xlsx, .xlsm, .csv, dan .tsv."),
      tr("Rumus memakai nilai terakhir yang tersimpan di file."),
    ]}
  />
);
