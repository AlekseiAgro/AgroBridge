import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getCategoryImageAlt, hasCategoryImageAlt } from './category-image-alt.ts';

const messages: Record<string, string> = {
  'categoryAlts.fruits': 'Apples, peaches, plums and grapes',
  'categories.fruits': 'Fruits',
  'categories.grains': 'Grains & Groats',
  'categories.preserves': 'Preserves & Pickles',
};

function translate(key: string): string {
  return messages[key] ?? key;
}

describe('getCategoryImageAlt', () => {
  it('uses the existing visual description when one is recorded', () => {
    assert.equal(hasCategoryImageAlt('fruits'), true);
    assert.equal(getCategoryImageAlt('fruits', translate), 'Apples, peaches, plums and grapes');
  });

  it('falls back to the localized category name without inventing a scene', () => {
    assert.equal(hasCategoryImageAlt('grains'), false);
    assert.equal(getCategoryImageAlt('grains', translate), 'Grains & Groats');
    assert.equal(getCategoryImageAlt('preserves', translate), 'Preserves & Pickles');
  });
});
