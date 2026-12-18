import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { JsonLd } from '@/components/JsonLd';
import { staticPublicMetadata } from '@/lib/seo-public-metadata';
import { buildHomeJsonLd } from '@/lib/seo-jsonld';
import { getCurrentUser } from '@/lib/session';
import { BrandLogo } from '@/components/BrandLogo';
import { CategoryShowcase } from '@/components/CategoryShowcase';
import { HomeAudience } from '@/components/HomeAudience';
import { HomeSearch } from '@/components/HomeSearch';
import { HowItWorksSection } from '@/components/HowItWorksSection';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { Link } from '@/i18n/navigation';

const CAPABILITIES = ['moderation', 'verification', 'requests', 'harvest', 'languages'] as const;

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return staticPublicMetadata(locale, 'home');
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  const user = await getCurrentUser();
  const homeJsonLd = buildHomeJsonLd({
    locale,
    description: t('subtitle'),
    slogan: t('headline'),
  });

  return (
    <div className="home">
      {homeJsonLd ? <JsonLd data={homeJsonLd} /> : null}
      <section className="home-hero" aria-labelledby="home-headline">
        <div className="home-hero__shell">
          <SiteHeader />
          <div className="home-hero__layout">
            <div className="home-hero__content">
              {/* The desktop header already carries the logo; this one stands in for the mobile wordmark. */}
              <p className="home__brand">
                <BrandLogo />
              </p>
              <p className="home__platform">{t('platform')}</p>
              <h1 id="home-headline" className="home__headline">{t('headline')}</h1>
              <p className="home__subtitle">{t('subtitle')}</p>
              <HomeSearch />
              <div className="home__actions">
                <Link className="button button--ghost" href="/catalog">
                  {t('ctaPrimary')}
                </Link>
                <Link className="button button--ghost" href="/sellers">
                  {t('ctaSell')}
                </Link>
              </div>
            </div>
            <div className="home-hero__media" aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/hero/hazelnut-sample-handover.jpg"
                alt=""
                className="home-hero__image"
                fetchPriority="high"
              />
            </div>
          </div>
          <ul className="home-capabilities" aria-label={t('capabilitiesLabel')}>
            {CAPABILITIES.map((capability) => (
              <li key={capability} className="home-capabilities__item">
                {t(`capabilities.${capability}`)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="home-body">
        <CategoryShowcase />
        <HomeAudience />
        <div className="home-how">
          <HowItWorksSection showActions={false} />
        </div>
        <section className="home-closing" aria-labelledby="home-closing-title">
          <div className="home-closing__copy">
            <h2 id="home-closing-title" className="home-closing__title">
              {t('closingTitle')}
            </h2>
            <p className="home-closing__text">
              {user ? t('closingTextSignedIn') : t('closingText')}
            </p>
          </div>
          <div className="home-closing__actions">
            {user ? (
              <Link className="button button--accent" href="/account">
                {t('ctaAccount')}
              </Link>
            ) : (
              <Link className="button button--accent" href="/register">
                {t('ctaSecondary')}
              </Link>
            )}
            <Link className="button button--ghost-light" href="/catalog">
              {t('ctaPrimary')}
            </Link>
          </div>
        </section>
      </div>
      <SiteFooter />
    </div>
  );
}
