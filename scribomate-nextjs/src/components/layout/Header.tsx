'use client';

// src/components/layout/Header.tsx
import React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { Settings, Github } from 'lucide-react';
import { ThemeToggle } from '@/components/shared/settings';
import { ProfileButton } from '@/components/shared/ProfileButton';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { isLocaleSwitchingEnabled } from '@/lib/i18n/locale';

export const Header: React.FC = () => {
  const router = useRouter();
  const { i18n } = useTranslation();

  const toggleLanguage = () => {
    const newLang = i18n.language === 'de' ? 'en' : 'de';
    i18n.changeLanguage(newLang);
  };

  return (
    <header className="glass border-b border-border backdrop-blur-xl z-50 bg-header flex-shrink-0">
      {/* Subtle gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-r from-purple-500/5 via-transparent to-mint-500/5" />

      <nav className="container mx-auto px-4 py-1.5 relative">
        <div className="flex justify-between items-center">
          {/* Logo/Title */}
          <Link
            href="/"
            className="text-2xl font-bold bg-gradient-to-r from-indigo-600 via-purple-600 to-cyan-600 bg-clip-text text-transparent hover:scale-105 transition-transform duration-300 cursor-pointer border-none bg-transparent outline-none"
            style={{
              filter: 'drop-shadow(0 0 10px rgba(139, 92, 246, 0.3))',
            }}
          >
            Scribomate
          </Link>

          <div className="flex items-center gap-6">
            {/* Settings Button */}
            <Link
              href="/settings"
              className="text-text-secondary hover:text-purple-600 transition-all duration-300 hover:scale-110"
              title="Settings"
            >
              <Settings className="w-6 h-6" />
            </Link>

            {/* GitHub Link */}
            <a
              href="https://github.com/loonylabs"
              target="_blank"
              rel="noopener noreferrer"
              className="text-text-secondary hover:text-purple-600 transition-all duration-300 hover:scale-110"
              title="GitHub"
            >
              <Github className="w-6 h-6" />
            </a>

            {/* Language Toggle */}
            {isLocaleSwitchingEnabled() && (
              <RichTooltip content={`Current: ${i18n.language?.toLowerCase().startsWith('de') ? 'Deutsch' : 'English'}`} size="compact">
                <button
                  onClick={toggleLanguage}
                  className="px-4 py-2 rounded-lg border border-purple-500/30 bg-purple-500/10 text-purple-600 font-medium hover:bg-purple-500/20 hover:border-purple-400/50 hover:text-purple-700 transition-all duration-300 cursor-pointer outline-none hover:shadow-[0_0_20px_rgba(139,92,246,0.3)]"
                >
                  {i18n.language?.toLowerCase().startsWith('de') ? 'DE' : 'EN'}
                </button>
              </RichTooltip>
            )}

            {/* Theme Toggle */}
            <ThemeToggle compact />

            {/* Profile Button */}
            <ProfileButton compact />
          </div>
        </div>
      </nav>
    </header>
  );
};

export default Header;
