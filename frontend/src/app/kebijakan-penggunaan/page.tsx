import type { Metadata } from 'next';
import {
  LegalDocument,
  LegalList,
  LegalSection,
} from '@/components/layout/LegalDocument';

export const metadata: Metadata = {
  title: 'Kebijakan Penggunaan Layanan',
  description: 'Aturan penggunaan yang wajar dan larangan penggunaan layanan SakuBerkas.',
};

export default function KebijakanPenggunaanPage() {
  return (
    <LegalDocument
      title="Kebijakan Penggunaan Layanan"
      description="Aturan penggunaan wajar (fair use) dan larangan penyalahgunaan situs web serta API SakuBerkas."
      updatedAt="22 Desember 2026"
    >
      <LegalSection title="1. Tujuan Kebijakan">
        <p>
          Kebijakan ini menjaga agar SakuBerkas tetap aman, adil, dan tersedia bagi
          semua pengguna. Kebijakan berlaku untuk penggunaan web publik tanpa akun
          maupun akses API dengan API Key.
        </p>
      </LegalSection>

      <LegalSection title="2. Penggunaan yang Dilarang">
        <LegalList
          items={[
            'Mengunggah atau memproses konten yang melanggar hukum, termasuk konten kekerasan, pelecehan, perjudian ilegal, penipuan, atau materi eksploitasi anak.',
            'Mengunggah file berisi malware, kode berbahaya, atau file yang dirancang untuk menyerang sistem.',
            'Memproses dokumen milik pihak lain tanpa izin atau hak yang sah.',
            'Mencoba mengakses, merusak, atau mengganggu server, akun, API Key, antrean, basis data, atau layanan pihak ketiga yang terhubung.',
            'Mengakali rate limit, kuota, batas ukuran unggahan, kontrol akses, atau proteksi CAPTCHA, termasuk dengan membuat banyak kunci atau memalsukan header.',
            'Menggunakan otomatisasi berlebihan, scraping, atau pengiriman massal yang membebani layanan di luar batas wajar.',
            'Menyalahgunakan hasil konversi untuk menyesatkan, memalsukan dokumen resmi, atau melanggar hak kekayaan intelektual.',
          ]}
        />
      </LegalSection>

      <LegalSection title="3. Batas Wajar dan Teknis">
        <LegalList
          items={[
            'Ukuran maksimal setiap file: 50 MB.',
            'Kapasitas pemrosesan berat: maksimal 2 pekerjaan berjalan bersamaan dan sisanya menunggu dalam antrean.',
            'Web publik: rate limit awal 15 proses per jam per alamat IP.',
            'API Key: rate limit awal 30 permintaan per menit dan kuota 500 proses per bulan per kunci.',
            'Antrean dan rate limit dapat disesuaikan oleh pemilik layanan untuk menjaga kestabilan.',
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Keamanan API Key">
        <LegalList
          items={[
            'Simpan API Key di tempat aman dan jangan menaruhnya di kode frontend publik atau repositori publik.',
            'Segera nonaktifkan kunci melalui CLI pemilik layanan bila kunci bocor atau tidak lagi digunakan.',
            'Aktivitas yang memakai API Key dianggap sebagai aktivitas pemegang kunci.',
          ]}
        />
      </LegalSection>

      <LegalSection title="5. Konten dan Privasi">
        <LegalList
          items={[
            'Anda bertanggung jawab atas legalitas dan hak penggunaan file yang diproses.',
            'File server-side hanya disimpan sementara dan dihapus maksimal 30 menit setelah pekerjaan selesai.',
            'File pengguna tidak digunakan untuk pelatihan AI dan isi dokumen tidak dicatat dalam log aplikasi; log hanya memuat metadata teknis.',
            'Gunakan fitur client-side bila file tidak boleh meninggalkan perangkat.',
          ]}
        />
      </LegalSection>

      <LegalSection title="6. Penegakan">
        <p>
          Pelanggaran terhadap kebijakan ini dapat menyebabkan pembatasan rate limit,
          penolakan permintaan, penonaktifan API Key, atau pemblokiran akses. Tindakan
          diambil untuk melindungi layanan, pengguna lain, dan pemilik layanan.
        </p>
      </LegalSection>

      <LegalSection title="7. Pelaporan dan Perubahan">
        <p>
          Laporan penyalahgunaan dapat disampaikan melalui kanal resmi pemilik
          layanan yang akan dicantumkan setelah peninjauan draf. Kebijakan ini dapat
          diperbarui sesuai kebutuhan operasional dan keamanan. Halaman ini masih
          berstatus draf dan perlu ditinjau pemilik layanan sebelum rilis publik.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
