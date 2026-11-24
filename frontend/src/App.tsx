import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  FileSearch,
  History,
  QrCode,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  api,
  AuditLogItem,
  InspeksiRingkasan,
  KomponenInput,
  MasterModel,
  SertifikatLaporan,
} from "./api";

type Tab = "dashboard" | "perangkat" | "inspeksi" | "verifikasi" | "audit";

const DEFAULT_KOMPONEN: KomponenInput[] = [
  { nama_komponen: "LAYAR", kondisi: "BAIK", skor_komponen: 95, bobot_persen: 25, catatan_teknis: "Tidak ada dead pixel" },
  { nama_komponen: "BATERAI", kondisi: "MINOR", skor_komponen: 84, bobot_persen: 25, catatan_teknis: "Battery health 84%" },
  { nama_komponen: "PORT", kondisi: "BAIK", skor_komponen: 100, bobot_persen: 15, catatan_teknis: "Semua port responsif" },
  { nama_komponen: "SENSOR", kondisi: "BAIK", skor_komponen: 96, bobot_persen: 15, catatan_teknis: "Kamera & biometrik normal" },
  { nama_komponen: "STRESS_TEST", kondisi: "BAIK", skor_komponen: 90, bobot_persen: 20, catatan_teknis: "Suhu CPU stabil" },
];

const formatIdr = (val: number | null | undefined) =>
  val == null
    ? "-"
    : new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0,
      }).format(val);

export default function App() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [dbOnline, setDbOnline] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Dashboard
  const [inspeksiList, setInspeksiList] = useState<InspeksiRingkasan[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");

  // Perangkat
  const [models, setModels] = useState<MasterModel[]>([]);
  const [snQuery, setSnQuery] = useState("");
  const [checkedUnit, setCheckedUnit] = useState<Record<string, unknown> | null>(null);
  const [regForm, setRegForm] = useState({
    model_id: 1,
    serial_number: "",
    imei: "",
    tahun_produksi: 2023,
  });

  // Inspeksi Baru
  const [inspForm, setInspForm] = useState({
    perangkat_id: 1,
    nama_pemeriksa: "",
    catatan_umum: "",
    terbitkan_sertifikat: true,
  });
  const [komponen, setKomponen] = useState<KomponenInput[]>(DEFAULT_KOMPONEN);
  const [buktiFile, setBuktiFile] = useState<File | null>(null);

  // Verifikasi QR
  const [kodeSertifikat, setKodeSertifikat] = useState("");
  const [sertifikatData, setSertifikatData] = useState<SertifikatLaporan | null>(null);

  // Audit Log
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const loadDashboard = async (status = statusFilter) => {
    try {
      const [h, list] = await Promise.all([api.health(), api.listInspeksi(status)]);
      setDbOnline(h.database === "connected");
      setInspeksiList(list.data);
    } catch {
      setDbOnline(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    api.models().then((res) => {
      setModels(res.data);
      if (res.data.length > 0) {
        setRegForm((prev) => ({ ...prev, model_id: res.data[0].model_id }));
      }
    }).catch(() => {});
  }, []);

  const handleCheckSerial = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setCheckedUnit(null);
    try {
      const res = await api.checkSerial(snQuery);
      setCheckedUnit(res.data);
      setInspForm((prev) => ({ ...prev, perangkat_id: res.data.perangkat_id }));
      setNotice({ type: "ok", text: `Unit ditemukan: ${res.data.merek} ${res.data.nama_model}` });
    } catch (err) {
      setNotice({ type: "err", text: (err as Error).message });
    }
  };

  const handleRegisterPerangkat = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const res = await api.registerPerangkat(regForm);
      setInspForm((prev) => ({ ...prev, perangkat_id: res.perangkat_id }));
      setNotice({ type: "ok", text: `Perangkat terdaftar dengan ID #${res.perangkat_id}` });
      setRegForm((prev) => ({ ...prev, serial_number: "", imei: "" }));
    } catch (err) {
      setNotice({ type: "err", text: (err as Error).message });
    }
  };

  const submitInspeksi = async (simulateRollback: boolean) => {
    setNotice(null);
    try {
      const res = await api.createInspeksi({
        ...inspForm,
        komponen,
        simulate_rollback: simulateRollback,
      });

      if (buktiFile && res.inspeksi_id) {
        const fd = new FormData();
        fd.append("inspeksi_id", String(res.inspeksi_id));
        fd.append("jenis_media", "FOTO");
        fd.append("file", buktiFile);
        await api.uploadBukti(fd);
      }

      setNotice({
        type: "ok",
        text: res.kode_sertifikat
          ? `Inspeksi #${res.inspeksi_id} berhasil di-COMMIT! Sertifikat: ${res.kode_sertifikat}`
          : `Inspeksi #${res.inspeksi_id} berhasil di-COMMIT sebagai DRAFT.`,
      });
      if (res.kode_sertifikat) {
        setKodeSertifikat(res.kode_sertifikat);
      }
      loadDashboard();
    } catch (err) {
      setNotice({ type: "err", text: (err as Error).message });
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSertifikatData(null);
    try {
      const res = await api.verifyCertificate(kodeSertifikat);
      setSertifikatData(res.data);
    } catch (err) {
      setNotice({ type: "err", text: (err as Error).message });
    }
  };

  const loadAudit = async () => {
    try {
      const res = await api.auditLogs();
      setAuditLogs(res.data);
    } catch (err) {
      setNotice({ type: "err", text: (err as Error).message });
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">CekElektronik (ElectroCheck)</h1>
              <p className="text-xs text-slate-400">Diagnostik & Sertifikasi Elektronik Bekas — Oracle 21c XE</p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs">
            <Activity className={`h-3.5 w-3.5 ${dbOnline ? "text-emerald-400" : "text-rose-400"}`} />
            <span>{dbOnline === null ? "Memeriksa DB..." : dbOnline ? "Oracle 21c XE Terhubung" : "DB Terputus"}</span>
          </div>
        </div>

        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-6 pb-2">
          {[
            { id: "dashboard", label: "Dashboard Inspeksi", icon: ClipboardCheck },
            { id: "perangkat", label: "Cek SN & Registrasi", icon: Cpu },
            { id: "inspeksi", label: "Inspeksi Baru (Atomik)", icon: FileSearch },
            { id: "verifikasi", label: "Verifikasi Sertifikat QR", icon: QrCode },
            { id: "audit", label: "Audit Log Trigger", icon: History },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id as Tab);
                  setNotice(null);
                  if (item.id === "audit") loadAudit();
                  if (item.id === "dashboard") loadDashboard();
                }}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-6">
        {notice && (
          <div
            className={`mb-6 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
              notice.type === "ok"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/40 bg-rose-500/10 text-rose-300"
            }`}
          >
            {notice.type === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        {tab === "dashboard" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Ringkasan Inspeksi (View: v_ringkasan_inspeksi)</h2>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  loadDashboard(e.target.value);
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm"
              >
                <option value="">Semua Status</option>
                <option value="FINAL">FINAL</option>
                <option value="DRAFT">DRAFT</option>
                <option value="DIBATALKAN">DIBATALKAN</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Perangkat</th>
                    <th className="px-4 py-3">Serial Number</th>
                    <th className="px-4 py-3">Skor</th>
                    <th className="px-4 py-3">Estimasi Harga</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {inspeksiList.map((row) => (
                    <tr key={row.inspeksi_id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-xs">#{row.inspeksi_id}</td>
                      <td className="px-4 py-3 font-medium">{row.merek} {row.nama_model}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-300">{row.serial_number}</td>
                      <td className="px-4 py-3">{row.skor_kesehatan ?? "-"}</td>
                      <td className="px-4 py-3">{formatIdr(row.estimasi_harga_wajar)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            row.status_laporan === "FINAL"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : row.status_laporan === "DRAFT"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-slate-700 text-slate-300"
                          }`}
                        >
                          {row.status_laporan}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {row.status_laporan === "DRAFT" && row.skor_kesehatan != null && (
                          <button
                            onClick={async () => {
                              try {
                                const res = await api.issueCertificate(row.inspeksi_id);
                                setKodeSertifikat(res.kode_sertifikat);
                                setNotice({ type: "ok", text: `Sertifikat diterbitkan: ${res.kode_sertifikat}` });
                                loadDashboard();
                              } catch (err) {
                                setNotice({ type: "err", text: (err as Error).message });
                              }
                            }}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium hover:bg-emerald-500"
                          >
                            Terbitkan QR
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {inspeksiList.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        Belum ada data inspeksi.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "perangkat" && (
          <section className="grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <h2 className="mb-3 text-base font-semibold">Validasi Nomor Seri / IMEI</h2>
              <form onSubmit={handleCheckSerial} className="flex gap-2">
                <input
                  value={snQuery}
                  onChange={(e) => setSnQuery(e.target.value)}
                  placeholder="Masukkan Serial Number atau IMEI"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  required
                />
                <button className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
                  Cek
                </button>
              </form>

              {checkedUnit && (
                <div className="mt-4 space-y-1.5 rounded-lg border border-slate-800 bg-slate-950 p-4 text-sm">
                  <p><span className="text-slate-400">ID Unit:</span> #{String(checkedUnit.perangkat_id)}</p>
                  <p><span className="text-slate-400">Model:</span> {String(checkedUnit.merek)} {String(checkedUnit.nama_model)}</p>
                  <p><span className="text-slate-400">Chipset:</span> {String(checkedUnit.cpu_chipset)}</p>
                  <p><span className="text-slate-400">RAM / Storage:</span> {String(checkedUnit.ram_gb)} GB / {String(checkedUnit.storage_gb)} GB</p>
                  <p><span className="text-slate-400">Harga Pasar Dasar:</span> {formatIdr(Number(checkedUnit.harga_pasar_dasar))}</p>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <h2 className="mb-3 text-base font-semibold">Registrasi Perangkat Baru</h2>
              <form onSubmit={handleRegisterPerangkat} className="space-y-3">
                <select
                  value={regForm.model_id}
                  onChange={(e) => setRegForm({ ...regForm, model_id: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                >
                  {models.map((m) => (
                    <option key={m.model_id} value={m.model_id}>
                      {m.kategori} — {m.merek} {m.nama_model} ({m.ram_gb}GB/{m.storage_gb}GB)
                    </option>
                  ))}
                </select>
                <input
                  value={regForm.serial_number}
                  onChange={(e) => setRegForm({ ...regForm, serial_number: e.target.value })}
                  placeholder="Serial Number (Unik)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  required
                />
                <input
                  value={regForm.imei}
                  onChange={(e) => setRegForm({ ...regForm, imei: e.target.value })}
                  placeholder="IMEI (Opsional untuk Laptop)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  value={regForm.tahun_produksi}
                  onChange={(e) => setRegForm({ ...regForm, tahun_produksi: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
                <button className="w-full rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
                  Daftarkan Unit
                </button>
              </form>
            </div>
          </section>
        )}

        {tab === "inspeksi" && (
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
            <h2 className="mb-4 text-lg font-semibold">Checklist Inspeksi Terpandu (Transaksi Atomik)</h2>
            <div className="mb-4 grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">ID Perangkat</label>
                <input
                  type="number"
                  value={inspForm.perangkat_id}
                  onChange={(e) => setInspForm({ ...inspForm, perangkat_id: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Nama Pemeriksa</label>
                <input
                  value={inspForm.nama_pemeriksa}
                  onChange={(e) => setInspForm({ ...inspForm, nama_pemeriksa: e.target.value })}
                  placeholder="Nama teknisi / penjual"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Bukti Foto/Log (Opsional)</label>
                <input
                  type="file"
                  onChange={(e) => setBuktiFile(e.target.files?.[0] || null)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm"
                />
              </div>
            </div>

            <div className="mb-4 space-y-2">
              {komponen.map((k, idx) => (
                <div key={k.nama_komponen} className="grid items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 p-3 md:grid-cols-5">
                  <span className="font-mono text-xs font-semibold text-emerald-400">{k.nama_komponen} ({k.bobot_persen}%)</span>
                  <select
                    value={k.kondisi}
                    onChange={(e) => {
                      const next = [...komponen];
                      next[idx].kondisi = e.target.value as KomponenInput["kondisi"];
                      setKomponen(next);
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm"
                  >
                    <option value="BAIK">BAIK</option>
                    <option value="MINOR">MINOR</option>
                    <option value="RUSAK">RUSAK</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={k.skor_komponen}
                    onChange={(e) => {
                      const next = [...komponen];
                      next[idx].skor_komponen = Number(e.target.value);
                      setKomponen(next);
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm"
                  />
                  <input
                    value={k.catatan_teknis}
                    onChange={(e) => {
                      const next = [...komponen];
                      next[idx].catatan_teknis = e.target.value;
                      setKomponen(next);
                    }}
                    placeholder="Catatan teknis"
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm md:col-span-2"
                  />
                </div>
              ))}
            </div>

            <label className="mb-4 flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={inspForm.terbitkan_sertifikat}
                onChange={(e) => setInspForm({ ...inspForm, terbitkan_sertifikat: e.target.checked })}
              />
              Langsung hitung skor & terbitkan Sertifikat QR (status FINAL)
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => submitInspeksi(false)}
                className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Simpan & COMMIT Transaksi
              </button>
              <button
                onClick={() => submitInspeksi(true)}
                className="flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <RotateCcw className="h-4 w-4" />
                Uji Simulasi ROLLBACK
              </button>
            </div>
          </section>
        )}

        {tab === "verifikasi" && (
          <section className="mx-auto max-w-2xl space-y-5">
            <form onSubmit={handleVerify} className="flex gap-2">
              <input
                value={kodeSertifikat}
                onChange={(e) => setKodeSertifikat(e.target.value)}
                placeholder="Masukkan Kode Sertifikat (mis. EC-2026-000001)"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm"
                required
              />
              <button className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
                Verifikasi
              </button>
            </form>

            {sertifikatData && (
              <div className="rounded-2xl border border-emerald-500/30 bg-slate-900 p-6">
                <div className="flex flex-col items-center gap-6 sm:flex-row">
                  <div className="rounded-xl bg-white p-3">
                    <QRCodeSVG value={`${sertifikatData.kode_sertifikat}|${sertifikatData.qr_payload_hash}`} size={132} />
                  </div>
                  <div className="space-y-1.5 text-sm">
                    <span className="inline-block rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                      SERTIFIKAT {sertifikatData.status_sertifikat}
                    </span>
                    <h3 className="text-lg font-bold">{sertifikatData.merek} {sertifikatData.nama_model}</h3>
                    <p className="font-mono text-xs text-slate-400">Kode: {sertifikatData.kode_sertifikat} • SN: {sertifikatData.serial_number}</p>
                    <p>Skor Kesehatan: <strong className="text-emerald-400">{sertifikatData.skor_kesehatan}/100</strong></p>
                    <p>Estimasi Harga Wajar: <strong className="text-emerald-400">{formatIdr(sertifikatData.estimasi_harga_wajar)}</strong></p>
                    <p className="break-all font-mono text-[11px] text-slate-500">SHA-256: {sertifikatData.qr_payload_hash}</p>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {tab === "audit" && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Audit Log (Trigger Proteksi FINAL & Perubahan Status)</h2>
              <button onClick={loadAudit} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs hover:bg-slate-800">
                Refresh
              </button>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-4 py-3">Tabel</th>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Aksi</th>
                    <th className="px-4 py-3">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {auditLogs.map((log) => (
                    <tr key={log.audit_id}>
                      <td className="px-4 py-2.5 font-mono text-slate-400">{log.waktu_aksi}</td>
                      <td className="px-4 py-2.5 font-semibold">{log.nama_tabel}</td>
                      <td className="px-4 py-2.5">#{log.record_id}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded px-2 py-0.5 font-mono ${log.aksi.startsWith("BLOCKED") ? "bg-rose-500/20 text-rose-300" : "bg-sky-500/20 text-sky-300"}`}>
                          {log.aksi}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">{log.keterangan}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
