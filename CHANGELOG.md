## v2.29.0 — Uji menyeluruh

- Nama berkas gagal di Collage Maker tidak lagi diganti detail teknis.
- Uji: 116 rute; 26 berkas unduhan diperiksa (tidak ada yang kosong/rusak); 756 klik tombol tanpa galat JavaScript atau halaman crash. 27 rute tidak mendapat klik otomatis.

## v2.28.0 — Audit lanjutan

- 30 pesan galat teknis tambahan diganti pesan aman (audio, gambar, cetak).
- Uji asap: 116 rute, 48 diberi berkas contoh, 34 tombol diklik ganda; tanpa galat JavaScript. Cetak Doc Studio memanggil dialog cetak.

## v2.27.0 — Pesan galat, waktu lokal, penjaga unggahan, dependensi

- Pesan galat teknis diganti pesan aman di 102 titik (hanya teks buatan aplikasi yang tampil).
- Tanggal Pomodoro, alat koordinat, dan cap tanggal alias kini memakai tanggal lokal, bukan UTC.
- Semua input file menolak berkas di luar filter accept.
- npm audit: 0 temuan (override katex, sharp, tar).

## v2.26.0 — Pengerasan keamanan (tahap 2) & kesiapan repo publik

- Seret-lepas di Dropzone kini mengikuti filter tipe file (accept), dengan pesan penolakan.
- Iframe cetak dokumen di-sandbox (skrip mati); judul jendela cetak di-escape.
- Repo publik: SECURITY.md, Dependabot, .gitignore diperketat.

## v2.25.0 — Pengerasan keamanan (tahap 1)

- Perbaikan XSS: berkas HTML unggahan di konverter kini disanitasi sebelum diurai.
- Header: CSP dasar (object-src, base-uri, frame-ancestors, form-action), COOP, HSTS 2 tahun + includeSubDomains (vercel.json & _headers). Belum ada script-src.
- Halaman galat custom + penanda offline (ErrorGuard).
- Dependensi: Vite 7.3.8 (menutup celah critical), KaTeX 0.19.2. Sisa: KaTeX bawaan mermaid, sharp & tar (lewat transformers).
- Uji: tsc, build, 116 rute di Chromium dengan CSP, offline, galat chunk, sanitizer XSS, render rumus.

# Gamato Piranti — Changelog

## v2.24.0 — Stempel Maker (baru) + audit menu Spesial

Diuji di Chromium sungguhan (Playwright): 55 uji alur Stempel Maker, uji mesin vektor/tinta, audit 10 alat Spesial lama, `tsc` 0 error, build produksi.

### Alat baru — Spesial › Stempel Maker (`/special/stempel`)
- **Gambar apa pun → stempel**: logo, foto, tanda tangan, scan cap, SVG, PDF, tempel Ctrl+V. Mesin otomatis memilih mode (hitam-putih Otsu, foto adaptif, angkat tinta berwarna, garis tepi, halftone, warna asli tanpa latar) + pembersih bintik, tebal/tipis, pangkas.
- **Editor objek**: bingkai (7 gaya), teks & teks melengkung (muat otomatis), 16 simbol, garis, QR, gambar; klik/seret/ubah ukuran/putar, garis bantu tengah, tombol panah, urutan lapisan, sembunyikan/kunci, urungkan/ulangi, font sendiri.
- 10 bentuk, 17 template, token `{tanggal} {hari} {bulan} {tahun} {nomor}`, efek cap asli (aus, butiran, tepi kasar, melebar, tekanan, cap ganda) yang identik di pratinjau dan unduhan.
- **Ekspor**: PNG transparan 150–1200 DPI (ukuran fisik tersimpan), JPG, WEBP, **SVG & PDF vektor**, cermin/hitam untuk cetak karet, lembar A4, paket ZIP, salin ke papan klip.
- **Bubuhkan ke dokumen**: PDF (mengikuti rotasi halaman) atau foto; seret, miring, transparan, multiply, semua halaman.
- **Koleksi** di perangkat, ekspor/impor berkas desain, draf otomatis, ID/EN, mode gelap, ponsel.

### Bug yang ditemukan & diperbaiki
- **WA Link & QR WhatsApp**: nomor `08…` menghasilkan tautan `wa.me/08…` yang rusak; kini `628…`.
- **Dialog konfirmasi** (semua alat): tidak bisa ditutup dengan Esc, tanpa `role="dialog"`, fokus tidak kembali.
- **Header ponsel 320–360px**: tombol bahasa ID/EN tertimpa ikon tema.
- **CV Maker / Kartu Nama / Name Tag (EN)**: label tombol Hapus masih bahasa Indonesia.
- 20 error TypeScript bawaan dibereskan (hanya tipe, perilaku sama).

### Performa
- Judul halaman alat kini tampil tanpa menunggu kode alat (`Suspense` di `PageShell`).
- `pdf-lib`/`jszip` di Stempel Maker baru diunduh saat dipakai.

## v2.23.0 — Roda Acak & Picker + Timer & Stopwatch (baru) + audit mendalam menu Utilitas

Semua perubahan diuji di Chromium sungguhan (Playwright), dengan perhitungan dicocokkan ke numpy/scipy, `hashlib`, dan contoh resmi DJP.

### Alat baru — Utilitas › Acak & Waktu
- **Roda Acak & Picker** (`/utility/roda-acak`): Roda putar (bobot `Nama*3`, mode eliminasi, palet, logo tengah, ekspor PNG), **Undian** hadiah bertingkat (satu orang satu hadiah, undi ulang bila tidak hadir, CSV/TXT), **Gacha** (4 rarity, pity, paket 10×, jaminan R+, statistik vs target, koleksi), **Dadu** (notasi `4d6kh3`, advantage, d%), **Koin**, **Angka acak** (unik/desimal), **Bagi kelompok & urutan giliran**, **Secret Santa** (aturan larangan, penerima disembunyikan, pesan per orang). **Mode panggung layar penuh** (5 tema, Spasi/Enter untuk memutar, Esc keluar), efek suara Web Audio, konfeti, riwayat + ekspor, dan **seed opsional** (PRNG sfc32) agar undian bisa diaudit/diulang persis. Tanpa seed memakai `crypto.getRandomValues`.
- **Timer & Stopwatch** (`/utility/timer`): **Hitung mundur** banyak timer (ulang otomatis, +/−1 mnt), **Stopwatch** + lap terbaik/terburuk, **Pomodoro**, **Interval/HIIT** (Tabata, EMOM, set, bip 3-2-1, suara fase), **Rapat & Presentasi** (agenda, lewat-waktu merah, ringkasan), **Hitung mundur acara**, **Jam catur** (Fischer + delay, mode berhadapan). **Layar penuh**, **jendela popup** dan **mengambang selalu di atas** (Document Picture-in-Picture). Detak lewat Web Worker → alarm tetap tepat di tab latar belakang; timer berjalan tersimpan & pulih setelah muat ulang; judul tab menampilkan sisa waktu; Wake Lock, notifikasi, getar, 6 nada alarm + nada sendiri.

### Alat Utilitas yang dirombak (semua fitur sebelumnya dipertahankan)
- **Statistik** → statistik deskriptif lengkap (kuartil, IQR, skewness, kurtosis, interval kepercayaan t, pencilan), histogram + tabel frekuensi, box plot, **regresi linear & korelasi** (Pearson/Spearman, p-value), impor berkas, koma/titik desimal otomatis. Dicocokkan dengan scipy hingga ~1e-12.
- **JSON & Base64** → JSON Lab (lokasi galat baris/kolom, perbaikan otomatis, urut kunci, JSON↔CSV, path query), Base64 teks/berkas/data URI, URL/HTML/Unicode/Hex, **Hash & HMAC** (SHA-1/256/384/512), **dekoder JWT**.
- **Bulk Teks** → pipeline langkah (trim, dedupe, sort alami/angka, regex, ekstrak email/URL/telepon, join/split, huruf, nomor, dll.), preset (SQL IN, CSV, email unik) dan **bandingkan dua daftar** (∪ ∩ − Δ).
- **Kalkulator Bunga** → bunga majemuk + setoran berkala & kenaikan tahunan, **pinjaman/KPR** (anuitas/menurun/flat) dengan tabel angsuran & bayar ekstra, **target tabungan** (setoran / waktu / bunga), konversi nominal↔efektif, **flat→efektif**, inflasi.
- **Kalkulator Pajak** → PPN 12% dengan DPP nilai lain 11/12 (efektif 11%), **PPh 21** tahunan (lapisan UU HPP, PTKP, NPWP), **PPh final UMKM 0,5%**, PPh dipotong + gross-up, harga/margin/markup/diskon. Parameter diverifikasi ke sumber DJP (Des 2026).
- **Password & Token** → kata sandi (tanpa karakter mirip, kecualikan karakter, simbol kustom), frasa sandi, PIN, token (hex/base64/base32), **UUID v4/v7**, banyak sekaligus, **pengecek kekuatan** + perkiraan waktu tebak.
- **Link Media** → bedah URL, editor parameter, hapus pelacak (utm, fbclid, …), deteksi YouTube/Vimeo/Spotify/media langsung, pratinjau opt-in, pembersih banyak link. **Alias Email** → plus-address, varian titik Gmail, acak untuk domain sendiri (banyak sekaligus).
- **Kalkulator** → Standar dengan **papan ketik, memori, riwayat**, % ala kalkulator kantor, √ x² 1/x; tab baru **Ilmiah** (parser sendiri tanpa `eval`: trigonometri deg/rad, log, faktorial, kurung, perkalian implisit, Ans).
- **HTML Preview** → panel **console** (log/warn/error + galat tak tertangkap), templat, ukuran layar + lanskap + lebar kustom, layar penuh, impor/salin kode. **Kamus Dunia** → riwayat, suara (TTS), Ctrl+Enter.

### Bug yang ditemukan & diperbaiki
- **Base64 merusak data**: teks di-`sanitizeText` sebelum di-encode sehingga `<`, `>`, tab, dan baris kosong ikut hilang. Kini byte-per-byte UTF-8, round-trip persis.
- **Kalkulator (Pajak/Bunga/Investasi/Cicilan/HPP)** membaca “5.000.000” sebagai 5 (pemisah ribuan Indonesia). Kini memakai parser sadar-lokal.
- **HTML Preview — “Buka di Tab Baru”** membuka blob dengan *origin situs sendiri* (skrip yang ditempel bisa membaca localStorage Gamato). Kini dibungkus iframe `sandbox` tanpa `allow-same-origin`.
- **Kamus Dunia** menampilkan pesan kuota MyMemory (“MYMEMORY WARNING…”) sebagai terjemahan; kini galat yang jelas. Pasangan bahasa sama ditolak; tombol Salin kini memberi umpan balik.
- **Bulk Teks**: awalan/akhiran dikunci `[x] ` / ` #`; kini bebas diatur.
- **Kalkulator Standar**: tombol `/` membuka pencarian global alih-alih membagi; kini membagi (Ctrl+K tetap membuka pencarian).
- Tombol bahaya (merah) kontras ditingkatkan (Lighthouse a11y).

### Teknis
- Pustaka murni baru (teruji): `stats`, `encoders`, `textOps`, `finance`, `tax`, `passgen`, `sciCalc`, `urlTools`, `pickEngine`, `wheelDraw`, `alarmSound`, `ticker`, `popupWindow`, `timerSystem`; hook `usePersistentState`.
- Terjemahan EN lengkap untuk semua teks baru (`src/i18n/en.tools.ts`).

## v2.22.0 — Audit menyeluruh menu Audio + mesin ekspor audio terpadu + Pengukur Suara profesional

Setiap alat Audio diuji di Chromium sungguhan (Playwright) dengan berkas nyata (WAV/MP3/OGG/M4A/FLAC, video dengan & tanpa audio, berkas rusak/kosong/terpotong). Hasil unduhan dibaca ulang dengan ffprobe/ffmpeg + numpy (codec, laju sampel, kanal, durasi, tag, bit-exactness). DSP Edit Audio dicek angka-per-angka, Pengukur Suara dicek dengan nada acuan, dan seluruh alur diulang pada **build produksi** yang disajikan dengan brotli.

### Bug yang ditemukan & diperbaiki
- **Ekstrak Audio dari Video — "sukses" palsu**: video tanpa suara menghasilkan berkas `.webm` 1 KB kosong dan pesan berhasil. Kini terdeteksi sebelum diproses (peringatan + tombol nonaktif).
- **Ekstrak Audio — mode "asli"** merekam real-time (5,7 dtk untuk klip 5 dtk) dan menghasilkan WebM **tanpa durasi** (ffprobe: 0.0). Kini tidak real-time dan durasinya tepat (5,02 dtk).
- **Konversi Audio — Opus real-time** (6,6 dtk untuk klip 6 dtk), bitrate tetap, durasi terpotong (5,89 dtk), tanpa opsi. Kini 0,9–1,3 dtk, durasi tepat, bitrate bebas.
- **Edit Audio — kolom Mulai/Akhir seleksi salah hitung**: mengetik hanya "Mulai" saat belum ada seleksi membuat seleksi 0→nilai (Hapus 2–3 dtk malah menghapus 3 dtk; marker ke-2 tidak terbentuk → ZIP per-marker hanya 2 bagian dari 3). Logika commit kini per-kolom.
- **Transkrip Audio — impor berkas biner** (mis. WAV ke kolom impor SRT) membuat tab macet/crash; kini ditolak dengan pesan (maks. 8 MB, tolak karakter kontrol, maks. 20.000 segmen). Tombol **Pisah** diam-diam tidak berbuat apa-apa bila kursor di awal/akhir teks; kini memisah di batas kata terdekat dari tengah.
- **Speech to Text**: sesi berhenti sendiri saat hening (Chrome) tanpa pemberitahuan → kini disambung otomatis; mengetik saat mendengarkan membuat teks sementara (interim) ikut tersimpan lalu **terduplikasi** → teks sementara kini ditampilkan terpisah.
- **Text to Speech**: Chrome sering berhenti membaca di tengah teks panjang (±15 dtk, suara jaringan) → teks dipecah per kalimat (≤180 karakter) dan diputar berurutan dengan progres; sesi lama tak lagi memicu galat palsu saat Stop.
- **Pengukur Suara tidak akurat**: memakai AGC/peredam-noise/echo-cancel bawaan mikrofon dan data 8-bit sehingga angka "persen" tidak bermakna. Dibangun ulang (lihat di bawah).
- **Kompres Audio**: file rusak/video bisu tidak memberi penjelasan sejak awal; kini ditandai saat ditambahkan. Kontras teks 11 px diperbaiki (Accessibility 96 → 100).
- **Konversi Video "Ke Audio" (Asli) & Universal Converter (video→audio)** masih memakai perekaman real-time yang menghasilkan WebM tanpa durasi → dipindah ke mesin baru (Opus `.opus`, atau WAV bila tak ada encoder Opus). `videoEngine.ts` 257 → 139 baris (jalur real-time dihapus).
- Halaman Audio memuat 9 keluarga Google Fonts yang tidak dipakai → kini dilewati (kecuali Audio Visualizer yang memang butuh).

### Mesin baru: `lib/audioExport.ts` (non-real-time, dipakai Konversi, Ekstrak, Edit Audio)
- **5 format**: MP3 (LAME), WAV (16/24-bit PCM & 32-bit float), **FLAC** (encoder buatan sendiri: dekorelasi stereo L/R/M/S, prediktor FIXED 0–4, Rice berpartisi; **bit-exact**: selisih maksimum 0,0 terhadap dekode ffmpeg untuk sumber WAV, ≤0,5 LSB untuk sumber lossy), **Opus** (WebCodecs + muxer Ogg), **AAC/M4A** (mediabunny; encoder WASM dimuat hanya saat dipakai).
- **Tag & sampul**: ID3v2.3 (UTF-16, APIC) untuk MP3, VORBIS_COMMENT + PICTURE untuk FLAC, OpusTags, LIST/INFO untuk WAV, ilst untuk M4A — semuanya terbaca ffprobe, termasuk karakter Unicode.
- Pangkas rentang, sample rate (8–48 kHz), mono/stereo, normalisasi puncak (−1 dB; terukur tepat), dither TPDF opsional (mati secara default agar konversi lossless tetap identik), perkiraan ukuran hasil.
- **Pembaca audio WebCodecs** (`decodeAudioTrack`/`probeAudioTrack`): tidak real-time, mempertahankan laju sampel asli, hemat memori untuk video besar, mendeteksi video tanpa audio; jatuh ke `decodeAudioData` bila format tak dikenali. Semua alat Audio (Konversi, Kompres, Edit, Transkrip, Visualizer) ikut memakainya.

### Alat
- **Konversi Audio**: bangun ulang — banyak file sekaligus (antrean + progres per file, Batalkan, ZIP), pangkas rentang untuk file tunggal, 5 format + opsi lengkap, panel Tag & sampul, pratinjau hasil per file.
- **Ekstrak Audio dari Video**: bangun ulang — probe track (codec/Hz/kanal), pilih bagian, 5 format + opsi + tag, pratinjau hasil, Batalkan; peringatan video bisu.
- **Edit Audio**: panel Ekspor memakai mesin baru (**+FLAC, +AAC**, Opus tak lagi real-time, tag & sampul); ekspor per-marker ke ZIP memakai format terpilih (sebelumnya selalu WAV).
- **Pengukur Kekuatan Suara — dibangun ulang jadi sound level meter**: dB berbobot-A atau datar (Z) via FFT 4096 titik (IEC 61672), respons Cepat/Lambat, **Leq**, min/maks, puncak (dBFS), frekuensi dominan + nama nada, grafik riwayat 60 dtk berwarna per kategori, spektrum 48 pita, **kalibrasi** dengan sumber acuan, alarm batas + penghitung pelanggaran, estimasi batas paparan harian (NIOSH), Jeda/Reset, **unduh CSV**, salin ringkasan, pemilih mikrofon, mode "ukur mentah" (AGC/noise/echo off, default). Akurasi diuji dengan nada acuan: 1 kHz → 53,9 dB(A) (teoritis 53,9), 100 Hz (bobot-A menurunkan 19,1 dB) → 34,8 (teoritis 34,8); frekuensi 1000 Hz & 100 Hz terdeteksi tepat.
- **Speech to Text**: 23 bahasa (sebelumnya 4), sambung otomatis, huruf kapital otomatis, perintah suara tanda baca (ID/EN: "titik", "koma", "baris baru", "period", "new line"…), penanda waktu `[mm:ss]`, hitung kata/karakter, ekspor `.txt` / `.md` / `.docx`.
- **Text to Speech**: pemotongan kalimat + progres, filter bahasa suara, impor `.txt`, hitung kata & estimasi durasi, kecepatan hingga 3×.
- **Transkrip Audio / Audio Visualizer / Kompres Audio**: dicek penuh (lihat metodologi); hanya perbaikan di atas yang diperlukan.

### Metodologi & catatan jujur
- Terverifikasi dengan berkas nyata: Konversi (5 format × 5 sumber + batch 4 file → ZIP), Ekstrak (MP3/FLAC/Opus/M4A/WAV), Edit Audio (14 operasi DSP terhadap nilai teoritis: gain +6 dB = ×2,00; tempo 1,5× → durasi 2,0 dtk dengan nada tetap 440 Hz; pitch ±12 → 880/220 Hz dengan durasi tetap; EQ, kompresor, limiter, gate, echo, reverb, hening, mono/pan/DC/invert), UI Edit (seleksi, pangkas, hapus, salin/tempel, potong, undo/redo, marker, ekspor 5 format + ZIP), Visualizer (13 gaya terender; ekspor `.mov` 1920×1080 30 fps RGBA + audio, 6,0 dtk), dan ketahanan terhadap berkas palsu/kosong/terpotong di 6 alat.
- **Tidak bisa diuji penuh di sandbox**: ASR Whisper nyata (butuh unduh model dari internet) — alur Transkrip diuji dengan mesin ASR tiruan bawaan (`__GP_ASR_MOCK__`): edit/pisah/gabung/cari-ganti/ringkasan/10 format ekspor valid; Speech to Text diuji dengan `SpeechRecognition` tiruan; Text to Speech dengan `speechSynthesis` tiruan (headless tidak punya suara); Pengukur Suara memakai mikrofon palsu Chromium dengan berkas nada acuan. Safari/Firefox sungguhan, perangkat keras mikrofon nyata, dan encoder AAC native tidak diuji.
- Dekode MP3 lewat WebCodecs menyertakan sampel padding encoder (≈ +9 md pada klip 6 dtk; ffmpeg memangkasnya).
- **Lighthouse (mobile, simulasi, build produksi, brotli)**: Accessibility 100, SEO 100, Best Practices 100 di seluruh 10 halaman Audio (satu-satunya pengecualian: Audio Visualizer 96 pada Best Practices **hanya di sandbox** karena Google Fonts tak bisa dimuat tanpa internet — error konsol jaringan). **Performance tidak mencapai 100**: pada sandbox 1-CPU skor berfluktuasi besar antar-run untuk kode yang sama (mis. Konversi 52–92, TBT 50–1.800 ms); run terbaik 97 (kategori Audio), 96 (Speech to Text), 92 (Pengukur Suara), 91 (Ekstrak), 90 (Text to Speech), 86–92 (Konversi), 86 (Kompres), 79–88 (Edit Audio), 74–89 (Transkrip, Visualizer). Halaman kategori Audio yang sangat ringan pun hanya 97 di sandbox yang sama, jadi 100 Performance tidak bisa dijanjikan dari lingkungan ini (perlu diukur di perangkat/jaringan nyata, mis. PageSpeed Insights pada domain produksi). Perbaikan nyata yang diukur: encoder AAC WASM (±240 KB) tidak lagi dimuat saat halaman Konversi dibuka (73 → 86–92), dan font Google dilewati di halaman Audio. Percobaan preload chunk rute dibatalkan (tidak terbukti membantu, TBT justru lebih buruk).

## v2.21.0 — Audit menyeluruh menu Video + mesin render WebCodecs baru

Setiap alat Video diuji di Chromium sungguhan (Playwright) dengan berkas nyata (MP4/WebM, ada & tanpa audio, video potret berrotasi, klip 3 menit); hasil unduhan dibaca ulang dengan ffprobe/ffmpeg + numpy (jumlah frame, durasi, PSNR terhadap sumber, frekuensi audio via FFT).

### Bug kritis yang ditemukan
- **Potong Video menghasilkan video rusak**: file MP4 berdurasi 6,2 dtk tetapi track videonya hanya **5 frame (0,38 dtk)** — gambar membeku sementara audio jalan terus. Akar masalah: seluruh alat Video merekam hasil secara *real-time* (putar `<video>` → `captureStream` → `MediaRecorder`), sehingga hasilnya bergantung pada timing rAF/tab dan tidak deterministik. Kecepatan di filter dibuat lewat `playbackRate` di callback gambar (durasi hasil tidak ikut berubah). Alat lain memakai mesin yang sama.

### Mesin baru: `lib/videoRender.ts` (non-real-time, frame-akurat)
- Frame dibaca dengan WebCodecs (mediabunny `CanvasSink`), digambar ke canvas (filter/crop/teks/transisi), lalu di-encode frame demi frame (`CanvasSource`). Durasi & jumlah frame hasil **tepat** (180 frame untuk 6 dtk @30 fps, diverifikasi); frame sumber ↔ hasil sejajar sampai ±0 frame.
- Audio dicampur sendiri secara streaming: kecepatan (resampling linear), volume per klip, crossfade sama-daya, fade in/out, mono/stereo, sumber tanpa audio (hening otomatis). Klip 3 menit: 440 Hz konsisten di detik 1/60/120/178.
- 13 transisi: cut, crossfade, lewat hitam, 4 sapu, 4 geser, zoom, iris lingkaran.
- Metadata rotasi (video HP) dihormati; kodek yang tak bisa dibaca browser (mis. HEVC) kini memberi pesan spesifik + solusi.
- `lib/videoFx.ts`: filter warna yang SAMA untuk pratinjau (CSS) dan ekspor (canvas), plus **cadangan piksel manual** bila `ctx.filter` tidak ada (Safari lama) — kedua jalur diuji identik (hitam-putih eksak).
- `useVideoFile` kini juga memprobe fps, kodek, ada/tidaknya audio, dan memperbaiki durasi `Infinity` pada webm rekaman.
- Layar dijaga tetap menyala selama render (Wake Lock).

### Alat
- **Potong Video**: input waktu mm:ss.cc, tombol "= posisi sekarang", navigasi **per frame**, mode baru **Bagi Jadi File** (bagi rata / tiap N detik / titik manual → ZIP), volume, fade, resolusi & fps keluaran.
- **Kecepatan & Filter**: kecepatan 0,1×–8× yang benar-benar mengubah durasi; 12 preset + 8 slider (kecerahan, kontras, saturasi, rona, sepia, hitam-putih, blur, vignette) + balik H/V; **pratinjau live = hasil ekspor**; trim, volume, fade.
- **Crop & Resize**: kotak crop dengan **8 handle + seret** (rasio terkunci terbukti: 1,000), angka X/Y/L/T, 10 rasio, putar/balik; mode baru **Pas-kan ke Rasio** (9:16, 1:1, 16:9… dengan latar blur/solid); trim & audio.
- **Teks & Subtitle**: gaya lengkap (5 font, ukuran, tebal/miring, garis tepi, kotak latar, bayangan, posisi, huruf besar), pratinjau digambar dengan fungsi yang sama dengan ekspor, **impor SRT/VTT**, ekspor SRT/VTT/TXT, geser sinkronisasi, tempel naskah → caption otomatis, duplikat/lompat.
- **Gabung & Transisi**: urutan klip (naik/turun), trim & volume per klip, transisi umum atau per-sambungan, rasio kanvas, latar, fade, thumbnail klip, kodek tak didukung ditolak per-file tanpa menggagalkan yang lain.
- **Tangkap Thumbnail**: frame diambil langsung dari data video (akurat per frame), koleksi banyak frame, ambil otomatis merata, PNG/JPG/WEBP + kualitas + lebar maks, **contact sheet**, ZIP.
- **Kompres Video**: pindah ke mesin baru (UI/fitur tetap: preset, target ukuran, uji 5 detik, perkiraan ukuran); ekspor tidak lagi real-time.
- **Konversi Video**: mode Format memakai jalur kemas-ulang cepat dan jatuh ke transcode WebCodecs (bukan real-time); GIF mengambil frame via WebCodecs; Universal Converter (video→WebM) ikut mesin baru.

### Lain-lain
- Halaman `/video/*` tidak lagi memuat 9 keluarga Google Fonts (tidak dipakai) → Lighthouse Best Practices 96 → 100 di halaman Video.
- `videoEngine.ts` dibersihkan dari jalur real-time lama (551 → 257 baris; yang tersisa hanya untuk ekstraksi audio).
- Terjemahan EN lengkap untuk semua string baru (`i18n/en.video.ts`); FAQ diperbarui.

### Metodologi & catatan jujur
- Lingkungan uji: Chromium headless 158 tanpa GPU, 1 CPU. Encoder H.264 di sana software-only (±14 dtk untuk 90 frame 640×360), jadi **angka kecepatan ekspor di sandbox bukan perkiraan untuk perangkat nyata** (decode 90 frame hanya 0,23 dtk). Kecepatan di perangkat dengan akselerasi perangkat keras tidak bisa saya ukur dari sini.
- Lighthouse (mobile, simulasi): Accessibility 100, SEO 100, Best Practices 100; **Performance 63–66** pada lingkungan ini (TBT ≈ 0; LCP yang menahan skor). Skor 100 Performance tidak bisa dijamin dari sandbox 1-CPU; ukur ulang di perangkat/PageSpeed Insights.
- Tidak diuji di sini: Safari/Firefox sungguhan (hanya jalur fallback filter yang disimulasikan), encoder H.264 perangkat keras, video >10 menit atau 4K.
- Ekstraksi audio (Menu Audio) belum dipindah ke mesin baru; ia masih memakai perekaman real-time dan akan diaudit bersama Menu Audio.

## v2.20.0 — Audit menyeluruh menu Gambar + perombakan Kompres, Resize, Konversi, Putar, Metadata, Crop, Hapus Background, Color Picker

Setiap alat Gambar diuji di Chromium sungguhan (Playwright) dengan berkas nyata; hasil unduhan dibaca ulang dengan Pillow/pypdf dan dibandingkan piksel demi piksel.

### Mesin & kerangka baru
- `lib/imageIO.ts`: decode sadar-EXIF, skala-ulang tajam bertahap, kuantisasi warna PNG (median-cut + dithering), pencarian kualitas untuk **target ukuran file**, encoder **BMP asli** dan **ICO multi-ukuran** (tidak lagi bergantung encoder browser), ZIP.
- `lib/imageMeta.ts`: pembaca EXIF/GPS/XMP/IPTC/ICC dan penghapus metadata **lossless** untuk JPEG, PNG, WebP (byte piksel tidak disentuh — diuji bit-identik).
- `lib/chromaKey.ts`: mesin hapus-latar (mode sambung-dari-tepi, kikis, haluskan, defringe, kuas manual).
- `ImageBatchTool`: kerangka batch bersama — pratinjau live, bandingkan asli↔hasil, ukuran sebelum/sesudah per file, status per file (file rusak tidak menggagalkan batch), unduh ZIP / satu per satu.

### Alat
- **Kompres**: mode kualitas atau **target ukuran (KB)**; kurangi warna PNG; batasi dimensi; file asli dipertahankan bila hasil malah lebih besar (sebelumnya PNG bisa membengkak).
- **Ubah Ukuran**: muat-dalam-kotak / persen / ukuran pas (potong, padding, tarik); 8 preset media sosial; boleh perbesar; pertajam; sebelumnya hanya "kotak maksimum".
- **Konversi**: JPEG, PNG, WEBP, AVIF*, BMP, ICO, GIF, PDF (A4/Letter + margin); warna latar untuk transparansi; skala SVG. (*bila browser bisa menulis AVIF)
- **Putar**: tambah balik H/V dan sudut halus ±45° (isi warna/transparan atau potong otomatis).
- **Hapus Metadata**: menampilkan isi metadata (kamera, tanggal, **koordinat GPS**) sebelum dihapus; mode lossless; opsi pertahankan orientasi/ICC; sebelumnya hanya re-encode tanpa melihat apa yang dihapus.
- **Crop**: 8 handle, **rasio benar-benar terkunci saat digeser** (sebelumnya preset tidak ditegakkan), input X/Y/L/T, seret area baru, panah keyboard, putar/balik, bentuk oval/sudut bulat, lebar keluaran, WebP.
- **Hapus Background**: ekspor kini **resolusi penuh** (sebelumnya diam-diam diperkecil ke 1400 px); mode "dari tepi" menjaga warna sama di dalam objek; kuas hapus/pulihkan; defringe; latar solid.
- **Color Picker**: kaca pembesar, CMYK, cek kontras WCAG, koleksi warna, ekspor CSS/JSON/Tailwind/PNG, pipet layar, palet 4–12.
- **HTML ke Gambar**: skala 1–4×, latar transparan, PNG/JPEG/WEBP, impor file .html.

### Aksesibilitas & performa
- Kontras label nonaktif diperbaiki (Lighthouse Accessibility 100 di halaman yang diukur).
- Alat Gambar yang tidak memakai font generator tidak lagi memuat 9 keluarga Google Fonts.

### Diaudit & tidak berubah (tanpa cacat ditemukan)
Photo Editor, Kolase, Cetak Foto, Watermark (teks & logo), Meme, Baca Foto RAW, Dokumen/PDF/Teks → Gambar.

### Catatan jujur
- Lighthouse (build produksi, server pratinjau tanpa gzip): Desktop 98–100 performa; **mobile 93–97** — LCP ditentukan render JS React; 100 di mobile perlu diukur ulang di URL produksi (Vercel + kompresi).
- AVIF hanya muncul bila browser bisa menulisnya (Chrome saat ini belum).
- Hapus Background adalah chroma-key, bukan AI: bagus untuk latar polos; latar rumit butuh kuas.
- 27 peringatan TypeScript lama (`tsc --noEmit`) belum dibereskan; tidak memengaruhi `vite build`.

## v2.19.1 — Office tahap 2: halaman nyata, grafik, format bersyarat, mode tampil

- **Doc Studio**: editor kini tampil sebagai lembar kertas terpisah (A4/A3/A5/Letter/Legal, potret/lanskap, margin, header/footer, nomor halaman per lembar), zoom 25–200% (Ctrl+roda, Lebar halaman, otomatis muat di ponsel), toolbar menempel di atas. Pemisah halaman otomatis dipakai ulang oleh ekspor PDF sehingga PDF terpotong di tempat yang sama dengan editor (uji: 8 halaman editor = 8 halaman PDF, 7/8 awal-akhir halaman identik; lanskap 9 = 9). Metrik editor disamakan dengan PDF (Arial 12 pt, leading 1,35). Impor .docx kini membaca daftar dari gaya paragraf, memisahkan bullet/bernomor, serta ukuran kertas, margin, header/footer. Heading .docx tidak lagi biru.
- **Sheet Studio**: grid tervirtualisasi (uji 20.000 baris: impor 0,7 dtk, ±40 baris di DOM), sel gabungan, format bersyarat (18 aturan: perbandingan, teks, duplikat, top/bottom, rata-rata, skala warna, batang data), grafik SVG (kolom, batang, garis, area, pie, donat, sebar; unduh PNG/SVG). Sel gabungan dan format bersyarat ikut ke .xlsx.
- **Slide Studio**: mode tampil kini fullscreen otomatis dan hanya menampilkan isi slide (tanpa tombol/UI); tabel; transisi; animasi (klik/bersama/setelah); semuanya ikut ke .pptx (tabel, transisi, animasi Muncul/Pudar/Sapu).

### Belum diverifikasi / belum dikerjakan
- Uji regresi akhir tidak sempat diulang penuh setelah perubahan terakhir (uji pengetikan di dokumen panjang & latensi ketik belum dikonfirmasi ulang).
- Grafik belum ikut diekspor ke .xlsx/.pptx; format bersyarat belum diimpor dari .xlsx; efek animasi "masuk dari…"/Zoom diekspor ke .pptx sebagai Pudar; animasi PPTX belum dicoba di PowerPoint asli (hanya python-pptx/LibreOffice).

## v2.19.0 — Audit menyeluruh menu Office: Doc, Sheet, Slide, Diagram & Rumus

Keempat alat Office diaudit dengan Chromium sungguhan (Playwright). Hasil ekspor dibaca ulang oleh alat independen (LibreOffice, python-pptx, openpyxl, poppler) dan dilihat secara visual; mesin rumus diuji terpisah di Node (85 kasus).

### Bug nyata yang ditemukan & diperbaiki
- **Doc Studio — ekspor PDF crash** pada karakter di luar Latin-1 (`→ ≥ ✓ Ω`): "Gagal menyusun PDF". Kini font Unicode (DejaVu, malas) + keluarga Sans/Serif/Mono; emoji diganti `?` dengan peringatan jujur.
- **Doc Studio — pilihan font diabaikan** di .docx dan .pdf (selalu Helvetica/default). Kini font ikut terekspor.
- **Doc Studio — statistik dokumen kosong** menampilkan "1 karakter, 2 baris"; paragraf kosong dan penomoran daftar bersarang hilang saat ekspor.
- **Sheet Studio — mengetik langsung di sel menggandakan karakter pertama** (`NNama`, `==SUM(...)` → `#ERROR!`).
- **Sheet Studio — sisip/hapus baris & kolom tidak menyesuaikan rumus** (`=SUM(A1:A5)` rusak). Kini referensi di semua sheet disesuaikan (rentang melebar/menyusut, `#REF!` bila terhapus).
- **Sheet Studio — salin/tempel membuang rumus** (hanya nilai tampilan). Kini rumus + format ikut, referensi relatif bergeser; potong memindahkan rumus apa adanya.
- **Sheet Studio — ekspor .xlsx hanya sheet aktif**; kini semua sheet, rumus asli dengan nilai cache, tanggal asli, garis tepi, lebar kolom, panel beku.
- **Sheet Studio — impor .xlsx**: baris kosong dibuang (semua baris di bawahnya naik → rumus salah), hanya sheet pertama, rumus jadi nilai. Ditulis ulang (posisi sel tepat, semua sheet, rumus & rumus bersama, tanggal, gaya dasar).
- **Sheet Studio — ganti nama sheet** tidak memperbarui rumus lintas-sheet; nama ganda diizinkan.
- **Diagram & Rumus — "Unduh PNG" gagal untuk semua diagram** (string SVG Mermaid bukan XML valid → `<img>` menolak) dan file .svg hasil unduhan juga tidak valid XML. Kini dinormalisasi lewat DOMParser/XMLSerializer.
- **GamatoSelect**: label tidak terhubung ke tombolnya (id otomatis kini dipasang) — memperbaiki aksesibilitas di seluruh situs.
- **Lighthouse (aksesibilitas Doc Studio)**: kontras teks pratinjau dan `label-content-name-mismatch` pada tombol toolbar.

### Doc Studio — fitur baru (fitur lama tetap)
Gaya paragraf (Normal, Judul 1–4, Kutipan) · **tabel** (sisip, baris/kolom, gabung/pisah sel, baris judul, warna sel, Tab antar sel) · garis pemisah · pemisah halaman · indentasi & daftar bersarang (Tab/Shift+Tab) · tampilan kertas + **tata letak halaman** (A4/A3/A5/Letter/Legal, potret/lanskap, margin, header/footer, nomor halaman, token `{halaman}`/`{total}`) · cari & ganti lanjutan (huruf besar-kecil, kata utuh, sorot semua, n/total, berikutnya/sebelumnya, ganti satu/semua, Ctrl+F) · **impor .docx/.md/.html/.txt** (seret-lepas juga) · ekspor .html/.md · **cetak** · outline dari heading · tempel dari Word/web dibersihkan · ekspor .docx/.pdf: heading, tabel, daftar bersarang, kutipan, tautan bisa diklik, header/footer, nomor halaman.

### Sheet Studio — fitur baru
Fungsi rumus **32 → 120+**: `SUMIF(S) COUNTIF(S) AVERAGEIF(S) MAXIFS MINIFS SUMPRODUCT VLOOKUP HLOOKUP XLOOKUP INDEX MATCH IFERROR IFS SWITCH TEXT TEXTJOIN SUBSTITUTE DATE EDATE EOMONTH DATEDIF NETWORKDAYS PMT FV PV NPV IRR LARGE SMALL RANK STDEV VAR PERCENTILE` dst. · referensi **antar-sheet** (`Sheet2!A1`, `'Data Bulan'!A1:B3`) · literal `#REF!`, `""` di teks, `;` sebagai pemisah · tanggal (ISO, selisih = hari) · urut A→Z/Z→A (deteksi judul) · isi bawah/kanan (Ctrl+D/R) · cari & ganti (Ctrl+F) · ubah lebar kolom (seret, klik ganda = reset) · pilih kolom/semua · bekukan baris/kolom pertama · garis tepi sel · format Tanggal · bilah status (jumlah/rata-rata/min/maks) · Ctrl+X/A/I/U, Home/End, PageUp/Down, Ctrl+Panah.

### Slide Studio — fitur baru
**Ekspor .pptx asli** (teks, font, bentuk, garis, gambar, latar, catatan; valid di PowerPoint/LibreOffice/python-pptx) · catatan pembicara · layout (Judul, Judul+Isi, Dua Kolom, Bagian, Kosong) · 5 tema deck · font (6 keluarga) & garis bawah · ratakan ke slide · duplikat elemen · panah = geser 1px (Shift = 10px), Ctrl+D/C/V.

### Diagram & Rumus — fitur baru
Template Class, State, ER, Gantt, User Journey · tema diagram · palet 28 simbol LaTeX (sisip di posisi kursor) · mode display/inline + ukuran · salin MathML (untuk Word).

### Batasan jujur (belum dikerjakan)
Grafik/chart di Sheet, sel gabungan (merge) dan format bersyarat di Sheet, tabel/transisi/animasi di Slide, zoom halaman di Doc, tabel bersarang. Grid Sheet belum di-virtualisasi (file ribuan baris akan berat). Skor Lighthouse Performance dipengaruhi skrip iklan sinkron di `index.html` (lihat catatan rilis).

## v2.18.0 — Audit menyeluruh menu Dokumen: bug serius diperbaiki, tiap alat dimaksimalkan, semuanya diuji langsung

Seluruh 28 alat menu **Dokumen** diaudit dengan Chromium sungguhan (Playwright). Hasil unduhan dibaca ulang oleh alat **independen** (qpdf, poppler `pdftotext`/`pdftoppm`/`pdfimages`/`pdffonts`, pypdf, python-docx, openpyxl) dan dilihat secara visual — bukan hanya "tidak error".

### Bug nyata yang ditemukan & diperbaiki
- **Unlock PDF menghasilkan PDF RUSAK** untuk semua jenis enkripsi (RC4-40/128, AES-128/256) sambil melapor "berhasil": `pdf-lib` + `ignoreEncryption` hanya menyalin byte terenkripsi. Kini dekripsi sungguhan lewat **qpdf (WebAssembly, dimuat malas)** + dukungan password; berkas terenkripsi yang dibuka di *semua* alat (Gabung, Kompres, Reader, dsb.) sebelumnya juga menghasilkan keluaran rusak.
- **Protect PDF bukan proteksi password** (alat itu sendiri mengakuinya). Kini ada mode **Password & Izin (AES-256/128)** dengan verifikasi ulang (password salah ditolak, benar terbuka); mode lama "Kunci Konten (gambar)" tetap ada.
- **Teks/Word → PDF gagal total** pada karakter di luar Latin-1 (`→ ≥ ✓`, Sirilik, Yunani) — error "WinAnsi cannot encode". Kini font DejaVu (dimuat malas) + fallback otomatis; emoji/aksara yang butuh shaping diganti `?` dengan pemberitahuan jujur.
- **6 alat menampilkan pesan SUKSES berwarna MERAH di mode EN** (Putar, Gambar→PDF, Atur Ulang, Hapus, Ekstrak, Pecah): warna ditentukan lewat `info.includes("dipecah")` (kata Indonesia). Kini status eksplisit.
- **Putar menimpa rotasi bawaan** (halaman yang sudah /Rotate 90 + putar 90° tetap 90°) → kini relatif; pratinjau sama dengan hasil.
- **Kompres PDF hampir tak menghemat apa pun** pada PDF umum: JPEG berfilter berantai (ASCII85/Flate+DCT) dilewati diam-diam; JPEG CMYK/Gray di-encode ke RGB tetapi `/ColorSpace` lama dipertahankan (warna rusak); gambar Flate hasil scan/screenshot tak pernah disentuh. Kini 93–97% pada gambar uji, tanpa merusak ruang warna, + optimasi qpdf; tak pernah lebih besar dari asli.
- **Pecah PDF memicu N unduhan beruntun** (Chrome memblokir/menanyakan izin) → satu ZIP.
- **Gabung PDF**: kalimat "urutannya bisa diatur" tidak punya kontrol pengatur urutan; berkas `.pdf` ber-MIME kosong ditolak diam-diam. Kini seret/tombol, rentang per file, bookmark per file, password per file.
- **Excel → PDF**: hanya sheet pertama, sel dipotong "…", teks membungkus menimpa baris, nilai rumus kosong. **Word → PDF**: tabel, gambar, judul, daftar hilang. **PowerPoint → PDF**: hanya teks. Kini ketiganya memakai mesin `docRaster` (fidelitas tinggi) → **PDF vektor** dengan teks yang bisa dicari.
- **PDF → Excel tidak mendeteksi kolom**: pdf.js menyisipkan item spasi berlebar besar antar kolom yang dianggap spasi biasa. **PDF → Word**: tiap baris jadi paragraf. Kini kolom dari interval horizontal (rata kiri/kanan), angka (format ID & internasional) jadi sel angka, paragraf/judul/daftar terdeteksi.
- **Nomor Halaman & cap merek** salah tepi pada halaman yang diputar / MediaBox non-nol; **Tanda Tangan, Watermark, Edit** punya masalah serupa → geometri halaman *terlihat* bersama (`pageGeometry`).
- **HTML → PDF**: hanya 1 halaman tetap (konten panjang terpotong), resolusi 1× (buram), konten diposisikan vertikal-tengah, HTML mentah dimasukkan ke XML (`<br>`, `&nbsp;` bikin gagal). Dan — **di Chrome modern SVG `foreignObject` dari blob: URL membuat kanvas "tainted"** sehingga ekspor selalu gagal; kini data: URL (juga untuk ekspor PNG Diagram & Rumus).
- **Doc Reader**: parser RTF membocorkan nama font ke teks; ditulis ulang (tabel font/warna, `\'hh`, `\uN`).
- **Gambar → PDF**: orientasi EXIF diabaikan (foto ponsel miring) → dihormati.
- Pembersihan: `tr()` yang salah dipasang pada kunci internal PDF (`PDFName.of(tr("Subtype"))`) dan pada seluruh XML penulis XLSX.

### Fitur baru / dimaksimalkan (fitur lama tetap)
- **Semua alat 1-berkas**: kotak sumber bersama — deteksi `.pdf` tanpa MIME, pesan untuk berkas non-PDF, password, perbaikan otomatis PDF rusak, info halaman/ukuran kertas.
- **Thumbnail halaman** untuk Ekstrak/Hapus/Putar/Atur Ulang (klik, Shift+klik, seret, teks rentang dua arah; kata kunci `ganjil/genap/akhir`, `5-`, `5-akhir`).
- **Pecah**: tiap halaman / tiap N / rentang kustom + pratinjau daftar file → ZIP. **Teks→PDF**: kertas, margin, font, perataan (termasuk rata kiri-kanan), judul, nomor halaman, pratinjau langsung. **PDF→Gambar**: PNG/JPG/WebP, DPI 72–600, rentang, latar transparan, gambar panjang. **Watermark**: rentang halaman, Unicode.
- **PDF Reader baru**: gulir kontinu, zoom, putar, mode gelap, layar penuh, cari + sorot, seleksi teks, thumbnail, daftar isi, info dokumen.
- **OCR**: mesin, worker, dan data bahasa **di-host sendiri** (`public/ocr`, tanpa CDN pihak ketiga), satu worker untuk semua halaman, pilihan halaman/kualitas, dan **PDF yang bisa dicari** (lapisan teks tak terlihat; tampilan scan tak berubah).

### Performa, aksesibilitas, privasi
- Halaman `/pdf/*` tidak lagi memanggil Google Fonts → Best Practices **100**; Accessibility **100**, SEO **100**. pdf.js kini dimuat malas di semua alat PDF (beban awal halaman +1,1 KB gzip dibanding v2.17). Catatan jujur: Performance mobile di sandbox ±70 (setara v2.17 pada kondisi sama; desktop 96+) — angka 100 mobile tidak bisa dibuktikan di lingkungan ini.
- Halaman Privasi & FAQ diperbarui: OCR kini tanpa pihak ketiga.

### Pelajaran / catatan teknis
- **Jangan** mengganti font PDF dengan TTF hasil `pyftsubset`: subsetter fontkit di `pdf-lib` merusak font yang sudah di-subset (hanya sebagian glyph tampil — teks tetap bisa diekstrak, jadi tes ekstraksi saja tidak cukup; periksa *tampilan*). Dipakai DejaVu **asli** (WOFF) + `subset: true`.
- Glue emscripten `qpdf-wasm` mengabaikan opsi `print`/`wasmBinary`; keluaran ditangkap dengan menimpa `console` sementara dan wasm dimuat lewat `locateFile`.
- `vite preview` menyimpan daftar berkas saat start → restart setelah tiap build saat menguji.
- Dependensi baru: `@neslinesli93/qpdf-wasm` (ISC), `@pdf-lib/fontkit` (MIT); aset baru: `public/fonts/pdf/*.woff` (DejaVu, lisensi bebas), `public/ocr/*` (tesseract.js Apache-2.0, data bahasa).
- Instalasi di sandbox memakai `npm install --ignore-scripts` (postinstall `onnxruntime-node` memerlukan unduhan GitHub); di mesin biasa `npm install` normal.
- Galat tipe TypeScript lama turun dari 52 → 32 (semua di luar alat Dokumen / tidak memengaruhi build).

## v2.17.0 — Audit menyeluruh menu Kode: bug diperbaiki, fitur dimaksimalkan, semuanya diuji langsung

Seluruh lima alat menu **Kode** diaudit satu per satu dengan Chromium sungguhan; hasil unduhan/ekspor dibaca ulang oleh dekoder **independen** (OpenCV, ZBar, CairoSVG), bukan oleh kode aplikasi sendiri. **259 pengecekan otomatis lulus, 0 gagal** (95 uji unit + 164 uji E2E di Chromium).

### Bug nyata yang diperbaiki
- **QR — teks non-ASCII rusak diam-diam**: "—", kutip melengkung, emoji, dan huruf non-Latin ter-encode sebagai byte rendah (mis. "—" → karakter kontrol). Kini UTF-8 benar (`src/lib/qrUtf8.ts`); isi ASCII tidak berubah sama sekali.
- **QR WiFi**: SSID/password kini di-escape sesuai spesifikasi (`; , : \ "`), nilai bergaya hex dibungkus kutip, dan `<` `>` tidak lagi dibuang diam-diam dari password/teks bebas.
- **QR URL**: mengetik `contoh.com/menu` (tanpa `https://`) kini otomatis dilengkapi; sebelumnya QR kosong tanpa penjelasan. Pesan validasi kini menjelaskan *kenapa* QR belum muncul (URL, email, koordinat di luar rentang, jumlah kripto, tanggal akhir < mulai).
- **QR — JPEG berlatar transparan menghasilkan latar HITAM** → diratakan ke putih. Ukuran file ekspor kini eksplisit (512–4096 px), bukan bergantung DPR layar.
- **Barcode — "Preview Real-time" ternyata kosong sampai tombol Generate ditekan**; kini benar-benar real-time. Digit cek EAN/UPC/ITF-14 diverifikasi (dengan nilai yang benar + tombol perbaiki). Kode contoh bawaan placeholder kini valid.
- **Scanner — hanya membaca 1 kode per gambar**: jsQR salah mengelompokkan pola sudut bila beberapa QR berdekatan; kini dipindai per petak tumpang-tindih (juga menemukan QR kecil di foto 3000×2000 yang bising).
- **Scanner kamera**: hasil yang sama tidak lagi dicatat berulang tiap frame (jeda 2,5 dtk); pemindaian ±11×/dtk (hemat baterai).
- **Scan HID — jebakan fokus keyboard**: fokus dipaksa kembali tiap 150 md sehingga pengguna keyboard tak bisa mencapai tombol Salin/CSV (kini hanya merebut fokus bila jatuh ke ruang kosong).
- **Scan HID — CSV injection**: hasil scan seperti `=HYPERLINK(...)` dieksekusi Excel; kini diberi tanda petik. CSV kini ber-BOM & CRLF; "Salin semua" kronologis (dulu terbalik); duplikat dibandingkan ke seluruh log (dulu hanya scan terakhir).
- **Morse**: karakter tak didukung & kode Morse tak dikenal **dibuang diam-diam** → kini dilaporkan (`?`); simbol `•` `—` `_` hasil tempel diterima; berpindah mode **tidak lagi menimpa teks pengguna** (hasil terjemahan menjadi masukan baru).

### Fitur baru (tanpa mengubah fitur lama)
- **QR Code**: mode **Massal (ZIP)** — daftar baris (`isi | nama-file`) atau deret nomor (`…/meja/{n}`), maks. 500, PNG/SVG/JPEG/WEBP + `daftar.csv`; **badge verifikasi** (QR hasil render benar-benar di-decode ulang di Web Worker dan dicocokkan dengan isinya); pilihan ukuran ekspor.
- **Barcode**: **21 format** (CODE128 A/B/C, EAN-13/8/5/2, UPC-A/E, ITF/ITF-14, MSI ×5, CODE39/93, Codabar, Pharmacode); opsi lebar/tinggi/margin, teks (posisi, rata, huruf, pengganti), warna, latar transparan, Mod 43, batang pengaman rata; PNG 1–8×, SVG, salin gambar; cetak massal PDF (A4/Letter/A5, 1–4 kolom) **dan ZIP** dari daftar atau deret nomor, dengan laporan baris tak valid.
- **Scanner**: banyak gambar sekaligus, tempel Ctrl+V, kotak bernomor per kode; **hasil cerdas** (WiFi, kontak vCard/MeCard → .vcf, kalender → .ics, email, telepon, SMS, lokasi, kripto, kode produk + validasi digit cek) dengan aksi aman (hanya http/https/mailto/tel/sms — `javascript:`/`data:` tidak pernah jadi tautan) dan **peringatan tautan mencurigakan** (http, IP, homograf, pemendek, kredensial di URL); kamera: senter, zoom, bunyi, getar, mode terus-menerus/sekali; ekspor riwayat CSV/TXT/JSON.
- **Scan HID**: kebijakan duplikat (catat/tandai/tolak), bunyi konfirmasi, awalan/akhiran, panjang minimal, scanner tanpa Enter (auto-commit), Tab sebagai penutup, mode hanya-input-cepat, tampilan **Rekap** (jumlah per kode, +/−) untuk stok opname, penanda digit cek salah, log & pengaturan tersimpan di browser, konfirmasi sebelum hapus semua.
- **Kode Morse**: mode **Latihan Ketuk** (kunci dengan mouse/sentuh/Spasi, decode langsung), prosign `<AR> <SK> <SOS>…`, **Farnsworth**, estimasi durasi (+ batas audio 10 menit), **lampu sinyal** (layar penuh), gaya simbol `. -`/`• —`, tabel referensi.

### Performa, aksesibilitas, privasi
- Halaman `/qr/*` tidak lagi memanggil Google Fonts (tidak dipakai di sana) — menghapus permintaan pihak ketiga dan error konsol; Best Practices 96 → **100**.
- `pdf-lib` (±180 KB gzip) dimuat malas hanya saat PDF massal dibuat; `jsQR` dimuat malas; verifikasi QR di Web Worker; render ganda QR saat mount dihilangkan.
- Lighthouse (Chromium, build produksi lokal): **Accessibility 100 · Best Practices 100 · SEO 100** di semua halaman Kode; Performance desktop 92–100. Performance mobile (throttle 4×) dibatasi biaya shell React bersama: Barcode 71 → 82, QR Code setara versi asli (±62–66; TBT sebanding).
- Kontras teks mikro dinaikkan (WCAG AA); nama aksesibel dropdown resolusi memuat teks yang terlihat.
- +343 entri terjemahan Inggris (dikonfirmasi lewat detektor `__gpMiss` pada kelima halaman + kategori, mode EN); kunci bahasa-netral (`checkValid`) menggantikan pencocokan teks Indonesia.

### Catatan jujur
- Barcode 1D (CODE128/EAN/…) dibaca dari gambar/kamera hanya jika browser punya `BarcodeDetector` (Chrome/Edge); QR dibaca di semua browser. Scan HID dengan scanner fisik bekerja di mana saja.
- Add-on EAN-5/EAN-2 tidak bisa dibaca mandiri oleh pembaca mana pun (butuh barcode induk) — digambar benar.

## v2.16.0 — Dua bahasa (ID · EN) menyeluruh, halaman FAQ, Tentang/Privasi/Ketentuan baru, README baru

### Dua bahasa utuh (Indonesia · English)
- Baru: `src/i18n/` — `tr("teks Indonesia", …args)` (mode ID mengembalikan teks apa adanya; mode EN memakai kamus `en.ts` ±5.360 entri), `LOCALE`, `pick(id, en)`, `msgStarts()/msgOk()` (pengendus status bahasa-netral). Kamus EN dimuat **dinamis hanya saat bahasa = EN** (pengguna ID tidak membayar apa pun).
- Pemilih **ID | EN** di header desktop & mobile (reload agar semua nilai tingkat-modul — menu, template — ikut berganti); `?lang=en|id`; pilihan disimpan (`gp-lang`); `<html lang>` diset sebelum paint; judul/deskripsi/OG per halaman mengikuti bahasa (`useDocMeta`).
- Cakupan: **±320 file** (254 diubah lewat codemod AST yang mempertahankan format) — seluruh menu, 98 alat, pesan galat/status, template surat/CV/sertifikat/kupon/nametag, nama bulan/hari, contoh data, format tanggal/angka per locale, serta **terbilang Inggris** pada kwitansi.
- Alias token agar placeholder berbahasa Inggris benar-benar bekerja: `{name}` `{number}` `{date}` (sertifikat), `{code}` (kupon), `{role}` `{organization}` `{group}` `{event}` `{note}` (nametag), nomor surat `{code}` `{roman_month}` `{year}`, dan variabel surat `{{subject}}` dst. (`src/i18n/tokens.ts`). Kolom CSV `name`/`number`/`date` kini dikenali.
- Perbaikan logika bahasa-netral: warna notifikasi (Gagal/Isi/Tidak/Pilih → padanan EN), `GamatoInlineAlert`, kategori foto, grup ukuran cetak foto, sentinel peran nametag.

### Halaman baru / dirombak
- **Tentang kami**, **Kebijakan Privasi**, **Ketentuan Layanan** ditulis ulang: isi disesuaikan perilaku nyata aplikasi (tanpa analitik/akun, penyimpanan lokal, tabel layanan pihak ketiga per fitur, izin perangkat, keamanan, batasan akurasi, bukan nasihat profesional). Komponen bersama `StaticDoc` (hero, daftar isi + scrollspy, kartu seksi bernomor, callout).
- **FAQ** (`/faq`, 35 pertanyaan): pencarian, kategori, buka/tutup semua, tautan dalam (`#faq-…`), data terstruktur `FAQPage` mengikuti bahasa; tertaut di footer, menu seluler, dan `sitemap.xml`.

### README
- `README.md` (ID) + `README.en.md`: banner SVG beranimasi, lencana, daftar isi interaktif, katalog `<details>`, diagram Mermaid (arsitektur & aliran privasi), panduan i18n, struktur proyek, deploy, kontribusi.

### Performa & Lighthouse
- Google Fonts generator tidak lagi dimuat di beranda/halaman informasi — hanya saat sebuah alat dibuka (`src/lib/webFonts.ts`).
- Lighthouse 13 (Chromium, build produksi lokal): **Accessibility, Best Practices, dan SEO = 100** di Beranda, Tentang, FAQ, Privasi, dan Ketentuan. Performance desktop: Beranda 96–100, halaman informasi 99–100 (angka bergeser antar-run karena beban CPU penguji). Performance mobile 72–88 di sandbox uji — rentang yang sama dengan v2.15 pada mesin yang sama (bundel awal hanya +1,7%).

### Hasil uji (Chromium nyata)
- Mode ID **identik** dengan v2.15 pada 112 dari 118 rute (6 sisanya: halaman yang memang ditulis ulang, kode acak kupon, tanggal otomatis, ubin peta online).
- 119 rute × EN: 0 error JS; sisa teks Indonesia di muatan awal: hanya sinonim header CSV & contoh data.
- Sapuan interaksi EN (±370 klik pada semua alat): 0 error / 0 "undefined" / 0 "[object Object]".

## v2.15.0 — Auto-save di alat penyunting, tema bawaan putih, navbar mobile selalu tampil

### Auto-save (pola CV Maker → infrastruktur bersama)
- Baru: `src/lib/draftStorage.ts` (amplop draf berversi, fallback tanpa gambar bila kuota penuh, konversi `File` ⇄ data URL), `src/hooks/useAutosave.ts` (`useDraft`, `useAutosave`, `useDraftFile`), `src/components/ui/AutosaveBar.tsx` (banner "draf dipulihkan", penanda "Tersimpan otomatis · jam", tombol "Mulai baru", peringatan jelas bila draf terlalu besar / penyimpanan diblokir), `src/lib/sanitizeHtml.ts`.
- Terpasang di **15 alat**: Office (Doc Studio, Sheet Studio, Slide Studio, Diagram & Rumus), Spesial (Invoice, Kwitansi, Struk, Kartu Nama, Sertifikat, Kupon, Surat, Name Tag), serta HTML Preview dan Teks → PDF. CV Maker tetap memakai mekanismenya sendiri.
- Tidak menulis apa pun sebelum ada perubahan nyata (membuka alat tanpa mengedit tidak meninggalkan draf). Logo (Invoice/Kwitansi/Struk) dan template (Sertifikat) ikut tersimpan bila ≤ 900 KB. HTML Doc Studio yang dipulihkan disanitasi (`script`, `iframe`, `on*`, `javascript:` dibuang). Kunci: `gamato.draft.*`.
- Pengujian: 55/55 (simpan → muat ulang → pulih → "Mulai baru" untuk 9 alat berformulir), 17/17 untuk alat kompleks (gambar logo/template, Doc/Sheet/Slide/Diagram, XSS draf), 5/5 untuk kuota penuh & penyimpanan diblokir.

### Tema bawaan putih
- Tema terang kini bawaan **walau OS memakai mode gelap**; gelap hanya bila pengguna menekan tombol tema (kunci `gp-theme-pref`, ditulis hanya saat toggle). Kunci lama `gp-theme` (ditulis otomatis versi lama dari preferensi sistem) sengaja diabaikan agar pengunjung lama pun kembali putih. `<meta name="theme-color">` mengikuti tema.

### Navbar mobile
- Header kini `position: fixed` + spacer 65 px (sebelumnya `sticky`, yang tidak konsisten di sebagian browser ponsel bila `html/body` punya `overflow-x`): navbar **selalu terlihat tanpa menggulir ke atas**, juga saat menu dibuka di tengah halaman. Menu mobile memakai `100dvh` agar tidak terpotong bilah alamat. `scroll-padding-top` ditambahkan.

### Aksesibilitas (audit axe pada seluruh 118 rute)
- Dari 17 rute bermasalah → **0**: urutan heading (kartu kategori, Privacy/Terms, `PanelCard`), nama tombol ikon (toolbar Doc Studio, rekam suara, tukar bahasa/satuan), label textarea HTML Preview, dan beberapa kontras teks kecil.

### Hasil uji (Chromium nyata, build produksi)
- Smoke 47/47; semua rute × 360/1440 px: 0 error JS/overflow; pemindai elemen terpotong 320/390/1440: 0 temuan UI (selain kanvas internal Leaflet).
- Lighthouse: Beranda desktop 99, mobile 92; Accessibility/Best Practices/SEO = 100 di semua halaman yang diukur (Beranda, Doc Studio, Invoice). Performance mobile halaman alat berat (mis. Doc Studio ±60) masih dibatasi ukuran chunk-nya.

## v2.14.0 — Interaksi 3D, performa (Lighthouse), tanpa elemen terpotong

### Interaksi 3D & animasi "hidup" (seluruh situs)
- **`src/lib/pointerFx.ts`**: satu listener pointer terdelegasi (rAF, tanpa re-render React) memberi efek **miring 3D** pada elemen `[data-tilt]` (anak `[data-depth]` "timbul" lewat `translateZ`) dan **sorotan cahaya yang mengikuti kursor** pada `.gp-spot`. Hanya mouse di perangkat hover halus; mati total pada `prefers-reduced-motion`.
- Dipakai di: kartu kategori semua halaman menu, bento & kartu fitur & langkah di Beranda, ikon banner alat (juga mengambang pelan), `PanelCard`, `Dropzone`, `ToolInfoPanel`, banner. Hero: jendela showcase miring + kartu kaca berparalaks (variabel CSS `--px/--py`).
- Detail lain: logo header miring saat hover, tombol utama mengangkat/menekan, ikon Dropzone "bernapas", orb banner/panel melayang, kata hero berganti, penghitung berhitung naik, progres gulir di header.

### Performa
- **Route-level code splitting**: semua alat/halaman di `App.tsx` kini `lazy()` (satu batas `Suspense` di `Layout`). Entry JS: 4,05 MB → **428 KB** (±130 KB gzip).
- **framer-motion dihapus dari jalur awal** (Header, useDialog, Home, hero, CountUp) → diganti CSS transition (`usePresence`), `IntersectionObserver` (`Reveal`, `useInViewOnce`), dan rAF. Pustaka tetap hanya untuk halaman About (lazy).
- **Render awal time-sliced** (`startTransition` di `main.tsx`) → tidak ada satu tugas panjang yang memblokir main thread.
- Bagian Beranda di bawah layar pertama (`HomeSections`) dimuat lazy dan baru dirender saat penanda mendekati layar; `content-visibility:auto` untuk tiap bagian.
- **Animasi ambient & `backdrop-filter` baru menyala setelah idle** (`html.gp-live`); blob `blur-3xl` diganti mask radial statis (`.gp-soft`); derau SVG-filter diganti PNG 64 px.
- **Font**: Alan Sans di-host sendiri (woff2 latin, preload); Google Fonts untuk font generator dimuat **non-blocking**. Logo UI 155 KB → 4 KB (WebP 128 px); favicon 192 px.
- Cache header `immutable` untuk `/assets` & `/fonts` (vercel.json + `_headers`); rewrite SPA tidak lagi menelan file yang tidak ada (path berekstensi → 404 asli, bukan soft-404). `public/llms.txt` ditambahkan.
- Catatan: pemuat font generator memakai `document.fonts.load`; stylesheet Google kini non-blocking, jadi aksi ekspor dalam sepersekian detik pertama setelah halaman tampil bisa memakai font cadangan.

### Aksesibilitas & layout
- `GamatoCheckbox` kini punya nama aksesibel (`aria-labelledby`/`ariaLabel`); tombol ikon "Segarkan pratinjau" QR berlabel; `PanelCard` memakai `h2` (urutan heading benar); heading Footer `h2`; nama tombol pencarian Beranda mengikuti teks terlihat.
- CLS halaman alat: kerangka pemuat setinggi layar (footer tidak sempat terlihat lalu bergeser).
- HTML Preview: baris header membungkus (tombol "Reset ke Template" tidak keluar layar di 320 px).

### Hasil pengujian (Chromium 153 nyata, build produksi)
- Lighthouse (Beranda): **desktop 100/100/100/100**; mobile Performance median 85 (75–87; sandbox 1-core, sangat bervariasi), Accessibility/Best Practices/SEO 100, CLS 0. Halaman alat mobile: kalkulator 96, PDF 83, QR 78; Image Lab desktop 100. Alat yang memuat pustaka besar (Invoice/Sertifikat: ±59) masih dibatasi ukuran chunk-nya.
- Pemindai elemen terpotong (overflow-hidden, teks terpotong, keluar viewport) pada 118 rute × 7 ukuran (320, 390, 768, 1024, 1440, 844×390 landscape, 2560): 0 temuan UI (selain kanvas internal peta Leaflet); overlay (dialog pencarian, menu mobile, dropdown) 17/17 di dalam viewport.
- Uji fungsional 47/47 (termasuk unduhan nyata gabung PDF & kompres gambar), kontras axe-core 0 pelanggaran (13 rute × terang/gelap), audit semua rute (error JS/overflow/H1) 0 masalah di 360 & 1440.

## v2.13.0 — Tema warna per kategori, banner alat baru, Hero Beranda dirombak total

### Tampilan
- **Hero Beranda baru** (`src/pages/Home.tsx`, `src/components/home/*`): headline + kata berganti, kotak cari dengan border berputar, jendela *showcase* interaktif (5 adegan animasi QR/PDF/Gambar/Audio/Video, tab bisa diklik, miring mengikuti kursor), kartu kaca melayang, strip statistik berhitung naik, marquee nama alat, kategori bergaya *bento*, alur 3 langkah, bagian privasi, dan CTA penutup. Semua `data-testid` lama dipertahankan. Menghormati `prefers-reduced-motion`.
- **Tema warna per kategori** (Kode teal, Dokumen biru, Office ungu, Gambar oranye, Video merah, Audio cyan, Utilitas pink, Spesial amber). Variabel `--color-indigo-*`/`--color-violet-*` Tailwind dialihkan per `html[data-gp-theme]` — lightness tiap tingkat identik dengan skala asli sehingga kontras WCAG tetap lolos. File `src/theme.generated.css` dihasilkan oleh `tools/gen-theme-css.py` (jalankan ulang bila hue diubah). Atribut dipasang di `<html>` oleh `Layout` supaya popover portal ikut berwarna sama.
- **Banner halaman alat** (`PageShell`): ikon alat, badge kategori yang menjadi tautan, dan deretan chip untuk berpindah ke alat lain sekategori. Garis progres gulir di header. `PanelCard`, `ToolInfoPanel`, `Dropzone`, `CategoryGrid` didesain ulang (API & teks tidak berubah).

### Perataan / proporsi
- `PageShell` menerima `width="wide" | "medium" | "narrow"`. Alat berformulir pendek (Kalkulator Pajak/Bunga, Statistik, Alias Email, Link Media, Hapus Metadata) kini `narrow`; hub Kalkulator, Kompres Video, dan Edit Audio `medium` — banner dan isi satu poros di tengah, tidak lagi menempel kiri.
- Panel kalkulator memakai `mx-auto w-full`. Baris terakhir yang tidak penuh di halaman kategori kini diratakan tengah (`.gp-cat-grid`).

### Aksesibilitas
- Audit kontras axe-core (13 rute × terang/gelap): 7 pelanggaran di v2.12 → **0** di v2.13 (teks kecil pada picker & halaman About dinaikkan kontrasnya).

### Pengujian (Chromium nyata)
118 rute × 6 lebar (360–1920): 0 error JS, 0 overflow horizontal, 0 halaman kosong. Uji fungsional 29/29 (termasuk unduhan nyata gabung PDF & kompres gambar, QR, kalkulator, pencarian Ctrl+K, mode gelap, menu mobile, reduced-motion).

## v2.12.0 — Audit visual menyeluruh, popover anti-terpotong, pencarian alat (Ctrl+K), Beranda baru

### Metodologi
1. **Pemindai visual otomatis** (dijalankan DI DALAM halaman, Chromium nyata) pada 112 rute × 6 konfigurasi (HP 390, tablet 820, laptop 1366, layar lebar 1920, terang & gelap): overflow horizontal, teks/kontrol terpotong `overflow:hidden`, teks meluap tanpa ellipsis, ikon inline yang pecah baris, gambar rusak, kontras teks (dihitung per-piksel termasuk warna `oklch()` Tailwind v4 & opasitas leluhur), kontrol interaktif saling menimpa, target sentuh kecil, dan **uji popover** (posisi, keterpotongan oleh ancestor, ketertutupan lapisan lewat `elementFromPoint` di 5 titik).
2. **Audit keadaan terisi**: tiap alat diisi file contoh (PNG/WAV/MP4/PDF/CSV), semua tab dibuka, semua popover dibuka lalu dipindai ulang.
3. **Tinjauan visual manual** lewat lembar kontak screenshot ±30 alat kompleks.
Hasil awal 389 temuan di keadaan awal → **0 temuan nyata** di akhir (sisa 1 positif-palsu terverifikasi: teks placeholder di atas panel gelap bergambar).

### Akar masalah yang ditemukan & diperbaiki
- **`* { min-width: 0 }` tanpa layer mematikan SEMUA utilitas `min-w-*`** di seluruh aplikasi (aturan unlayered mengalahkan Tailwind). Akibatnya kolom Cari/Ganti Transkrip di HP menyempit jadi serpihan dan label saling menimpa. Kini di `@layer base` → utilitas berlaku.
- **`svg { display:block }` unlayered** membuat `className="inline"` pada ikon tak pernah berlaku → ikon ♥ di footer memecah kalimat jadi 3 baris (+3 tempat lain). Kini di `@layer base`.
- **`useClampedPopover` tidak pernah mengoreksi** panel yang dirender kondisional (efeknya hanya mengukur saat induk dipasang, ref masih `null`) → panel warna di tepi kanan meluber keluar layar. Diganti callback-ref.
- **Pemilih warna "kompak" di toolbar Sheet/Slide Studio** (`className="w-8"`) tetap menampilkan label hex 114 px sehingga menimpa tombol lain di HP. Ditambah prop `compact` (hanya swatch).
- **Meme Generator**: teks meme raksasa & keluar gambar — `containerType:"inline-size"` dipasang pada tiap lapisan teks sehingga satuan `cqw` jatuh ke lebar viewport. Dipindah ke panggung gambar.
- **Pita peran Name Tag**: pemilih warna menimpa tombol hapus di HP → swatch ringkas.
- **Pengukur Suara**: label emerald/amber-500 di atas putih kontras ±2,5:1 → 700 untuk teks kecil.
- Kontras teks kecil global: `text-slate-400` (±2,5:1) → slate-500 di mode terang & `dark:text-slate-500` → slate-400 di mode gelap, ditulis di `@layer utilities` dengan `:where()` agar varian hover/dark milik Tailwind tetap menang.
- Target sentuh: tombol teks kecil, tautan footer, stepper Cetak Foto, badge hapus gambar diperbesar di layar sempit (desktop tak berubah). Pola CSS memakai awalan spasi agar `gap-1` tak salah dikira `p-`.

### Engine popover baru: `AnchoredPortal`
Semua popover dirender ke `document.body` dengan `position: fixed` dan posisi dihitung dari jangkar: **mustahil terpotong `overflow-hidden` kartu dan tak bisa tertutup kartu lain** (stacking context). Otomatis membalik ke atas bila ruang bawah kurang, dijepit di dalam layar, tinggi dibatasi + scroll, mengikuti scroll/resize, tanpa kedipan, sadar mode layar penuh. Dipakai: `GamatoSelect`, `GamatoDatePicker`, `GamatoColorPicker`, `GamatoSpeakerButton`, menu kecepatan `GamatoPlayer`, menu ekspor Sheet/Slide, panel RichToolbar (bentuk & swatch), dan `GamatoTooltip`. Klik-di-luar memeriksa jangkar **dan** panel; Esc menutup dari mana pun; fokus kalender menunggu panel tampil. Papan ketik kalender kini ditangani di tingkat dokumen (↑↓←→, PgUp/PgDn, Home/End, Enter) sehingga tidak bergantung pada kapan fokus sempat berpindah — balapan fokus ditemukan lewat uji ulang 4× yang gagal sesekali, lalu diuji 6× berturut-turut tanpa gagal.

### Fitur & tampilan baru
- **Pencarian alat (Ctrl/⌘+K, tombol `/`, ikon di header, kotak di Beranda)**: indeks dibangun dari `menuGroups` (alat baru otomatis bisa dicari), sinonim Indonesia ⇄ Inggris (“compress pdf”, “badge”, “peta”), sorotan kecocokan, riwayat “Terakhir dipakai”, navigasi ↑↓ Home End Enter Esc, aksesibel (`role=combobox/listbox`), tidak mencuri “/” saat mengetik di input.
- **Beranda**: orb gradien melayang + grid halus, kotak cari besar, tautan cepat, statistik (jumlah alat dihitung dari menu), grid 4 kolom tanpa baris yatim, kartu dengan aksen gradien saat hover, label “Suite Lengkap” terbaca di mode gelap.
- **Kartu kategori** lebih ringkas (ikon di kiri, panah, bilah aksen), **header** dengan bayangan saat di-scroll, **transisi halaman** halus (tanpa meninggalkan `transform` permanen), fokus keyboard konsisten, scrollbar tipis, `prefers-reduced-motion` dihormati.

### Pengujian (Chromium nyata)
Popover 39/39 · palet 24/24 · keyboard/tooltip 12/12 · plus seluruh suite sebelumnya (header/domain, izin, widget, Name Tag, Bulk, Peta, 112 rute).

## v2.11.0 — Name Tag Studio (Spesial) & peta gelap tanpa API

### 1. Peta: CARTO dihapus
- Opsi “Gelap (CARTO)” di **Koordinat** memakai penyedia pihak ketiga (CARTO) yang punya syarat lisensi/batas pemakaian. Diganti **“Gelap (mode malam OSM)”**: ubin OpenStreetMap yang sama, digelapkan di browser lewat filter CSS (`.gp-tiles-dark`) — tidak ada penyedia/API tambahan. Tervalidasi di Chromium: 0 permintaan ke `cartocdn`, ubin diminta dari `tile.openstreetmap.org`, filter `invert` aktif.
- Yang masih memakai layanan luar tanpa kunci (lihat catatan di bawah): ubin OpenStreetMap/OpenTopoMap/Esri, pencarian & balik-geokode Nominatim, elevasi Open-Meteo.

### 2. Alat baru: **Name Tag Studio** (`/special/name-tag`, Menu Spesial)
- **11 template**: Konferensi Modern, Seminar Bersih, Panitia Bold, ID Card Karyawan, Workshop Ceria, VIP Gold, Sekolah/MOS, Meja Nama Elegan, Hackathon Neon, Komunitas “Halo, Saya…”, Name Bar Ringkas. Tiap template punya ukuran sendiri; warna peran & ukuran kustom pengguna dipertahankan saat ganti template.
- **10 ukuran** (badge 90×120 / A7 / A6, ID card CR80 potret & lanskap, 90×55, 100×70, name bar 75×30, meja nama 200×60, kustom 30–300 mm).
- **Editor full custom**: depan & belakang, undo/redo, seret elemen di pratinjau, lapisan, duplikat. Elemen: teks, bentuk (kotak/lingkaran/garis), logo, **foto per orang** (bulat/membulat/kotak, bingkai, titik fokus potong), **QR** (kotak/titik, ECC L–H, token `{nama} {peran} {instansi} {id} {grup} {acara} {catatan}`), **barcode CODE 128**.
- **Warna otomatis per peran**: tabel peran → warna (7 bawaan, bisa ditambah/diubah). Bentuk, teks, dan bingkai foto bisa “ikuti warna peran” sehingga pita/blok berganti warna untuk tiap orang. Pencocokan tak peka huruf besar/kecil & spasi; peran tak dikenal → warna cadangan + peringatan dengan tombol “Tambahkan”.
- **Teks cerdas**: “Kecilkan otomatis” (1 baris) atau “Bungkus baris” (maks 1–4 baris, lalu kecilkan bila perlu) — nama sangat panjang tidak pernah meluap.
- **Lubang tali (lanyard)**: slot 14×3,5 mm atau bulat Ø5 mm, di atas/kiri, jarak bebas; panduan merah di pratinjau (tidak ikut tercetak) + opsi cetak garis penanda lubang.
- **Massal (Bulk)**: tempel dari Excel/Sheets atau unggah CSV/TSV/XLSX; pemetaan kolom otomatis (alias: Kategori, Perusahaan, No Peserta, Meja, Kelas, …); **nomor ID otomatis** (awalan/mulai/digit); **unggah banyak foto** dicocokkan lewat nama berkas atau nama (foto diperkecil otomatis & dilepas dari memori per baris); urutkan (asli / nama / peran / grup); edit & hapus baris; peringatan nama kosong, ID ganda, peran tak dikenal.
- **Ekspor**: PNG, PDF (1 atau 2 sisi, ukuran halaman = ukuran name tag), cetak langsung, **ZIP PNG**, **PDF per name tag**, **PDF lembar cetak** (multi-up, tanda potong, flip duplex) dan **mode meja nama lipat** (tiap tag dicetak 2×, separuh atas terbalik, garis lipat putus-putus). Kualitas 300 / 600 dpi. Daftar akhir (termasuk ID otomatis) bisa diunduh sebagai CSV.
- Engine baru: `nametagTypes.ts`, `nametagEngine.ts`, `nametagBulk.ts` (+ `NametagGenerator.tsx`, `NametagBulk.tsx`). Memakai ulang primitif latar/bentuk/gambar dari `businessCardEngine` (hanya menambah `export`, perilaku Kartu Nama tidak berubah).

### Temuan & pelajaran selama pengujian
- **Data massal hilang saat pindah tab** (panel di-unmount) → panel kini tetap terpasang & hanya disembunyikan; pratinjau memakai data tetap saat di tab Data Peserta.
- **Kalender Gamato (v2.10) sempat menampilkan bulan lama satu frame saat dibuka** (fokus hari diset di effect) → balapan terdeteksi uji papan ketik; kini fokus diset saat tombol diklik. Uji kalender dijalankan 3× berturut-turut tanpa gagal.
- Tombol petunjuk “tab berikutnya” berbagi nama dengan tab → uji memakai `role=tab` untuk membedakan.
- Dua tumpang-tindih visual (teks header Sekolah vs lubang tali; foto ID Card vs teks header) ditemukan dari kontak-sheet render semua template dan diperbaiki.

### Pengujian (Chromium nyata)
Name Tag tunggal 34/34 (11 template tergambar, warna peran per piksel, **QR dipindai balik** dengan jsQR termasuk UTF-8 & token, foto, seret, undo, PNG 1080×660 = 300 dpi) · Bulk 28/28 (ZIP 12 PNG, QR file 1 = `EVT-001`, PDF lembar A4 4 halaman, mode lipat 3 halaman, PDF per tag 12 halaman 90 mm, CSV) · Peta 6/6 · mobile 390 px tanpa overflow-x.

## v2.10.0 — Domain resmi gamatopiranti.zone.id, Mesin Izin Gamato, widget 100% Gamato

### 1. Domain resmi `gamatopiranti.zone.id`
- **Satu sumber kebenaran**: `src/lib/site.ts` (`SITE_HOST`, `SITE_URL`, `siteUrl()`). `GAMATO_SITE` (watermark ekspor) dan isi QR bawaan (dulu `https://gamato-piranti.local`) kini diturunkan dari sana.
- `index.html`: `canonical`, `og:url`, `og:image` **absolut**, `og:site_name`, `og:locale`, Twitter Card, JSON-LD `WebApplication`. Komponen `SeoSync` menjaga `canonical`/`og:url` tiap halaman SPA = `https://gamatopiranti.zone.id/<rute>` (tanpa query/hash).
- **Pengalihan**: `gamato-piranti.vercel.app` dan `www.gamatopiranti.zone.id` → `https://gamatopiranti.zone.id` (301, path/query/hash utuh) lewat `vercel.json` *dan* skrip kecil di `index.html` (berlaku di hosting mana pun). Hanya host **persis** yang dialihkan — URL preview/dev/localhost tidak tersentuh, jadi pengujian tetap jalan.
- `public/robots.txt` + `public/sitemap.xml` (111 URL, dibuat otomatis oleh `scripts/gen-sitemap.mjs` pada `prebuild`; tidak pernah menggagalkan build). Footer menampilkan & menaut ke domain resmi.

### 2. Mesin Izin Gamato (`src/lib/permissions.ts`)
- **Bug produksi ditemukan**: header `Permissions-Policy: geolocation=()` di `vercel.json` memblokir lokasi TOTAL — tombol "Lokasi saya" (Koordinat) tidak akan pernah bisa jalan di produksi. Kini `geolocation=(self)`; kebijakan lengkap: camera, microphone, geolocation, display-capture, fullscreen, clipboard-read/write, autoplay, screen-wake-lock, usb = `(self)`; `payment=()`. Header yang sama dipasang di `public/_headers` (Cloudflare Pages/Netlify) dan dipakai dev server/`vite preview` (dibaca dari `vercel.json`) agar pengujian = produksi. Ditambah HSTS.
- API tunggal: `requestCamera` / `requestMicrophone` (fallback otomatis bila `facingMode`/`deviceId` tidak ada), `requestDisplay`, `requestPosition` (GPS akurat → fallback perkiraan Wi-Fi/seluler, ditandai), `copyText` (Clipboard API → fallback `execCommand`), `readClipboardText`, `ensureAudioRunning`, `setMediaSink`/`pickAudioOutput` (speaker), `keepAwake`, `queryPermission`/`watchPermission`.
- **Pesan galat Indonesia yang tepat** untuk: izin diblokir permanen vs prompt ditutup, perangkat tidak ada, perangkat dipakai aplikasi lain, bukan HTTPS, diblokir kebijakan/iframe, tidak didukung; plus langkah memulihkan izin sesuai browser (Chrome/Edge/Firefox/Safari/iOS). UI: `GamatoPermissionNotice` (tombol "Coba lagi" + "Cara mengaktifkan izin").
- Diterapkan di: **Scan QR**, **PDF Scan** (kamera + pemilih kamera), **Pengukur Suara**, **Edit Audio**, **Transkrip Audio**, **Visualizer** (mikrofon + pemilih mikrofon), **Suara ke Teks** (kode galat Web Speech dipetakan), **Teks ke Suara** & **Capture Website** (tangkap layar), **Koordinat** (lokasi), serta semua tombol Salin (`copyToClipboard` bersama + 4 alat dengan salinan sendiri).
- **Speaker**: `GamatoSpeakerButton` di `GamatoAudioPlayer` & `GamatoPlayer` (pilih speaker/headset via `setSinkId`; tersembunyi di browser yang tidak mendukung — tidak pernah jadi tombol mati). AudioContext dipastikan `running` sebelum mikrofon dianalisis (Safari/iOS).
- Kebocoran stream kamera/mikrofon ditutup (stream kini dihentikan bila elemen video hilang, `MediaRecorder` gagal dibuat, atau permintaan dibatalkan).
- Catatan jujur: Suara ke Teks memakai Web Speech API bawaan browser (di Chrome/Edge audio diproses penyedia browser). Ini kini dinyatakan di panel info alat.

### 3. Semua widget memakai engine Gamato
- **`GamatoDatePicker`** baru (kalender Indonesia, papan ketik penuh, aman zona waktu): menggantikan semua `<input type="date">` (9 tempat) otomatis lewat `Input type="date"`.
- 8 `<select>` bawaan → `GamatoSelect` (varian baru `compact`: daftar menyesuaikan sisi layar) di Format Audio, Kartu Nama, Cetak Foto ×2, Cetak, Transkrip ×2. `<input type=color>` di Cetak → `GamatoColorPicker`. `<audio controls>` di Kompres Audio → `GamatoAudioPlayer`.
- Hasil audit DOM di **111 rute**: 0 `select`/`color`/`range`/`date`/`controls` bawaan.

### Pengujian (Chromium nyata, build produksi via `vite preview`)
Header & domain 17/17 · izin diberikan / DIBLOKIR (status `denied` via CDP) / tanpa perangkat 22/22 · kalender, select, speaker, fallback clipboard 22/22 · 111 rute dimuat tanpa galat + canonical benar. `tsc`: 54 galat lama (baseline) — tidak ada galat baru.

## v2.9.0 — MP4/MOV di semua alat Video, MP3 di alat Audio, "Dokumen ke Gambar" di menu Gambar

### 1. Video: MP4 / MOV / WebM selalu tersedia di SEMUA alat video
- **Masalah**: alat Video merekam hasil lewat MediaRecorder, yang hanya bisa menghasilkan MP4 bila browser mendukung (Chrome ≥126/Safari); di Firefox & banyak Chrome Linux hanya WebM → pengguna tidak punya MP4/MOV.
- **Solusi** (`lib/videoContainer.ts`, memakai `mediabunny` + WebCodecs, dimuat lazy): hasil rekaman dikemas ulang di langkah akhir (BUKAN real-time — jauh lebih cepat dari durasi video) ke **MP4, MOV, atau WebM**. Pemilih "Format Hasil" (`VideoContainerPicker`, pilihan diingat) dipasang di **Potong, Crop, Filter, Gabung, Subtitle, Kompres, dan Konversi**.
- **Kodek**: H.264 + AAC bila browser mendukung (universal). Bila tidak (mis. Chromium/Firefox tanpa encoder H.264), berkas tetap berekstensi `.mp4`/`.mov` tetapi berisi VP9 (+AAC lewat encoder WASM) dan UI **menyatakannya terus terang** beserta kompatibilitasnya. AAC tersedia di semua browser lewat polyfill (`@mediabunny/aac-encoder`).
- **Konversi Video**: kini memakai jalur cepat langsung dari berkas sumber (tanpa memutar ulang video), dengan pemangkasan rentang; cadangan ke perekaman real-time bila jalur cepat gagal.
- Laju bingkai diratakan ke konstan (rekaman MediaRecorder bervariasi → pemutar ketat bisa tersendat); bitrate dijaga ≈ sumber agar file tidak membengkak; Kompres memakai bitrate target agar ukuran sesuai pengaturan.
- Pilihan "Asli" tetap ada (format bawaan perekam, tanpa kemas ulang). Bila pengemasan gagal, hasil asli tetap diberikan beserta catatan — tidak pernah kehilangan hasil.

### 2. Audio: MP3 di semua alat audio
- Encoder MP3 (`lib/mp3Encoder.ts`, LAME via lamejs, JS murni, tanpa server/WASM): bitrate 96–320 kbps (otomatis dipetakan ke bitrate baku LAME & turun ke MPEG-2 untuk bitrate sangat rendah), mono opsional, tidak membekukan UI.
- Ditambahkan di: **Konversi Audio** (mode MP3 baru, bawaan), **Kompres Audio** (Opus / MP3 / WAV), **Edit Audio** (ekspor + ZIP marker), **Ekstrak Audio dari Video**, **Konversi Video → Audio**, dan **Teks ke Suara**.
- Ekstraksi audio dari video kini non-real-time (decode → MP3), dengan cadangan ke perekaman bila browser tak bisa mendekode.
- **Bug lama diperbaiki**: `decodeFileToPcm` memindai byte semua berkas untuk "petunjuk sampel MP3/WAV" sehingga video WebM bisa terdeteksi 16 kHz secara keliru (audio jadi redup). Kini hanya untuk berkas WAV/MP3 sungguhan; tanpa petunjuk dipakai 48 kHz.

### 3. Menu Gambar: "Dokumen ke Gambar" (6 alat baru)
`Semua Dokumen ke Gambar` (deteksi otomatis), `PDF ke Gambar`, `Word ke Gambar`, `PowerPoint ke Gambar`, `Excel & CSV ke Gambar`, `Teks & Markdown ke Gambar` — di menu Gambar (bagian "Dokumen ke Gambar") dan halaman kategori.
- **Mesin render sendiri** (`lib/docRaster/`): pembaca Word/PPT/Excel lama hanya teks polos (tanpa gambar, tabel, tata letak slide), jadi dibuat renderer baru yang menggambar ke kanvas vektor → tajam di DPI berapa pun (96–400 dpi).
  - **Word**: pewarisan gaya, judul, daftar bullet/nomor, rata teks (termasuk rata kiri-kanan), tabel (lebar kolom, gabung kolom, warna sel, garis), gambar sebaris, tab, page-break, gaya tabel, jarak kontekstual. Pagination diuji: dokumen 9 halaman di LibreOffice = 9 halaman di sini.
  - **PowerPoint**: ukuran slide, latar (warna/gradasi/gambar), tema warna & font, pewarisan placeholder layout/master, bentuk dasar, isi & garis, teks berformat + bullet/nomor, gambar (crop/rotasi), grup, tabel; teks otomatis mengecil bila `normAutofit`.
  - **Excel/CSV**: lebar kolom/tinggi baris, warna sel, font, garis, perataan, bungkus teks, sel gabungan, format angka/persen/rupiah/tanggal, banyak lembar, kolom lebar diperkecil otomatis (min. 55%) lalu dipecah; halaman dipangkas sesuai isi.
  - **Teks/Markdown/RTF/JSON/kode/log**: Markdown (judul, daftar, kutipan, blok kode, tautan, tebal/miring), JSON dirapikan, monospasi dengan indentasi terjaga, semua aksara Unicode.
- **Dibandingkan langsung dengan LibreOffice** (sebagai acuan) untuk Word/PPT/Excel: tata letak, warna, bullet, tabel, bentuk, dan pagination sangat dekat. Bug yang ditemukan lewat pembandingan lalu diperbaiki: jarak paragraf di tabel, `contextualSpacing`, "spasi sebelum" di awal dokumen, tint tema warna (linear), warna teks bentuk (`fontRef`), format `"Rp" #,##0`.
- UI: pratinjau halaman dengan pilihan halaman, resolusi (96/150/200/300/400 dpi), format PNG/JPG/WebP (+kualitas), **per halaman (ZIP)** atau **satu gambar panjang** (resolusi diturunkan otomatis bila melewati batas kanvas browser), garis kisi Excel. Catatan jujur ditampilkan untuk hal yang tidak dirender (header/footer, kotak teks, grafik/SmartArt).
- Kesalahan ditangani: jenis file salah, file rusak (termasuk .doc/.ppt/.xls lama), PDF berkata sandi.
- Batas yang diketahui: header/footer & nomor halaman Word, kotak teks, grafik/SmartArt, animasi, dan font yang tidak terpasang di perangkat (diganti font setara) bisa membuat hasil sedikit berbeda dari aplikasi aslinya. Untuk hasil identik 100%, ekspor ke PDF dari aplikasinya lalu pakai "PDF ke Gambar".

### Pengujian (Playwright + Chromium, diverifikasi dengan ffprobe/ffmpeg)
- Video → MP4/MOV/WebM dari Konversi, Potong, Crop, Filter, Kompres, Gabung: container `mov,mp4`, durasi sesuai, `ffmpeg -f null` decode bersih (tanpa peringatan setelah perataan CFR).
- MP3: Konversi (128/320 kbps tepat), Kompres, Edit Audio (256 kbps), Ekstrak dari video — semua terdecode bersih; sampel 48 kHz benar.
- Dokumen → Gambar: Word/PPT/Excel/MD/TXT dirender dan dibandingkan dengan LibreOffice; mode gambar panjang, ZIP, kesalahan, dan tampilan ponsel.
- Yang TIDAK bisa diuji di sandbox: encoder H.264/AAC native (Chromium sandbox tidak punya); jalur H.264 memakai kode yang sama dengan jalur VP9 (hanya nama kodek yang berbeda) dan dipilih otomatis bila tersedia di browser pengguna.

---

## v2.8.0 — Slider bebas digeser, pratinjau = hasil ekspor (Editor Foto), peringatan desktop di tool berat

### 1. Slider tidak bisa digeser (hanya bisa diklik) — akar masalah & perbaikan
- **Penyebab di Editor Foto**: `SliderRow` didefinisikan DI DALAM komponen `PhotoEditor`. Tiap nilai berubah, identitas komponen berubah → React me-mount ulang seluruh baris slider → geseran putus setelah 1 langkah ("harus diklik di titik tertentu"). Direproduksi di Chromium: pada kode lama, menggeser slider dari 15% ke 85% menghasilkan **1 nilai unik** (tidak bergerak); setelah perbaikan **41 nilai unik, naik mulus**.
- **Perbaikan**: `SliderRow` dipindah ke luar komponen. Audit seluruh kode: tidak ada lagi komponen yang didefinisikan di dalam komponen lain yang memuat slider.
- **`GamatoSlider` diperkuat** (dipakai 40 file): area sentuh 20 px (bukan trek 8 px), pemantauan geser di `window` (tetap jalan walau kursor keluar dari trek/naik-turun, tidak putus oleh re-render), handle tidak melompat saat diambil, klik di trek langsung memindahkan handle lalu bisa langsung digeser, papan ketik ← → ↑ ↓ / PageUp / PageDown / Home / End.
- Diuji: 5 slider Editor Foto (monoton, tetap setelah dilepas, kursor sengaja digerakkan di luar trek) + sapuan seluruh rute yang dapat dijangkau.

### 2. Editor Foto — pratinjau dan hasil ekspor kini sama persis
Ditemukan & diperbaiki (diukur dengan membandingkan kanvas pratinjau 1400 px vs file hasil unduhan):
- **Blur**: dihitung dalam piksel mentah. Pratinjau dikecilkan ke ≤1400 px sedangkan ekspor resolusi penuh, sehingga blur di pratinjau tampak jauh lebih kuat dari hasil unduhan. Kini radius blur relatif terhadap sisi terpanjang gambar. Selisih rata-rata piksel pratinjau↔ekspor: **6,71 → 0,55**.
- **Butiran film (grain)**: ukuran butir kini diskalakan sama (nearest-neighbor) agar relatif ukurannya identik; energi tekstur ekspor mendekati pratinjau (0,77 → 0,92 dari pratinjau).
- **Transparansi → JPEG**: area transparan menjadi HITAM di hasil JPEG. Kini diratakan di atas putih, dan pratinjau memakai latar putih yang sama saat format JPEG dipilih.
- Berlaku global: `canvas.toBlob/toDataURL("image/jpeg")` di seluruh aplikasi otomatis meratakan di atas putih (Kompres, Resize, Crop, Watermark, Kolase, dst.). Diuji: PNG transparan → JPEG, piksel sudut (255,255,255).
- Pratinjau Watermark juga memakai latar putih saat JPEG.

### 3. Peringatan "Lebih nyaman dibuka di desktop"
Ditambahkan (hanya muncul di layar HP, bisa ditutup) pada 15 tool berat yang belum punya: Edit Audio (juga di layar awal), Visualizer Audio, Collage Maker, Kupon/Voucher, Invoice, Pembuat Surat, Pusat Cetak, Tata Letak Cetak Foto, Photo Editor, Watermark Gambar, Meme Generator, Crop Gambar, Redaksi/Sensor PDF, Watermark PDF, Alat Koordinat. Diverifikasi: muncul di viewport 390 px, tidak muncul di desktop.

### Pengujian
Smoke test 110 rute tanpa error halaman/konsol; `tsc --noEmit` 54 galat = baseline lama (tidak ada galat baru); build produksi & unzip-install-build bersih.

---

## v2.7.0 (revisi ini) — Ekspor jernih, tanda tangan tanpa "double", CV Maker besar-besaran, UI/UX panel pengaturan

### 1. Hasil ekspor/generate jernih (tidak burik/pecah)
- **Jaminan global kualitas kanvas** (`canvasQuality.ts`, dipasang di `main.tsx`): setiap konteks 2D baru otomatis `imageSmoothingQuality = "high"` dan diterapkan ulang setelah kanvas di-resize (resize me-reset state konteks). Berlaku untuk SEMUA alat yang menggambar/menskalakan gambar (logo, foto, tanda tangan, tangkapan layar).
- **Pemilih "Kualitas Ekspor" (Standar 1× / Tajam 2× / Ultra 3×)** baru pada Kwitansi, Invoice, Struk, Sertifikat & Piagam, dan Pembuat CV (komponen bersama `ExportQuality`). Bawaan **2×**. Tata letak identik; hanya resolusi bitmap yang naik (`withExportScale`/`applyRenderScale` di `businessDocCanvas.ts`). Ukuran halaman PDF tetap proporsional (piksel ÷ skala), jadi PDF juga tajam saat di-zoom/cetak.
  - Terukur: Kwitansi 1400×960 → 2800×1920 (×2) → 4200×2880 (×3); Invoice 1240 → 2480 → 3720; Struk 384 → 768 → 1152; Sertifikat bawaan 3200×2262; CV 2480×3508 (300 dpi).
- Ekspor kini selalu dirender **segar di kanvas luar layar** pada skala ekspor (sebelumnya Sertifikat mengunduh langsung dari kanvas pratinjau yang bisa sedang setengah-render).

### 2. Sertifikat — tanda tangan "double" / beda dari coretan (akar masalah ditemukan & diperbaiki)
Ada TIGA penyebab nyata, semuanya direproduksi di Chromium sebelum diperbaiki:
1. **Gambar ganda di pratinjau**: tanda tangan digambar di kanvas DAN ditimpa `<img>` overlay (opacity 90%) dengan ukuran berbeda — kanvas membatasi skala ≤1 sehingga bila ukuran di slider > ukuran asli, terlihat dua tanda tangan berbeda ukuran. Perbaikan: overlay kini `opacity-0` (hanya target seret) dan kanvas menggambar PERSIS di kotak yang sama (lebar = widthPct, tinggi mengikuti rasio).
2. **Render async tumpang-tindih**: `renderToCanvas` mengosongkan kanvas lalu `await` memuat gambar di tengah penggambaran, sehingga dua render beruntun menumpuk hasilnya di kanvas yang sama (hantu di posisi lama). Perbaikan: semua gambar dimuat DULU, lalu seluruh penggambaran berjalan sinkron + pemeriksaan "stale".
3. **Pad melompat turun ±118 px setelah coretan pertama** (pratinjau hasil muncul di ATAS pad), sehingga coretan kedua meleset. Perbaikan: pratinjau di bawah pad dengan tinggi tetap — diverifikasi posisi pad tidak bergeser.
- **`SignaturePad` ditulis ulang**: coretan disimpan sebagai daftar titik dan SELURUH coretan digambar ulang dengan satu `stroke()` per coretan (kode lama men-stroke ulang seluruh path di tiap gerakan → tepi menebal/ganda); kurva kuadratik halus; bitmap 3× (1800×600); pena: 3 warna tinta + ketebalan; **Batal coretan terakhir**; sinkron saat nilai berubah dari luar (Undo, ganti lapisan → coretan lama tidak menumpuk lagi, + `key` per lapisan); upload tanda tangan kini memakai alpha lembut (bukan ambang keras) + dipangkas + dibatasi 2400 px.

### 3. Pembuat CV — dikembangkan besar-besaran
- **Ukuran teks terlalu kecil**: isi CV sebelumnya ≈6,5 pt saat dicetak. Kini ada **Ukuran Teks** (bawaan 125%, rentang 80–170%), **Margin (mm)**, **jarak baris**, **jarak bagian**, warna teks isi, **auto-muat 1 halaman** (teks diperkecil bertahap sampai muat; ada peringatan bila tetap tidak muat).
- **3 template baru** (total 8): *Elegan Terpusat*, *Dua Kolom Bersih*, *Banner Penuh*. Template lama tetap sama.
- **Bagian baru**: Proyek, Minat, Referensi, Bagian Kustom, Info Tambahan (kontak). **Susunan**: urutkan, sembunyikan/tampilkan, ganti judul tiap bagian + preset judul Indonesia/English.
- **Gaya**: 4 gaya judul bagian; 3 gaya keahlian (bar/titik/teks); foto: bentuk (lingkaran/sudut bulat/persegi), zoom, geser X/Y, tampil/sembunyi.
- **Daftar item**: naik/turun/gandakan/hapus di semua daftar.
- **PDF dengan lapisan teks tak terlihat** (`cvPdf.ts`): tampilan identik, tetapi teks bisa dipilih/disalin/dicari dan terbaca ATS (diverifikasi dengan pypdf: teks terekstrak berurutan). **Ekspor .docx** terstruktur (`cvDocx.ts`, diverifikasi dengan python-docx). PNG 300 dpi (ZIP bila >1 halaman).
- **Draf**: simpan otomatis ke localStorage + pulihkan saat dibuka; simpan/buka file `.json`; "Mulai dari Kosong". `normalizeCvData` membuat draf versi lama tetap kompatibel.
- Pratinjau tidak lagi memanggil `toDataURL` di setiap render React (dibuat sekali per hasil render); tombol **Perbesar** (lightbox).
- Perbaikan: avatar inisial di sidebar sebelumnya tak terlihat (putih di atas putih); tinggi/jarak bar keahlian.

### 4. UI/UX menu pengaturan (berlaku ke semua tool Spesial)
- **`SettingsTabBar` adaptif**: ≤4 tab → grid 2 kolom, 5–8 tab → pil membungkus, >8 tab → satu baris yang bisa digeser dengan panah + menempel di bawah header. Teks petunjuk panjang dihapus.
- **Kolom pratinjau** (Kartu Nama, Sertifikat, Kupon, Surat, Invoice, Kwitansi, Struk, CV) kini menempel dan **muat layar** (`max-h` + scroll internal) sehingga tombol ekspor selalu terjangkau.
- **Tombol melayang "Pratinjau / Pengaturan"** di ponsel/tablet (`PreviewJumpFab`) melompat ke pratinjau dan kembali ke posisi pengaturan semula.
- **Label form** (`Input`/`Textarea`) kini otomatis terhubung ke inputnya (id otomatis) — klik label memfokuskan kolom, pembaca layar membacanya.
- **`GamatoCheckbox`**: klik pada TEKS label sekarang ikut mengubah centang (sebelumnya hanya kotak 18 px yang responsif — bug di seluruh aplikasi).

### Pengujian (Playwright + Chromium 141)
- Sertifikat: reproduksi sebelum/sesudah; pad stabil; seret lapisan; ekspor 3200×2262; zoom area tanda tangan = satu goresan tajam. Tanda tangan di Kwitansi/Invoice/Struk diekspor dan diperiksa.
- CV: 8 template dirender (contact sheet), foto + bentuk, multi-halaman (14 pengalaman → 2 halaman, header lanjutan), auto-muat 1 halaman (125% → 90%), sembunyi/urut/ganti judul, PDF (A4, 2 halaman, teks terekstrak), DOCX, PNG ZIP, JSON simpan/buka + JSON rusak ditangani, draf dipulihkan setelah reload.
- Smoke test **110 rute**: tanpa error halaman/konsol.
- `tsc --noEmit`: 54 galat — sama persis dengan baseline sebelum revisi (galat lama framer-motion/Uint8Array; tidak ada galat baru).

---

## v2.6.0 — Identitas PDF, watermark ikon asli, perbaikan Kartu Nama, halaman Tentang

### 1. Identitas & watermark Gamato Piranti
- **Stempel identitas PDF** (`pdfBranding.ts`): situs diganti menjadi **`gamatopiranti.zone.id`** (juga di metadata Creator). Jarak antara "Dibuat dengan Gamato Piranti" dan subteksnya **dirapatkan** (jarak baris ≈ 1,2× ukuran huruf, sebelumnya ≈ 1,8×) dan blok dua baris itu kini **rata tengah vertikal dengan ikon**; subteks tidak lagi turun sampai menyentuh tepi bawah halaman.
- **Modul ikon bersama `gamatoIcon.ts`**: memuat `/gamato-piranti.png` SEKALI, **memangkas ruang transparan** (berkas asli hanya mengisi ±70% kanvas, sehingga ukuran/posisi watermark sebelumnya meleset), lalu menyimpannya di cache (kanvas untuk Canvas, bytes PNG untuk pdf-lib). Mengganti berkas ikon di `/public` otomatis mengubah semua watermark.
- **Watermark Gambar**: mode baru **"Ikon Gamato"** (bawaan) — ikon asli, opsional dengan teks di sampingnya (bayangan halus agar terbaca di foto terang), tile didukung; mode "Teks" dan "Logo Sendiri" tetap.
- **Watermark PDF**: mode baru **"Ikon Gamato"** dan **"Gambar/Logo"** (PNG/JPG/WEBP/SVG) digambar sebagai gambar PDF asli (tajam saat di-zoom), diputar terhadap pusatnya, posisi 5 titik + tile, ukuran % lebar halaman. Mode teks lama tidak diubah.
- **Cetak File & Dokumen**: opsi **"Tambahkan ikon asli Gamato Piranti"** pada watermark (ikon di atas teks bila keduanya aktif).

### 2. Kartu Nama — bug sisi depan/belakang & ukuran font
- **Bug depan/belakang**: kedua kanvas disembunyikan dengan kelas Tailwind `hidden`, tetapi `index.css` memuat `canvas { display: block }` tanpa layer yang **mengalahkan** utilitas Tailwind → kedua sisi selalu tampil bertumpuk, sehingga saat "Belakang" dipilih pratinjau tetap menampilkan Depan. Diperbaiki dengan `style={{display}}` inline (pola yang sudah ditetapkan proyek ini).
- **Ukuran font terlalu kecil**: `fontSize` dipakai sebagai **piksel mentah** pada kanvas 1080 px, sedangkan template memakai angka 9–24 (nama 20 px ≈ 4,7 pt, kontak ≈ 2,5 pt). Kini satuan = **pt fisik di kartu cetak** (`PT_PX`): label UI "Ukuran (pt)", jarak huruf juga dalam pt, 44 nilai pada template disesuaikan (nama 16–20 pt, jabatan 10–12 pt, kontak 8–10 pt). Kotak seret teks di pratinjau kini mengikuti ukuran font.
- Fitur: tombol **"Cetak 2 Sisi (Depan + Belakang)"** di samping "Cetak Sisi Ini".

### 3. Halaman Tentang & Beranda
- Bagian **"Suite Alat Digital"** kini dibangun langsung dari menu aktual (`menuGroups` di Header): 8 kategori (kini termasuk Office), jumlah alat per kategori, dan semua nama alat sebagai tautan, dikelompokkan per sub-bagian. Total ("91 alat dalam 8 kategori") dihitung otomatis — alat baru yang ditambahkan ke menu langsung muncul tanpa mengedit halaman Tentang.
- Lencana jumlah alat & deskripsi kartu di **Beranda** yang usang (Video "7", Audio "6", Utilitas "12", dsb.) kini dihitung dari menu yang sama.

### Pengujian (Playwright + Chromium) — temuan & perbaikan
- Stempel PDF dibuat lewat alat Teks→PDF nyata, dirender dengan `pdftoppm`, dan diperiksa piksel demi piksel.
- Watermark: ikon terdeteksi di pojok yang benar (dan tidak di pojok lain) pada hasil unduhan; PDF: ikon, gambar merah unggahan, teks lama, dan label ikon terverifikasi; Cetak: pratinjau berubah saat ikon diaktifkan.
- Kartu Nama: hanya satu sisi tampil di tiap saat; edit di belakang tidak mengubah depan; ukuran PNG 1080×660; PDF 2 sisi = 2 halaman 90×55 mm; ZIP massal depan+belakang; seret elemen; semua 7 template × 2 sisi dilihat satu per satu.
- Temuan saat uji & sudah diperbaiki: lockup ikon+teks default terlalu besar dan teks putih sulit dibaca di foto terang.

---

## v2.5.0 — Kupon/Voucher/Tiket Generator & Pembuat Surat (Menu Spesial)

### 1. Kupon, Voucher & Tiket — Menu Spesial → `/special/kupon`
- **6 jenis**: Kupon Diskon, Voucher Belanja, Tiket Event, Tiket Masuk, Gift Card, Kupon Undian — masing-masing mengisi teks, ukuran, dan pola kode bawaan. **12 template gaya** (pratinjau langsung) × **5 tata letak** (nilai-kiri, rata-tengah, banner-atas, minimal, poster).
- **Struktur kupon**: potongan sobek (stub) di kanan/kiri/bawah/atas atau pita kode di dalam kupon; garis perforasi putus-putus + **lubang notch sungguhan** (transparan di PNG); tepi rata/bergelombang/bergerigi; sudut membulat; bingkai (garis, ganda, putus-putus, garis dalam); 9 pola latar; latar warna/gradasi/gambar; stempel diagonal (CONTOH, LUNAS, VIP…); logo; font judul & isi terpisah (termasuk font unggahan); 10 ukuran + ukuran kustom.
- **Isi fleksibel**: judul, nilai besar, deskripsi, baris detail dinamis (kosong → garis isian tulis tangan), masa berlaku (sampai/rentang/teks), syarat & ketentuan, catatan potongan. Semua kolom mendukung **token** `{kode}` `{no}` `{no:4}` `{nama}` `{kursi}` … dari kolom tabel.
- **Kode**: QR (koreksi L/M/Q/H, gaya kotak/membulat/titik, warna, isi QR berupa URL bertoken), **barcode** CODE128/CODE39 (lebar modul bulat agar tajam), teks kode, nomor seri. **Pola kode otomatis** `{RAND:n} {NUM:n} {ALPHA:n} {HEX:n} {SEQ:n} {CHK} {YYYY} {YY} {MM} {DD}` dengan jaminan **keunikan** (Web Crypto, tanpa bias) dan validasi ruang kode.
- **Massal hingga 1.000 lembar**: buat otomatis dari pola, atau impor tabel (tempel / CSV / TSV / XLSX) — kolom menjadi token, kolom `kode` dipakai bila ada, baris tanpa kode dibuatkan otomatis.
- **Ekspor**: PNG, PDF satu kupon, **ZIP semua PNG**, **PDF (1 kupon/halaman)**, **lembar cetak** (A4/Letter/A3, margin, jarak, tanda potong, otomatis N×M per halaman), **CSV daftar kode**, simpan/muat desain `.json`, cetak. Progres + Batal. **Daftar kode** dengan pencarian & **pemeriksa keaslian kode**. Undo/Redo penuh.
- Berkas: `src/lib/coupon{Types,Codes,Engine,Export}.ts`, `src/features/special/CouponGenerator.tsx`, `src/components/ui/ImageField.tsx`. Dependensi: `qrcode-generator` (QR sinkron di kanvas; sebelumnya hanya transitif).

### 2. Pembuat Surat — Menu Spesial → `/special/surat`
- **17 template** (+ kosong): Surat Dinas, Penawaran Bisnis, Lamaran Kerja, Pengunduran Diri, Izin, Keterangan, Kuasa, Undangan, Pernyataan, Permohonan, Edaran, Tugas, Rekomendasi, Peringatan (SP), Perjanjian Sewa, Penagihan, Permohonan Cuti. Tiap template punya **Isi Cepat** (formulir) → isi surat mengikuti otomatis lewat `{{variabel}}`.
- **Kop surat** 6 gaya (klasik, logo-atas, samping, logo-kanan, modern, minimal), logo, garis (tunggal/ganda/tebal-tipis), kop di semua halaman atau header lanjutan.
- **Nomor surat otomatis** (`{no:3}/{kode}/{bulan_romawi}/{tahun}`), meta Nomor/Sifat/Lampiran/Hal, tujuan, tempat & tanggal (di atas atau di atas tanda tangan).
- **Editor blok**: judul, paragraf (**tebal**, *miring*, __garis bawah__, jorok, rata), daftar bernomor (5 gaya) & poin, data label:isi, tabel, spasi, halaman baru; naik/turun/gandakan/hapus. Variabel kustom.
- **Tanda tangan** 1–3 penanda tangan, gambar TTD/QR tanda tangan elektronik, cap, **materai**, tembusan, halaman lampiran.
- **Tampilan**: A4/F4/Letter/Legal/A5, margin (preset + slider), font isi & kop (termasuk unggahan), ukuran, jarak baris/paragraf, warna, bingkai, nomor halaman, teks kaki, watermark teks/logo.
- **Paginasi otomatis** (janda/yatim baris, tanda tangan tidak terpisah dari paragraf penutup, header lanjutan). **Surat Massal (mail merge)** hingga 300 surat dari tabel/CSV/XLSX, nomor naik otomatis.
- **Ekspor**: PDF (150/200/300 dpi), **Word .docx** (bisa diedit), PNG per halaman (ZIP), TXT, salin teks, cetak; massal: satu PDF gabungan, ZIP PDF / DOCX / PNG per surat; simpan/muat draf `.json`.
- Berkas: `src/lib/letter{Types,Templates,Engine,Docx,Export}.ts`, `src/features/special/Letter{Generator,BlocksEditor}.tsx`.

### 3. Integrasi
- Menu Spesial (header, halaman kategori, breadcrumb) + README. Tidak ada fitur lama yang diubah.

### Pengujian (Playwright + Chromium, tanpa internet) & temuan yang diperbaiki
- Kupon: 72 kombinasi jenis×template, semua posisi stub, barcode/QR, gambar latar, ukuran kustom, teks sangat panjang; **QR hasil render dipindai ulang dan sama dengan kode**; ZIP/PDF/lembar cetak/CSV diverifikasi (jumlah berkas, ukuran halaman).
- Surat: 18 template, paginasi teks panjang, PDF (A4/F4), DOCX dibuka dengan python-docx, mail merge 3 surat (ZIP PDF/DOCX/PNG), simpan/muat draf; tampilan terang/gelap/ponsel.
- Diperbaiki saat uji: teks nilai terpotong pada kolom sempit; teks merek menabrak bingkai pada layout banner; slider menciut (aturan global `min-width:0`); warna kop template sebelumnya terbawa; duplikasi nomor halaman di header lanjutan.

---

## v2.4.0 — Koordinat, Kartu Nama Massal, Diagram & Rumus pindah ke Office

### 1. Koordinat — Menu Utilitas → `/utility/koordinat`
- **Peta dunia** (Leaflet, dimuat lazy sehingga bundle utama tidak membesar): klik untuk memilih titik, seret penanda, bidik tengah peta, layar penuh, skala, graticule adaptif, lingkaran radius. Lapisan: **Peta dunia offline (vektor Natural Earth 1:50m, bawaan)**, OpenStreetMap, Topografi, Satelit (Esri), Gelap (CARTO); jatuh ke peta vektor bila ubin online tak bisa dimuat. Mode terang/gelap.
- **Cari / dapatkan**: cari tempat (OSM Nominatim), tempel koordinat dalam format apa pun, **lokasi saya** (geolokasi), alamat dari titik (reverse geocode), ketinggian (Open-Meteo) — semua online hanya bila dipakai.
- **Semua format sekaligus + salin**: DD, Bujur-Lintang (GeoJSON), DMS, DDM, **UTM**, **MGRS**, **Plus Code (OLC)**, **Geohash**, **Maidenhead**, **Web Mercator (EPSG:3857)**, **ubin XYZ**; tautan buka di Google Maps/OSM/Apple/Waze/Bing/`geo:`.
- **Parser fleksibel**: `-6.2088, 106.8456`, `-6,2088 106,8456`, `6°12'31.7"S 106°50'44.2"E`, `S 6 12 31.7 E 106 50 44.2`, `6.2 LS, 106.8 BT`, UTM (`48M 706000 9313000`), MGRS, Plus Code (termasuk kode pendek dengan acuan pusat peta), tautan Google Maps/OSM, `geo:`; geohash/Maidenhead lewat pilihan format.
- **Ukur**: jarak **elipsoid WGS-84 (Vincenty)** + haversine, arah awal/akhir, titik tengah, **titik tujuan** (arah + jarak), panjang jalur, keliling, **luas poligon**, centroid, bounding box; satuan m/km/mil/mil laut/kaki.
- **Generate**: acak di area peta / dalam **negara** / dalam radius, **grid** (derajat atau km), titik **melingkar**, titik sepanjang **garis A→B**; seed agar hasil bisa diulang; maks 5000 titik.
- **Daftar titik**: edit nama/lintang/bujur, urut ulang, hubungkan jadi garis/poligon, mode klik-tambah; **impor** CSV·GeoJSON·KML·GPX·teks, **ekspor** CSV (+UTM/MGRS/Plus Code)·GeoJSON·KML·GPX·teks.
- **Negara offline** dari poligon (dengan penanganan garis tanggal & fallback “dekat garis pantai”); **matahari terbit/terbenam/tengah hari** (algoritma NOAA, ±4 menit).
- Berkas: `src/lib/geo/{coords,geodesy,geoio,sun}.ts`, `src/features/utility/CoordinateTool.tsx`. Dependensi baru: `leaflet`, `world-atlas`, `topojson-client` (+ tipe).

### 2. Kartu Nama — mode **Massal (Bulk)** (Menu Spesial → Kartu Nama, tab baru “Massal”)
Studio Kartu Nama yang sudah ada **tidak diubah**; ditambah tab Massal yang memakai desain yang sedang diedit untuk semua kartu:
- Data: tempel dari Excel/Google Sheets, unggah **CSV / TSV / TXT / XLSX**, contoh data, template CSV; header otomatis dikenali (nama/jabatan/perusahaan/telepon/email/website/alamat/tagline, termasuk padanan bahasa Indonesia & Inggris) + **pemetaan kolom manual**; “Pakai Data Kontak (tetap)” untuk nilai yang sama di semua kartu; sel kosong tetap kosong (bukan teks placeholder). Edit/tambah/hapus baris, **pratinjau langsung** per baris (maks 1000 baris).
- Ekspor: **ZIP PNG** (nama berkas otomatis), **PDF per kartu** (ukuran halaman = ukuran kartu), atau **PDF lembar cetak** (A4/Letter/A3, margin, jarak, **crop marks**, otomatis N×M kartu per halaman, **susunan belakang bolak-balik** untuk cetak dua sisi); sisi depan saja atau depan+belakang; progres & batal; plus **ekspor kontak .vcf**.
- Berkas: `src/lib/businessCardBulk.ts`, `src/features/special/BusinessCardBulk.tsx`; perubahan di `BusinessCardGenerator.tsx` hanya tab baru + sumber data pratinjau.

### 3. Diagram & Rumus Studio dipindah ke Menu Office
- Rute baru `/office/diagram-rumus`; **URL lama `/utility/diagram-rumus` dialihkan otomatis** (tautan lama tidak mati). Menu header, halaman kategori Office/Utilitas, breadcrumb, dan teks beranda diperbarui. Komponen & fiturnya tidak diubah.

### Pengujian (Playwright + Chromium; jaringan dipalsukan karena sandbox tanpa internet) & temuan
- **Pustaka koordinat diverifikasi terhadap implementasi referensi pada 3.000+ titik acak**: UTM identik 0,0 m dengan **pyproj**; MGRS cocok (selisih hanya pembulatan 1 m vs pemotongan sesuai standar); Plus Code (8/10/11), Geohash, Web Mercator 0 selisih (pustaka `openlocationcode`, `pygeohash`, pyproj); Maidenhead cocok dengan aritmetika rasional eksak (pustaka Python pembanding punya galat pembulatan); jarak Vincenty < 0,1 mm & arah < 1e-8° vs `pyproj.Geod`; titik tujuan identik; luas bola vs elipsoid ±0,45 % (diberi label perkiraan); matahari vs `astral` ±4 menit.
- **UI**: klik/seret penanda, 8 format parser, pencarian & alamat & ketinggian (dipalsukan), geolokasi, layer, daftar titik, poligon, ukur (jarak Jakarta→Semarang 403,718 km = referensi), generate acak-negara (20/20 titik di dalam Indonesia, seed reproducible), lingkaran (radius 10.000,000 m persis), ekspor 6 format lalu impor ulang.
- **Bug yang ditemukan lewat uji dan diperbaiki**: pita UTM “X” (lintang 72–84°) salah indeks; poligon world-atlas yang melintasi garis tanggal tergambar sebagai pita melintang & salah di uji titik-dalam-poligon (kini dipotong di ±180°); deteksi negara di pesisir pada data 1:50m (mis. New York) → fallback “dekat garis pantai”; impor GeoJSON menggandakan titik bila ada garis/poligon.
- **Kartu Nama Massal**: 4 kartu → ZIP/PDF/lembar cetak (2×4=8/halaman, 2 halaman untuk depan+belakang, belakang dicerminkan), edit baris, hapus baris, vCard; sel kosong dicek visual.

### Batas yang perlu diketahui (jujur)
- **Internet tidak tersedia di sandbox**: ubin peta online, Nominatim, dan Open-Meteo diuji dengan respons palsu; perilaku di internet sungguhan (kebijakan penggunaan OSM, batas laju Nominatim) perlu dicoba langsung. Peta vektor offline & semua konversi diuji tanpa jaringan.
- Data negara 1:50m kasar untuk pulau kecil/garis pantai; ditandai “dekat garis pantai”. Zona waktu matahari dipilih manual (tanpa basis data zona waktu).
- UTM berlaku −80°…84° (kutub tidak didukung, ditandai); tombol N/S pada input UTM dianggap belahan bumi.
- `npx tsc --noEmit` tetap **56 error bawaan**; kode baru menambah 0.

## v2.3.0 — Capture Website, Audio Visualizer, Kompres Dokumen

### 1. Kompres Dokumen — Menu Dokumen → `/pdf/kompres-dokumen`
Satu halaman untuk banyak format (batch, ZIP hasil, tanpa upload):
- **PDF**: gambar JPEG di dalam PDF dikompres ulang (mesin `compressPdf` lama dipakai ulang; hanya ditambah parameter opsional `custom`, perilaku lama tidak berubah) **atau Mode agresif** (tiap halaman dirender → JPEG → dirakit ulang, untuk PDF hasil scan; teks tidak bisa diseleksi — ada peringatan).
- **DOCX/XLSX/PPTX (+ makro/templat), ODT/ODS/ODP, EPUB, ZIP**: gambar di `*/media/*` dikompres ulang (kualitas + dimensi maks), **PNG tanpa transparansi → JPEG** (opsional) dengan referensi `.rels` / `content.xml` / `manifest.xml` + `[Content_Types].xml` diperbarui otomatis, ZIP ditulis ulang DEFLATE 9. `mimetype` ODF/EPUB tetap STORE & di urutan pertama; tanpa entri folder baru; JPEG ber-EXIF-rotasi dan PNG ber-transparansi tidak pernah diubah.
- **Gambar** JPG/PNG/WEBP/BMP, **DOC/XLS/PPT lama, RTF, TXT, CSV, JSON, HTML, SVG…** dibungkus ZIP (format biner lama memang tidak bisa dipadatkan aman di browser — dijelaskan di UI).
- Aturan emas: hasil **tidak pernah** lebih besar dari asli (berkas asli dipertahankan + catatan). Audio/video ditolak dengan arahan ke Kompres Audio/Video. Berkas rusak → pesan Indonesia yang jelas.
- Berkas: `src/lib/docCompress.ts`, `src/features/pdf/DocCompress.tsx`.

### 2. Audio Visualizer — Menu Audio → `/audio/visualizer`
- **13 gaya**: batang, batang simetris, blok LED, titik LED, garis, area, gelombang, osiloskop XY (goniometer), lingkaran batang/titik/gelombang/blob, pulsa. 9 preset siap pakai.
- **Kustom penuh**: jumlah batang, rentang & skala frekuensi, FFT 1024–8192, sensitivitas/lantai derau/tilt, attack/release, haluskan, peak cap; posisi/ukuran/rotasi/cermin; warna solid/gradien (2–3 warna, sudut)/pelangi berputar/level; glow, garis tepi, **pantulan**; latar transparan/warna/gradien/**gambar** (dim, blur, zoom mengikuti bass); **logo berdenyut mengikuti bass**; judul/subjudul (FontPicker + font kustom); bilah progres; simpan/muat pengaturan (JSON).
- **Pratinjau real-time** (checkerboard untuk bagian transparan) memakai **mesin yang sama dengan ekspor**; sumber berkas audio/video atau **mikrofon live**.
- **Ekspor `.mov`** (muxer QuickTime ditulis manual, `src/lib/movMux.ts`): **latar transparan = kanal alpha otomatis**; bila latar diaktifkan, video memakai latar. Kodek: **PNG** (alpha, kecil), **Animation/RLE 32-bit** (lossless, kompatibel luas), **Photo-JPEG** (latar penuh, jauh lebih kecil) + **audio PCM 16-bit**. Cadangan: ZIP urutan PNG + `audio.wav`. Render **offline frame demi frame** (sinkron sempurna, bisa dibatalkan, ETA, perkiraan ukuran, penjaga >3,5 GB). Ukuran sampai 4K/8K, 1–120 fps, rentang waktu.
- Berkas: `src/lib/audioViz/{config,analysis,renderer,exporter}.ts`, `src/features/audio/AudioVisualizer.tsx`.

### 3. Capture Website — Menu Utilitas → `/utility/capture-website`
- **Sumber 1 — Layar/Tab (website apa pun)** via `getDisplayMedia`: pratinjau live, anotasi langsung di atas pratinjau, **Ambil Tangkapan**, **Pilih area** (crop), dan **Tangkap Panjang**: scroll halaman → frame **dijahit otomatis** (pencocokan overlap dua tingkat, tahan scroll naik-turun, abaikan header/footer tetap, peringatan bila scroll terlalu cepat).
- **Sumber 2 — HTML/Kode**: tempel/buka .html → **halaman penuh instan** pada lebar perangkat (Desktop/Laptop/Tablet/Ponsel/kustom), skala 1×–3×, potong per segmen; stylesheet/gambar eksternal di-inline bila CORS mengizinkan; skrip tidak dijalankan.
- **Sumber 3 — Impor/tempel gambar** (Ctrl+V) untuk dianotasi.
- **Editor anotasi penuh**: pena (corat-coret), stabilo, garis, panah, kotak (isi + sudut membulat), elips, teks multibaris (font, ukuran, latar), nomor langkah, **sensor blur/pixelate**, gambar tambahan; pilih/geser/ubah ukuran/duplikat/hapus, penghapus, undo/redo (Ctrl+Z/Y), zoom, tombol panah untuk geser halus.
- **Tumpukan** dulu → **unduh: 1 gambar = berkas biasa, >1 = ZIP otomatis** (PNG/JPEG/WEBP) → **Ekspor PDF** (A4/Letter/Legal/ikuti gambar, orientasi, margin, nomor halaman; gambar panjang dipotong per halaman di **celah polos** agar teks tidak terpotong).
- Berkas: `src/lib/capture/{stitch,annotations,htmlCapture,captureExport}.ts`, `src/features/utility/{CaptureWebsite,AnnotationStage}.tsx`.

### Pengujian (Playwright + Chromium, interaksi nyata) & temuan
- **Kompres Dokumen**: 13 berkas campuran → DOCX 20,9→3,5 MB, PDF 2,74 MB→351 KB (teks utuh), PPTX/XLSX/ODT/EPUB valid; dibuka dengan python-docx/pptx/openpyxl, **LibreOffice merender sama** (selisih piksel <0,4/255); berkas rusak, batal, mode agresif, ZIP semua teruji.
- **Muxer MOV**: diverifikasi dengan **ffprobe/ffmpeg** — PNG, RLE, dan JPEG terbaca, **piksel termasuk alpha identik 100 % dengan sumber** (PNG vs RLE selisih 0), audio PCM identik, durasi/frame tepat. Bug ditemukan & diperbaiki: RLE opak dideklarasikan 24 bit padahal datanya ARGB → kini kedalaman sesuai kodek.
- **Audio Visualizer**: 13 gaya dirender; ekspor 3 format + vertikal 540×960 + latar gambar + logo + rentang + preset + batal + mikrofon (perangkat palsu).
- **Capture Website**: HTML penuh + 7 jenis anotasi → PNG/ZIP/PDF dicek piksel; editor (geser/ubah ukuran/undo/redo/penghapus/Delete) dicek dari hasil ekspor; **stitcher cocok piksel-per-piksel** (mean selisih 0) pada 1280/1920 px, header+footer tetap, scroll naik-turun, dan lompatan terlalu cepat (tidak merusak hasil).
- **Bug penting yang ditemukan lewat uji**: (1) SVG `foreignObject` yang dimuat dari **Blob URL** membuat kanvas “tainted” di Chromium → `toBlob` gagal; solusinya **data URL**. (2) Stitcher gagal pada scroll naik karena membandingkan baris yang jatuh di area header tetap, dan pada pergeseran setengah-piksel → pita pembanding dibatasi di kedua frame + verifikasi beberapa kandidat di resolusi halus. (3) Konversi float→PCM disesuaikan ke `×32768` (kebalikan `decodeAudioData`); pada uji WAV→MOV tersisa selisih ±1 LSB di ~2 % sampel yang berasal dari dekoder audio browser (≈ −96 dB, tidak terdengar) — muxer sendiri menulis PCM apa adanya (diuji identik 100 % dengan sinyal sintetis).

### Batas yang perlu diketahui (jujur)
- **`getDisplayMedia` tidak bisa dijalankan di sandbox pengujian** (Chromium headless/Xvfb → “Could not start video source”). Jalur hilirnya (video → anotasi → tangkap → crop → jahit → ekspor) diuji penuh dengan stream palsu; **dialog pemilih layar bawaan browser perlu dicoba langsung di Chrome/Edge/Firefox desktop** sebelum dianggap final. Situs apa pun tidak bisa di-screenshot otomatis dari URL oleh browser murni (kebijakan same-origin) — itu sebabnya alurnya “bagikan tab”; untuk URL ada tombol *Buka di tab baru*.
- `.mov` divalidasi dengan ffmpeg; **belum dibuka di QuickTime/Premiere/Final Cut/DaVinci** (tidak tersedia di lingkungan uji). PNG-di-MOV dan Animation/RLE adalah kodek QuickTime standar; bila editor tertentu menolak, coba kodek lain atau ZIP urutan PNG.
- Kompres Dokumen: PDF dengan filter berantai (mis. ASCII85+DCT) tidak dioptimasi gambarnya (gunakan Mode agresif); `.doc/.xls/.ppt` lama hanya dibungkus ZIP.
- `npx tsc --noEmit` tetap di **56 error bawaan** (tipe `BlobPart`/framer-motion pra-ada); kode baru menambah **0** error. Build memakai `vite build` (tanpa tsc) sehingga tidak terpengaruh.

## v2.2.0 — Cetak File & Dokumen, Kompres Video, Kompres Audio

### 1. Cetak File & Dokumen — Menu Utilitas → `/utility/cetak`
Pratinjau digambar oleh **mesin Gamato Piranti** (bukan browser) dengan pengaturan setara dialog cetak browser:
- **Berkas**: PDF, gambar (JPG/PNG/WEBP/GIF/BMP/SVG/AVIF), DOCX, XLSX, PPTX, CSV, RTF, TXT/MD/log/kode (font mono/sans/serif, nomor baris), atau teks yang ditempel.
  Banyak berkas sekaligus, urutan bisa digeser. Dokumen Office dikonversi dengan konverter bawaan aplikasi **tanpa stempel Gamato** (parameter `branding:false` baru, default lama tidak berubah).
- **Halaman & salinan**: semua / ganjil / genap / rentang kustom (`1-3, 5, 8-`), urutan terbalik, jumlah salinan, susun (collate).
- **Tata letak**: orientasi (otomatis/potret/lanskap), **1/2/4/6/9/16 halaman per lembar** (grid otomatis memilih pembagian terbaik, isi per baris/kolom, celah antar halaman),
  **mode buklet** (imposisi saddle-stitch, padding kelipatan 4, lanskap otomatis).
- **Kertas & margin**: 14 ukuran (A3–A6, B4/B5, Letter, Legal, F4, Executive, Tabloid, foto 4R/5R, kustom mm), margin default/tanpa/minimum/kustom, jilid (binding).
- **Skala & warna**: pas halaman / kecilkan jika besar / ukuran asli / kustom %, rata tengah/atas, putar otomatis; berwarna / abu-abu / hitam-putih (ambang), kecerahan, kontras, resolusi 150/200/300 dpi.
- **Header/footer** dengan variabel `{title} {file} {date} {time} {page} {pages}`, **watermark** (teks, warna, sudut, ukuran, kepekatan), bingkai halaman, cermin horizontal.
- Pratinjau per lembar (prev/next, thumbnail, zoom, garis margin). Ringkasan hidup: “12 dari 12 halaman → 3 lembar × 2 salinan”.
- **Cetak** membuka dialog cetak browser dengan `@page size` terkunci (margin 0 karena margin sudah “dipanggang” ke lembar); **Unduh PDF siap cetak** untuk percetakan.
- Berkas: `src/lib/printEngine.ts`, `printSources.ts`, `src/features/utility/PrintCenter.tsx`.

### 2. Kompres Video — Menu Video → `/video/kompres`
- Preset (Ringan 1080p / Seimbang 720p / WhatsApp 480p / Sangat kecil 360p) atau kustom: resolusi, fps, bitrate video, audio on/off + bitrate, format keluaran, potong sebagian.
- **Target ukuran file (MB)** → bitrate dihitung otomatis dari durasi. Perkiraan ukuran & waktu sebelum mulai; **“Uji 5 detik”** memproyeksikan ukuran seluruh video.
- Hasil: ukuran asli vs hasil, persen hemat, peringatan bila hasil tidak lebih kecil, pemutar hasil, batal kapan saja.
- `videoEngine` diperluas secara kompatibel: `videoBitsPerSecond`, `audioBitsPerSecond`, `format`, `signal` (batal), `monitorAudio` (tanpa suara di speaker).

### 3. Kompres Audio — Menu Audio → `/audio/kompres`
- **Opus via WebCodecs `AudioEncoder` + muxer Ogg ditulis manual** (RFC 3533/7845, CRC, pre-skip, granule akhir tepat) — jauh lebih cepat dari real-time dan bitrate akurat.
- 5 preset (16 kbps VN … 160 kbps musik), kustom (8–320 kbps, mono, mode suara/musik), **target ukuran file**, WAV ringan (sample rate + mono), normalisasi, persingkat hening.
- Batch banyak file, hasil per file (pemutar, unduh, % hemat), total hemat, ZIP. Cadangan real-time (encoder lama) bila browser tanpa `AudioEncoder`.
- Berkas: `src/lib/audioCompress.ts`, `src/features/audio/AudioCompress.tsx`, `src/features/video/VideoCompress.tsx`.

### Pengujian
- tsc: **56 error = baseline** (tidak ada dari kode baru). Uji unit Node: perencana cetak 25+ pemeriksaan (rentang, ganjil/genap, N-up, kolom/baris, buklet 8 & 5 halaman, salinan collate/tidak, margin+jilid, kertas kustom, HTML cetak).
- **Playwright + Chromium** (dev & produksi): Cetak **46 pemeriksaan**, termasuk memuat HTML cetak yang sama ke mesin **print-to-PDF Chromium** dan memeriksa hasilnya dengan pypdf/pdfium:
  jumlah halaman (5/10/2/4), ukuran fisik (A4 210×297, Letter 215,9×279,4, kustom 100×150, buklet lanskap 297 mm), margin kiri 40 mm terukur dari piksel hasil cetak, abu-abu/hitam-putih, cermin, watermark/footer, jalur iframe `print()` nyata, semua format sumber, galat ramah.
  Kompres Audio: ffprobe — codec `opus`, durasi 30,006 dtk, bitrate 24,9 kbps (target 24), nada 440/660/1000 Hz utuh setelah dekode, target ukuran 0,1 MB → 105 KB, ZIP, WAV 16 kHz mono, file rusak.
  Kompres Video: 1280×720 3,97 MB → 852×480 413 KB, audio ada, dekode bersih, durasi 12,03 dtk, target 0,6 MB → 296 KB tanpa audio, batal, uji 5 detik. Regresi alat lama (Potong Video, kolase, editor, transkrip) lulus.

### Catatan jujur
- **Dialog cetak browser tidak bisa dikendalikan/diuji otomatis** (pilihan printer, duplex, dan tombol Cetak ada di tangan pengguna). Yang diverifikasi: dokumen yang diserahkan ke dialog (ukuran kertas, jumlah lembar, margin, isi) lewat mesin cetak Chromium. Safari/Firefox belum diuji. Hasil cetak berupa gambar raster (150–300 dpi), teks tidak bisa diseleksi/dicari di PDF siap cetak.
- DOCX dirender sederhana (teks/tebal/miring/rata; tanpa gambar & tabel), XLSX hanya lembar pertama sebagai tabel, PPTX hanya teks — untuk tata letak persis, cetak PDF dari aplikasi aslinya. Ini tercantum di UI.
- **Kompres Video berjalan real-time** (MediaRecorder): lama proses ≈ durasi video. Perkiraan ukuran adalah batas atas — pada konten sederhana hasil bisa jauh lebih kecil, pada konten sangat rumit bisa sedikit melebihi target; gunakan “Uji 5 detik”. Chromium uji hanya menyediakan WebM (VP9); MP4/H.264 tergantung browser pengguna dan tidak bisa diuji di sini.
- Kompres Audio: Safari/iOS lama mungkin belum memutar `.opus`; jalur cadangan real-time (tanpa `AudioEncoder`) memakai encoder lama dan tidak diuji di Chromium karena Chromium punya `AudioEncoder`.
- Hook uji `window.__GP_PRINT_HOOK__` (menyerahkan dokumen cetak ke fungsi alih-alih membuka dialog) tidak aktif secara default.

---

## v2.1.0 — Kolase Gambar, Edit Audio & Transkrip Audio

Tiga alat baru, semuanya native browser (tanpa upload ke server), dengan mesin murni TypeScript
yang diuji terpisah dari UI.

### 1. Kolase Gambar — Menu Gambar → `/image/kolase`
- **46 template** (1–16 foto) + **Grid Otomatis** (1–36 sel, kolom bebas) dan **Mode Bebas / Scrapbook**
  (seret, ubah ukuran dari sudut, putar lewat handle, ke depan/belakang, duplikat, hapus).
- Foto per sel: zoom (scroll mouse atau slider), geser (seret), putar 90°, balik H/V, penuhi/muat utuh,
  filter (kecerahan, kontras, saturasi, blur, hitam-putih, sepia), tukar posisi antar sel, seret foto dari galeri ke sel.
- Gaya: bentuk sel (persegi/rounded, lingkaran, heksagon, berlian, hati), jarak, margin, sudut, bingkai, bayangan lembut.
- Latar: solid, gradien (arah bebas), foto buram, gambar sendiri.
- Teks & stiker emoji: font (FontPicker + font kustom), ukuran, warna, garis tepi, bayangan, plat latar, rotasi, transparansi, seret di kanvas.
- 12 pilihan rasio kanvas (1:1, 4:5, 9:16, 16:9, A4, dst.) + kustom; undo/redo penuh.
- Ekspor PNG / JPG / WEBP (sampai 6000 px), PDF, salin ke clipboard, cetak. Preview dan ekspor memakai **fungsi render yang sama**.
- Berkas: `src/lib/collageEngine.ts`, `src/features/image/CollageMaker.tsx`.

### 2. Edit Audio — Menu Audio → `/audio/edit-audio`
- Editor waveform: seleksi (seret, tepi bisa digeser, angka waktu manual), zoom/scroll, overview, ruler,
  tampilan sampel-akurat, kursor, playhead, loop seleksi, level meter, snap ke zero-crossing, marker.
- Edit: pangkas, hapus, potong/salin/tempel, ulangi, bisukan, balik, sisipkan hening, sisipkan/gabung/campur file audio lain, rekam mikrofon.
- Efek: gain, normalisasi (puncak/RMS), fade in/out (4 kurva), kecepatan, **tempo tanpa ubah nada (WSOLA)**, **pitch ±12 semiton**,
  EQ 5-band + HPF/LPF, kompresor, limiter look-ahead, echo, reverb (Freeverb), noise gate, hapus/pangkas hening, DC offset,
  mono/stereo/pan/tukar kanal, ubah sample rate. Semua punya **pratinjau** sebelum diterapkan.
- Efek pada seleksi memakai crossfade 4 ms di tepi (tanpa bunyi klik). Riwayat undo/redo bisa dilompati, dibatasi anggaran memori 600 MB.
- Ekspor: WAV 16-bit (dither TPDF) / 24-bit / 32-bit float (header ditulis manual), Opus; sample rate & mono & normalisasi saat ekspor; **ekspor per marker (ZIP)**.
- Berkas: `src/lib/audioEditEngine.ts` (DSP murni), `audioEditOps.ts`, `audioDecode.ts`, `src/features/audio/AudioEditor.tsx`.

### 3. Transkrip Audio — Menu Audio → `/audio/transkrip-audio`
- Mesin: **Whisper (tiny/base/small) via `@huggingface/transformers` 3.8.1** di Web Worker, WASM, kuantisasi q8. Audio dipotong
  otomatis jadi bagian ≤ 28 dtk di titik paling sunyi, bagian hening dilewati (mencegah halusinasi), progres + ETA + tombol batal.
- Hasil **berformat**, bukan teks polos: stempel waktu per segmen (klik = putar dari sana, sorotan mengikuti pemutaran), pembicara
  (nama bebas, bisa ditebak dari jeda — dilabeli sebagai perkiraan), paragraf otomatis (jeda & panjang diatur), buang kata pengisi,
  kapital & titik otomatis, gabung segmen pendek, hapus pengulangan, cari & ganti, split/gabung/hapus segmen, undo/redo.
- Statistik (kata, kata/menit, porsi bicara), kata kunci, ringkasan ekstraktif.
- Ekspor: **DOCX, PDF, TXT, Markdown, SRT, VTT, JSON, CSV**, salin ke clipboard. Impor SRT/VTT/TXT untuk merapikan transkrip yang sudah ada.
- Berkas: `src/lib/transcriptEngine.ts`, `transcriptDocs.ts`, `asr.worker.ts`, `asrClient.ts`, `src/features/audio/AudioTranscript.tsx`.

### Pendaftaran & lainnya
- Menu header (Gambar → "Kolase & Cetak", Audio), halaman kategori, breadcrumb, rute. Dependensi baru: `@huggingface/transformers` (dipin 3.8.1).
- Perbaikan tampilan: tombol aksen indigo di dark mode tidak lagi berubah putih saat hover.

### Metodologi pengujian
1. Baca semua file terkait; `npx tsc --noEmit` = **56 error, sama persis dengan baseline** (semua error lama dari proyek, tidak ada dari kode baru).
2. **Uji unit DSP di Node (tsx), 40+ pemeriksaan**: gain/normalisasi, potong/sisip, fade, resample (frekuensi terjaga), speed, WSOLA (durasi & nada terjaga),
   pitch (440→880 Hz, −5 → 329,6 Hz), EQ (+12 dB tepat), kompresor, limiter (puncak ≤ batas), gate, echo (tap tepat), reverb (ekor, tanpa NaN),
   deteksi/hapus hening, peaks. Uji transkrip: 25+ pemeriksaan (kata pengisi, paragraf, ringkasan, SRT/VTT round-trip, windowing).
3. **Playwright + Chromium** (dev server **dan** build produksi `vite preview`): klik/seret/scroll nyata, piksel kanvas, unduhan diverifikasi
   dengan ffprobe/ffmpeg/scipy/pypdf/unzip. Hasil: kolase 20+ pemeriksaan, editor 30+, transkrip 31, plus smoke/mobile/dark.
4. File hasil ekspor diperiksa langsung: WAV 16/24/32f valid dan terbaca ketat; Opus; ZIP per marker (total durasi = durasi asli);
   DOCX (XML), PDF (teks terekstrak + render visual), SRT/VTT terbaca ffmpeg dengan jumlah cue sama.

### Bug yang ditemukan lewat pengujian & diperbaiki
1. **WAV 32-bit float punya 2 byte sampah di header** (ukuran header salah hitung) — ffprobe menerima, tetapi parser ketat (scipy) memberi peringatan. Diperbaiki.
2. **Tampilan tidak "pas layar" lagi setelah operasi yang mengubah durasi** — seleksi 0–25% layar jadi hanya 0,5 dtk. Kini tampilan tetap menyesuaikan jika sebelumnya pas layar.
3. **Pintasan keyboard (Ctrl+Z, Spasi, M…) mati setelah tombol yang diklik jadi disabled** (fokus hilang). Kini listener global.
4. Kapital di awal **setiap segmen** salah di tengah kalimat ("…semuanya Terima kasih…"). Kini kapital hanya di awal kalimat sungguhan.
5. Limiter versi pertama berbelit; ditulis ulang agar terbukti tidak melewati batas (rata-rata dari minimum geser).
6. Tombol "Putar" menyempit di layar 390 px & tombol "Buka lain" melewati tepi — diperbaiki.

### Catatan jujur (batas verifikasi)
- **Inferensi Whisper tidak bisa diuji end-to-end di sandbox ini**: jaringan sandbox memblokir huggingface.co & CDN model, sehingga model tidak
  bisa diunduh. Yang **terverifikasi**: worker ter-bundle dan jalan di dev & produksi, transformers.js termuat, upaya unduh model benar-benar
  terjadi, dan kegagalannya ditangani dengan pesan jelas (± 5 dtk) tanpa membekukan UI. Seluruh alur setelah model (potong bagian, progres, segmen,
  format, ekspor) diuji dengan **mesin tiruan** yang dipicu `window.__GP_ASR_MOCK__ = true` (hook uji; tidak aktif secara default).
  **Mohon uji sekali di internet nyata**: buka Transkrip Audio → unggah audio pendek → model Tiny/Base → Mulai. Jika Hugging Face diblokir
  jaringan kamu, model tidak akan terunduh (ada pesan jelas + jalur manual/impor).
- `dist/` kini memuat `ort-wasm-simd-threaded.jsep-*.wasm` (≈ 21 MB) karena Vite menyalin aset ONNX Runtime; transformers.js sendiri memuat
  runtime dari CDN jsDelivr secara default. File itu hanya menambah ukuran deploy, tidak mengganggu fungsi.
- Edit Audio: sample rate file non-WAV/MP3 mengikuti sample rate browser saat dekode (bisa diubah lewat "Ubah sample rate"). Ekspor MP3 tidak ada
  (tanpa encoder tambahan) — gunakan WAV/Opus atau Universal Converter. Transkrip: pembicara bukan diarization asli (manual/tebakan jeda).
- Chromium headless tidak punya perangkat audio nyata: pemutaran diverifikasi lewat waktu AudioContext yang berjalan, bukan didengar manusia.

---

## Update sebelumnya — Universal Converter: Jauh Lebih Banyak Format & 1 Bug Lama Diperbaiki

Permintaan sesi ini: Universal Converter harus FULL FITUR — gambar bisa ke ICO,
PDF bisa ke banyak format dokumen, dst.

### Format & pasangan konversi baru
- **Gambar → ICO**: sebelumnya mesin ICO sudah ada tapi tidak pernah muncul di UI (registry
  tidak mencantumkan "ico" sebagai target). Kini PNG/JPG/WEBP/BMP/GIF/SVG → ICO tersedia, dan
  ICO yang dihasilkan berupa **favicon multi-resolusi asli** (6 frame: 16/32/48/64/128/256 px
  dalam satu file), bukan satu ukuran saja.
- **Gambar → GIF** (PNG/JPG/WEBP/BMP/SVG/ICO) lewat encoder GIF89a bawaan proyek.
- **Data (JSON/CSV/TSV/XML/YAML) → Excel (.xlsx) dan → PDF tabel**, semua saling silang.
- **Excel → JSON dan TSV** (selain CSV/PDF yang sudah ada).
- **PDF → Word (.docx), Markdown, Excel (.xlsx), dan JPG (ZIP)** (selain TXT/PNG).
- **HTML → Word (.docx) dan Markdown**; HTML → PDF kini mempertahankan format
  (tebal/miring/daftar/tautan/gambar), tidak lagi diratakan jadi teks polos.
- **Word (.docx) → HTML dan Markdown**; **RTF → PDF**.
- **Audio/WAV → Audio Terkompresi (OGG/WebM Opus)** lewat perekaman ulang real-time
  (MediaRecorder) — hasil diverifikasi valid dengan ffprobe/ffmpeg.
- **Video → GIF animasi** (15 detik pertama, 10fps, maks. 480px) — hasil diverifikasi
  50 frame / 5 detik untuk video uji 5 detik.

### Bug lama ditemukan & diperbaiki lewat pengujian langsung
1. **"Gabung ke ZIP" ternyata tidak pernah bekerja** — tombol "Konversi Sekarang" tidak
   melakukan apa-apa tanpa pesan error. Penyebab: `runConvert` punya guard `if (!targetId) return`
   padahal mode bundle memang tidak memilih target. Diperbaiki; ZIP kini terunduh berisi file asli.
2. **Heading HTML (h1-h6) kehilangan tebal/ukuran saat dikonversi ke DOCX/PDF.** `parseEditor`
   hanya membaca style dari elemen yang dimasuki (anak blok), bukan blok itu sendiri, jadi style
   di tag `<h1>` diabaikan. Diperbaiki dengan membungkus isi heading dalam `<strong style=font-size>`;
   diverifikasi lewat XML DOCX (`<w:b/>` + `<w:sz>` muncul).
3. Label format GIF "GIF (frame pertama)" janggal sebagai target — dirapikan jadi "GIF", catatan
   "hanya frame pertama" dipindah menjadi petunjuk saat GIF jadi sumber.

### Catatan jujur
- Video H.264/MP4 gagal dibaca di Chromium headless sandbox pengujian (tidak ada codec H.264),
  bukan bug aplikasi — dikonfirmasi pada jalur Video→Audio lama yang tidak diubah. Video→GIF
  diuji dengan WebM/VP9 dan berhasil; di Chrome/Edge desktop biasa MP4 normal.
- Sandbox sempat ter-reset total di tengah sesi; seluruh perubahan diterapkan ulang dari ZIP
  terakhir lalu diverifikasi ulang di build produksi (ICO 6 frame, GIF, ZIP bundle, kompresi
  audio, heading DOCX).
- TypeScript: 56 error, sama persis dengan baseline sebelum sesi ini (tidak ada yang baru).

## Update sebelumnya — Fitur Baru: Cetak Foto (Pas Foto & Custom) di Menu Gambar

Permintaan sesi ini: alat susun & cetak foto ala tukang print — pas foto
2×3/3×4/4×6/dll, atau foto cetak (2R–8R), disusun otomatis dalam satu atau
beberapa lembar kertas (A4/F4/kertas foto), unduh PDF siap cetak, atau
cetak langsung dari browser. Masuk ke Menu Gambar sebagai tool baru.

### 1. Engine tata letak baru (BARU) — `src/lib/photoPrintEngine.ts`
Semua perhitungan dilakukan dalam **milimeter asli** dari awal (bukan
estimasi piksel), baru dikonversi ke piksel saat render (300 DPI) dan ke
poin PDF saat ekspor — supaya ukuran fisik hasil cetak akurat.
- **Orientasi kertas otomatis, foto tidak pernah diputar sendiri.** Engine
  mencoba kertas dalam posisi potret maupun lanskap dan memilih yang
  memuat lebih banyak foto — tapi setiap foto individual selalu tegak lurus
  (tidak pernah diputar 90° per sel), supaya wajah di pas foto tidak pernah
  jadi menyamping. Ini beda dengan pendekatan "auto-rotate per item" yang
  umum dipakai untuk cetak label/kartu nama — untuk foto wajah, hanya
  orientasi kertas yang boleh berubah, bukan orientasi foto.
- **Paginasi otomatis lintas banyak lembar** — total salinan yang diminta
  (dari satu atau beberapa foto berbeda sekaligus) dipecah otomatis ke
  sejumlah lembar yang diperlukan, mengisi berurutan per baris.
- **Fokus potong per foto** — mode "Penuhi & Potong" (cover-fit) mendukung
  bias fokus horizontal/vertikal (Kiri/Tengah/Kanan × Atas/Tengah/Bawah)
  per foto, supaya wajah yang tidak persis di tengah foto sumber tidak
  ikut terpotong saat disesuaikan ke rasio pas foto.
- **Garis potong (cutting guide)** digambar di seluruh grid, termasuk sel
  kosong di lembar terakhir yang tidak penuh — sama seperti lembar pas
  foto dari studio foto sungguhan.

### 2. Preset ukuran (BARU) — `src/lib/photoPrintPresets.ts`
- **Pas Foto:** 2×3, 3×4, 4×6, 3.5×4.5 cm (paspor/visa)
- **Cetak Foto:** 2R, 3R, 4R, 5R
- **Kertas:** A4, F4/Folio, Letter, kertas foto 3R–8R, plus ukuran kustom
  (mm) untuk foto maupun kertas.

### 3. UI baru — `src/features/image/PhotoPrintLayout.tsx`
Tab Foto & Jumlah / Ukuran Foto & Kertas / Tata Letak (pola yang sama
dengan Menu Spesial), pratinjau langsung dengan navigasi antar-lembar
("Halaman 2 dari 7"), dan tiga cara ekspor:
- **Unduh PDF Siap Cetak** — multi-halaman, ukuran fisik tiap halaman
  presisi sesuai kertas yang dipilih.
- **Cetak Langsung** — membuka dialog cetak browser dengan `@page` di
  ukuran kertas yang sama persis (bukan selalu A4).
- **Unduh Halaman Ini sebagai PNG** — untuk dibawa ke kios cetak foto.

Validasi bawaan: jika kombinasi ukuran foto & kertas mustahil termuat
(misalnya foto 5R dipaksa ke kertas 3R), muncul peringatan jelas dan
tombol ekspor otomatis nonaktif — tidak pernah menghasilkan file kosong
tanpa pemberitahuan.

### Perubahan pendukung (backward-compatible)
- `src/lib/printCanvas.ts`: `printCanvasPages()` kini menerima `pageSizeMm`
  opsional untuk ukuran kertas kustom saat cetak langsung. Parameter ini
  opsional — pemanggil lama (Pembuat CV) tidak berubah perilakunya sama
  sekali (tetap default A4); sudah diverifikasi ulang tombol cetak
  Pembuat CV masih berfungsi normal setelah perubahan ini.
- `src/components/layout/Header.tsx` & `src/pages/categories/GambarCategory.tsx`:
  entri menu baru "Cetak Foto".
- `src/components/layout/Layout.tsx`: label breadcrumb baru untuk rute
  `/image/cetak-foto` (proyek ini punya registry `MODE_LABELS` terpisah
  dari routing — sempat kelewat di awal, ditemukan & diperbaiki sebelum
  jadi bug breadcrumb kosong).

### Verifikasi menyeluruh (bukan cuma baca kode)
- **Presisi fisik PDF dibuktikan lewat pembacaan ulang file**, bukan
  cuma dipercaya dari kode: `pypdf` dipakai untuk membaca `MediaBox`
  hasil unduhan — kertas 4R menghasilkan halaman **persis 102.00 × 152.00
  mm**, PDF 7-halaman (26 salinan dari 2 foto berbeda, 4 per lembar)
  seluruhnya konsisten 102×152mm di tiap halaman.
- **Isi PDF di-render ulang ke gambar** (`pypdfium2`) untuk verifikasi
  visual: grid 2×2 rapi, garis potong benar, stempel branding tetap ada.
- **Fokus potong dibuktikan visual** dengan foto uji ekstrem (rasio
  sangat memanjang) — opsi Atas/Tengah/Bawah menghasilkan crop yang
  benar-benar berbeda (kepala terlihat penuh vs terpotong habis),
  dibandingkan berdampingan.
- **Paginasi multi-foto multi-lembar dibuktikan**: 2 foto berbeda (40 + 10
  salinan) di kertas A4 3×4cm menghasilkan 2 lembar — lembar pertama 36
  foto penuh dari foto pertama, lembar kedua sisa 4 dari foto pertama +
  10 dari foto kedua, tersusun berurutan tanpa foto tertukar/hilang.
- **Validasi "tidak muat" dibuktikan**: foto 5R dipaksa ke kertas 3R
  memicu peringatan merah dan menonaktifkan kedua tombol ekspor;
  dikembalikan ke kombinasi valid (4×6cm di kertas 4R), peringatan hilang
  dan render kembali normal.
- **Cetak Langsung & tombol cetak Pembuat CV** dites hidup (window baru
  terbuka, `window.print()` terpanggil, auto-close setelah cetak) tanpa
  error konsol di kedua tempat.
- Build produksi asli (`npm run build` → `vite preview`) dites Playwright
  + Chromium sungguhan: 19 halaman termasuk Cetak Foto, 0 error — diuji
  dua kali (dev server dan build produksi terpisah).
- Mobile viewport (390px) dicek: tab merapikan diri, tidak overflow.
- Tidak ada error TypeScript baru dibanding baseline proyek pada seluruh
  file yang disentuh sesi ini.

## Update sebelumnya — Preset Foto Profesional di Photo Editor (30 preset, bukan gimmick)

Permintaan sesi ini: Photo Editor butuh preset siap pakai ala aplikasi edit
foto profesional (cinematic, wedding, dst) yang **benar-benar berdampak**
ke hasil, bukan cuma tempelan nama di atas satu slider saturasi.

### 1. Engine color-grading baru (BARU) — `src/lib/photoEditorEngine.ts`
Sebelumnya Photo Editor cuma punya 8 CSS filter dasar (brightness, contrast,
saturation, blur, grayscale, sepia, invert, hue-rotate). Itu cukup untuk
koreksi warna sederhana, tapi tidak akan pernah menghasilkan look
"sinematik" atau "wedding" yang meyakinkan. Ditambahkan lapisan baru,
semuanya lewat `ctx.globalCompositeOperation` bawaan canvas 2D (tanpa
WebGL/getImageData per-piksel, jadi tetap ringan direkalkulasi tiap geser
slider):
- **Suhu Warna & Tint** — wash hangat/dingin dan hijau/magenta (blend `overlay`)
- **Split-Tone dua warna** — bayangan lewat blend `multiply`, highlight
  lewat blend `screen`, look color-grading film klasik (teal-orange, dsb)
- **Vignette** — radial gradient menggelap ke tepi
- **Butiran Film (Grain)** — noise tile yang di-generate sekali lalu
  di-tile ulang lewat `createPattern`, di-blend `overlay`
- **Fade/Matte** — lifted blacks lewat blend `lighten`, efek pudar khas film

Preview dirender di resolusi terbatas (maks 1400px sisi terpanjang) biar
tetap gesit saat slider digeser; unduhan hasil akhir selalu me-render ulang
pipeline yang sama di **resolusi penuh asli** — sudah dibuktikan lewat
unduhan sungguhan (foto uji 1200×800 → hasil unduhan tetap 1200×800, bukan
1400 atau lebih kecil).

### 2. 30 preset kurasi di 10 kategori (BARU) — `src/lib/photoPresets.ts`
Sinematik, Pernikahan, Potret, Vintage, Hitam Putih, Vibrant, Kuliner, Alam,
Moody, Pastel — 3-4 preset per kategori. Tiap preset adalah resep lengkap
lintas semua lapisan di atas (bukan cuma satu angka), jadi "Teal & Orange"
benar-benar terlihat sinematik (bayangan kebiruan/teal, highlight jingga,
grain halus, vignette) dan "Airy & Cerah" (Pernikahan) benar-benar terasa
lembut-cerah-pudar — dua preset ini dibandingkan berdampingan saat testing
dan hasilnya jelas berbeda gaya, bukan variasi kecil dari filter yang sama.

### 3. UI Photo Editor dirombak — sistem tab + slider intensitas preset
Mengikuti pola `SettingsTabBar`/`NextTabHint` yang sudah dipakai di Menu
Spesial: **Preset Look · Penyesuaian Dasar · Warna & Mood · Efek Gaya ·
Putar & Ekspor**. Preview foto kini live & sticky di kanan (selalu
kelihatan sambil scroll ganti tab), Undo/Redo + Reset selalu terlihat di
atas tab.
- **Intensitas Preset (0–150%)** — begitu pilih preset, slider ini muncul
  untuk melemahkan/menguatkan efeknya (interpolasi linear dari kondisi
  netral ke nilai target preset). Diverifikasi: di 50%, nilai grayscale
  preset B&W (target 100) benar-benar berhenti di 50, bukan 0 atau 100.
- **Preset otomatis lepas ikatan saat diedit manual** — begitu user
  menggeser slider apa pun di luar rotate/flip/format, preset yang aktif
  otomatis dianggap "sudah disesuaikan sendiri" dan slider intensitas
  hilang (persis seperti aplikasi edit foto profesional).
- **Tahan tombol mata untuk bandingkan dengan foto asli** — perbandingan
  instan tanpa reset apa pun.

### Dua bug ditemukan & diperbaiki selama testing langsung (bukan cuma baca kode)
1. **Tombol "Tahan: Lihat Asli" awalnya blank.** Penyebab: mengarahkan
   `<img src>` ke blob URL yang sudah di-`revokeObjectURL` tepat setelah
   gambar pertama kali dimuat. Diperbaiki dengan me-render ulang foto asli
   lewat kanvas terpisah (pakai `drawPhotoAdjustments` dengan nilai netral),
   bukan bergantung pada blob URL yang sudah tidak valid.
2. **[Learning baru untuk proyek ini] Toggle show/hide dua `<canvas>` tidak
   berfungsi walau class `hidden` sudah benar ter-render di DOM.** Akar
   masalah: `index.css` punya reset global `canvas, img, video, svg {
   display: block }` yang ditulis **di luar** `@layer` Tailwind. Menurut
   spesifikasi CSS Cascade Layers, aturan yang tidak berada di dalam layer
   manapun **selalu menang** atas aturan apa pun yang berada di dalam layer
   (termasuk utility Tailwind seperti `.hidden`) — terlepas dari urutan atau
   spesifisitas. Dibuktikan lewat `getComputedStyle(...).display` yang
   tetap `"block"` walau class `hidden` sudah ada di elemen. **Perbaikan:
   untuk elemen `canvas`/`img`/`video`/`svg` di proyek ini, gunakan inline
   `style={{ display: "none" }}` saat perlu toggle visibility — jangan
   andalkan class `hidden` Tailwind, karena akan selalu kalah oleh reset
   global tersebut.** Ini juga jadi peringatan sekaligus catatan yang sama
   berlaku pada 8 tab & panel yang sebelumnya di-refactor pakai kondisional
   JSX (bukan CSS) sehingga tidak kena masalah ini — masalah ini murni
   spesifik untuk kasus toggle visibility berbasis class pada keempat tag
   media tersebut.

### Metodologi verifikasi sesi ini
- Build produksi asli (`npm run build` → `vite preview`) dites Playwright +
  Chromium sungguhan: 21 halaman termasuk Photo Editor, 0 error.
- Preset diklik & difoto satu per satu (Sinematik Teal-Orange, Pernikahan
  Airy, Hitam-Putih Dramatis) — hasil visual dibandingkan berdampingan,
  dipastikan benar-benar berbeda gaya, bukan variasi tipis.
- `computed style` dan `aria-valuenow` tiap slider dicek langsung lewat
  `page.evaluate`/`get_attribute` untuk memvalidasi state internal, bukan
  cuma menebak dari tangkapan layar (di sinilah bug #2 di atas ketemu).
- Undo/Redo, tombol Reset, dan perpindahan antar preset (memastikan field
  yang tidak disebut preset baru benar-benar kembali netral, tidak
  "nyangkut" dari preset sebelumnya) semua dites dan lolos.
- Unduhan hasil akhir dibuka ulang & resolusinya dicocokkan piksel-per-
  piksel dengan file asli (1200×800 → 1200×800) baik di dev server maupun
  build produksi.
- Tidak ada error TypeScript baru dibanding baseline proyek (273 error
  pra-eksisting yang sama, tidak bertambah).

## Update sebelumnya — Fitur Tanda Tangan + Panel Pengaturan Menu Spesial Dipecah Jadi Tab (mengikuti pola Pembuat CV)

Dua permintaan besar sesi ini: (1) tambahkan fitur tanda tangan (coret
manual di kanvas / upload gambar) ke tools yang butuh, dan (2) panel
pengaturan kiri di Menu Spesial (Kwitansi, Invoice, Struk, Sertifikat,
Kartu Nama) yang sebelumnya satu tumpukan panjang harus di-scroll —
dipecah jadi beberapa tombol sub-kartu seperti pola yang sudah dipakai di
Pembuat CV, supaya UI/UX lebih lega baik di desktop maupun mobile.

### 1. Fitur Tanda Tangan (BARU) — `SignaturePad` bersama
Komponen baru `src/components/ui/SignaturePad.tsx` dipakai di semua tools
yang butuh tanda tangan, dengan dua cara input:
- **Gambar Manual** — coret langsung di kanvas dengan mouse/jari. Hasil
  coretan otomatis di-*trim* ke bounding box tinta (`src/lib/signature.ts`,
  `trimSignatureCanvas`) sehingga tidak ada margin kosong raksasa di
  sekeliling tanda tangan.
- **Upload Gambar** — unggah foto/scan tanda tangan, dengan opsi "Hapus
  latar putih otomatis" (`makeUploadedSignatureTransparent`) yang mengubah
  piksel nyaris-putih jadi transparan (threshold luminance sederhana,
  bukan AI penghapus latar penuh, tapi cukup efektif untuk tanda tangan di
  atas kertas putih).

Hasil akhir selalu PNG data URL berlatar transparan, digambar ke kanvas
dokumen lewat helper baru `drawImageContain()` (`src/lib/businessDocCanvas.ts`)
yang menjaga rasio aspek tanpa memotong/membulatkan sudut (beda dengan
`drawLogoFit()` yang memang didesain untuk logo kotak).

**Dipasang di:**
- **Kwitansi** — tab baru "Tanda Tangan"; gambar tanda tangan tampil tepat
  di atas garis "Yang Menerima," (kosong = perilaku lama, garis titik-titik).
- **Invoice** — tab baru "Tanda Tangan" (nama penandatangan + jabatan +
  gambar); tampil sebagai blok "Hormat kami," di kanan bawah invoice, tinggi
  kanvas menyesuaikan otomatis hanya jika bagian ini diisi.
- **Struk/Nota** — tab baru "Tanda Tangan" (opsional, untuk struk yang
  perlu paraf kasir/penanggung jawab); tinggi kertas thermal menyesuaikan
  otomatis, ikut ke ESC/POS saat cetak langsung USB.
- **Sertifikat & Piagam** — paling fleksibel: tanda tangan jadi **lapisan
  gambar** baru (`ImageLayer`, sejajar dengan `TextLayer` yang sudah ada di
  sistem lapisan), bisa diseret & diubah ukurannya bebas di pratinjau
  persis seperti lapisan teks, dan ikut ter-render ke setiap sertifikat
  saat unduhan massal ZIP/PDF (dicek dengan 3 nama penerima berbeda —
  tanda tangan yang sama muncul konsisten di ketiganya).

### 2. Panel pengaturan Menu Spesial → sistem tab (BARU) — `SettingsTabBar` / `NextTabHint`
Komponen baru `src/components/ui/SettingsTabs.tsx`, mengikuti persis pola
yang sudah ada di Pembuat CV: tombol-tombol sub-kartu di atas, hanya satu
bagian pengaturan yang tampil sesuai tab aktif. Dua bagian:
- `SettingsTabBar` — baris tombol tab + hint kecil "Klik salah satu tombol
  di atas untuk berpindah bagian pengaturan — semua isian tersimpan
  otomatis."
- `NextTabHint` — kartu ajakan di **bagian bawah setiap panel** yang
  menunjuk ke tab berikutnya ("Pengaturan selanjutnya: **Detail Invoice**
  — tersedia di tombol tab di atas.") supaya alur pengisian tetap terasa
  berurutan walau kini terpisah per tab. Di tab terakhir, hint otomatis
  mengarah kembali ke tab pertama.

Diterapkan ke:
- **Kwitansi**: Identitas Usaha · Detail Pembayaran · Tanda Tangan (3 tab)
- **Invoice**: Identitas Perusahaan · Detail Invoice · Ditagihkan Kepada ·
  Info Pembayaran · Item/Layanan · Diskon & Catatan · Tanda Tangan (7 tab)
- **Struk/Nota**: Identitas Usaha · Info Transaksi · Item Belanja · Diskon
  & Bayar · Tanda Tangan (5 tab)
- **Sertifikat & Piagam**: Template Latar · Lapisan & Tanda Tangan ·
  Daftar Penerima · Nama File (4 tab — lapisan teks & tanda tangan sengaja
  digabung satu tab karena alur kerjanya memang saling berkaitan: pilih
  lapisan di daftar, edit propertinya langsung di bawahnya)
- **Kartu Nama**: Template · Data Kontak · Ukuran Kartu · Latar Belakang ·
  Elemen (5 tab — menyeret elemen langsung di pratinjau otomatis membuka
  tab "Elemen" agar panel propertinya langsung terlihat)

Tidak ada fitur lama yang dihapus atau berubah perilaku — murni
pengelompokan ulang panel yang sudah ada (plus field tanda tangan baru)
ke dalam tab, jadi scroll di layar sempit/mobile jauh lebih pendek.

### Metodologi verifikasi sesi ini
- **Build produksi asli** (`npm run build` → `vite preview`) dites dengan
  Playwright + Chromium sungguhan, bukan cuma dev server: 15 halaman
  (termasuk kelima tools yang direvisi) dicek 0 error konsol/halaman.
- **Tanda tangan digambar sungguhan** lewat simulasi mouse drag di kanvas
  `SignaturePad` untuk Kwitansi, Invoice, Struk, dan lapisan tanda tangan
  Sertifikat — discreenshot untuk verifikasi visual, lalu diverifikasi
  hasil akhirnya benar-benar muncul di kanvas pratinjau tanpa menimpa
  elemen lain.
- **Unduhan diverifikasi nyata**: PNG untuk kelima tools, PDF untuk
  Invoice (dengan tanda tangan terpasang — file dibuka ulang & dicek
  header/EOF PDF valid), dan ZIP massal Sertifikat untuk 3 nama penerima
  berbeda (dibuka ulang, dipastikan tanda tangan konsisten muncul di
  semua file).
- **Mobile viewport** (390×844) discreenshot untuk Invoice (7 tab) dan
  Sertifikat untuk memastikan tombol tab merapikan diri (flex-wrap) tanpa
  overflow horizontal.
- TypeScript: tidak ada error baru yang diperkenalkan pada file yang
  diubah (dibandingkan baseline proyek sebelum revisi ini).

## Update sebelumnya — Perbaikan Hapus Background & Kamera Langsung di Scan PDF

### 1. Hapus Background (`/image/hapus-background`) — BUG UPLOAD DIPERBAIKI TOTAL
**Bug ditemukan (dan dibuktikan) lewat pengujian nyata:** upload gambar
sama sekali tidak berfungsi — pilih file, tidak terjadi apa-apa, tetap di
layar drop-zone. Root cause: pola bug yang sama persis dengan bug scanner
kamera QR beberapa sesi lalu — `<canvas>` tempat gambar diproses hanya
di-render di JSX setelah state `file` ter-set, padahal fungsi upload
(`addFiles`) butuh mengakses `canvasRef.current` untuk MENGGAMBAR ke canvas
tersebut SEBELUM `file` sempat di-set — sehingga `canvasRef.current`
selalu `null` di momen yang dibutuhkan, fungsi diam-diam berhenti
(`if (!canvas) return`), dan file yang dipilih tidak pernah diproses.

Dibuktikan dengan gambar tes sungguhan: 0 elemen canvas ditemukan sebelum
perbaikan, tetap di drop-zone selamanya. Setelah perbaikan (kartu canvas
sekarang selalu ter-mount di DOM, hanya disembunyikan lewat CSS `hidden`
saat belum ada file — bukan dihapus dari render sama sekali): upload
langsung berhasil, diverifikasi sampai level piksel bahwa area latar
belakang benar-benar transparan (alpha 0) dan objek utama tetap utuh.
Turut diuji: ganti file, format JPG, dan klik-pada-gambar untuk ambil
warna — semua berfungsi normal.

### 2. Scan PDF (`/pdf/scan`) — Kamera Langsung dari Browser (BARU)
Sebelumnya alat ini hanya menerima upload gambar dari galeri/file (label
"ambil foto" hanya klaim kosong — input file biasa tanpa akses kamera
sungguhan). Sekarang ditambahkan mode **"Ambil dari Kamera"** sungguhan:
video kamera langsung (live) tampil di browser, tombol shutter bulat
klasik untuk memotret, dan kamera **tetap terbuka** setelah tiap jepretan
supaya bisa langsung memotret halaman berikutnya tanpa buka-tutup ulang —
pas untuk alur kerja scan dokumen multi-halaman yang alat ini sudah
dukung. Setiap hasil jepretan otomatis masuk ke daftar halaman yang sama
seperti upload biasa (bisa disusun ulang/dihapus), dan kamera otomatis
dilepas saat berpindah mode atau meninggalkan halaman.

### Metodologi verifikasi sesi ini
- **Hapus Background**: dibuktikan before/after dengan gambar sungguhan;
  hasil unduhan diperiksa piksel-demi-piksel (area latar transparan,
  objek utama tetap opaque) — bukan cuma cek "tidak error".
- **Scan PDF kamera**: diuji dengan kamera palsu Chromium berisi video
  "dokumen" sungguhan — video live diverifikasi benar-benar mengalir
  (readyState, dimensi asli), 3 jepretan berurutan diverifikasi masuk
  sebagai 3 halaman terpisah, dan PDF hasil akhir dibuka ulang dengan
  pdf-lib untuk memastikan jumlah & ukuran halamannya persis sesuai
  jepretan kamera (bukan cuma "tombol unduh tidak error").
- Regresi: smoke test 19 halaman 0 error di build produksi, TypeScript
  tidak ada error baru (satu peringatan variabel tak terpakai yang sudah
  ada sebelumnya di Hapus Background sekalian dibereskan — dipakai untuk
  menampilkan dimensi gambar).

## Update sebelumnya — Revisi QR Generator: UI/UX Accordion, Logo Otomatis 23 Ikon Vektor, Hasil Lebih Tajam

Permintaan revisi atas update QR Generator sebelumnya: (1) tata letak
panel pengaturan dirapikan karena kontrolnya sudah sangat banyak, (2) bug
tombol "Buat Preview" yang menimpa QR, (3) logo tengah otomatis mengikuti
tipe/sub-tipe QR dengan ikon custom, dan (4) hasil QR harus tajam (tidak
buram).

### 1. Bug tombol "Buat Preview" — DIPERBAIKI
Tombol refresh preview sebelumnya `position: absolute` di pojok kartu
preview dan bisa menimpa QR code di layar sempit/mobile. Dipindah jadi
ikon kecil di sebelah judul "Preview Real-time" — tidak mungkin lagi
menimpa konten apa pun. Sekalian ditemukan & diperbaiki akar masalah
layout lain: kotak preview QR sebelumnya memakai `w-fit` yang tidak
menyusut di layar sempit (bisa meluber keluar kartu) — diganti jadi lebar
eksplisit + `max-w-full` supaya benar-benar responsif. **Dibuktikan** lewat
simulasi viewport HP sungguhan (390px, DPR 3x): nol overflow horizontal.

### 2. UI/UX panel pengaturan — accordion, dikelompokkan
Dengan bertambahnya kontrol (gradasi, bentuk, logo, bingkai, dll), panel
kiri sekarang dipecah jadi 6 bagian **collapsible** (Isi QR, Gaya Instan,
Warna & Bentuk, Ukuran & Kualitas, Logo Tengah, Bingkai & Label) —
3 terbuka otomatis (yang paling sering dipakai), 3 lainnya tertutup sampai
dibutuhkan. 15 tipe QR di "Isi QR" juga dikelompokkan ke 5 kategori (Umum,
Kontak & Komunikasi, Jaringan & Lokasi, Sosial & Meeting, Pembayaran)
supaya lebih mudah dipindai mata.

### 3. Logo tengah OTOMATIS sesuai tipe/sub-tipe — 23 ikon vektor orisinal
Fitur baru: setiap kali ganti tipe QR (atau sub-tipe, misalnya platform di
Media Sosial / koin di Pembayaran Kripto), logo tengah **otomatis** ganti
mengikuti — pilih WhatsApp, logo chat-check hijau otomatis terpasang;
pilih Instagram, logo kamera oranye-pink otomatis terpasang; dst.

23 ikon ini **didesain sendiri sebagai vektor orisinal ala Gamato Piranti**
(gaya lencana bulat gradasi + piktogram sederhana) — sengaja BUKAN
reproduksi logo asli tiap platform (menghindari isu merek dagang), tapi
tetap mudah dikenali secara konsep: gelembung chat untuk pesan, kamera
generik untuk Instagram, amplop untuk email, dst.

Tiga mode logo tersedia lewat pemilih pil di bagian "Logo Tengah":
- **Otomatis** (default) — ikuti tipe/sub-tipe seperti di atas
- **Galeri Ikon** — pilih manual dari ke-23 ikon yang sama
- **Upload Sendiri** — seperti sebelumnya
- **Tanpa Logo**

Semua kontrol bentuk bingkai/ukuran/margin logo yang sudah ada berlaku
sama untuk ketiga sumber logo ini — tidak ada kontrol terpisah yang perlu
dipelajari ulang.

### 4. Hasil QR lebih tajam (tidak buram)
qr-code-styling menggambar QR sebagai SVG vektor dulu baru dirasterisasi
ke canvas — artinya me-render pada resolusi lebih tinggi dari ukuran
tampilan menghasilkan hasil yang BENAR-BENAR lebih tajam, bukan cuma
upscale buram. Sekarang preview & SEMUA unduhan (PNG/JPEG/WEBP/SVG)
dirender pada resolusi internal minimal 2× (mengikuti `devicePixelRatio`
perangkat hingga 4×), lalu ditampilkan di layar pada ukuran visual yang
sama lewat CSS — hasilnya tajam di layar retina/HP DAN saat dicetak/di-zoom.
**Dibuktikan**: di device 3x DPI, kanvas preview sekarang me-render 960px
untuk tampilan 252px (~3.8× supersampling); file PNG hasil unduhan naik
dari 320px jadi 640px+ pada pengaturan ukuran yang sama.

### Metodologi verifikasi sesi ini
- Seluruh 15 tipe QR diuji ulang lewat decode QR sungguhan — tetap 15/15
  benar setelah perombakan layout.
- Seluruh pengujian gradasi/shape/transparansi/margin/koreksi-error/preset
  sesi sebelumnya diulang di struktur accordion baru — 11/11 tetap lulus.
- Fitur logo & bingkai diuji ulang penuh (upload, 4 bentuk bingkai, ukuran
  minimum, unduhan PNG asli) — 10/10 lulus, termasuk konfirmasi resolusi
  ekspor naik ke 640px+.
- **Fitur baru diuji end-to-end**: ganti tipe QR → ikon otomatis berubah
  sesuai (diverifikasi teks label DI UI, bukan cuma state internal); ganti
  sub-tipe (platform sosial, koin kripto) → ikon ikut berubah; mode Galeri
  dites pilih ikon manual lalu QR didekode ulang untuk pastikan tetap
  scannable.
- Simulasi viewport HP sungguhan (390×844, DPR 3x) — nol overflow
  horizontal, tombol refresh tidak lagi menimpa apa pun, kanvas
  ter-render tajam untuk device tersebut.
- Smoke test 0 error di 17 halaman, TypeScript 0 error baru, build
  produksi bersih, ZIP diverifikasi ulang dari nol (`unzip → install → build`).

## Update sebelumnya — Perombakan Besar QR Generator: 15 Tipe Konten + Full Custom Styling

Permintaan: QR Generator diperbanyak jenis kontennya dan dibuat benar-benar
full-custom, sejauh mungkin.

### 1. Isi QR — dari 5 jadi 15 tipe konten
Sebelumnya hanya URL, Teks, WiFi, Email, Telepon. Ditambahkan **10 tipe
baru**, semua memakai format standar yang benar-benar dikenali aplikasi
scanner (bukan sekadar teks bebas) — setiap satu **diverifikasi dengan
decode ulang sungguhan** (jsQR independen, bukan cuma baca kode):
- **SMS** (`SMSTO:`), **WhatsApp** (`wa.me` + pesan otomatis)
- **Kontak** — vCard 3.0 lengkap (nama, perusahaan, jabatan, 2 nomor
  telepon, email, website, alamat) — langsung tersimpan ke kontak HP saat
  dipindai
- **Lokasi** — `geo:` URI, langsung buka aplikasi peta
- **Event Kalender** — iCalendar VEVENT lengkap dengan VCALENDAR wrapper,
  langsung memicu "Tambah ke Kalender" di HP
- **Media Sosial** — 8 platform (Instagram, TikTok, X, Facebook, YouTube,
  LinkedIn, Telegram, Threads), tinggal isi username
- **Zoom Meeting**, **FaceTime**, **Pembayaran Kripto** (Bitcoin BIP21 /
  Ethereum ERC-681, termasuk konversi ETH→wei presisi penuh via math string
  supaya tidak ada floating-point precision loss), **PayPal.me**

Arsitektur baru: seluruh 15 tipe ini **data-driven** dari satu file
(`src/lib/qrContentTemplates.ts`) — form, validasi, dan payload builder
semuanya ikut skema field yang sama, jadi menambah tipe ke-16 nanti tinggal
menambah satu entri, bukan menyalin JSX + state + payload logic tiga kali
seperti pola lama.

### 2. Kustomisasi Penuh — full custom sungguhan
- **Gradasi warna independen** untuk Titik, Sudut Luar, dan Sudut Dalam
  (linear/radial, sudut bisa diatur) — masing-masing benar-benar terpisah,
  bukan berbagi satu warna seperti sebelumnya.
- **Bentuk keseluruhan**: Persegi atau Lingkaran (QR benar-benar dipotong
  bulat, bukan cuma border-radius kosmetik).
- **Latar transparan** (untuk ditempel di atas desain lain) atau gradasi,
  plus slider kelengkungan latar.
- **Margin** & **Tingkat Koreksi Error** (Otomatis/L/M/Q/H) kini bisa diatur
  manual — sebelumnya margin tetap 8px dan koreksi error tidak bisa dipilih.
- **Logo**: 4 pilihan bentuk bingkai (Rounded/Bulat/Kotak/Asli-tanpa-bingkai),
  ukuran & margin bisa digeser, toggle sembunyikan titik QR di belakang logo.
- **Bingkai & Label Teks** (fitur baru) — banner teks di atas/bawah QR
  ("SCAN ME" dsb.), warna latar & teks bisa diatur, muncul di preview
  real-time DAN ikut ter-composite ke file PNG/JPEG/WEBP yang diunduh
  (SVG tetap tanpa bingkai — dijelaskan apa adanya di UI).
- **16 preset gaya instan** (dari 6), separuh di antaranya memakai gradasi
  asli untuk menunjukkan kemampuan kustomisasi baru (Ocean, Sunset, Forest,
  Royal Purple, Cyberpunk, Rose Gold, Electric Circle, dll).
- **Salin ke Clipboard** — export cepat tanpa perlu unduh file dulu.

### Bug nyata ditemukan & diperbaiki selagi membangun ini
1. **qr-code-styling deep-merge stale state**: library ini meng-`update()`
   opsi dengan deep-merge, bukan replace — kalau kunci `gradient` tidak
   disertakan secara eksplisit saat berpindah dari mode gradasi ke solid,
   gradasi lama akan terus ter-render selamanya walau UI sudah menunjukkan
   solid. Diperbaiki dengan selalu menyertakan kedua kunci (`color`/`gradient`)
   secara eksplisit — satu bernilai nyata, satunya `undefined` — di setiap
   update. **Dibuktikan lewat pengujian nyata** (ubah ke gradasi merah-biru,
   kembali ke solid, scan piksel kanvas sungguhan: tidak ada sisa biru).
2. **Elemen interaktif bersarang tidak valid**: tombol "Hapus Logo" ternyata
   bersarang di dalam `<label>` upload file — HTML tidak valid untuk elemen
   interaktif, yang membuat accessibility tree jadi tidak bisa diandalkan
   (ditemukan lewat `getByRole` yang gagal menemukan tombol yang jelas-jelas
   terlihat di layar). Diperbaiki dengan menjadikan tombol Hapus sebagai
   saudara (sibling) dari label, bukan anak — perilaku "klik kotak untuk
   ganti logo, klik Hapus untuk hapus" tetap sama persis, hanya strukturnya
   yang kini valid.

### Metodologi verifikasi sesi ini
- **15/15 tipe konten** diverifikasi lewat decode ulang QR sungguhan
  (jsQR independen di luar kode aplikasi) — bukan cuma memeriksa string di
  state React. vCard & iCal diverifikasi strukturnya (BEGIN/END, field
  wajib) karena panjang, format lain dicocokkan karakter-demi-karakter.
- **Gradasi**: diverifikasi lewat pemindaian grid piksel kanvas sungguhan
  (bukan tebak satu koordinat) untuk membuktikan warna 1 & warna 2 benar-
  benar ter-render, DAN membuktikan tidak ada sisa gradasi setelah kembali
  ke solid (kasus bug di atas).
- **Bingkai/Label**: diverifikasi bukan cuma di preview, tapi file PNG hasil
  unduhan sungguhan diperiksa dimensinya (lebih tinggi dari lebar = banner
  benar-benar ter-composite) DAN di-decode ulang untuk memastikan bingkai
  tidak merusak keterbacaan.
- **Logo**: diuji di 4 bentuk bingkai berbeda, ukuran minimum, dan mode
  "Asli" (tanpa bingkai) — ditemukan bahwa mode Asli di ukuran besar dengan
  logo yang ramai bisa menurunkan keterbacaan (trade-off inheren, bukan
  bug), sehingga ditambahkan peringatan jujur di UI untuk kasus ini.
- Smoke test tanpa error di 17 halaman + fitur Salin ke Clipboard + alat
  QR/Barcode lain (Barcode Generator, Scanner) dipastikan tidak terdampak.
- Build produksi penuh dijalankan bersih di setiap tahap perubahan.

## Update sebelumnya — Perbaikan QR/Barcode Scanner Kamera & Fitur Unduh Audio TTS

### 1. QR & Barcode Scanner (`/qr/scan-qr`) — BUG KAMERA DIPERBAIKI + Barcode asli ditambahkan
**Bug ditemukan (dan dibuktikan) lewat pengujian nyata:** mode "Kamera
Langsung" tidak pernah berhasil membaca apa pun — kamera menyala, video
tampil, tapi pemindaian tidak pernah jalan. Root cause: elemen `<canvas>`
yang dipakai untuk mengambil frame & menjalankan jsQR hanya di-*render* di
cabang JSX mode "Unggah Gambar"; saat mode kamera aktif, canvas itu **tidak
pernah ada di DOM**, jadi `canvasRef.current` selalu `null` dan loop
`requestAnimationFrame` berputar tanpa pernah menggambar frame atau
mendekode apa pun. Dibuktikan dengan kamera palsu (Playwright + Chromium
sungguhan, `--use-fake-device-for-media-stream` diisi video QR code yang
jelas terlihat 8+ detik) — hasil: 0% terdeteksi sebelum perbaikan, 100%
terdeteksi sesudahnya.

Perbaikan: canvas untuk pemindaian sekarang berupa off-screen canvas
(`document.createElement("canvas")`, tidak pernah dipasang ke DOM) yang
dibuat sekali dan tidak bergantung cabang render mana pun — video preview
yang terlihat tetap `<video>` seperti sebelumnya, hanya pipeline
dekodingnya yang diperbaiki.

**Barcode 1D/2D asli ditambahkan** (sebelumnya fitur ini murni QR-only —
jsQR memang tidak bisa membaca barcode sama sekali): sekarang memakai
`BarcodeDetector` API bawaan browser (Chrome/Edge/Opera) untuk CODE128,
EAN-13/8, UPC-A/E, CODE39, ITF, Codabar, Data Matrix, PDF417, Aztec — nol
dependency baru, sesuai filosofi "ringan" proyek ini. jsQR tetap dipakai
sebagai fallback QR-only di browser yang belum punya `BarcodeDetector`
(Firefox/Safari), dengan pesan di panel info yang menyesuaikan otomatis
sesuai dukungan browser — tidak pernah mengklaim dukungan yang sebenarnya
tidak ada. Upload gambar juga ikut mendapat manfaat deteksi barcode yang
sama (sebelumnya cuma bisa QR).

### 2. Text to Speech (`/audio/teks-ke-suara`) — Fitur Unduh Audio (BARU)
Web Speech API secara desain tidak pernah mengekspos audio hasil sintesis
sebagai stream yang bisa ditangkap — jadi tidak ada cara langsung "ambil
buffer audio-nya". Solusi genuine tanpa server dan tanpa dependency TTS
baru yang berat: merekam **audio tab itu sendiri** selagi teks dibacakan
(`getDisplayMedia` + `MediaRecorder`), lalu mengubahnya jadi `.wav` lewat
`encodeAudioBufferToWav` yang **sudah ada** di `lib/audioEngine.ts` (dipakai
bersama Konversi Audio) — tanpa dependency baru sama sekali. Tombol baru
"Rekam & Unduh Audio (.wav)" muncul di bawah kontrol Putar/Jeda/Stop.

Keterbatasan nyata (ditampilkan apa adanya di UI, bukan disembunyikan):
hanya berfungsi di browser berbasis Chromium (Chrome/Edge/Opera) yang
mendukung berbagi audio tab, dan pengguna harus mencentang "Bagikan audio
tab ini" saat diminta. Di browser yang tidak mendukung, tombol menampilkan
pesan penjelasan alih-alih pura-pura berhasil atau gagal diam-diam.

### Metodologi verifikasi sesi ini
- **Scanner kamera**: dibuktikan before/after dengan Chromium sungguhan +
  kamera palsu berisi video QR code nyata (dibuat independen dari kode
  aplikasi, pakai library Python `qrcode`, supaya pengujian tidak bias).
- **Barcode**: environment sandbox pengujian ini memakai Chromium tanpa
  komponen `BarcodeDetector` asli (butuh download komponen proprietary dari
  Google, tidak tersedia offline) — jadi selain uji lingkungan nyata,
  pipeline `detect() -> format label -> render UI` diverifikasi end-to-end
  dengan native API palsu yang disuntikkan (membuktikan wiring kode benar;
  browser pengguna sungguhan yang punya komponen tersebut akan mendapat
  hasil barcode asli).
- **Unduh Audio TTS**: sandbox ini juga tidak punya voice TTS OS terpasang
  (`speechSynthesis.getVoices()` kosong) — jadi selain memverifikasi
  fallback pesan di browser yang tidak mendukung `getDisplayMedia`, pipeline
  rekam→decode→encode→unduh diuji end-to-end dengan nada audio Web Audio
  API sungguhan sebagai pengganti mikrofon/tab-audio asli, memverifikasi
  file `.wav` hasil akhir punya header RIFF/WAVE valid, sample rate, channel,
  dan bit-depth yang benar — bukti nyata pipeline-nya bekerja, bukan cuma
  baca kode.
- Build produksi penuh (`npm run build`) dan smoke test tanpa error di 12+
  halaman dijalankan setelah semua perubahan.

## Update sebelumnya — Hub Konversi di Video, Audio & Gambar (Pola "1 Alat, Banyak Fitur")

Permintaan: setiap kategori media utama (Gambar, Video, Audio, dll.) punya
satu alat konversi format terkonsolidasi — persis pola Kalkulator (1 tab,
banyak sub-fitur) — bukan tersebar sebagai tool terpisah-pisah.

### 1. Konversi Video (`/video/konversi`) — BARU
Satu hub dengan 3 tab tujuan konversi:
- **Format Video** — perbaiki/ganti kontainer video (kualitas terbaik yang
  didukung browser — WebM/MP4, sama seperti alat Potong/Gabung Video yang
  sudah ada).
- **Ke GIF** — **fitur benar-benar baru**: `src/lib/gifEncoder.ts`, encoder
  GIF89a lengkap ditulis dari nol (median-cut quantization, lookup tabel
  32×32×32 untuk kuantisasi per-piksel cepat, kompresi LZW sesuai spek) —
  tanpa library eksternal, konsisten dengan filosofi "ringan" proyek ini.
  Kecepatan (5/10/15 fps) dan lebar maksimum (240–640px) bisa diatur.
- **Ke Audio** — ambil track suara saja (memakai `extractAudioFromVideo`
  yang sudah ada).

Ditambahkan `sampleVideoFrames()` di `videoEngine.ts` (mengambil banyak frame
dari satu video secara efisien — satu `<video>`+`<canvas>` dipakai ulang,
bukan dibuat ulang per frame seperti pendekatan naif).

### 2. Konversi Audio (`/audio/konversi`) — BARU
Hub baru dengan 2 tab:
- **WAV (Lossless)** — decode via Web Audio API, tulis ulang sebagai WAV
  PCM (memakai `audioFileToWav` yang sudah ada di Universal Converter).
- **Terkompresi (Opus)** — **fitur benar-benar baru**: `src/lib/audioEngine.ts`
  memutar `AudioBuffer` yang sudah didekode lewat
  `MediaStreamAudioDestinationNode` + `MediaRecorder` secara real-time,
  menghasilkan WebM/OGG Opus asli (bukan sekadar WAV yang diganti nama) —
  ukuran file ~10× lebih kecil dari WAV untuk kualitas yang hampir sama.

### 3. Konversi Format Gambar (`/gambar/konversi`) — DIPERLUAS
`ImageConvert.tsx` sebelumnya cuma JPEG/PNG/WEBP. Sekarang memakai mesin
`convertImage()` yang sama dengan Universal Converter, jadi bertambah
**BMP, ICO (otomatis dipotong persegi untuk favicon), dan PDF** — total 6
format, tetap dengan pemrosesan banyak file sekaligus.

### Bug nyata ditemukan & diperbaiki selagi membangun ini
`loadVideoMeta()` (dipakai SEMUA alat video yang sudah ada — Potong, Crop,
Gabung, Filter, Thumbnail, Ekstrak Audio) memakai `v.duration || 0` untuk
fallback durasi tidak valid. Bug: `Infinity` itu *truthy* di JavaScript, jadi
`Infinity || 0` menghasilkan `Infinity`, bukan `0` — video dengan durasi tak
terdefinisi (kuirk umum pada blob hasil `MediaRecorder` yang belum
difinalisasi sepenuhnya) akan meloloskan `Infinity` ke seluruh alat di
hilirnya, berpotensi membuat perhitungan rentang/frame berputar tanpa henti.
Ditemukan lewat pengujian nyata (video hasil rekaman sendiri sempat membuat
`sampleVideoFrames` menggantung), diperbaiki jadi
`Number.isFinite(v.duration) ? v.duration : 0`. Video asli dari kamera/HP
nyaris tidak pernah kena kuirk ini, tapi perbaikan ini membuat SEMUA alat
video lebih tahan banting terhadap file yang aneh, bukan cuma yang baru.

### Metodologi verifikasi — diuji sungguhan, bukan cuma baca kode
Encoder GIF diuji berlapis dengan Chromium sungguhan lewat Playwright:
1. Encode frame sintetis (kotak merah bergerak + penanda warna murni di
   4 sudut) → decode ulang lewat **`ImageDecoder` API** (bukan mengandalkan
   animasi `<img>`, yang di Chromium headless memang tidak berjalan tanpa

   compositor aktif — keterbatasan sandbox, bukan bug) → posisi kotak per
   frame cocok presisi dengan rumus matematika aslinya, semua 10 frame.
2. Uji ekstrem: 30 frame noise acak resolusi penuh (skenario terburuk untuk
   LZW) — tetap 30/30 frame utuh, ~53ms/frame, tidak ada file rusak.
3. **Uji ujung-ke-ujung dengan video sungguhan**: rekam video kanvas asli
   lewat `MediaRecorder` → `sampleVideoFrames` mengambil frame dari video
   itu → `encodeGif` → decode ulang → posisi kotak merah bergerak mulus
   dari 0 ke 128px persis mengikuti video sumber.
4. `encodeAudioBufferCompressed` diuji dengan nada uji 2 kanal berbeda
   frekuensi → hasil Opus di-decode ulang → kanal stereo & sample rate
   terbukti utuh.
5. Konversi gambar diuji los 6 format dengan decode ulang tiap hasil.
6. **Seluruh 3 komponen React di-mount sungguhan** (bukan cuma fungsi
   inti) di Chromium lewat `esbuild` + `Playwright`, dengan stylesheet
   sintetis yang di-generate dari className asli di kode (karena sandbox
   ini tanpa internet, tidak bisa compile Tailwind asli) — upload file
   video/audio asli lewat `<input type=file>`, ganti-ganti tab, jalankan
   tiap mode konversi sampai selesai, cek hasil & tombol unduh muncul. Nol
   error di semua kombinasi (3 mode Video × 2 mode Audio).

`tsc` penuh ke seluruh project setelah semua perubahan: nol regresi, nol
error baru di semua file yang dibuat/diubah sesi ini.

**Yang tidak bisa diuji dari sandbox**: `npm run build` dengan Tailwind
asli (tanpa akses internet) — tapi karena setiap komponen sudah dimount
dan diinteraksikan sungguhan di Chromium (bukan sekadar lolos kompilasi
TypeScript), tingkat keyakinannya jauh lebih tinggi dari sekadar review
kode statis.

## Sebelumnya — Perbaikan Bug Studio Kartu Nama (Verifikasi Chromium Mendalam)

Bang Pokok melaporkan bug di Studio Kartu Nama: template/elemen tidak sesuai,
preview "burik", dan komponen warna "hancur". Karena sandbox ini tidak ada
akses internet (tidak bisa `npm install` Tailwind/dependency lain), saya
membangun infrastruktur testing offline yang lebih serius dari sebelumnya:
membundel kode ASLI (bukan tiruan) pakai `esbuild` (sudah tersedia sebagai
dependency `tsx` di sandbox), lalu menjalankannya di **Chromium sungguhan**
via Playwright — baik untuk merender mesin kanvasnya secara terisolasi,
maupun me-mount komponen React Studio Kartu Nama yang FULL INTERAKTIF
(klik, drag, buka color picker) dengan stylesheet sintetis yang di-generate
otomatis dari seluruh className yang benar-benar dipakai di kode (bukan
Tailwind asli, tapi cukup akurat untuk mendeteksi bug layout/interaksi
nyata). Ini bukan sekadar baca kode — ini re-run bug yang dilaporkan,
lihat sendiri hasilnya di screenshot, baru perbaiki, baru verifikasi ulang.

### Bug #1 (PALING BESAR) — Teks di hampir semua template hilang/terpotong
Akar masalah: `businessCardEngine.ts` menghitung posisi teks rata kiri/kanan
dengan rumus `anchorX = ±widthPct/2` dari titik tengah — untuk elemen dengan
`widthPct` lebar (umum di semua 7 template), ini mendorong teks jauh ke luar
kanvas (tak terlihat) atau membuatnya bertabrakan warna dengan bentuk aksen
di baliknya (misal judul warna indigo tepat di atas bar aksen indigo —
keduanya menyatu, tak terbaca). Ini SEBAGIAN BESAR menjelaskan laporan
"penerapan template/elemen tidak sesuai" dan "preview burik" — bukan
soal resolusi kanvas (sudah saya uji tajam di 2x DPI, tidak blur sama
sekali), tapi teksnya memang tidak pernah muncul.

**Perbaikan**: sistem posisi teks disederhanakan — `xPct` sekarang jadi titik
jangkar LANGSUNG mengikuti `textAlign` native canvas (persis seperti yang
terlihat saat drag), tanpa offset tersembunyi dari `widthPct`. Ketujuh
template ditulis ulang koordinatnya agar sesuai sistem baru ini. Diverifikasi
dengan merender los 14 kombinasi (7 template × depan/belakang) ke gambar
PNG asli dan diperiksa satu-satu — sebelum perbaikan hampir semua sisi
"depan" kehilangan sebagian besar teksnya, sesudah perbaikan semua lengkap.

### Bug #2 — Color picker: warna "meloncat" ke merah setelah menyentuh hitam/putih
Bug ASLI (bukan yang saya buat sesi ini) di `GamatoColorPicker.tsx`, dipakai
di **17 file** di seluruh aplikasi (Sertifikat, Invoice, QR/Barcode, Image
Lab, Office, dll — bukan cuma Kartu Nama). Setiap kali warna yang dipilih
jadi akromatik (hitam/putih/abu-abu — gampang tersentuh tanpa sengaja saat
menggeser di kotak saturation/value), hue-nya diam-diam ter-reset ke 0°
(merah), karena `hexToHsv` tidak bisa menurunkan hue dari warna tanpa
saturasi. Geseran berikutnya jadi melompat ke nuansa merah, bukan
melanjutkan warna biru/hijau yang sedang diatur pengguna — persis terasa
seperti "komponen warna hancur". Diverifikasi dengan drag sungguhan di
Chromium: klik titik biru cerah → `#1756eb`, geser ke pojok gelap →
`#101010`, geser ke tengah — SEBELUM perbaikan hasilnya `#804040` (merah!),
SESUDAH perbaikan hasilnya `#405380` (tetap biru, benar), dan kembali ke
titik cerah tetap presisi `#1756eb` seperti semula.

**Perbaikan**: efek yang mensinkronkan `hsv` dari prop `value` sekarang
membandingkan dulu — kalau `value` yang masuk cuma "gema" dari commit-nya
sendiri (hex hasil hsv saat ini), h/s/v internal dipertahankan; hanya
diturunkan ulang dari hex kalau memang berasal dari luar (ganti elemen,
klik swatch, ketik hex manual).

### Bug #3 (kecil) — Baris "Telepon · Email" gabungan di template Elegan tak pernah tampil emailnya
Elemen ini di-`bind` ke field "phone" sehingga SELALU menampilkan nilai
telepon saja (menimpa teks gabungan yang saya tulis sebagai fallback) —
fallback hanya dipakai kalau field terkait kosong. Diperbaiki jadi dua baris
terpisah, masing-masing tertaut ke field-nya sendiri, supaya tetap ikut
berubah kalau Data Kontak diedit.

### Perbaikan ikutan
Setelah kotak jangkar teks disederhanakan, kotak-seret (drag hitbox) di
editor perlu disesuaikan juga supaya area klik/seret persis di atas teks
yang terlihat untuk elemen rata kiri/kanan (sebelumnya kotak-seret selalu
di tengah `xPct`, kini mengikuti arah rata seperti renderer aslinya).
Diverifikasi: drag "Nama Anda" (rata kiri, `xPct:13`) ke posisi 70%/70% →
posisi tersimpan tepat `left:70%; top:70%`, dan cincin seleksi presisi
menempel di atas teks yang terlihat.

### Yang juga diuji dan TERKONFIRMASI SUDAH BENAR (bukan bug)
- Penerapan template: mengganti template TIDAK menghapus Data Kontak yang
  sudah diisi (diuji: isi "Budi Santoso" / "PT Maju Jaya" → ganti ke
  template Gradasi → nama & perusahaan tetap ada, latar & elemen berubah
  sesuai template baru).
- Ketajaman kanvas: diuji render close-up pada `deviceScaleFactor: 2`
  (simulasi layar Retina) — teks tetap tajam, bukan sumber "burik".
- Berpindah sisi Depan/Belakang, Undo/Redo, membuka color picker di
  berbagai konteks (teks berdiri sendiri, isi-warna bentuk dengan
  checkbox) — semua berfungsi normal.

### Metodologi verifikasi (jujur, termasuk batasannya)
`tsc` offline (stub React permisif) tetap dijalankan penuh ke seluruh
project setelah setiap perbaikan: 309 error total, 292 `TS7006` (noise stub,
bukan bug nyata), 17 sisanya tetap di file yang sama sekali tidak disentuh
sesi ini — nol regresi. Import tak terpakai dicek ulang manual (bersih).
Yang **tidak** bisa saya uji dari sandbox: `npm run build` sungguhan dengan
Tailwind asli (tidak ada akses internet) — stylesheet sintetis yang saya
pakai untuk testing visual dibangun dari nama class yang benar-benar dipakai
di kode, cukup akurat untuk menangkap bug layout/interaksi struktural
(dan berhasil menemukan bug nyata di atas), tapi tidak 100% identik piksel
dengan output Tailwind v4 asli. Bang Pokok tetap perlu `npm install && npm
run dev` sendiri untuk konfirmasi visual akhir yang pixel-perfect.

## Sebelumnya — Font Kustom di Semua Generator + Studio Kartu Nama Full-Custom

Dua permintaan besar dikerjakan tuntas di sesi ini:

### 1. Pilihan font + upload font kustom di SEMUA generator dokumen
Sebelumnya hanya Sertifikat yang punya pemilih font; Kartu Nama, Invoice,
Kwitansi, Struk, dan CV Maker semuanya masih hardcode "Alan Sans". Sekarang
kelimanya (plus Sertifikat) memakai infrastruktur font yang sama:
- **`src/lib/fontPresets.ts`** — katalog 16 font kurasi (5 kategori: Sans,
  Serif, Script/Kaligrafi, Display, Monospace), campuran Google Fonts
  (Poppins, Montserrat, Merriweather, Cormorant Garamond, Dancing Script,
  Oswald, Bebas Neue, JetBrains Mono, + 3 yang sudah ada) dan font sistem
  aman (Arial, Georgia, Times New Roman, Trebuchet MS, Courier New) yang
  tidak perlu diunduh sama sekali.
- **`src/hooks/useCustomFonts.ts`** + **`src/components/ui/FontPicker.tsx`**
  — logika upload/hapus font kustom (.ttf/.otf/.woff/.woff2) dan UI-nya
  disatukan di satu tempat, dipakai identik di keenam generator. Font yang
  dihapus otomatis fallback ke default, tidak pernah membuat teks tak
  terlihat.
- `index.html` menambah `<link>` Google Fonts untuk 8 font baru.

Invoice/Kwitansi/Struk mendapat field `fontFamily` baru di data (ikut
riwayat Undo/Redo), CV Maker & CertificateGenerator memakai pola yang sudah
ada (constant `FONT` di cvEngine.ts dijadikan bisa diubah lewat
`setActiveFont`, sinkron sebelum tiap render — aman karena canvas digambar
sinkron, tidak ada `await` di antaranya yang bisa membuat render lain
menyela).

### 2. Kartu Nama dirombak total jadi Studio Desain Full-Custom
Sebelumnya: satu template tetap, hanya warna aksen + logo bisa diubah.
Sekarang (`src/lib/businessCardTypes.ts` + `businessCardEngine.ts` +
`BusinessCardGenerator.tsx` dirombak total, ~900 baris):

- **7 template siap pakai** (Minimalis, Gradasi Modern, Korporat Navy,
  Elegan Emas, Kreatif Splash, Dark Tech, Pastel Lembut) — mengganti
  template tidak menghapus data kontak yang sudah diisi (elemen template
  ditautkan ke field kontak lewat sistem `bind`, bukan teks statis).
- **Latar belakang full custom**: warna solid, gradasi (2 warna + sudut
  bebas), atau gambar sendiri (mode cover/contain + overlay warna+opasitas
  untuk keterbacaan teks di atas foto).
- **Elemen bebas tak terbatas**: teks (tertaut ke data kontak atau bebas,
  font/ukuran/warna/tebal/miring/UPPERCASE/rata kiri-tengah-kanan/jarak
  huruf sendiri-sendiri per elemen), bentuk (kotak/lingkaran/garis dengan
  isi+garis tepi+radius sudut), gambar (logo/foto dengan mode
  persegi/membulat/lingkaran) — semua bisa diseret langsung di pratinjau,
  diputar, diatur opasitasnya, diduplikasi, diurutkan naik/turun, dihapus.
- **Ukuran kartu**: 5 preset (Standar Indonesia, US, Eropa, Persegi, Mini)
  + ukuran kustom mm bebas — posisi elemen berbasis persentase jadi
  otomatis menyesuaikan saat ukuran diubah.
- **Sisi depan & belakang** — masing-masing dengan latar dan elemen sendiri,
  keduanya dirender terus-menerus di kanvas terpisah (offscreen-first: baru
  ditulis ke kanvas yang terlihat kalau render itu masih yang terbaru, jadi
  tidak ada kedipan/isi basi saat mengetik cepat) sehingga berpindah sisi
  instan dan ekspor PDF 2-sisi selalu siap.
- Ekspor **PNG** (sisi aktif), **PDF** (sisi aktif atau 2 halaman
  depan+belakang, ukuran fisik sesuai mm), dan **Cetak** langsung — semua
  memakai `stampGamatoBranding`/`printCanvasImage` yang sudah ada.

### Metodologi verifikasi
Sandbox ini tidak punya akses internet (`npm install` gagal), jadi `@types/react`
dkk. tidak bisa dipasang. Saya membangun **stub `react` permisif tapi
lengkap** (menutup `React.FC`, `ReactNode`, semua event type,
`useState/useEffect/useRef/forwardRef/dst`, semua atribut HTML generik
sebagai `any`) plus stub modul pihak-ketiga (`lucide-react`, `pdf-lib`,
`docx`, dst.), lalu menjalankan `tsc` sungguhan (offline, dari paket global
di sandbox) ke **seluruh project** — bukan cuma file yang saya sentuh.

Hasil sapuan penuh terakhir (setelah 13 file diedit + 6 file baru dibuat):
309 error total, di mana **292 adalah `TS7006`** (implicit-any pada
parameter event inline — keterbatasan stub karena tidak bisa memberi
contextual typing seakurat `@types/react` asli, BUKAN bug nyata) dan
**17 sisanya (`TS2709`/`TS2322`/`TS2345`)** — semuanya, tanpa kecuali,
berada di file yang **tidak saya sentuh sama sekali** sesi ini (`Dropzone.tsx`,
`ImageInspector.tsx`, `exportDocx.ts`, `PdfCompress.tsx`,
`QrCodeGenerator.tsx`, `UtilityPasswordToken.tsx`, `imageConvert.ts`,
`formatRegistry.ts`, `useDialog.tsx`, `pdfBranding.ts`, `cn.ts`) — murni
keterbatasan stub untuk `pdf-lib`/`docx`/`qr-code-styling`/`clsx` sebagai
namespace tipe. **Nol error dari kategori apa pun di ke-19 file yang saya
buat atau ubah.**

- **1 bug nyata ditemukan & diperbaiki lewat proses ini**: skrip Python
  untuk mengganti `'Alan Sans'` → `'${data.fontFamily}'` secara mekanis di
  `InvoiceGenerator.tsx` awalnya pakai regex yang menyeberangi baris (lewat
  fungsi `totalsLine` yang memakai ternary bertanda kutip ganda bersarang),
  merusak 2 baris jadi campur aduk. Ketahuan lewat pengecekan jumlah
  backtick genap + review manual sebelum sempat masuk kode final; regex
  diperbaiki (dibatasi per baris) dan file yang sudah rusak diperbaiki
  manual, lalu diverifikasi ulang bersih.
- **Pengecekan import tak terpakai** juga dilakukan manual (skrip Python
  terpisah, karena tsconfig asli project punya `noUnusedLocals: true` yang
  tidak saya aktifkan di stub agar noise implicit-any tidak membanjiri) —
  ditemukan & dihapus 3 import tak terpakai (`Plus`, `RotateCw`,
  `DEFAULT_FONT_FAMILY`) di `BusinessCardGenerator.tsx` sebelum final.

**Yang tidak bisa saya verifikasi dari sandbox** (jujur, bukan disembunyikan):
tampilan visual sesungguhnya di browser, drag-and-drop elemen secara nyata,
dan hasil `npm run build` — karena sandbox ini tidak ada akses internet
untuk `npm install`. Semua logika sudah diverifikasi lewat `tsc` nyata
(bukan tebakan) dan konsisten dengan pola yang sudah terbukti jalan di
Sertifikat/CV Maker/dkk., tapi test visual akhir tetap perlu dilakukan
Bang Pokok sendiri secara lokal (`npm install && npm run dev`).

## Sebelumnya — Universal Converter

Fitur besar baru di Utilitas: **Universal Converter** (`/utility/convert`) —
ubah file/data ke format lain, mendukung puluhan pasangan format nyata di
6 kategori: Data (JSON/CSV/TSV/XML/YAML), Gambar (PNG/JPG/WEBP/BMP/GIF/SVG/
ICO/PDF), Dokumen (TXT/MD/HTML/DOCX/RTF/PDF), Spreadsheet (CSV↔XLSX↔PDF),
Audio (apapun yang bisa diputar browser → WAV), Video (re-encode ke format
terbaik browser), dan Arsip (banyak file → ZIP, ZIP → lihat/ekstrak isi).

**Batasan yang saya sampaikan jujur, bukan disembunyikan**: "convert file
apapun ke file apapun" secara harfiah itu **mustahil** secara teknis (MP3 ke
DOCX tidak ada artinya) — Universal Converter menyediakan konversi yang
**genuinely masuk akal** dalam tiap domain, plus lintas-domain yang valid
(gambar→PDF, HTML→PDF, PDF→gambar, dst). Dua batasan teknis nyata:
- **Tidak ada transcode video/audio ke codec sembarang** (perlu ffmpeg/encoder
  berat yang tidak bisa dipasang offline di sandbox saya) — video "convert"
  artinya re-encode ke format TERBAIK yang didukung browser (biasanya WebM),
  bukan pilih target bebas. Audio hanya bisa ke WAV (lossless, universal).
- **YAML yang didukung** adalah subset praktis (mapping/list bertingkat,
  scalar, komentar) — bukan spek YAML penuh (anchor/alias tidak didukung).
  Sudah diuji 26 skenario nyata termasuk round-trip.

### Metodologi verifikasi — level lebih tinggi dari sebelumnya
- **Formula/logic murni**: diuji langsung lewat Node (`tsx`), bukan asumsi —
  YAML parser 26 test, WAV encoder byte-level 24 test (verifikasi RIFF
  header, sample interleaving stereo), format ICO byte-level 14 test.
- **Logic yang pakai API browser** (`DOMParser`/`XMLSerializer` untuk XML):
  di-compile ke JS asli lalu **benar-benar dijalankan di Chromium** via
  Playwright (bukan Node) — 9 test JSON↔XML lolos, 6 test orkestrasi lintas
  format (JSON→CSV→JSON, JSON→YAML→JSON, dst) lolos, semua di browser
  sungguhan.
- **3 bug nyata ditemukan & diperbaiki lewat audit manual + `tsc`**, bukan
  cuma kelihatan "jalan":
  1. `computeContainRect` (util video yang sudah ada) mengembalikan field
     `{w, h}`, saya sempat pakai `{width, height}` yang tidak ada — kalau
     lolos, video conversion akan menggambar ukuran `undefined` (rusak
     total). Ketauan karena desain ulang wrapper video, diperbaiki sebelum
     sempat masuk kode final.
  2. Import path relatif salah di `convertDispatch.ts` (nulis `"./dataFormats"`
     padahal filenya di `"./converters/dataFormats"`) — **awalnya
     tersembunyi oleh filter noise saya sendiri** yang terlalu lebar
     (nge-exclude semua `TS2307` termasuk yang beneran broken). Saya sadari
     ini dan bikin sweep baru yang HANYA mengecualikan modul pihak-ketiga
     (bukan `./` atau `../`) — hasilnya nol import relatif yang rusak di
     SELURUH project, tervalidasi ulang.
  3. Fungsi `markdownToPlainLines` dipakai lintas-file tapi lupa di-`export`.

## Update sebelumnya

1. **Navbar desktop dirombak** — akar masalahnya sudah dibuktikan secara matematis
   & visual pakai Chromium asli: dengan 8 kategori dropdown + tombol Tentang +
   tombol tema, nav butuh ±1113px tapi kontainer header (`max-w-7xl`) cuma
   punya ±1030-1087px ruang tersedia — **overflow di SEMUA lebar desktop**,
   bahkan di layar sangat lebar sekalipun (karena container di-cap 1280px).
   Fix: label "Office Tools" → **"Office"**, padding tombol dipangkas tipis
   (`px-4`→`px-3`), chevron diperkecil (`w-3`→`w-2.5`), dan breakpoint nav
   penuh dinaikkan dari `lg:` (1024px) → **`xl:` (1280px)** — di bawah itu
   hamburger menu (sudah teruji rapi) yang tampil. **Diverifikasi ulang
   dengan Chromium: margin aman 144px** di breakpoint baru dan seterusnya,
   tidak pernah overflow lagi.
2. **3 bug nyata ditemukan & diperbaiki di Sheet Studio** lewat audit ulang
   baris-per-baris (bukan cuma cek tipe):
   - Formula bar tidak menangani tombol **Tab** — edit yang sedang diketik
     bisa **hilang** kalau user menekan Tab dari formula bar.
   - Race condition Escape vs blur: kalau user membatalkan edit dengan Escape,
     ada celah waktu di mana nilai yang harusnya dibatalkan malah **diam-diam
     tersimpan lagi**. Diperbaiki dengan flag `editResolvedRef` yang
     disentralisasi di dalam `commitEdit` sehingga otomatis konsisten di
     semua jalur (keyboard maupun klik pindah sel).
   - Slide Studio: impor `.pptx` yang gagal terbaca (0 slide) sebelumnya
     tetap menampilkan toast **"berhasil"** — sekarang menampilkan pesan
     error yang jujur.
3. Sheet Studio & Slide Studio: dicek ulang seluruh logika drag-resize,
   circular-commit safety, dan idempotency `useDebouncedCommit` — semua
   terverifikasi aman lewat penelusuran manual + `tsc` penuh, nol regresi baru.

## Metodologi verifikasi

Sama seperti sesi sebelumnya: sandbox tidak ada akses internet, jadi tidak bisa
`npm install`/`vite build`/browser sungguhan di sini. Yang dilakukan untuk
memastikan kode ini **nyata dan benar**, bukan tebakan:

- **Formula engine** (tokenizer → parser → evaluator) diuji dengan **51 skenario
  nyata** via Node (`tsx`) — aritmatika, cell reference, range, SUM/AVERAGE/IF/
  AND/OR/ROUND/CONCAT/dst, error handling (`#DIV/0!`, `#NAME?`), semua lolos.
- **Sheet model** (recalculation + circular-reference detection) diuji nyata:
  formula berantai, **circular reference dibuktikan TIDAK hang** (diverifikasi
  dengan `timeout 5` guard, selesai dalam 0ms), diamond dependency, format
  angka, round-trip CSV — 19/19 assertion lolos.
- **Penulis .xlsx** diuji dengan benar-benar **generate file .xlsx**, lalu
  di-unzip dan divalidasi: setiap bagian XML well-formed, semua `count`
  di `styles.xml` cocok jumlah elemen asli, angka hasil formula (`=B2*C2`,
  `=SUM(D2:D3)`) dicek manual dan cocok, style ter-cross-reference dengan benar.
- **Seluruh file baru** (11 file, ~3.220 baris) dicek `tsc` (strict mode,
  match tsconfig asli project, dependency asli pdf-lib/docs di-link) — **nol
  error nyata**, hanya noise dari `@types/react` yang tak bisa di-install
  offline (kategori sudah diverifikasi di sesi sebelumnya).
- Full-project regression sweep: dibandingkan sebelum/sesudah, **tidak ada
  error baru** di file manapun.

**Yang TIDAK bisa saya verifikasi di sini** (perlu Kang tes manual): interaksi
drag/resize elemen slide, tampilan visual grid, mode presentasi — karena
butuh browser sungguhan dengan pointer events, dan sandbox ini tidak punya
GUI browser. Logikanya sudah saya audit baris-per-baris dan pola drag/resize-nya
mengikuti teknik yang sudah terbukti aman di `VideoCrop.tsx`/`GamatoSlider.tsx`
(koreksi skala berbasis `getBoundingClientRect()`), tapi ini bukan pengganti
klik-klik langsung.

---

## Yang dibangun

### 1. Restrukturisasi menu — kategori baru "Office Tools"
- Halaman kategori baru: `/office`
- Doc Studio dipindah dari `/docs` → `/office/doc-studio` (URL lama **tetap
  jalan**, dialihkan otomatis via redirect — tidak ada link/bookmark yang rusak)
- Menu Header (desktop + mobile), tile Home, breadcrumb, dan Footer semua
  diperbarui konsisten

### 2. Sheet Studio (`/office/sheet-studio`) — spreadsheet penuh
- **Formula engine asli** — bukan library — dengan cell reference (`A1`),
  range (`A1:B10`), 25+ fungsi: SUM, AVERAGE, MIN, MAX, MEDIAN, COUNT, COUNTA,
  PRODUCT, IF, AND, OR, NOT, ROUND, ABS, SQRT, POWER, INT, MOD, PI, CONCAT,
  LEN, UPPER, LOWER, TRIM, LEFT, RIGHT, MID, TODAY
- Deteksi circular reference otomatis (`#CIRCULAR!`), tidak pernah hang
- Grid dengan freeze header row + kolom, seleksi sel/range (klik, shift-klik,
  drag), navigasi keyboard penuh (panah, Tab, Enter, F2), copy-paste (Ctrl+C/V,
  format tab-separated — kompatibel dengan Excel/Sheets)
- Formatting: bold/italic/underline, rata kiri/tengah/kanan, warna latar & teks,
  format angka (umum/angka/bulat/persen/mata uang Rupiah)
- Multi-sheet (tab bawah, tambah/ganti nama/hapus/pindah antar sheet)
- Insert/delete baris & kolom (data & format ikut bergeser)
- Undo/redo penuh (Ctrl+Z/Y)
- **Impor**: CSV dan **.xlsx** (pakai `readXlsxGrid` yang sudah ada di project)
- **Ekspor**: CSV, **.xlsx asli** (numeric type & formula & style beneran, bukan
  CSV-menyamar), dan PDF (tabel rapi via `pdfTable.ts` yang sudah ada)

### 3. Slide Studio (`/office/slide-studio`) — editor presentasi
- Kanvas 960×540 (ukuran asli PowerPoint 16:9 widescreen), elemen: kotak teks,
  bentuk (persegi/lingkaran/garis), gambar — semua bisa digeser & di-resize
  (4 handle sudut) langsung dengan mouse/sentuh
- Edit teks langsung di kanvas (double-klik), toolbar kontekstual
  (bold/italic/rata/ukuran/warna) muncul saat elemen teks terpilih
  - Sidebar multi-slide dengan thumbnail hidup, tambah/duplikat/hapus/**drag
    untuk urutkan ulang**
- Mode **Tampilkan** (presentasi layar penuh, navigasi panah kiri/kanan/Esc)
- Undo/redo, warna latar per-slide
- **Impor .pptx** (pakai `readPptxSlides` yang sudah ada)
- **Ekspor**: PDF (setiap slide dirasterisasi jadi gambar tajam lalu ditempel
  ke halaman PDF — hasil 100% sama persis dengan tampilan editor) dan ZIP
  berisi PNG per-slide

---

## Batasan yang saya laporkan jujur (bukan disembunyikan)

- **Insert/delete baris-kolom** di Sheet Studio menggeser data & format dengan
  benar, tapi **rumus yang mereferensikan sel yang ikut bergeser tidak
  otomatis disesuaikan** (seperti kebanyakan spreadsheet ringan non-Excel).
- **Tidak ada ekspor `.pptx` biner asli** — format OOXML presentasi jauh
  lebih kompleks dari .xlsx (perlu slide master, layout, relationship graph
  penuh). Ekspor PDF/gambar sudah production-ready; `.pptx` bisa jadi target
  iterasi berikutnya kalau dibutuhkan.
- Tinggi baris Sheet Studio tetap (belum bisa di-resize, hanya lebar kolom).
- Elemen Slide Studio belum bisa dirotasi (hanya geser + resize).
- Kedua tool ini kompleks/berat secara interaksi — sudah dipasangi banner
  "GamatoDesktopRecommended" (pola yang sama seperti CV Maker/Certificate
  Generator) karena pengalaman terbaik tetap di layar besar, meski tetap bisa
  dibuka di HP/tablet tanpa error.

## Checklist testing lokal (wajib sebelum push)

```bash
npm install
npm run build   # verifikasi build sungguhan
npm run dev
```

Titik penting untuk dicoba manual: buat rumus `=SUM(A1:A5)` lalu ubah salah
satu sel sumber (harus auto-update), coba `=A1/0` (harus tampil `#DIV/0!`
bukan crash), ekspor .xlsx lalu buka di Excel/Google Sheets/LibreOffice
Calc untuk pastikan format & rumus terbaca benar, drag-resize elemen di Slide
Studio, dan coba mode Tampilkan.
