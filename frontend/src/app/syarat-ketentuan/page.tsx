import type { Metadata } from 'next';
import Link from 'next/link';
import {
  LegalDocument,
  LegalList,
  LegalSection,
} from '@/components/layout/LegalDocument';

export const metadata: Metadata = {
  title: 'Syarat dan Ketentuan',
  description: 'Ketentuan penggunaan layanan SakuBerkas bagi pengunjung web publik dan pengguna API.',
};

export default function SyaratKetentuanPage() {
  return (
    <LegalDocument
      title="Syarat dan Ketentuan"
      description="Ketentuan yang berlaku saat Anda mengakses dan menggunakan situs web serta API SakuBerkas."
      updatedAt="22 Desember 2026"
    >
      <LegalSection title="1. Penerimaan Ketentuan">
        <p>
          Dengan mengakses atau menggunakan SakuBerkas, Anda dianggap telah membaca
          dan menyetujui Syarat dan Ketentuan ini. Bila Anda tidak setuju, jangan
          gunakan layanan.
        </p>
      </LegalSection>

      <LegalSection title="2. Deskripsi Layanan">
        <p>
          SakuBerkas menyediakan ruang kerja konversi dokumen, PDF Studio, dan
          generator pas foto. Sebagian proses berjalan langsung di browser
          (client-side), sedangkan proses berat seperti konversi Office, kompresi
          PDF, OCR, proteksi/pembukaan PDF, dan repair dijalankan di server
          melalui antrean pekerjaan.
        </p>
      </LegalSection>

      <LegalSection title="3. Akses Web Publik dan API Key">
        <LegalList
          items={[
            'Web publik dapat diakses tanpa akun dan dibatasi oleh rate limit per alamat IP, misalnya 15 proses per jam.',
            'Akses API menggunakan header X-API-Key dengan kuota awal 30 permintaan per menit dan 500 proses per bulan per kunci.',
            'API Key bersifat pribadi. Anda bertanggung jawab menjaga kerahasiaan kunci dan seluruh aktivitas yang dilakukan dengan kunci tersebut.',
            'Pemilik layanan dapat menonaktifkan API Key yang disalahgunakan atau melanggar ketentuan.',
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Batas Teknis dan Antrean">
        <LegalList
          items={[
            'Ukuran maksimal setiap file adalah 50 MB.',
            'Maksimal 2 pekerjaan berat berjalan bersamaan; permintaan berikutnya menunggu dalam antrean.',
            'Target performa untuk dokumen normal berukuran 10 MB adalah maksimal 60 detik untuk konversi/kompresi dan maksimal 120 detik untuk OCR. Angka ini adalah target pengujian, bukan jaminan waktu selesai.',
            'Pekerjaan dapat gagal karena format tidak didukung, file rusak, password salah, atau gangguan layanan.',
          ]}
        />
      </LegalSection>

      <LegalSection title="5. Kewajiban dan Larangan Pengguna">
        <p>
          Anda wajib menggunakan layanan secara sah dan tidak melanggar hak pihak
          lain. Larangan penggunaan secara rinci diatur dalam{' '}
          <Link
            href="/kebijakan-penggunaan"
            className="font-semibold text-mirai-600 dark:text-mirai-200 hover:underline"
          >
            Kebijakan Penggunaan Layanan
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection title="6. Konten dan Hak Anda">
        <LegalList
          items={[
            'Anda tetap memegang hak atas file dan dokumen yang Anda unggah. Anda menyatakan memiliki hak atau izin yang cukup untuk memproses file tersebut.',
            'Anda memberikan izin terbatas kepada SakuBerkas untuk memproses file semata-mata guna menjalankan fitur yang Anda minta.',
            'File di server hanya disimpan sementara dan dihapus otomatis maksimal 30 menit setelah pekerjaan selesai. File pengguna tidak dipakai untuk pelatihan AI dan isi dokumen tidak dicatat dalam log aplikasi.',
          ]}
        />
      </LegalSection>

      <LegalSection title="7. Layanan Sebagaimana Adanya">
        <p>
          Layanan disediakan &ldquo;sebagaimana adanya&rdquo; dan &ldquo;sebagaimana
          tersedia&rdquo; tanpa jaminan bahwa hasil konversi selalu akurat, lengkap,
          atau sesuai kebutuhan tertentu. Selalu simpan cadangan file asli dan
          periksa hasil sebelum digunakan untuk keperluan penting.
        </p>
      </LegalSection>

      <LegalSection title="8. Batas Tanggung Jawab">
        <p>
          Sejauh diperbolehkan oleh hukum yang berlaku, pemilik layanan tidak
          bertanggung jawab atas kerugian tidak langsung, kehilangan data, atau
          kerugian akibat penggunaan atau ketidakmampuan menggunakan layanan.
          Ketentuan batas tanggung jawab ini masih berupa draf dan perlu ditinjau
          ahli hukum sebelum rilis publik.
        </p>
      </LegalSection>

      <LegalSection title="9. Penangguhan dan Penghentian">
        <p>
          Pemilik layanan dapat membatasi, menangguhkan, atau menghentikan akses
          bila terjadi pelanggaran ketentuan, penyalahgunaan, atau ancaman terhadap
          keamanan dan ketersediaan layanan.
        </p>
      </LegalSection>

      <LegalSection title="10. Perubahan Ketentuan">
        <p>
          Ketentuan ini dapat diperbarui sewaktu-waktu. Versi terbaru akan
          dipublikasikan pada halaman ini dengan tanggal pembaruan. Penggunaan
          layanan setelah pembaruan berarti Anda menyetujui ketentuan yang berlaku.
        </p>
      </LegalSection>

      <LegalSection title="11. Hukum yang Berlaku">
        <p>
          Ketentuan ini tunduk pada hukum Republik Indonesia. Mekanisme
          penyelesaian sengketa yang spesifik belum ditetapkan dan perlu
          dilengkapi pemilik layanan sebelum rilis publik.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
