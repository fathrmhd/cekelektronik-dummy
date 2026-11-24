"""CekElektronik (ElectroCheck) Flask REST API connected to Oracle 21c XE."""

import hashlib
import os
from pathlib import Path

import oracledb
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.utils import secure_filename

from db import get_connection, rows_to_dicts

app = Flask(__name__)
CORS(app)

UPLOAD_DIR = Path(os.getenv("UPLOAD_FOLDER", "uploads"))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


@app.get("/api/health")
def health_check():
    """Verify API and Oracle Database connectivity."""
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1 AS ok FROM dual")
                row = cur.fetchone()
        return jsonify({"status": "ok", "database": "connected", "check": row[0]}), 200
    except Exception as exc:
        return jsonify({"status": "error", "database": "disconnected", "detail": str(exc)}), 500


@app.get("/api/models")
def list_models():
    """Return all factory reference models."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT model_id, kategori, merek, nama_model, cpu_chipset,
                       ram_gb, storage_gb, kapasitas_baterai_mah,
                       ukuran_layar_inci, harga_pasar_dasar
                FROM master_model
                ORDER BY merek, nama_model
                """
            )
            return jsonify({"data": rows_to_dicts(cur)}), 200


@app.get("/api/perangkat/cek")
def check_serial_number():
    """Validate device serial number or IMEI against registered units and factory model."""
    serial_number = (request.args.get("serial_number") or "").strip()
    if not serial_number:
        return jsonify({"error": "Parameter serial_number wajib diisi"}), 400

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.perangkat_id, p.serial_number, p.imei, p.tahun_produksi,
                       p.status_registrasi, m.model_id, m.kategori, m.merek,
                       m.nama_model, m.cpu_chipset, m.ram_gb, m.storage_gb,
                       m.kapasitas_baterai_mah, m.ukuran_layar_inci, m.harga_pasar_dasar
                FROM perangkat p
                JOIN master_model m ON p.model_id = m.model_id
                WHERE p.serial_number = :sn OR p.imei = :sn
                """,
                {"sn": serial_number},
            )
            rows = rows_to_dicts(cur)

    if not rows:
        return jsonify({"found": False, "message": "Perangkat belum terdaftar"}), 404
    return jsonify({"found": True, "data": rows[0]}), 200


@app.post("/api/perangkat")
def register_perangkat():
    """Register a physical device unit linked to a factory model."""
    payload = request.get_json(silent=True) or {}
    model_id = payload.get("model_id")
    serial_number = (payload.get("serial_number") or "").strip()
    imei = (payload.get("imei") or "").strip() or None
    tahun_produksi = payload.get("tahun_produksi")
    status_registrasi = payload.get("status_registrasi", "TERVERIFIKASI")

    if not model_id or not serial_number:
        return jsonify({"error": "model_id dan serial_number wajib diisi"}), 400

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                new_id = cur.var(oracledb.NUMBER)
                cur.execute(
                    """
                    INSERT INTO perangkat (
                        model_id, serial_number, imei, tahun_produksi, status_registrasi
                    ) VALUES (
                        :model_id, :serial_number, :imei, :tahun_produksi, :status_registrasi
                    )
                    RETURNING perangkat_id INTO :new_id
                    """,
                    {
                        "model_id": int(model_id),
                        "serial_number": serial_number,
                        "imei": imei,
                        "tahun_produksi": int(tahun_produksi) if tahun_produksi else None,
                        "status_registrasi": status_registrasi,
                        "new_id": new_id,
                    },
                )
            conn.commit()
            created_id = int(new_id.getvalue()[0])
        return jsonify({"message": "Perangkat berhasil didaftarkan", "perangkat_id": created_id}), 201
    except oracledb.IntegrityError as exc:
        return jsonify({"error": "Serial number atau IMEI sudah terdaftar", "detail": str(exc)}), 409
    except Exception as exc:
        return jsonify({"error": "Gagal mendaftarkan perangkat", "detail": str(exc)}), 400


@app.get("/api/inspeksi")
def list_inspeksi():
    """Fetch recent inspection summaries from v_ringkasan_inspeksi view."""
    status_filter = (request.args.get("status") or "").strip().upper()
    with get_connection() as conn:
        with conn.cursor() as cur:
            if status_filter in ("DRAFT", "FINAL", "DIBATALKAN"):
                cur.execute(
                    """
                    SELECT * FROM v_ringkasan_inspeksi
                    WHERE status_laporan = :status_laporan
                    ORDER BY tanggal_inspeksi DESC
                    FETCH FIRST 50 ROWS ONLY
                    """,
                    {"status_laporan": status_filter},
                )
            else:
                cur.execute(
                    """
                    SELECT * FROM v_ringkasan_inspeksi
                    ORDER BY tanggal_inspeksi DESC
                    FETCH FIRST 50 ROWS ONLY
                    """
                )
            return jsonify({"data": rows_to_dicts(cur)}), 200


@app.get("/api/inspeksi/<int:inspeksi_id>")
def get_inspeksi_detail(inspeksi_id: int):
    """Fetch full details of a single inspection, its components, evidence, and certificate."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT i.inspeksi_id, i.perangkat_id, i.nama_pemeriksa, i.tanggal_inspeksi,
                       i.skor_kesehatan, i.estimasi_harga_wajar, i.status_laporan, i.catatan_umum,
                       p.serial_number, p.imei, m.kategori, m.merek, m.nama_model, m.harga_pasar_dasar
                FROM inspeksi i
                JOIN perangkat p ON i.perangkat_id = p.perangkat_id
                JOIN master_model m ON p.model_id = m.model_id
                WHERE i.inspeksi_id = :inspeksi_id
                """,
                {"inspeksi_id": inspeksi_id},
            )
            header = rows_to_dicts(cur)
            if not header:
                return jsonify({"error": "Inspeksi tidak ditemukan"}), 404

            cur.execute(
                """
                SELECT detail_id, nama_komponen, kondisi, skor_komponen, bobot_persen, catatan_teknis
                FROM detail_komponen
                WHERE inspeksi_id = :inspeksi_id
                ORDER BY detail_id
                """,
                {"inspeksi_id": inspeksi_id},
            )
            komponen = rows_to_dicts(cur)

            cur.execute(
                """
                SELECT bukti_id, detail_id, jenis_media, file_path, checksum_sha256, uploaded_at
                FROM bukti
                WHERE inspeksi_id = :inspeksi_id
                ORDER BY uploaded_at DESC
                """,
                {"inspeksi_id": inspeksi_id},
            )
            bukti = rows_to_dicts(cur)

            cur.execute(
                """
                SELECT sertifikat_id, kode_sertifikat, qr_payload_hash, diterbitkan_pada, status_sertifikat
                FROM sertifikat
                WHERE inspeksi_id = :inspeksi_id
                """,
                {"inspeksi_id": inspeksi_id},
            )
            sertifikat = rows_to_dicts(cur)

    return jsonify(
        {
            "inspeksi": header[0],
            "detail_komponen": komponen,
            "bukti": bukti,
            "sertifikat": sertifikat[0] if sertifikat else None,
        }
    ), 200


@app.post("/api/inspeksi")
def create_inspeksi_atomic():
    """
    Create inspection + component checklist + optional evidence in ONE atomic transaction.
    Calls sp_hitung_skor_inspeksi and optionally sp_terbitkan_sertifikat.
    Supports simulate_rollback=True to demonstrate atomic ROLLBACK.
    """
    payload = request.get_json(silent=True) or {}
    perangkat_id = payload.get("perangkat_id")
    nama_pemeriksa = (payload.get("nama_pemeriksa") or "").strip()
    catatan_umum = (payload.get("catatan_umum") or "").strip() or None
    komponen_list = payload.get("komponen") or []
    terbitkan = bool(payload.get("terbitkan_sertifikat", False))
    simulate_rollback = bool(payload.get("simulate_rollback", False))

    if not perangkat_id or not nama_pemeriksa or not komponen_list:
        return jsonify({"error": "perangkat_id, nama_pemeriksa, dan komponen wajib diisi"}), 400

    conn = get_connection()
    inspeksi_id = None
    try:
        with conn.cursor() as cur:
            new_id = cur.var(oracledb.NUMBER)
            cur.execute(
                """
                INSERT INTO inspeksi (perangkat_id, nama_pemeriksa, catatan_umum)
                VALUES (:perangkat_id, :nama_pemeriksa, :catatan_umum)
                RETURNING inspeksi_id INTO :new_id
                """,
                {
                    "perangkat_id": int(perangkat_id),
                    "nama_pemeriksa": nama_pemeriksa,
                    "catatan_umum": catatan_umum,
                    "new_id": new_id,
                },
            )
            inspeksi_id = int(new_id.getvalue()[0])

            for item in komponen_list:
                cur.execute(
                    """
                    INSERT INTO detail_komponen (
                        inspeksi_id, nama_komponen, kondisi, skor_komponen, bobot_persen, catatan_teknis
                    ) VALUES (
                        :inspeksi_id, :nama_komponen, :kondisi, :skor_komponen, :bobot_persen, :catatan_teknis
                    )
                    """,
                    {
                        "inspeksi_id": inspeksi_id,
                        "nama_komponen": item["nama_komponen"],
                        "kondisi": item["kondisi"],
                        "skor_komponen": float(item["skor_komponen"]),
                        "bobot_persen": float(item["bobot_persen"]),
                        "catatan_teknis": item.get("catatan_teknis"),
                    },
                )

            if simulate_rollback:
                raise ValueError("Simulasi kegagalan transaksi: ROLLBACK dipicu agar tidak ada data parsial.")

            cur.callproc("sp_hitung_skor_inspeksi", [inspeksi_id])

            kode_sertifikat = None
            if terbitkan:
                kode_var = cur.var(oracledb.STRING)
                cur.callproc("sp_terbitkan_sertifikat", [inspeksi_id, kode_var])
                kode_sertifikat = kode_var.getvalue()

        conn.commit()
        return jsonify(
            {
                "message": "Transaksi inspeksi berhasil di-COMMIT",
                "inspeksi_id": inspeksi_id,
                "kode_sertifikat": kode_sertifikat,
            }
        ), 201
    except Exception as exc:
        conn.rollback()
        return jsonify(
            {
                "error": "Transaksi gagal dan telah di-ROLLBACK secara atomik",
                "detail": str(exc),
                "rolled_back": True,
            }
        ), 400
    finally:
        conn.close()


@app.post("/api/inspeksi/<int:inspeksi_id>/sertifikat")
def issue_certificate(inspeksi_id: int):
    """Issue a digital QR certificate for an inspection."""
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            kode_var = cur.var(oracledb.STRING)
            cur.callproc("sp_terbitkan_sertifikat", [inspeksi_id, kode_var])
            kode = kode_var.getvalue()
        conn.commit()
        return jsonify({"message": "Sertifikat berhasil diterbitkan", "kode_sertifikat": kode}), 201
    except Exception as exc:
        conn.rollback()
        return jsonify({"error": "Gagal menerbitkan sertifikat", "detail": str(exc)}), 400
    finally:
        conn.close()


@app.post("/api/bukti/upload")
def upload_bukti():
    """Upload evidence file (photo/video/diagnostic log) and store SHA-256 metadata."""
    inspeksi_id = request.form.get("inspeksi_id")
    detail_id = request.form.get("detail_id") or None
    jenis_media = (request.form.get("jenis_media") or "FOTO").upper()
    file = request.files.get("file")

    if not inspeksi_id or not file or not file.filename:
        return jsonify({"error": "inspeksi_id dan file wajib dikirim"}), 400

    filename = secure_filename(file.filename)
    content = file.read()
    sha256_hash = hashlib.sha256(content).hexdigest()

    target_path = UPLOAD_DIR / f"{inspeksi_id}_{sha256_hash[:8]}_{filename}"
    target_path.write_bytes(content)

    with get_connection() as conn:
        with conn.cursor() as cur:
            new_id = cur.var(oracledb.NUMBER)
            cur.execute(
                """
                INSERT INTO bukti (inspeksi_id, detail_id, jenis_media, file_path, checksum_sha256)
                VALUES (:inspeksi_id, :detail_id, :jenis_media, :file_path, :checksum_sha256)
                RETURNING bukti_id INTO :new_id
                """,
                {
                    "inspeksi_id": int(inspeksi_id),
                    "detail_id": int(detail_id) if detail_id else None,
                    "jenis_media": jenis_media,
                    "file_path": str(target_path),
                    "checksum_sha256": sha256_hash,
                    "new_id": new_id,
                },
            )
        conn.commit()
        bukti_id = int(new_id.getvalue()[0])

    return jsonify({"message": "Bukti berhasil diunggah", "bukti_id": bukti_id, "checksum_sha256": sha256_hash}), 201


@app.get("/api/sertifikat/<kode_sertifikat>")
def verify_certificate(kode_sertifikat: str):
    """Verify digital certificate via public view v_laporan_sertifikat."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT * FROM v_laporan_sertifikat
                WHERE kode_sertifikat = :kode_sertifikat
                """,
                {"kode_sertifikat": kode_sertifikat.strip()},
            )
            rows = rows_to_dicts(cur)

    if not rows:
        return jsonify({"valid": False, "error": "Sertifikat tidak ditemukan"}), 404
    return jsonify({"valid": True, "data": rows[0]}), 200


@app.get("/api/audit-log")
def list_audit_log():
    """Return latest 50 trigger/procedure audit trail entries."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT audit_id, nama_tabel, record_id, aksi,
                       nilai_lama, nilai_baru, keterangan, waktu_aksi
                FROM audit_log
                ORDER BY audit_id DESC
                FETCH FIRST 50 ROWS ONLY
                """
            )
            return jsonify({"data": rows_to_dicts(cur)}), 200


if __name__ == "__main__":
    host = os.getenv("FLASK_HOST", "0.0.0.0")
    port = int(os.getenv("FLASK_PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    app.run(host=host, port=port, debug=debug)
