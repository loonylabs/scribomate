'use client';

// src/app/faq/page.tsx
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';
import { ChevronDown, HelpCircle, CreditCard, Cpu, BookOpen, Shield } from 'lucide-react';
import { FAQ_SECTIONS, faqItemKeys, type FaqGroup } from '@/lib/config/faq.config';

const CATEGORY_ICONS: Record<FaqGroup, React.ReactNode> = {
  general: <HelpCircle className="w-6 h-6 text-violet-500" />,
  bookCreation: <BookOpen className="w-6 h-6 text-cyan-500" />,
  payment: <CreditCard className="w-6 h-6 text-amber-500" />,
  dataPrivacy: <Shield className="w-6 h-6 text-rose-500" />,
  technical: <Cpu className="w-6 h-6 text-emerald-500" />,
};

interface FAQItemProps {
  questionKey: string;
  answerKey: string;
  isOpen: boolean;
  onToggle: () => void;
}

const FAQItem: React.FC<FAQItemProps> = ({ questionKey, answerKey, isOpen, onToggle }) => {
  const { t } = useTranslation();

  return (
    <div className="border-b border-border/40 last:border-b-0">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between py-4 px-2 text-left hover:bg-highlight transition-colors rounded-lg"
        aria-expanded={isOpen}
      >
        <span className="text-text-primary font-medium pr-4">
          {t(questionKey)}
        </span>
        <ChevronDown
          className={`w-5 h-5 text-violet-500 transition-transform duration-200 flex-shrink-0 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>
      <div
        className={`overflow-hidden transition-all duration-200 ${
          isOpen ? 'max-h-96 pb-4' : 'max-h-0'
        }`}
      >
        <p className="text-text-secondary px-2 leading-relaxed font-light">
          {t(answerKey)}
        </p>
      </div>
    </div>
  );
};

interface FAQCategoryProps {
  titleKey: string;
  icon: React.ReactNode;
  items: Array<{ question: string; answer: string }>;
}

const FAQCategory: React.FC<FAQCategoryProps> = ({
  titleKey,
  icon,
  items,
}) => {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="mb-8">
      <h2 className="text-2xl font-serif font-bold text-text-primary mb-6 flex items-center gap-3">
        {icon}
        {t(titleKey)}
      </h2>
      <div className="bg-highlight/50 p-6 rounded-xl border border-border/40">
        {items.map((item, index) => (
          <FAQItem
            key={index}
            questionKey={item.question}
            answerKey={item.answer}
            isOpen={openIndex === index}
            onToggle={() => setOpenIndex(openIndex === index ? null : index)}
          />
        ))}
      </div>
    </div>
  );
};

export default function FaqClient() {
  const { t } = useTranslation();

  const faqCategories = FAQ_SECTIONS.map(({ group, count }) => ({
    titleKey: `faq.categories.${group}`,
    icon: CATEGORY_ICONS[group],
    items: faqItemKeys(group, count),
  }));

  return (
    <ScreenLayout>
      {/* Decorative background glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <main className="container mx-auto px-6 py-16 max-w-4xl relative z-10">
        {/* Header */}
        <div className="text-center mb-16">
          <h1 className="text-6xl md:text-7xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-4 tracking-tight">
            {t('faq.title')}
          </h1>
          <p className="text-text-secondary text-lg mt-4 font-light">
            {t('faq.subtitle')}
          </p>
          <div className="h-[2px] w-24 bg-gradient-to-r from-violet-600 to-cyan-500 mx-auto rounded-full mt-6"></div>
        </div>

        <div className="bg-panel p-10 md:p-16 rounded-[2.5rem] border border-border/40 shadow-2xl">
          {faqCategories.map((category, index) => (
            <FAQCategory key={index} {...category} />
          ))}

          {/* Contact Section */}
          <div className="mt-12 pt-8 border-t border-border/40 text-center">
            <h3 className="text-xl font-serif font-semibold text-text-primary mb-3">
              {t('faq.stillHaveQuestions')}
            </h3>
            <p className="text-text-secondary mb-4 font-light">
              {t('faq.contactUs')}
            </p>
            <a
              href="mailto:info@scribomate.ai"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-medium hover:from-violet-700 hover:to-cyan-700 transition-all duration-300 shadow-lg hover:shadow-violet-500/25"
            >
              {t('faq.emailUs')}
            </a>
          </div>
        </div>
      </main>
    </ScreenLayout>
  );
}
