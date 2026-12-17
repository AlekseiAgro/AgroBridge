import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

const AUDIENCES = [
  { key: 'buyers', href: '/buyers', points: ['browse', 'request', 'quote'] },
  { key: 'sellers', href: '/sellers', points: ['publish', 'respond', 'harvest'] },
] as const;

export async function HomeAudience() {
  const t = await getTranslations('home');

  return (
    <section className="home-audience" aria-labelledby="home-audience-title">
      <div className="home-audience__intro">
        <h2 id="home-audience-title" className="home-section-title">
          {t('marketplaceTitle')}
        </h2>
        <p className="home-section-lead">{t('marketplaceBody')}</p>
      </div>
      <div className="home-audience__grid">
        {AUDIENCES.map((audience) => (
          <article key={audience.key} className={`home-audience__side home-audience__side--${audience.key}`}>
            <h3 className="home-audience__title">{t(`audience.${audience.key}.title`)}</h3>
            <ul className="home-audience__points">
              {audience.points.map((point) => (
                <li key={point}>{t(`audience.${audience.key}.points.${point}`)}</li>
              ))}
            </ul>
            <Link href={audience.href} className="home-arrow-link">
              {t(`audience.${audience.key}.link`)}
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
