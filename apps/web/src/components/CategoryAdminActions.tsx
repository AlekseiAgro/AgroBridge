'use client';

import {
  CATEGORY_GROUPS,
  categoryGroupOf,
  isSelectableProductCategory,
  SELECTABLE_PRODUCT_CATEGORIES,
  type CategoryConfigItem,
} from '@agrobridge/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';

type Props = {
  categories: CategoryConfigItem[];
};

export function CategoryAdminActions({ categories }: Props) {
  const t = useTranslations('admin');
  const tc = useTranslations('catalog');
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(category: CategoryConfigItem) {
    setPendingId(category.id);
    setError(null);
    try {
      const response = await fetch(`/api/admin/categories/${category.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !category.enabled }),
      });
      const data = (await response.json()) as { message?: string };
      if (!response.ok) {
        setError(data.message ?? t('genericError'));
        return;
      }
      router.refresh();
    } catch {
      setError(t('genericError'));
    } finally {
      setPendingId(null);
    }
  }

  const taxonomyIndex = (id: string) => {
    const index = (SELECTABLE_PRODUCT_CATEGORIES as readonly string[]).indexOf(id);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  const sections = [
    ...CATEGORY_GROUPS.map((group) => ({
      key: group,
      label: tc(`categoryGroups.${group}`),
      items: categories.filter(
        (category) =>
          isSelectableProductCategory(category.id) && categoryGroupOf(category.id) === group,
      ),
    })),
    {
      key: 'legacy',
      label: tc('legacyCategoryGroup'),
      items: categories.filter((category) => !isSelectableProductCategory(category.id)),
    },
  ].filter((section) => section.items.length > 0);

  return (
    <div>
      {error ? <p className="form-error">{error}</p> : null}
      {sections.map((section) => (
        <section key={section.key} aria-label={section.label}>
          <h3 className="product-form__subheading">{section.label}</h3>
          <ul className="product-list">
            {[...section.items]
              .sort((a, b) => taxonomyIndex(a.id) - taxonomyIndex(b.id))
              .map((category) => (
                <li key={category.id} className="product-list__item">
                  <p className="product-list__title">{tc(`categories.${category.id}`)}</p>
                  <p className="product-list__meta">
                    {category.enabled ? t('categories.enabled') : t('categories.disabled')}
                    {' · '}
                    {t('categories.sortOrder')}: {category.sortOrder}
                  </p>
                  <div className="product-list__actions">
                    <button
                      className={
                        category.enabled ? 'button button--ghost' : 'button button--primary'
                      }
                      type="button"
                      disabled={pendingId === category.id}
                      onClick={() => toggle(category)}
                    >
                      {pendingId === category.id
                        ? t('pleaseWait')
                        : category.enabled
                          ? t('categories.disable')
                          : t('categories.enable')}
                    </button>
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
