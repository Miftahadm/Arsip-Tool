import React, { useState } from 'react';
import {
  ArrowRight,
  FileSpreadsheet,
  FolderSearch,
  Lock,
  ScanLine,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { ArchiveDocument, LocalBackupSnapshot, OcrEngineMode, SystemSettings } from '../types/archive';
import type { AppView } from './TopBar';

interface DashboardOverviewProps {
  settings: SystemSettings;
  documents: ArchiveDocument[];
  backups: LocalBackupSnapshot[];
  ocrMode: OcrEngineMode;
  driveConnected: boolean;
  onNavigate: (view: AppView) => void;
}

interface FeatureGuideCard {
  id: string;
  step: string;
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  actionLabel: string;
  targetView: AppView;
}

const FEATURE_CARDS: FeatureGuideCard[] = [
  {
    id: 'perspective-scan',
    step: '01',
    title: 'Pindai & Luruskan Dokumen Miring',
    description:
      'Ambil foto struk, nota, atau surat yang miring lalu geser 4 titik sudutnya. Sistem otomatis meluruskan kertas dan menjernihkan tulisan dengan filter Hitam-Putih atau Magic Color.',
    imageUrl: '/src/assets/images/guide_perspective_scan_1796094230205.jpg',
    imageAlt: 'Ilustrasi 4 titik sudut yang meluruskan kertas miring menjadi dokumen rapi',
    actionLabel: 'Buka Scanner',
    targetView: 'scanner',
  },
  {
    id: 'ocr-search',
    step: '02',
    title: 'Baca Teks Otomatis (OCR) & Cari di PDF',
    description:
      'Tulisan di foto langsung diekstrak menjadi teks yang bisa dicari. Anda dapat menemukan kata kunci tertentu di seluruh arsip maupun langsung di dalam file PDF hasil ekspor.',
    imageUrl: '/src/assets/images/guide_ocr_search_1796094230462.jpg',
    imageAlt: 'Ilustrasi pemindai optik membaca baris teks pada dokumen untuk pencarian cepat',
    actionLabel: 'Buka Arsip & Pencarian',
    targetView: 'archive',
  },
  {
    id: 'offline-drive',
    step: '03',
    title: 'Tetap Jalan Offline & Backup Google Drive',
    description:
      'Secara default seluruh data disimpan aman di perangkat tanpa perlu internet. Jika terhubung Google Drive, sistem membuat cadangan lokal otomatis dulu sebelum sinkronisasi.',
    imageUrl: '/src/assets/images/guide_offline_drive_1796094234321.jpg',
    imageAlt: 'Ilustrasi penyimpanan lokal perangkat yang terhubung aman ke folder Google Drive pribadi',
    actionLabel: 'Kelola Sinkronisasi',
    targetView: 'sync',
  },
  {
    id: 'export-share',
    step: '04',
    title: 'Ekspor PDF/Excel & Bagikan APK WhatsApp',
    description:
      'Ubah dokumen menjadi PDF yang teksnya bisa diseleksi, rekap seluruh arsip ke Excel (.xlsx) dalam satu klik, atau bagikan link installer Android APK ke WhatsApp.',
    imageUrl: '/src/assets/images/guide_export_share_1796094232327.jpg',
    imageAlt: 'Ilustrasi dokumen PDF, tabel spreadsheet Excel, dan ponsel untuk berbagi APK',
    actionLabel: 'Lihat Rilis & Bagikan APK',
    targetView: 'releases',
  },
];

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  settings,
  documents,
  backups,
  ocrMode,
  driveConnected,
  onNavigate,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <div className="space-y-12">
      {/* Hero: Tujuan Penggunaan Aplikasi */}
      <section className="grid grid-cols-1 gap-8 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:grid-cols-12 lg:items-stretch dark:border-slate-800 dark:bg-slate-900">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Panduan Singkat · {settings.appName}
            </p>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl text-balance dark:text-white">
              Simpan, Rapikan, dan Cari Dokumen Penting Langsung dari Perangkat Anda
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Aplikasi ini dibuat untuk membantu Anda mengarsipkan dokumen fisik—seperti faktur,
              kwitansi, kontrak, maupun catatan kerja—secara mandiri tanpa bergantung pada koneksi
              internet. Cukup foto, luruskan sudutnya, dan seluruh teks di dalamnya siap dicari
              kapan saja atau dicadangkan ke Google Drive pribadi Anda.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('scanner')}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              style={{ backgroundColor: settings.accentColor }}
            >
              <ScanLine className="h-4 w-4" />
              <span>Mulai Pindai Dokumen</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('archive')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FolderSearch className="h-4 w-4" />
              <span>Buka Arsip ({documents.length})</span>
            </button>
          </div>
        </div>

        {/* Ringkasan Kondisi Sistem Nyata */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ringkasan Ruang Kerja Saat Ini
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Status penyimpanan dan mode pembacaan teks yang sedang aktif di perangkat ini.
            </p>
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Dokumen Tersimpan</dt>
              <dd className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
                {documents.length}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Cadangan Lokal</dt>
              <dd className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
                {backups.length}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Mesin OCR Aktif</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {ocrMode === 'cloud' ? 'Cloud Vision (Online)' : 'Tesseract (Offline)'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Google Drive</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {driveConnected ? 'Terhubung & Siap' : 'Offline Lokal'}
              </dd>
            </div>
          </dl>

          <div className="mt-5 border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Alur sederhana: <strong className="font-medium text-slate-700 dark:text-slate-200">Foto</strong> ·{' '}
            <strong className="font-medium text-slate-700 dark:text-slate-200">Ekstrak Teks</strong> ·{' '}
            <strong className="font-medium text-slate-700 dark:text-slate-200">Simpan / Ekspor</strong>
          </div>
        </div>
      </section>

      {/* Cara Kerja Singkat 3 Langkah */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            Untuk Apa Aplikasi Ini Digunakan?
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Tiga kegunaan utama yang langsung bisa Anda pakai tanpa perlu pengaturan rumit.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              01. Mengubah Foto Jadi Scan Rapi
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Tidak punya mesin scanner? Foto kertas dari kamera HP atau unggah gambar, lalu tarik 4 sudutnya agar lurus seperti hasil mesin fotokopi.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              02. Mencari Isi Dokumen Dengan Cepat
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Tidak perlu membuka berkas satu per satu. Ketik nomor faktur atau nama klien di kotak pencarian, dan aplikasi langsung menyorot baris teksnya.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              03. Backup Pribadi Tanpa Bergantung Server Orang Lain
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Data tersimpan di perangkat Anda terlebih dahulu. Saat ingin pindah perangkat, sinkronkan ke Google Drive Anda sendiri dengan perlindungan cadangan otomatis.
            </p>
          </div>
        </div>
      </section>

      {/* Fitur-Fitur Utama Bergambar */}
      <section className="space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            Fitur yang Tersedia di Aplikasi Ini
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Pilih fitur mana saja di bawah ini untuk langsung mencobanya.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {FEATURE_CARDS.map((card) => (
            <article
              key={card.id}
              className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="aspect-[4/3] w-full overflow-hidden border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                {!failedImages[card.id] ? (
                  <img
                    src={card.imageUrl}
                    alt={card.imageAlt}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages((prev) => ({ ...prev, [card.id]: true }))}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-slate-100 text-xs text-slate-500 dark:bg-slate-950">
                    {card.title}
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <p className="font-mono text-xs text-slate-400 tabular-nums">
                    Fitur {card.step}
                  </p>
                  <h3 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {card.description}
                  </p>
                </div>

                <div className="mt-5 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(card.targetView)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium transition-colors hover:underline whitespace-nowrap shrink-0"
                    style={{ color: settings.accentColor }}
                  >
                    <span>{card.actionLabel}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Fitur Pendukung: Admin & Keamanan */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <FileSpreadsheet className="h-4 w-4 text-slate-500" />
            <h3 className="font-display text-base font-semibold">Ekspor PDF &amp; Excel Sekali Klik</h3>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Setiap dokumen dapat diunduh menjadi PDF berisi lapisan teks yang bisa dicari, atau diekspor massal ke file Excel (.xlsx) untuk pelaporan.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <Lock className="h-4 w-4 text-slate-500" />
            <h3 className="font-display text-base font-semibold">Panel Admin Terpusat</h3>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Admin dapat mengganti logo, nama aplikasi, warna aksen, dan pengumuman global yang otomatis tersebar ke seluruh perangkat terpasang.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium hover:underline"
            style={{ color: settings.accentColor }}
          >
            <span>Buka Panel Admin</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-slate-500" />
            <h3 className="font-display text-base font-semibold">Pembaruan GitHub &amp; Peringatan Keamanan</h3>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Terintegrasi pengecekan rilis APK dari GitHub, pemantauan error Sentry, dan notifikasi Telegram otomatis jika terjadi kegagalan sinkronisasi atau akses admin mencurigakan.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('releases')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium hover:underline"
            style={{ color: settings.accentColor }}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Cek Versi &amp; Bagikan APK</span>
          </button>
        </div>
      </section>
    </div>
  );
};
