import { getTranslations } from 'next-intl/server';
import { getCategoryImageAlt } from '@/lib/category-image-alt';
import { getCategoryMediaUrl } from '@/lib/category-media';

type Props = {
  category: string;
  className?: string;
};

/** Shared category still used by category landings and the products index. */
export async function CategoryMediaImage({ category, className }: Props) {
  const tc = await getTranslations('catalog');

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={getCategoryMediaUrl(category)}
      alt={getCategoryImageAlt(category, (key) => tc(key as never))}
      className={className}
    />
  );
}
