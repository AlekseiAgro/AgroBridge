import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

const SHARED_ALT_FILES = [
  'components/CatalogProductCard.tsx',
  'components/FarmProfileView.tsx',
  'components/ProductImageGallery.tsx',
  'components/FarmCoverPhotos.tsx',
  'components/CategoryMediaImage.tsx',
  'components/CategoryShowcase.tsx',
  'components/ProductModerationPreview.tsx',
  'components/HarvestWatchesList.tsx',
  'components/ChatAvatar.tsx',
  'app/[locale]/dashboard/products/page.tsx',
];

const DECORATIVE_ALT_FILES = [
  'app/[locale]/users/[id]/page.tsx',
  'app/[locale]/account/page.tsx',
  'components/RoleHub.tsx',
  'components/UserAvatarEditor.tsx',
  'components/ProductImagesManager.tsx',
  'components/ProductStagedMedia.tsx',
  'components/FarmForm.tsx',
  'components/FarmPhotosManager.tsx',
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function read(relativePath: string): string {
  return readFileSync(join(srcRoot, relativePath), 'utf8');
}

describe('image render paths', () => {
  it('routes public content images through the shared alt helpers', () => {
    for (const file of SHARED_ALT_FILES) {
      const source = read(file);
      assert.match(
        source,
        /getProductCardImageAlt|getProductGalleryImageAlt|getFarmCoverImageAlt|getCategoryStillAlt|getCategoryImageAlt|getAvatarImageAlt/,
        `${file} does not use a shared alt helper`,
      );
    }
  });

  it('keeps decorative images on empty alt text', () => {
    for (const file of DECORATIVE_ALT_FILES) {
      const source = read(file);
      assert.match(source, /alt=""|alt=\{DECORATIVE_IMAGE_ALT\}/, `${file} should keep decorative alt text empty`);
    }
  });

  it('does not hide a meaningful public avatar behind aria-hidden', () => {
    const source = read('app/[locale]/users/[id]/page.tsx');
    assert.match(source, /user-card__avatar" aria-hidden/);
    assert.match(source, /alt=""/);
    assert.doesNotMatch(source, /avatarAlt/);
  });

  it('names gallery thumbnail buttons from the nested image alt only', () => {
    const source = read('components/ProductImageGallery.tsx');
    assert.match(source, /alt=\{photoAlt\(imageIndex\)\}/);
    assert.doesNotMatch(source, /product-gallery-thumbs__button[\s\S]*aria-label=\{photoAlt/);
    assert.match(source, /role="tab"/);
    assert.match(source, /aria-selected=\{imageIndex === safeIndex\}/);
  });

  it('names farm extra-photo buttons from the nested image alt only', () => {
    const source = read('components/FarmCoverPhotos.tsx');
    assert.match(source, /alt=\{getFarmPhotoImageAlt\(farmName, index \+ 2, t\)\}/);
    assert.doesNotMatch(source, /farm-profile__cover-thumb-button[\s\S]*aria-label=/);
  });

  it('requires every img element to declare an alt attribute', () => {
    const files = walk(srcRoot).filter((file) => file.endsWith('.tsx'));
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      const images = source.match(/<img\b[\s\S]*?>/g) ?? [];
      for (const image of images) {
        assert.match(
          image,
          /\salt=/,
          `${relative(srcRoot, file)} renders an image without an alt attribute`,
        );
      }
    }
  });
});
