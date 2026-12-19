import { compareCatalogListings, sortCatalogListings } from './catalog-order';

function row(input: {
  id: string;
  createdAt: string;
  isDemo?: boolean;
  farmDemo?: boolean;
}) {
  return {
    id: input.id,
    createdAt: new Date(input.createdAt),
    isDemo: input.isDemo ?? false,
    farm: { isDemo: input.farmDemo ?? false },
  };
}

describe('sortCatalogListings', () => {
  it('places real listings before DEMO listings', () => {
    const ordered = sortCatalogListings([
      row({ id: 'demo-new', createdAt: '2026-12-18T00:00:00.000Z', isDemo: true }),
      row({ id: 'real-old', createdAt: '2026-10-01T00:00:00.000Z' }),
    ]);

    expect(ordered.map((item) => item.id)).toEqual(['real-old', 'demo-new']);
  });

  it('keeps a recently updated DEMO listing after real listings', () => {
    const ordered = sortCatalogListings([
      {
        ...row({ id: 'demo-updated', createdAt: '2026-08-03T00:00:00.000Z', isDemo: true }),
        updatedAt: new Date('2026-12-19T09:37:55.000Z'),
      },
      {
        ...row({ id: 'real-created', createdAt: '2026-12-15T12:14:53.000Z' }),
        updatedAt: new Date('2026-12-15T13:18:29.000Z'),
      },
    ]);

    expect(ordered.map((item) => item.id)).toEqual(['real-created', 'demo-updated']);
  });

  it('sorts each group by createdAt DESC and ignores a newer DEMO createdAt', () => {
    const ordered = sortCatalogListings([
      row({ id: 'demo-newest', createdAt: '2026-12-19T00:00:00.000Z', isDemo: true }),
      row({ id: 'real-older', createdAt: '2026-11-01T00:00:00.000Z' }),
      row({ id: 'real-newer', createdAt: '2026-12-01T00:00:00.000Z' }),
      row({ id: 'demo-older', createdAt: '2026-08-03T00:00:00.000Z', farmDemo: true }),
    ]);

    expect(ordered.map((item) => item.id)).toEqual([
      'real-newer',
      'real-older',
      'demo-newest',
      'demo-older',
    ]);
  });

  it('uses id DESC when createdAt values are identical', () => {
    const createdAt = '2026-08-03T14:05:08.000Z';
    const ordered = sortCatalogListings([
      row({ id: 'demo-a', createdAt, isDemo: true }),
      row({ id: 'demo-c', createdAt, isDemo: true }),
      row({ id: 'demo-b', createdAt, isDemo: true }),
    ]);

    expect(ordered.map((item) => item.id)).toEqual(['demo-c', 'demo-b', 'demo-a']);
  });

  it('classifies a listing as DEMO when only the farm is marked DEMO', () => {
    expect(
      compareCatalogListings(
        row({ id: 'farm-demo', createdAt: '2026-12-19T00:00:00.000Z', farmDemo: true }),
        row({ id: 'real', createdAt: '2026-01-01T00:00:00.000Z' }),
      ),
    ).toBeGreaterThan(0);
  });

  it('does not drop or add listings', () => {
    const input = [
      row({ id: 'real-1', createdAt: '2026-12-01T00:00:00.000Z' }),
      row({ id: 'demo-1', createdAt: '2026-12-02T00:00:00.000Z', isDemo: true }),
      row({ id: 'real-2', createdAt: '2026-11-01T00:00:00.000Z' }),
    ];

    expect(sortCatalogListings(input).map((item) => item.id).sort()).toEqual(
      input.map((item) => item.id).sort(),
    );
  });
});
