const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

export interface MasterModel {
  model_id: number;
  kategori: "LAPTOP" | "SMARTPHONE";
  merek: string;
  nama_model: string;
  cpu_chipset: string;
  ram_gb: number;
  storage_gb: number;
  kapasitas_baterai_mah: number | null;
  ukuran_layar_inci: number | null;
  harga_pasar_dasar: number;
}

export interface InspeksiRingkasan {
  inspeksi_id: number;
  tanggal_inspeksi: string;
  status_laporan: "DRAFT" | "FINAL" | "DIBATALKAN";
  skor_kesehatan: number | null;
  estimasi_harga_wajar: number | null;
  perangkat_id: number;
  serial_number: string;
  kategori: string;
  merek: string;
  nama_model: string;
  jumlah_komponen_diuji: number;
}

export interface KomponenInput {
  nama_komponen: "LAYAR" | "BATERAI" | "PORT" | "SENSOR" | "STRESS_TEST" | "FISIK";
  kondisi: "BAIK" | "MINOR" | "RUSAK";
  skor_komponen: number;
  bobot_persen: number;
  catatan_teknis: string;
}

export interface SertifikatLaporan {
  kode_sertifikat: string;
  status_sertifikat: "AKTIF" | "DICABUT";
  diterbitkan_pada: string;
  qr_payload_hash: string;
  inspeksi_id: number;
  tanggal_inspeksi: string;
  skor_kesehatan: number;
  estimasi_harga_wajar: number;
  status_laporan: string;
  serial_number: string;
  imei: string | null;
  tahun_produksi: number | null;
  status_registrasi: string;
  kategori: string;
  merek: string;
  nama_model: string;
  cpu_chipset: string;
  ram_gb: number;
  storage_gb: number;
  harga_pasar_dasar: number;
}

export interface AuditLogItem {
  audit_id: number;
  nama_tabel: string;
  record_id: number;
  aksi: string;
  nilai_lama: string | null;
  nilai_baru: string | null;
  keterangan: string | null;
  waktu_aksi: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || data.error || "Terjadi kesalahan pada server");
  }
  return data as T;
}

export const api = {
  health: () => request<{ status: string; database: string }>("/health"),
  models: () => request<{ data: MasterModel[] }>("/models"),
  checkSerial: (sn: string) =>
    request<{ found: boolean; data: MasterModel & { perangkat_id: number; serial_number: string; imei: string | null; tahun_produksi: number | null; status_registrasi: string } }>(
      `/perangkat/cek?serial_number=${encodeURIComponent(sn)}`
    ),
  registerPerangkat: (body: {
    model_id: number;
    serial_number: string;
    imei?: string;
    tahun_produksi?: number;
  }) =>
    request<{ message: string; perangkat_id: number }>("/perangkat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  listInspeksi: (status?: string) =>
    request<{ data: InspeksiRingkasan[] }>(
      status ? `/inspeksi?status=${encodeURIComponent(status)}` : "/inspeksi"
    ),
  createInspeksi: (body: {
    perangkat_id: number;
    nama_pemeriksa: string;
    catatan_umum?: string;
    komponen: KomponenInput[];
    terbitkan_sertifikat: boolean;
    simulate_rollback?: boolean;
  }) =>
    request<{ message: string; inspeksi_id: number; kode_sertifikat: string | null }>(
      "/inspeksi",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    ),
  issueCertificate: (inspeksiId: number) =>
    request<{ message: string; kode_sertifikat: string }>(
      `/inspeksi/${inspeksiId}/sertifikat`,
      { method: "POST" }
    ),
  uploadBukti: (formData: FormData) =>
    request<{ message: string; bukti_id: number; checksum_sha256: string }>(
      "/bukti/upload",
      { method: "POST", body: formData }
    ),
  verifyCertificate: (kode: string) =>
    request<{ valid: boolean; data: SertifikatLaporan }>(
      `/sertifikat/${encodeURIComponent(kode)}`
    ),
  auditLogs: () => request<{ data: AuditLogItem[] }>("/audit-log"),
};
