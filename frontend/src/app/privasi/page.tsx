import type { Metadata } from 'next';
import Link from 'next/link';
import {
  LegalDocument,
  LegalList,
  LegalSection,
} from '@/components/layout/LegalDocument';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi',
  description:
    'Informasi mengenai pengelolaan data, file sementara, dan privasi pengguna SakuBerkas.',
};

export default function PrivasiPage() {
  return (
    <LegalDocument
      title="Kebijakan Privasi"
      description="Informasi mengenai pengelolaan data dan privasi pengguna saat memakai situs web dan API SakuBerkas."
      updatedAt="22 Desember 2026"
    >
      <LegalSection title="1. Ruang Lingkup">
        <p>
          Kebijakan Privasi ini menjelaskan bagaimana SakuBerkas memproses file,
          metadata teknis, dan data koneksi ketika Anda menggunakan situs web,
          ruang kerja konversi dokumen, PDF Studio, generator pas foto, maupun API.
          Dengan menggunakan layanan, Anda memahami praktik yang dijelaskan pada
          halaman ini.
        </p>
      </LegalSection>

      <LegalSection title="2. Data yang Kami Proses">
        <LegalList
          items={[
            <>
              <strong>File yang Anda pilih.</strong> Fitur yang berjalan di browser
              (client-side), seperti konversi gambar ke PDF, PDF ke gambar/Markdown,
              editor PDF dasar, dan generator pas foto, memproses file langsung di
              perangkat Anda dan tidak mengirimkannya ke server.
            </>,
            <>
              <strong>File untuk fitur backend.</strong> Fitur berat seperti
              konversi Office, kompresi PDF, OCR, perlindungan/pembukaan password
              PDF, dan repair PDF mengunggah file ke server SakuBerkas agar dapat
              diproses sementara.
            </>,
            <>
              <strong>Metadata pekerjaan.</strong> Untuk kebutuhan antrean,
              pemantauan, dan keamanan, sistem menyimpan metadata teknis seperti ID
              pekerjaan, jenis operasi, status, ukuran file, nama/ekstensi file,
              waktu mulai dan selesai, ringkasan kesalahan teknis, alamat IP, serta
              ID/hash API Key. Nilai penuh API Key hanya ditampilkan sekali saat
              dibuat dan tidak disimpan di basis data.
            </>,
            <>
              <strong>Data koneksi dan proteksi.</strong> Alamat IP dan catatan
              teknis koneksi dapat diproses untuk rate limit, keamanan, dan
              pencegahan penyalahgunaan. Layanan dapat menggunakan Cloudflare
              Tunnel dan Cloudflare Turnstile yang memproses metadata koneksi
              sesuai kebijakan Cloudflare.
            </>,
            <>
              <strong>Data di perangkat Anda.</strong> Preferensi tema dan API Key
              yang Anda masukkan sendiri (bila ada) dapat disimpan di{' '}
              <code>localStorage</code> browser. SakuBerkas tidak memiliki fitur
              akun pengguna pada tahap MVP.
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection title="3. Cara Kami Menggunakan Data">
        <LegalList
          items={[
            'Menjalankan proses konversi, kompresi, OCR, proteksi, dan perbaikan dokumen yang Anda minta.',
            'Mengelola antrean pekerjaan, batas ukuran unggahan, rate limit, dan kuota API Key.',
            'Menjaga keamanan layanan, mendeteksi penyalahgunaan, serta memantau kesehatan sistem.',
            'Mendiagnosis kegagalan teknis menggunakan metadata dan pesan kesalahan, bukan isi dokumen.',
          ]}
        />
        <p>
          Kami tidak menjual data pengguna dan tidak memakai data untuk iklan atau
          pembuatan profil.
        </p>
      </LegalSection>

      <LegalSection title="4. Penyimpanan Sementara dan Penghapusan">
        <p>
          File yang diproses di backend disimpan di ruang kerja sementara{' '}
          <code>/tmp/sakuberkas_jobs/{'{job_id}'}/</code>. File unggahan dan hasil
          dihapus otomatis maksimal 30 menit setelah pekerjaan selesai, dengan
          scheduler pembersihan yang berjalan setiap 10 menit. Password PDF untuk
          operasi Protect/Unlock hanya disimpan sementara pada file lokal dengan
          izin terbatas, dipakai saat proses berjalan, lalu dihapus dan tidak
          pernah ditulis ke basis data atau log.
        </p>
        <p>
          Rincian alur penyimpanan dan penghapusan dijelaskan pada halaman{' '}
          <Link
            href="/penghapusan-file"
            className="font-semibold text-mirai-600 dark:text-mirai-200 hover:underline"
          >
            Informasi Pengelolaan dan Penghapusan File
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection title="5. Isi Dokumen, Log, dan Pelatihan AI">
        <LegalList
          items={[
            'Isi dokumen tidak dicatat dalam log aplikasi. Log hanya menyimpan metadata teknis untuk pemantauan dan keamanan.',
            'File pengguna tidak digunakan untuk pelatihan AI (AI training) atau pengembangan model.',
            'Fitur AI yang tersedia di antarmuka, seperti pemisah background pas foto, berjalan di browser pengguna.',
          ]}
        />
      </LegalSection>

      <LegalSection title="6. Keamanan">
        <p>
          Akses publik melalui Cloudflare Tunnel menggunakan HTTPS. Backend
          menerapkan batas ukuran unggahan 50 MB, rate limit, antrean maksimal 2
          pekerjaan berat bersamaan, serta penyimpanan API Key dalam bentuk hash
          SHA-256. Meskipun demikian, tidak ada sistem yang sepenuhnya bebas risiko.
          Hindari mengunggah dokumen yang sangat sensitif bila Anda tidak nyaman
          dengan pemrosesan di server sementara.
        </p>
      </LegalSection>

      <LegalSection title="7. Hak dan Pilihan Anda">
        <LegalList
          items={[
            'Gunakan fitur client-side bila Anda ingin file tidak meninggalkan perangkat.',
            'Kosongkan preferensi tema atau API Key dengan menghapus data situs/localStorage di browser.',
            'Karena tidak ada akun dan file dihapus otomatis, Anda dapat berhenti menggunakan layanan kapan saja.',
            'Permintaan informasi atau keberatan terkait privasi dapat disampaikan melalui kanal resmi pemilik layanan yang dicantumkan setelah peninjauan draf ini.',
          ]}
        />
      </LegalSection>

      <LegalSection title="8. Perubahan Kebijakan">
        <p>
          Kebijakan ini dapat diperbarui seiring perubahan fitur atau kewajiban
          hukum. Perubahan akan ditampilkan pada halaman ini beserta tanggal
          pembaruan. Halaman ini masih berstatus draf dan perlu ditinjau pemilik
          layanan sebelum rilis publik.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
