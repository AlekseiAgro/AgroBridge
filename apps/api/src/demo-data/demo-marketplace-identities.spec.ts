import { readFileSync } from 'fs';
import { join } from 'path';
import { LOCALES } from '@agrobridge/shared';
import {
  DEMO_BUYER_EMAILS,
  DEMO_OBSOLETE_FARMER_EMAILS,
  demoFarmerEmail,
  isDemoMarketplaceEmail,
  isDemoSeedAccount,
} from './demo-marketplace-identities';

describe('demo marketplace identities', () => {
  it('matches seed emails and rejects ordinary accounts', () => {
    expect(isDemoMarketplaceEmail('farmer-fruits-1@agrobridge.local')).toBe(true);
    expect(isDemoMarketplaceEmail('buyer-1@agrobridge.local')).toBe(true);
    expect(isDemoMarketplaceEmail('Farmer-Fruits-1@AgroBridge.local')).toBe(true);
    expect(isDemoMarketplaceEmail('seller@gmail.com')).toBe(false);
    expect(isDemoMarketplaceEmail('admin@agrobridge.ge')).toBe(false);
    expect(isDemoMarketplaceEmail('')).toBe(false);
  });

  it('never selects the live ADMIN_EMAIL even if it uses the demo domain', () => {
    expect(
      isDemoMarketplaceEmail('admin@agrobridge.local', {
        protectEmail: 'admin@agrobridge.local',
      }),
    ).toBe(false);
    expect(
      isDemoMarketplaceEmail('farmer-fruits-1@agrobridge.local', {
        protectEmail: 'admin@agrobridge.local',
      }),
    ).toBe(true);
  });

  it('marks seed accounts and never an admin, without looking at names', () => {
    expect(isDemoSeedAccount({ email: 'farmer-fruits-1@agrobridge.local', role: 'farmer' })).toBe(
      true,
    );
    expect(isDemoSeedAccount({ email: 'buyer-1@agrobridge.local', role: 'buyer' })).toBe(true);
    expect(isDemoSeedAccount({ email: 'admin@agrobridge.local', role: 'admin' })).toBe(false);
    expect(isDemoSeedAccount({ email: 'seller@gmail.com', role: 'farmer' })).toBe(false);
    expect(isDemoSeedAccount({ email: 'nino@agrobridge.ge', role: 'farmer' })).toBe(false);
  });

  it('keeps the documented seed email pattern stable', () => {
    expect(demoFarmerEmail('fruits', 1)).toBe('farmer-fruits-1@agrobridge.local');
    expect(DEMO_BUYER_EMAILS).toEqual([
      'buyer-1@agrobridge.local',
      'buyer-2@agrobridge.local',
      'buyer-3@agrobridge.local',
      'buyer-4@agrobridge.local',
    ]);
    expect(DEMO_OBSOLETE_FARMER_EMAILS.every((email) => isDemoMarketplaceEmail(email))).toBe(
      true,
    );
  });

  it('covers every farmer/buyer email hardcoded in seed.ts', () => {
    const seed = readFileSync(join(__dirname, '../../prisma/seed.ts'), 'utf8');
    const emails = [...seed.matchAll(/'([a-z0-9.-]+@agrobridge\.local)'/g)].map(
      (match) => match[1],
    );
    expect(emails.length).toBeGreaterThan(10);
    for (const email of emails) {
      if (email.startsWith('admin@')) continue;
      expect(isDemoMarketplaceEmail(email)).toBe(true);
    }
  });

  it('backfills demo rows from the seed email domain and never from names', () => {
    const sql = readFileSync(
      join(__dirname, '../../prisma/migrations/20261217140000_demo_listing_marker/migration.sql'),
      'utf8',
    );
    expect(sql).toContain('@agrobridge.local');
    expect(sql).toContain(`<> 'admin'::"UserRole"`);
    expect(sql).not.toMatch(/farmName|product\.title|ILIKE '%hazelnut%'/);
    expect(sql).toContain('farm."isDemo" = true');
  });

  it('shows the demo notice on catalog cards and detail pages', () => {
    const web = join(__dirname, '../../../web/src');
    const catalog = readFileSync(join(web, 'components/CatalogProductCard.tsx'), 'utf8');
    expect(readFileSync(join(web, 'app/[locale]/catalog/page.tsx'), 'utf8')).toContain(
      '<CatalogProductCard',
    );
    const product = readFileSync(join(web, 'app/[locale]/products/[id]/page.tsx'), 'utf8');
    const farm = readFileSync(join(web, 'components/FarmProfileView.tsx'), 'utf8');
    expect(catalog).toContain('DemoListingNotice');
    expect(catalog).toContain('product.isDemo');
    expect(product).toContain('DemoListingNotice');
    expect(product).toContain('demoListing');
    expect(product).toContain('OpenChatButton');
    expect(product).toContain('demoContactUnavailable');
    expect(product).toContain('disabled');
    expect(product).toContain('RfqRequestForm');
    expect(product).toContain('HarvestWatchButton');
    expect(farm).toContain('DemoListingNotice');
    expect(farm).toContain('farm.isDemo');
  });

  it('explains the example in every supported locale', () => {
    const english = 'This listing is an example for sellers. It is not a real offer.';
    const contact = 'Contacting the seller is unavailable for demo listings.';
    for (const locale of LOCALES) {
      const messages = JSON.parse(
        readFileSync(join(__dirname, '../../../web/messages', `${locale}.json`), 'utf8'),
      ) as {
        catalog: { demoBadge: string; demoExplanation: string; demoContactUnavailable: string };
      };
      expect(messages.catalog.demoBadge.trim().length).toBeGreaterThan(0);
      expect(messages.catalog.demoExplanation.trim().length).toBeGreaterThan(20);
      expect(messages.catalog.demoContactUnavailable.trim().length).toBeGreaterThan(20);
      if (locale === 'en') {
        expect(messages.catalog.demoExplanation).toBe(english);
        expect(messages.catalog.demoContactUnavailable).toBe(contact);
      } else {
        expect(messages.catalog.demoExplanation).not.toBe(english);
        expect(messages.catalog.demoContactUnavailable).not.toBe(contact);
      }
    }
  });
});
