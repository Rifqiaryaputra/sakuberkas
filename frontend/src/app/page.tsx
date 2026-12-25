import { SakuHero3D } from '@/components/home/SakuHero3D';

const HIGHLIGHTS = [
  {
    title: 'Ringkas Tanpa Banyak Halaman',
    description:
      'Belasan alat terpisah diringkas menjadi 3 ruang kerja utama yang bersih, cepat, dan mudah digunakan di desktop maupun HP.',
  },
  {
    title: 'Privasi & Keamanan Terjaga',
    description:
      'Mayoritas proses berjalan langsung di perangkat Anda, tanpa menyimpan file pribadi secara permanen.',
  },
  {
    title: 'Nyaman di Mobile & Desktop',
    description:
      'Mendukung sentuhan layar untuk mengurutkan halaman, tanda tangan digital, hingga pratinjau langsung pas foto A4.',
  },
];

export default function HomePage() {
  return (
    <main id="top" className="flex-1 w-full">
      <SakuHero3D />

      {/* KEUNGGULAN SAKUBERKAS */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <section className="pt-6 pb-16">
          <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800 md:py-8">
            {HIGHLIGHTS.map((highlight) => (
              <div key={highlight.title} className="py-6 md:py-0 md:px-8 first:pl-0">
                <h3 className="font-bold text-slate-900 dark:text-white">{highlight.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {highlight.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
