/** Generate a small sample PDF client-side for trying merge or the workspace. */
export async function createSamplePdf(): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const chapters = [
    {
      heading: 'Laporan Tahunan 2026',
      subtitle: 'Ringkasan Kinerja Perusahaan',
      body: [
        'Dokumen contoh ini dibuat sepenuhnya di browser untuk mencoba',
        'fitur Atur Halaman, Edit & Watermark, Crop, dan Sign PDF.',
        '',
        'Pendapatan kuartal pertama hingga keempat menunjukkan tren',
        'pertumbuhan yang stabil di seluruh lini produk utama.',
        '',
        'Gunakan halaman ini untuk menguji ekstrak, split, rotasi,',
        'landscape, watermark, nomor halaman, serta tanda tangan digital.',
      ],
    },
    {
      heading: 'Proyeksi & Target',
      subtitle: 'Rencana Ekspansi Tahun Berikutnya',
      body: [
        'Fokus utama tahun depan adalah memperluas jangkauan pengguna',
        'serta meningkatkan keandalan layanan yang sudah berjalan.',
        '',
        'Tim akan memprioritaskan pengalaman mobile, kecepatan proses,',
        'dan privasi data pengguna di seluruh ruang kerja SakuBerkas.',
        '',
        'Dokumen ini dapat digabung dengan PDF lain sebagai lampiran.',
      ],
    },
  ];

  chapters.forEach((chapter, index) => {
    const page = doc.addPage([595.28, 841.89]);
    page.drawRectangle({
      x: 0,
      y: 760,
      width: 595.28,
      height: 81.89,
      color: rgb(0.93, 0.95, 1),
    });
    page.drawText('SAKUBERKAS', {
      x: 56,
      y: 796,
      size: 10,
      font: bold,
      color: rgb(0.29, 0.35, 0.88),
    });
    page.drawText(chapter.heading, {
      x: 56,
      y: 745,
      size: 24,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });
    page.drawText(chapter.subtitle, {
      x: 56,
      y: 720,
      size: 12,
      font: regular,
      color: rgb(0.39, 0.45, 0.55),
    });

    let y = 670;
    chapter.body.forEach((line) => {
      if (line) {
        page.drawText(line, {
          x: 56,
          y,
          size: 11,
          font: regular,
          color: rgb(0.2, 0.25, 0.33),
        });
      }
      y -= 21;
    });

    page.drawText(`Halaman ${index + 1} dari ${chapters.length}`, {
      x: 56,
      y: 44,
      size: 9,
      font: regular,
      color: rgb(0.45, 0.5, 0.58),
    });
  });

  return doc.save();
}
