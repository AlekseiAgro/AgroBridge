import { Link } from '@/i18n/navigation';
import { catalogPageHref, type CatalogFilterParams } from '@/lib/catalog-pagination';

type Props = {
  page: number;
  totalPages: number;
  filters: CatalogFilterParams;
  labels: {
    nav: string;
    previous: string;
    next: string;
    status: string;
  };
};

export function CatalogPagination({ page, totalPages, filters, labels }: Props) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <nav className="catalog-pagination" aria-label={labels.nav}>
      {page > 1 ? (
        <Link
          className="button button--ghost catalog-pagination__control"
          href={catalogPageHref(page - 1, filters)}
        >
          {labels.previous}
        </Link>
      ) : (
        <span
          className="button button--ghost catalog-pagination__control catalog-pagination__control--disabled"
          aria-disabled="true"
        >
          {labels.previous}
        </span>
      )}
      <p className="catalog-pagination__status">{labels.status}</p>
      {page < totalPages ? (
        <Link
          className="button button--ghost catalog-pagination__control"
          href={catalogPageHref(page + 1, filters)}
        >
          {labels.next}
        </Link>
      ) : (
        <span
          className="button button--ghost catalog-pagination__control catalog-pagination__control--disabled"
          aria-disabled="true"
        >
          {labels.next}
        </span>
      )}
    </nav>
  );
}
