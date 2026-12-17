import { isSupplyCategory } from '@agrobridge/shared';

/**
 * The API confirms a supply pre-order only on a save that keeps the category,
 * so while an edit moves the listing into a supply category Pre-order stays off
 * until the new category is saved.
 */
export function preorderAwaitsCategorySave(args: {
  mode: 'create' | 'edit';
  savedCategory: string | null | undefined;
  category: string;
}): boolean {
  return (
    args.mode === 'edit' &&
    args.category !== (args.savedCategory ?? '') &&
    isSupplyCategory(args.category)
  );
}
