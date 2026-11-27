-- ============================================================================
-- CekElektronik (ElectroCheck) - Tahap 1: DDL Schema (Oracle Database 21c XE)
-- DBeaver-Compatible: Jalankan seluruh script dengan Execute Script (Alt+X)
-- ============================================================================

-- Opsional: Uncomment blok di bawah hanya jika ingin reset ulang semua tabel
/*
DROP TABLE audit_log CASCADE CONSTRAINTS;
DROP TABLE sertifikat CASCADE CONSTRAINTS;
DROP TABLE bukti CASCADE CONSTRAINTS;
DROP TABLE detail_komponen CASCADE CONSTRAINTS;
DROP TABLE inspeksi CASCADE CONSTRAINTS;
DROP TABLE perangkat CASCADE CONSTRAINTS;
DROP TABLE master_model CASCADE CONSTRAINTS;
*/

-- 1. Tabel Referensi Spesifikasi Pabrik
CREATE TABLE master_model (
    model_id              NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kategori              VARCHAR2(20) NOT NULL,
    merek                 VARCHAR2(60) NOT NULL,
    nama_model            VARCHAR2(120) NOT NULL,
    cpu_chipset           VARCHAR2(100) NOT NULL,
    ram_gb                NUMBER(4) NOT NULL,
    storage_gb            NUMBER(6) NOT NULL,
    kapasitas_baterai_mah NUMBER(6),
    ukuran_layar_inci     NUMBER(4,2),
    harga_pasar_dasar     NUMBER(12,2) NOT NULL,
    created_at            TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT chk_model_kategori CHECK (kategori IN ('LAPTOP', 'SMARTPHONE')),
    CONSTRAINT chk_model_ram      CHECK (ram_gb > 0),
    CONSTRAINT chk_model_storage  CHECK (storage_gb > 0),
    CONSTRAINT chk_model_baterai  CHECK (kapasitas_baterai_mah IS NULL OR kapasitas_baterai_mah > 0),
    CONSTRAINT chk_model_layar    CHECK (ukuran_layar_inci IS NULL OR ukuran_layar_inci > 0),
    CONSTRAINT chk_model_harga    CHECK (harga_pasar_dasar >= 0)
);

-- 2. Tabel Unit Fisik Perangkat
CREATE TABLE perangkat (
    perangkat_id      NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    model_id          NUMBER NOT NULL,
    serial_number     VARCHAR2(64) NOT NULL,
    imei              VARCHAR2(20),
    tahun_produksi    NUMBER(4),
    status_registrasi VARCHAR2(20) DEFAULT 'TERVERIFIKASI' NOT NULL,
    created_at        TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT fk_perangkat_model  FOREIGN KEY (model_id) REFERENCES master_model(model_id),
    CONSTRAINT uq_perangkat_sn     UNIQUE (serial_number),
    CONSTRAINT uq_perangkat_imei   UNIQUE (imei),
    CONSTRAINT chk_perangkat_tahun CHECK (tahun_produksi IS NULL OR tahun_produksi BETWEEN 2000 AND 2100),
    CONSTRAINT chk_perangkat_stat  CHECK (status_registrasi IN ('TERVERIFIKASI', 'TIDAK_COCOK'))
);

-- 3. Tabel Header Sesi Inspeksi
CREATE TABLE inspeksi (
    inspeksi_id          NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    perangkat_id         NUMBER NOT NULL,
    nama_pemeriksa       VARCHAR2(100) NOT NULL,
    tanggal_inspeksi     TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    skor_kesehatan       NUMBER(5,2),
    estimasi_harga_wajar NUMBER(12,2),
    status_laporan       VARCHAR2(20) DEFAULT 'DRAFT' NOT NULL,
    catatan_umum         VARCHAR2(500),
    updated_at           TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT fk_inspeksi_perangkat FOREIGN KEY (perangkat_id) REFERENCES perangkat(perangkat_id),
    CONSTRAINT chk_inspeksi_skor     CHECK (skor_kesehatan IS NULL OR skor_kesehatan BETWEEN 0 AND 100),
    CONSTRAINT chk_inspeksi_harga    CHECK (estimasi_harga_wajar IS NULL OR estimasi_harga_wajar >= 0),
    CONSTRAINT chk_inspeksi_status   CHECK (status_laporan IN ('DRAFT', 'FINAL', 'DIBATALKAN'))
);

-- 4. Tabel Detail Pengecekan per Komponen
CREATE TABLE detail_komponen (
    detail_id      NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    inspeksi_id    NUMBER NOT NULL,
    nama_komponen  VARCHAR2(30) NOT NULL,
    kondisi        VARCHAR2(20) NOT NULL,
    skor_komponen  NUMBER(5,2) NOT NULL,
    bobot_persen   NUMBER(5,2) NOT NULL,
    catatan_teknis VARCHAR2(300),
    CONSTRAINT fk_detail_inspeksi      FOREIGN KEY (inspeksi_id) REFERENCES inspeksi(inspeksi_id) ON DELETE CASCADE,
    CONSTRAINT uq_detail_inspeksi_komp UNIQUE (inspeksi_id, nama_komponen),
    CONSTRAINT chk_detail_komponen     CHECK (nama_komponen IN ('LAYAR', 'BATERAI', 'PORT', 'SENSOR', 'STRESS_TEST', 'FISIK')),
    CONSTRAINT chk_detail_kondisi      CHECK (kondisi IN ('BAIK', 'MINOR', 'RUSAK')),
    CONSTRAINT chk_detail_skor         CHECK (skor_komponen BETWEEN 0 AND 100),
    CONSTRAINT chk_detail_bobot        CHECK (bobot_persen > 0 AND bobot_persen <= 100)
);

-- 5. Tabel Bukti Foto / Video / Log Diagnostik
CREATE TABLE bukti (
    bukti_id        NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    inspeksi_id     NUMBER NOT NULL,
    detail_id       NUMBER,
    jenis_media     VARCHAR2(20) NOT NULL,
    file_path       VARCHAR2(500) NOT NULL,
    checksum_sha256 VARCHAR2(64),
    uploaded_at     TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT fk_bukti_inspeksi FOREIGN KEY (inspeksi_id) REFERENCES inspeksi(inspeksi_id) ON DELETE CASCADE,
    CONSTRAINT fk_bukti_detail   FOREIGN KEY (detail_id) REFERENCES detail_komponen(detail_id) ON DELETE SET NULL,
    CONSTRAINT chk_bukti_media   CHECK (jenis_media IN ('FOTO', 'VIDEO', 'LOG_DIAGNOSTIK'))
);

-- 6. Tabel Sertifikat Digital & Referensi QR Code
CREATE TABLE sertifikat (
    sertifikat_id     NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    inspeksi_id       NUMBER NOT NULL,
    kode_sertifikat   VARCHAR2(40) NOT NULL,
    qr_payload_hash   VARCHAR2(64) NOT NULL,
    diterbitkan_pada  TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    status_sertifikat VARCHAR2(20) DEFAULT 'AKTIF' NOT NULL,
    CONSTRAINT fk_sertifikat_inspeksi FOREIGN KEY (inspeksi_id) REFERENCES inspeksi(inspeksi_id),
    CONSTRAINT uq_sertifikat_inspeksi UNIQUE (inspeksi_id),
    CONSTRAINT uq_sertifikat_kode     UNIQUE (kode_sertifikat),
    CONSTRAINT chk_sertifikat_status  CHECK (status_sertifikat IN ('AKTIF', 'DICABUT'))
);

-- 7. Tabel Audit Log (Append-Only via Trigger / Autonomous Procedure)
CREATE TABLE audit_log (
    audit_id   NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nama_tabel VARCHAR2(50) NOT NULL,
    record_id  NUMBER NOT NULL,
    aksi       VARCHAR2(30) NOT NULL,
    nilai_lama VARCHAR2(500),
    nilai_baru VARCHAR2(500),
    keterangan VARCHAR2(300),
    waktu_aksi TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT chk_audit_aksi CHECK (aksi IN ('INSERT', 'UPDATE', 'DELETE', 'BLOCKED_UPDATE', 'BLOCKED_DELETE'))
);
