# CekElektronik (ElectroCheck)

**CekElektronik (ElectroCheck)** adalah platform web untuk pengecekan, diagnostik, dan sertifikasi kondisi barang elektronik bekas (laptop dan smartphone) sebelum transaksi jual beli dilakukan. Setiap perangkat yang diperiksa menghasilkan skor kesehatan terukur, estimasi harga pasar wajar, serta *Digital Inspection Report* dengan kode QR dan hash SHA-256 anti-manipulasi.

---

## Tangkapan Layar (Screenshots) / GIF Demo

> *Tambahkan screenshot antarmuka utama, form inspeksi, verifikasi sertifikat QR, serta hasil `EXPLAIN PLAN` sebelum & sesudah index pada bagian ini sebelum pengumpulan akhir.*
>
> - `docs/screenshots/dashboard.png` — Dashboard Ringkasan Inspeksi
> - `docs/screenshots/inspeksi-transaksi.png` — Checklist Inspeksi & Demo Transaksi Atomik
> - `docs/screenshots/sertifikat-qr.png` — Halaman Verifikasi Sertifikat QR Publik

---

## Tautan Live Demo / Health Endpoint

- **Frontend (Lokal):** `http://localhost:5173`
- **Backend Health Endpoint (`200 OK`):** `GET http://localhost:5000/api/health`
  ```json
  {
    "status": "ok",
    "database": "connected",
    "check": 1
  }
  ```

---

## Masalah yang Diselesaikan

Pasar barang elektronik bekas (laptop dan smartphone) sering kali memiliki asimetri informasi: pembeli kesulitan memverifikasi kondisi hardware sebenarnya (baterai, layar, port, sensor, dan stabilitas performa), sementara penjual yang jujur sulit membuktikan kualitas unitnya secara objektif. **CekElektronik** menyelesaikan masalah ini dengan standar checklist terstruktur, validasi nomor seri/IMEI terhadap spesifikasi pabrik, estimasi harga wajar berbasis skor, dan sertifikat digital ber-QR yang terkunci di level database.

---

## Fitur Utama

1. **Checklist Inspeksi Mandiri Terpandu:** Penilaian komponen (`LAYAR`, `BATERAI`, `PORT`, `SENSOR`, `STRESS_TEST`, `FISIK`) dengan bobot persentase terukur.
2. **Validasi Nomor Seri (IMEI / Serial Number):** Pencocokan unit fisik terhadap katalog spesifikasi bawaan pabrik (`master_model`).
3. **Unggah Bukti Foto/Video/Log Diagnostik:** Penyimpanan metadata bukti lengkap dengan checksum SHA-256 untuk integritas berkas.
4. **Sertifikat Digital QR Anti-Manipulasi:** Penerbitan kode sertifikat unik (`EC-YYYY-XXXXXX`) dan hash SHA-256 yang dilindungi trigger database dari perubahan atau penghapusan ilegal.
5. **Estimasi Harga Wajar Pasar:** Kalkulasi otomatis melalui *Stored Function* & *Stored Procedure* Oracle berdasarkan harga pasar dasar dan skor kesehatan perangkat.

---

## Daftar Tech Stack

| Lapisan | Teknologi |
| :--- | :--- |
| **Database** | Oracle Database 21c XE (Docker Compose) |
| **Backend** | Python 3.11+, Flask, `python-oracledb` (thin mode), `flask-cors`, `python-dotenv` |
| **Frontend** | TypeScript, React 18, Vite, Tailwind CSS, `qrcode.react`, `lucide-react` |
| **Tools DB** | DBeaver untuk eksekusi DDL, PL/SQL, seeder 1.000+ baris, dan `EXPLAIN PLAN` |

---

## Alasan Pemilihan Teknologi

- **Oracle Database 21c XE:** Mendukung penuh fitur basis data lanjut yang menjadi syarat proyek (PL/SQL Stored Procedure & Function, `PRAGMA AUTONOMOUS_TRANSACTION`, Trigger proteksi `FINAL`, View, Non-Unique Index, dan `DBMS_XPLAN`).
- **Python Flask + `python-oracledb` (Thin Mode):** Koneksi langsung ke port `1521` Oracle tanpa memerlukan instalasi Oracle Instant Client tambahan di OS host, serta mendukung *bind variables* (`:nama_param`) secara native untuk mencegah SQL Injection.
- **React + TypeScript + Vite + Tailwind CSS:** Memberikan *type safety* pada payload API, waktu build cepat, dan antarmuka responsif untuk alur inspeksi serta rendering QR Code langsung di browser.

---

## Diagram Arsitektur

```mermaid
flowchart LR
    User["Pengguna / Teknisi / Pembeli"] --> FE["Frontend (React + TypeScript + Vite)"]
    FE -->|REST API JSON / Multipart| BE["Backend (Python Flask + Bind Variables)"]
    BE -->|python-oracledb Thin Mode| DB[("Oracle Database 21c XE")]
    DB --> PLSQL["PL/SQL: Procedures, Triggers, Views, Indexes"]
```

---

## Prasyarat (Prerequisites)

- **Docker & Docker Compose** (menjalankan container `oracle-21xe`)
- **Python 3.10+** & `pip`
- **Node.js v20+ (LTS)** & `npm`
- **DBeaver** (untuk inisialisasi skema SQL & verifikasi `EXPLAIN PLAN`)

---

## Langkah Instalasi & Konfigurasi Environment Variables

### 1. Clone Repository & Inisialisasi Database Oracle
```bash
git clone <url-repo-github-anda>
cd cekelektronik
```
Jalankan script SQL pada folder `database/sql/` secara berurutan melalui **DBeaver**:
1. `database/sql/01_ddl_tables.sql` (`Alt+X`)
2. `database/sql/02_views_indexes.sql` (`Alt+X`)
3. `database/sql/03_plsql_procs_triggers.sql` (`Alt+X`)
4. `database/sql/06_seed_1000_rows.sql` (`Alt+X` untuk mengisi >= 1.000 baris uji)

### 2. Konfigurasi & Jalankan Backend (Flask)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env
```
Edit `backend/.env` dan isi variabel berikut (file `.env` sudah masuk `.gitignore`):
- `ORACLE_USER` — Username schema Oracle Anda
- `ORACLE_PASSWORD` — Password database Oracle Anda
- `ORACLE_DSN` — Connection string thin mode (contoh: `localhost:1521/XEPDB1`)
- `FLASK_PORT` — Port API Flask (default `5000`)
- `UPLOAD_FOLDER` — Folder penyimpanan file bukti lokal (default `uploads`)

Jalankan server Flask:
```bash
python app.py
```

### 3. Konfigurasi & Jalankan Frontend (React + TypeScript)
```bash
cd ../frontend
npm install
cp .env.example .env
npm run dev
```
Variabel `frontend/.env`:
- `VITE_API_BASE_URL` — URL dasar REST API Flask (default `http://localhost:5000/api`)

---

## Tantangan & Pembelajaran serta Roadmap

### Tantangan & Pembelajaran
- **Menjaga Audit Log saat Trigger Memblokir DML:** Saat trigger `BEFORE UPDATE OR DELETE` melempar `RAISE_APPLICATION_ERROR` untuk mengunci laporan `FINAL`, Oracle secara default ikut me-rollback seluruh `INSERT INTO audit_log` di transaksi yang sama. Solusinya adalah memisahkan penulisan log ke prosedur `sp_catat_audit` dengan `PRAGMA AUTONOMOUS_TRANSACTION`.
- **Pengujian `EXPLAIN PLAN` yang Valid:** Kolom `UNIQUE` di Oracle otomatis membuat unique index, sehingga uji sebelum/sesudah index diarahkan ke kolom Foreign Key dan filter (`perangkat(model_id)` dan `inspeksi(status_laporan)`) agar transisi `TABLE ACCESS FULL` ke `INDEX RANGE SCAN` terlihat nyata.

### Roadmap / Fitur Mendatang
- Integrasi autentikasi peran (Admin, Teknisi Tersertifikasi, Pembeli).
- Ekstraksi spesifikasi perangkat otomatis via agen diagnostik lokal (CLI/desktop).
- Penyimpanan bukti media ke object storage (S3/MinIO) dengan signed URL.
