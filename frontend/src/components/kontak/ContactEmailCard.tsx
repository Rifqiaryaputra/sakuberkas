'use client';

import { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { buttonVariants } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

const CONTACT_EMAIL = 'boocyncode@gmail.com';
const MAILTO_HREF = `mailto:${CONTACT_EMAIL}?subject=Pertanyaan%20SakuBerkas`;

export function ContactEmailCard() {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(CONTACT_EMAIL);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = CONTACT_EMAIL;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      toast('Alamat email berhasil disalin.', 'success');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      toast('Gagal menyalin alamat email. Silakan salin secara manual.', 'error');
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-surface-dark sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200">
          <Mail className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
            Email Resmi
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            Satu-satunya kanal kontak resmi SakuBerkas saat ini.
          </p>
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-mirai-200/80 bg-mirai-50/60 px-4 py-3 dark:border-mirai-500/30 dark:bg-mirai-500/10">
        <p className="text-[11px] font-bold uppercase tracking-wider text-mirai-600 dark:text-mirai-200">
          Alamat Email
        </p>
        <p className="mt-1 break-all text-sm font-semibold text-slate-900 dark:text-white sm:text-base">
          {CONTACT_EMAIL}
        </p>
      </div>

      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
        <a href={MAILTO_HREF} className={buttonVariants({ variant: 'primary', size: 'lg' })}>
          <Mail className="h-4 w-4" aria-hidden="true" />
          Kirim Email
        </a>
        <button
          type="button"
          onClick={handleCopy}
          className={buttonVariants({ variant: 'outline', size: 'lg' })}
        >
          {copied ? (
            <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          {copied ? 'Tersalin' : 'Salin Alamat Email'}
        </button>
      </div>
    </div>
  );
}
