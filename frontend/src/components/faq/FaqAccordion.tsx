'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FaqItem {
  question: string;
  answer: string;
}

export interface FaqCategory {
  id: string;
  title: string;
  items: FaqItem[];
}

interface FaqAccordionProps {
  categories: FaqCategory[];
}

export function FaqAccordion({ categories }: FaqAccordionProps) {
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({});

  function toggleItem(key: string) {
    setOpenItems((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));
  }

  return (
    <div className="space-y-7 sm:space-y-8">
      {categories.map((category) => (
        <section key={category.id} aria-labelledby={`faq-category-${category.id}`}>
          <h2
            id={`faq-category-${category.id}`}
            className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            <span
              className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-mirai-500"
              aria-hidden="true"
            />
            {category.title}
          </h2>

          <div className="space-y-2">
            {category.items.map((item, index) => {
              const key = `${category.id}-${index}`;
              const isOpen = Boolean(openItems[key]);
              const triggerId = `faq-trigger-${key}`;
              const panelId = `faq-panel-${key}`;

              return (
                <div
                  key={key}
                  className={cn(
                    'overflow-hidden rounded-xl border bg-white transition-colors dark:bg-surface-dark',
                    isOpen
                      ? 'border-mirai-300 dark:border-mirai-500/50'
                      : 'border-slate-200/80 dark:border-slate-800',
                  )}
                >
                  <h3>
                    <button
                      type="button"
                      id={triggerId}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleItem(key)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mirai-500/40 dark:text-slate-100 dark:hover:bg-slate-800/40 sm:px-5"
                    >
                      <span>{item.question}</span>
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 dark:text-slate-500',
                          isOpen && 'rotate-180 text-mirai-500 dark:text-mirai-300',
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  </h3>

                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    className={cn(
                      'grid transition-all duration-200 ease-out',
                      isOpen
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0',
                    )}
                  >
                    <div className="overflow-hidden">
                      <p className="px-4 pb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:px-5">
                        {item.answer}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
