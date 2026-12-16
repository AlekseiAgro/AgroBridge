'use client';

import { categoryDefinition, isLegacyProductCategory } from '@agrobridge/shared';
import { useTranslations } from 'next-intl';

type Props = {
  id: string;
  category: string;
};

/**
 * What belongs in the selected category. Sits under the category field in the
 * page flow and moves beside the form on wide screens (see globals.css).
 */
export function CategoryGuide({ id, category }: Props) {
  const t = useTranslations('product');
  const tc = useTranslations('catalog');
  const legacy = Boolean(category) && isLegacyProductCategory(category);
  const definition = categoryDefinition(category);

  return (
    <aside id={id} className="category-guide" aria-live="polite">
      <details className="category-guide__details" open>
        <summary className="category-guide__summary">{t('categoryGuideSummary')}</summary>
        <div className="category-guide__body">
          {legacy ? <p className="category-guide__notice">{t('categoryLegacyNotice')}</p> : null}
          {definition ? (
            <>
              <p className="category-guide__name">{tc(`categories.${definition.id}`)}</p>
              <p className="category-guide__text">
                {tc(`categoryGuide.${definition.id}.description`)}
              </p>
              <p className="category-guide__text">
                <span className="category-guide__label">{t('categoryGuideExamples')}:</span>{' '}
                {tc(`categoryGuide.${definition.id}.examples`)}
              </p>
            </>
          ) : legacy ? null : (
            <p className="category-guide__text">{t('categoryGuideEmpty')}</p>
          )}
        </div>
      </details>
    </aside>
  );
}
