import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  DECORATIVE_IMAGE_ALT,
  getAvatarImageAlt,
  getFarmCoverImageAlt,
  getFarmPhotoImageAlt,
  getProductCardImageAlt,
  getProductGalleryImageAlt,
  productImageKindLabel,
} from './image-alt.ts';
import { getCategoryStillAlt } from './category-image-alt.ts';

type Translate = (key: string, values?: Record<string, string | number>) => string;

type GalleryPhoto = {
  id: string;
  url: string;
  isPrimary: boolean;
  kind?: string | null;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function img(src: string, alt: string, className?: string): string {
  const classAttr = className ? ` class="${escapeHtml(className)}"` : '';
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${classAttr} />`;
}

function renderProductCardHtml(input: {
  url: string | null;
  productTitle: string;
  noPhotoAlt: string;
}): string {
  const alt = getProductCardImageAlt({
    hasProductPhoto: Boolean(input.url),
    productTitle: input.productTitle,
    noPhotoAlt: input.noPhotoAlt,
  });
  if (!input.url) {
    return `<div role="img" aria-label="${escapeHtml(alt)}"></div>`;
  }
  return img(input.url, alt, 'product-list__media');
}

function renderProductGalleryHtml(input: {
  images: GalleryPhoto[];
  productName: string;
  translate: Translate;
}): string {
  const total = input.images.length;
  const photoAlt = (image: GalleryPhoto, index: number) =>
    getProductGalleryImageAlt({
      productName: input.productName,
      index,
      total,
      isPrimary: image.isPrimary,
      kind: image.kind,
      kindLabel: productImageKindLabel(image.kind, input.translate),
      numberedFallback: input.translate('galleryPhotoAlt', {
        current: index + 1,
        total,
        name: input.productName,
      }),
    });

  const current = input.images[0];
  if (!current) {
    return '';
  }

  const stage = `<button type="button" aria-label="${escapeHtml(
    input.translate('galleryOpen', { current: 1, total }),
  )}">${img(current.url, photoAlt(current, 0), 'product-gallery-stage__image')}</button>`;

  if (total < 2) {
    return `<div class="product-gallery-stage">${stage}</div>`;
  }

  const thumbs = input.images
    .map((image, index) => {
      const label = photoAlt(image, index);
      return `<button type="button" role="tab" aria-label="${escapeHtml(label)}" aria-selected="${
        index === 0 ? 'true' : 'false'
      }">${img(image.url, DECORATIVE_IMAGE_ALT, 'product-gallery-thumbs__image')}</button>`;
    })
    .join('');

  return `<div class="product-gallery-stage">${stage}<div class="product-gallery-thumbs" role="tablist">${thumbs}</div></div>`;
}

function renderPublicAvatarHtml(input: {
  avatarUrl: string | null;
  displayName: string;
  profilePhotoLabel: string;
}): string {
  const alt = getAvatarImageAlt({
    displayName: input.displayName,
    nameAnnouncedNearby: true,
    profilePhotoLabel: input.profilePhotoLabel,
  });
  const media = input.avatarUrl
    ? img(input.avatarUrl, alt)
    : escapeHtml(input.displayName.slice(0, 1).toUpperCase());
  return `<div class="user-card__avatar" aria-hidden="true">${media}</div><h1 class="user-card__name">${escapeHtml(
    input.displayName,
  )}</h1>`;
}

function renderChatMessageAvatarHtml(input: {
  avatarUrl: string;
  displayName: string;
  profilePhotoLabel: string;
}): string {
  const alt = getAvatarImageAlt({
    displayName: input.displayName,
    nameAnnouncedNearby: false,
    profilePhotoLabel: input.profilePhotoLabel,
  });
  return `<span class="chat-avatar">${img(input.avatarUrl, alt)}</span>`;
}

function renderFarmPhotosHtml(input: {
  farmName: string;
  coverUrl: string;
  extraUrls: string[];
  translate: Translate;
}): string {
  const cover = img(
    input.coverUrl,
    getFarmCoverImageAlt(input.farmName, input.translate),
    'farm-profile__cover-image',
  );
  const extras = input.extraUrls
    .map((url, index) => {
      const label = getFarmPhotoImageAlt(input.farmName, index + 2, input.translate);
      return `<button type="button" aria-label="${escapeHtml(label)}">${img(
        url,
        DECORATIVE_IMAGE_ALT,
        'farm-profile__cover-thumb',
      )}</button>`;
    })
    .join('');
  return `<div class="farm-profile__cover">${cover}${extras}</div>`;
}

function renderCategoryStillHtml(input: {
  category: string;
  src: string;
  translate: (key: string) => string;
}): string {
  return img(input.src, getCategoryStillAlt(input.category, input.translate), 'category-landing__image');
}

function renderDecorativeHubImageHtml(src: string): string {
  return `<span class="role-hub__path-media" aria-hidden="true">${img(
    src,
    DECORATIVE_IMAGE_ALT,
    'role-hub__path-image',
  )}</span>`;
}

const locales = ['ka', 'en', 'ru', 'de', 'fr', 'es', 'it'] as const;
const messagesDir = join(dirname(fileURLToPath(import.meta.url)), '../../messages');

type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];
type JsonObject = { [key: string]: JsonValue };

function loadMessages(locale: string): JsonObject {
  return JSON.parse(readFileSync(join(messagesDir, `${locale}.json`), 'utf8')) as JsonObject;
}

function lookup(messages: JsonObject, path: string): string {
  const value = path.split('.').reduce<JsonValue | undefined>((current, part) => {
    if (!current || typeof current !== 'object' || Array.isArray(current)) {
      return undefined;
    }
    return current[part];
  }, messages);
  assert.equal(typeof value, 'string', `Missing message ${path}`);
  return value as string;
}

function translator(messages: JsonObject, prefix = '') {
  return (key: string, values?: Record<string, string | number>) => {
    const template = lookup(messages, prefix ? `${prefix}.${key}` : key);
    return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name] ?? ''));
  };
}

function altValues(html: string): string[] {
  return [...html.matchAll(/\salt="([^"]*)"/g)].map((match) => match[1] ?? '');
}

function ariaLabels(html: string): string[] {
  return [...html.matchAll(/\saria-label="([^"]*)"/g)].map((match) => match[1] ?? '');
}

describe('automatic image alt generation', () => {
  it('uses the product name for an existing or newly created single photograph', () => {
    const existing = renderProductCardHtml({
      url: '/uploads/existing-product.jpg',
      productTitle: 'Kartli dessert apples',
      noPhotoAlt: 'No product photo',
    });
    const created = renderProductGalleryHtml({
      images: [{ id: 'new-1', url: '/uploads/new-product.jpg', isPrimary: true, kind: 'other' }],
      productName: 'Guria mandarins',
      translate: translator(loadMessages('en'), 'product'),
    });

    assert.match(existing, /alt="Kartli dessert apples"/);
    assert.match(created, /alt="Guria mandarins"/);
    assert.equal(
      getProductCardImageAlt({
        hasProductPhoto: true,
        productTitle: 'Kartli dessert apples',
        noPhotoAlt: 'No product photo',
      }),
      'Kartli dessert apples',
    );
  });

  it('describes additional photographs without inventing unseen content', () => {
    const html = renderProductGalleryHtml({
      images: [
        { id: 'a', url: '/uploads/main.jpg', isPrimary: true, kind: 'overview' },
        { id: 'b', url: '/uploads/pack.jpg', isPrimary: false, kind: 'packaging' },
        { id: 'c', url: '/uploads/other.jpg', isPrimary: false, kind: 'other' },
      ],
      productName: 'Imeretian honey',
      translate: translator(loadMessages('en'), 'product'),
    });

    assert.match(html, /product-gallery-stage__image" \/>|alt="Imeretian honey"/);
    assert.deepEqual(altValues(html), [
      'Imeretian honey',
      DECORATIVE_IMAGE_ALT,
      DECORATIVE_IMAGE_ALT,
      DECORATIVE_IMAGE_ALT,
    ]);
    assert.deepEqual(ariaLabels(html).slice(1), [
      'Imeretian honey',
      'Imeretian honey, Packaging',
      'Photo 3 of 3 for Imeretian honey',
    ]);
  });

  it('falls back to a numbered label when an additional photo has no usable description', () => {
    assert.equal(
      getProductGalleryImageAlt({
        productName: 'Kakheti peaches',
        index: 1,
        total: 2,
        isPrimary: false,
        kind: 'other',
        kindLabel: productImageKindLabel('other', translator(loadMessages('en'), 'product')),
        numberedFallback: 'Photo 2 of 2 for Kakheti peaches',
      }),
      'Photo 2 of 2 for Kakheti peaches',
    );
    assert.equal(productImageKindLabel('other', translator(loadMessages('ka'), 'product')), null);
  });

  it('keeps a public profile avatar decorative when the display name is already announced', () => {
    const existing = renderPublicAvatarHtml({
      avatarUrl: '/uploads/existing-avatar.jpg',
      displayName: 'Nino Beridze',
      profilePhotoLabel: 'Profile photo of Nino Beridze',
    });
    const created = renderPublicAvatarHtml({
      avatarUrl: '/uploads/new-avatar.jpg',
      displayName: 'Giorgi Kapanadze',
      profilePhotoLabel: 'Profile photo of Giorgi Kapanadze',
    });

    assert.match(existing, /aria-hidden="true"/);
    assert.match(existing, /alt=""/);
    assert.match(existing, /<h1 class="user-card__name">Nino Beridze<\/h1>/);
    assert.match(created, /alt=""/);
    assert.equal(
      getAvatarImageAlt({
        displayName: 'Nino Beridze',
        nameAnnouncedNearby: true,
        profilePhotoLabel: 'Profile photo of Nino Beridze',
      }),
      '',
    );
  });

  it('uses the localized profile-photo label when a chat avatar is the identifier', () => {
    const html = renderChatMessageAvatarHtml({
      avatarUrl: '/uploads/new-avatar.jpg',
      displayName: 'Nino Beridze',
      profilePhotoLabel: 'Profile photo of Nino Beridze',
    });
    assert.match(html, /alt="Profile photo of Nino Beridze"/);
  });

  it('labels existing and newly uploaded farm photographs by farm name and role', () => {
    const html = renderFarmPhotosHtml({
      farmName: 'Alaverdi Hills',
      coverUrl: '/uploads/new-cover.jpg',
      extraUrls: ['/uploads/new-farm-2.jpg', '/uploads/new-farm-3.jpg'],
      translate: translator(loadMessages('en'), 'farm.photos'),
    });

    assert.match(html, /alt="Cover photo of Alaverdi Hills"/);
    assert.deepEqual(ariaLabels(html), [
      'Farm photo 2 of Alaverdi Hills',
      'Farm photo 3 of Alaverdi Hills',
    ]);
    assert.deepEqual(altValues(html), [
      'Cover photo of Alaverdi Hills',
      DECORATIVE_IMAGE_ALT,
      DECORATIVE_IMAGE_ALT,
    ]);
    assert.equal(
      getFarmCoverImageAlt('Alaverdi Hills', translator(loadMessages('en'), 'farm.photos')),
      'Cover photo of Alaverdi Hills',
    );
    assert.equal(
      getFarmPhotoImageAlt('Alaverdi Hills', 2, translator(loadMessages('en'), 'farm.photos')),
      'Farm photo 2 of Alaverdi Hills',
    );
  });

  it('keeps decorative hub images empty', () => {
    assert.match(renderDecorativeHubImageHtml('/images/sellers.jpg'), /alt=""/);
    assert.match(renderDecorativeHubImageHtml('/images/sellers.jpg'), /aria-hidden="true"/);
  });

  it('localizes generated alt text in all seven languages without English fallbacks', () => {
    const english = loadMessages('en');
    for (const locale of locales) {
      const messages = loadMessages(locale);
      const productT = translator(messages, 'product');
      const farmT = translator(messages, 'farm.photos');
      const catalogT = translator(messages, 'catalog');
      const profileT = translator(messages, 'profile');

      const gallery = renderProductGalleryHtml({
        images: [
          { id: '1', url: '/p1.jpg', isPrimary: true, kind: 'overview' },
          { id: '2', url: '/p2.jpg', isPrimary: false, kind: 'harvest' },
          { id: '3', url: '/p3.jpg', isPrimary: false, kind: null },
        ],
        productName: 'Test product',
        translate: productT,
      });
      const farm = renderFarmPhotosHtml({
        farmName: 'Test Farm',
        coverUrl: '/cover.jpg',
        extraUrls: ['/extra.jpg'],
        translate: farmT,
      });
      const category = renderCategoryStillHtml({
        category: 'fruits',
        src: '/images/categories/fruits.jpg',
        translate: catalogT,
      });
      const chat = renderChatMessageAvatarHtml({
        avatarUrl: '/avatar.jpg',
        displayName: 'Nino',
        profilePhotoLabel: profileT('avatarAlt', { name: 'Nino' }),
      });

      const harvestLabel = productT('galleryKind.harvest');
      const numbered = productT('galleryPhotoAlt', { current: 3, total: 3, name: 'Test product' });
      assert.match(gallery, new RegExp(`aria-label="Test product, ${harvestLabel}"`));
      assert.match(gallery, new RegExp(`aria-label="${numbered}"`));
      assert.match(farm, new RegExp(`alt="${farmT('coverAlt', { name: 'Test Farm' })}"`));
      assert.match(category, new RegExp(`alt="${catalogT('categoryAlts.fruits')}"`));
      assert.match(chat, new RegExp(`alt="${profileT('avatarAlt', { name: 'Nino' })}"`));

      if (locale !== 'en') {
        assert.notEqual(harvestLabel, lookup(english, 'product.galleryKind.harvest'));
        assert.notEqual(
          farmT('coverAlt', { name: 'Test Farm' }),
          translator(english, 'farm.photos')('coverAlt', { name: 'Test Farm' }),
        );
        assert.notEqual(numbered, translator(english, 'product')('galleryPhotoAlt', {
          current: 3,
          total: 3,
          name: 'Test product',
        }));
        assert.doesNotMatch(harvestLabel, /Harvest|Close-up|Product overview|Field or farm/);
      }
    }
  });
});
