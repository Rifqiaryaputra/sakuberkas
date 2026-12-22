import type { Metadata } from 'next';
import Link from 'next/link';
import {
  LegalDocument,
  LegalList,
  LegalSection,
} from '@/components/layout/LegalDocument';

export const metadata: Metadata = {
  title: 'Informasi Pengelolaan dan Penghapusan File',
  description:
    'Cara SakuBerkas menyimpan file sementara dan menghapus otomatis file pengguna maksimal 30 menit setelah pekerjaan selesai.',
};

export default function PenghapusanFilePage() {
  return (
    <LegalDocument
      title="Informasi Pengelolaan dan Penghapusan File"
      description="Penjelasan lokasi, masa simpan, dan mekanisme penghapusan otomatis file yang Anda unggah ke SakuBerkas."
      updatedAt="22 Desember 2026"
    >
      <LegalSection title="1. Ringkasan Singkat">
        <LegalList
          items={[
            'Fitur client-side memproses file langsung di browser Anda. File tidak dikirim ke server dan tidak tersimpan di SakuBerkas.',
            'Fitur backend (Office ke PDF, kompresi PDF, OCR, Protect/Unlock PDF, Repair PDF) mengunggah file ke server untuk diproses sementara.',
            'File upload dan hasil dihapus otomatis maksimal 30 menit setelah pekerjaan selesai.',
            'Isi dokumen tidak dicatat dalam log aplikasi dan file pengguna tidak digunakan untuk pelatihan AI.',
          ]}
        />
      </LegalSection>

      <LegalSection title="2. Alur Penyimpanan Sementara">
        <LegalList
          items={[
            <>Permintaan Anda membuat ID pekerjaan dan ruang kerja sementara di <code>/tmp/sakuberkas_jobs/{'{job_id}'}/</code>.</>,
            <>File unggahan disimpan di subfolder <code>input/</code>, lalu diproses oleh worker antrean (maksimal 2 pekerjaan berat berjalan bersamaan).</>,
            <>Hasil ditempatkan di subfolder <code>output/</code> dan dapat Anda unduh selama masa simpan berlaku.</>,
            <>Scheduler pembersihan berjalan setiap 10 menit dan menghapus ruang kerja pekerjaan yang sudah selesai melewati masa retensi.</>,
          ]}
        />
        <p>
          Untuk operasi PDF Studio yang membutuhkan password (Protect/Unlock),
          password hanya ditulis sementara ke file lokal berizin terbatas di ruang
          kerja pekerjaan, dipakai saat proses berjalan, lalu dihapus. Password tidak
          disimpan di basis data, Redis, maupun log.
        </p>
      </LegalSection>

      <LegalSection title="3. Jangka Waktu Penyimpanan">
        <LegalList
          items={[
            'Pekerjaan berstatus queued atau processing tidak dihapus selama masih menunggu atau diproses.',
            'Pekerjaan berstatus done atau failed dihapus otomatis maksimal 30 menit setelah pekerjaan selesai.',
            'Direktori yatim tanpa catatan pekerjaan di basis data juga dibersihkan setelah melewati masa retensi yang sama.',
            'File hasil yang belum sempat Anda unduh sebelum masa simpan berakhir akan hilang dan perlu diproses ulang.',
          ]}
        />
        <p>
          Aturan ini berlaku untuk file sementara. Catatan metadata pekerjaan
          (misalnya ID pekerjaan, jenis operasi, status, ukuran, waktu, alamat IP,
          dan ringkasan kesalahan teknis) dapat disimpan di basis data untuk
          pemantauan dan keamanan tanpa menyimpan isi dokumen.
        </p>
      </LegalSection>

      <LegalSection title="4. Yang Tidak Disimpan">
        <LegalList
          items={[
            'Isi dokumen tidak ditulis ke log aplikasi; log hanya memuat metadata teknis seperti ID pekerjaan, tipe, status, ukuran output, waktu, dan alamat IP.',
            'File pengguna tidak dipakai untuk pelatihan AI atau pengembangan model.',
            'Password PDF tidak pernah disimpan permanen di basis data, Redis, atau log.',
            'SakuBerkas tidak menyimpan salinan jangka panjang file hasil setelah ruang kerja sementara dihapus.',
          ]}
        />
      </LegalSection>

      <LegalSection title="5. Keterbatasan Penghapusan Manual">
        <p>
          Karena tidak ada akun pengguna dan masa simpan sangat singkat, file
          biasanya sudah terhapus otomatis sebelum permintaan penghapusan manual
          diperlukan. Bila Anda memiliki pertanyaan tentang pengelolaan file,
          hubungi kanal resmi pemilik layanan. Informasi lebih lanjut tentang
          pemrosesan data tersedia di{' '}
          <Link
            href="/privasi"
            className="font-semibold text-mirai-600 dark:text-mirai-200 hover:underline"
          >
            Kebijakan Privasi
          </Link>
          .
        </p>
        <p>
          Halaman ini masih berstatus draf dan perlu ditinjau pemilik layanan
          sebelum rilis publik.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
