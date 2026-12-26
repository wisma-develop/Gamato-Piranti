import {
  Code2, ListOrdered, Radio, Mail, BarChart3,
  KeyRound, Calculator, Languages, AppWindow, RefreshCw, Printer, Camera, MapPin, Dices, Timer,
} from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { CategoryGrid } from "@/components/CategoryGrid";
import { tr } from "@/i18n";

export default function UtilitasCategory() {
  return (
    <PageShell
      badge="Utilitas"
      title={tr("Rak Utilitas")}
      subtitle={tr("Alat kecil untuk kerja harian — masing-masing alat punya halaman sendiri, tanpa gangguan tab lain.")}
    >
      <CategoryGrid
        groups={[
          {
            section: tr("Cetak"),
            items: [
              {
                name: tr("Cetak File & Dokumen"),
                desc: tr("Cetak PDF, gambar, DOCX/XLSX/PPTX, CSV, dan teks dengan pratinjau langsung & pengaturan setara dialog cetak browser — kertas, margin, skala, N-up, buklet, salinan, warna, header/footer, watermark."),
                path: "/utility/cetak",
                icon: <Printer className="w-6 h-6" />,
                badge: tr("Baru"),
              },
            ],
          },
          {
            section: tr("Tangkap"),
            items: [
              {
                name: tr("Koordinat"),
                desc: tr("Cari tempat & pilih titik di peta dunia dengan pratinjau; dapatkan koordinat dalam semua format (DD, DMS, UTM, MGRS, Plus Code, Geohash), ukur jarak, generate titik, impor/ekspor CSV/GeoJSON/KML/GPX."),
                path: "/utility/koordinat",
                icon: <MapPin className="w-6 h-6" />,
                badge: tr("Baru"),
              },
              {
                name: tr("Capture Website"),
                desc: tr("Screenshot panjang website secara real-time dengan pratinjau & editor penuh: anotasi (gambar, bentuk, panah, corat-coret, teks, sensor), tumpukan hasil, ekspor gambar/ZIP atau PDF otomatis rapi."),
                path: "/utility/capture-website",
                icon: <Camera className="w-6 h-6" />,
                badge: tr("Baru"),
              },
            ],
          },
          {
            section: tr("Acak & Waktu"),
            items: [
              {
                name: tr("Roda Acak & Picker"),
                desc: tr("Roda putar, undian hadiah, gacha, dadu & koin, bagi kelompok, dan Secret Santa — mode panggung layar penuh, bisa pakai seed agar hasil dapat diaudit."),
                path: "/utility/roda-acak",
                icon: <Dices className="w-6 h-6" />,
                badge: tr("Baru"),
              },
              {
                name: tr("Timer & Stopwatch"),
                desc: tr("Hitung mundur banyak timer, stopwatch + lap, Pomodoro, interval latihan, timer rapat, hitung mundur acara, dan jam catur — layar penuh & jendela popup."),
                path: "/utility/timer",
                icon: <Timer className="w-6 h-6" />,
                badge: tr("Baru"),
              },
            ],
          },
          {
            section: tr("Konversi"),
            items: [
              {
                name: tr("Universal Converter"),
                desc: tr("Ubah file/data ke format lain — gambar, dokumen, spreadsheet, data terstruktur (JSON/CSV/XML/YAML), audio, video, dan ZIP. Puluhan pasangan format didukung."),
                path: "/utility/convert",
                icon: <RefreshCw className="w-6 h-6" />,
                badge: tr("Baru"),
              },
            ],
          },
          {
            section: tr("Kalkulator"),
            items: [
              {
                name: tr("Kalkulator"),
                desc: tr("Satu tempat untuk semua kalkulator: standar, pajak, bunga, investasi, cicilan/hutang, rumus, hingga HPP/COGS."),
                path: "/utility/kalkulator",
                icon: <Calculator className="w-6 h-6" />,
                badge: tr("8 Mode"),
              },
            ],
          },
          {
            section: tr("Bahasa & Konten"),
            items: [
              { name: tr("Kamus Dunia"), desc: tr("Cari arti kata & terjemahkan kalimat lintas puluhan bahasa dunia."), path: "/utility/kamus-dunia", icon: <Languages className="w-6 h-6" /> },
              { name: tr("HTML Preview"), desc: tr("Tulis HTML/CSS/JS, lihat hasilnya langsung secara real-time."), path: "/utility/html-preview", icon: <AppWindow className="w-6 h-6" /> },
            ],
          },
          {
            section: tr("Data & Teks"),
            items: [
              { name: tr("JSON & Base64"), desc: tr("Format JSON rapi, serta encode/decode Base64."), path: "/utility/json-base64", icon: <Code2 className="w-6 h-6" /> },
              { name: tr("Bulk Teks"), desc: tr("Manipulasi daftar teks — hapus duplikat, sort, acak, nomori."), path: "/utility/bulk-teks", icon: <ListOrdered className="w-6 h-6" /> },
              { name: tr("Statistik"), desc: tr("Mean, median, min, max, dan standar deviasi."), path: "/utility/statistik", icon: <BarChart3 className="w-6 h-6" /> },
            ],
          },
          {
            section: tr("Lainnya"),
            items: [
              { name: tr("Link Media"), desc: tr("Analisis link video/file untuk unduhan langsung."), path: "/utility/link-media", icon: <Radio className="w-6 h-6" /> },
              { name: tr("Alias Email"), desc: tr("Buat alamat email alternatif untuk pendaftaran."), path: "/utility/alias-email", icon: <Mail className="w-6 h-6" /> },
              { name: tr("Password & Token"), desc: tr("Generator password & token berbasis Web Crypto API."), path: "/utility/password-token", icon: <KeyRound className="w-6 h-6" /> },
            ],
          },
        ]}
      />
    </PageShell>
  );
}
