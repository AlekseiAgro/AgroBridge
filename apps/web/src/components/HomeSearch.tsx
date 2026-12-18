'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { useRouter } from '@/i18n/navigation';
import { catalogSearchHref } from '@/lib/home-search';

export function HomeSearch() {
  const t = useTranslations('home');
  const tc = useTranslations('catalog');
  const locale = useLocale();
  const router = useRouter();
  const inputId = useId();
  const hintId = useId();
  const [q, setQ] = useState('');

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(catalogSearchHref(q));
  }

  return (
    // The GET action keeps search working before hydration.
    <form
      role="search"
      className="home-search"
      action={`/${locale}/catalog`}
      method="get"
      onSubmit={onSubmit}
    >
      <label htmlFor={inputId} className="sr-only">
        {t('searchLabel')}
      </label>
      <div className="home-search__bar">
        <svg
          className="home-search__icon"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <div className="home-search__field">
          <input
            id={inputId}
            className="home-search__input"
            type="search"
            name="q"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder={t('searchPlaceholder')}
            autoComplete="off"
            enterKeyHint="search"
            aria-describedby={hintId}
          />
          {/* Native placeholders cannot wrap on narrow screens. */}
          <span aria-hidden="true" className="home-search__example">
            {t('searchPlaceholder')}
          </span>
        </div>
        <button type="submit" className="button button--primary home-search__button">
          {tc('applyFilters')}
        </button>
      </div>
      <p id={hintId} className="home-search__hint">
        {t('searchHint')}
      </p>
    </form>
  );
}
