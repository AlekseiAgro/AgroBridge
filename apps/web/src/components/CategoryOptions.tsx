import {
  CATEGORY_GROUPS,
  isProductCategory,
  isSelectableProductCategory,
  selectableCategoriesInGroup,
  type CategoryGroup,
} from '@agrobridge/shared';

type Props = {
  /** Currently selected value; a legacy id is listed so existing selections stay visible. */
  current?: string | null;
  categoryLabel: (id: string) => string;
  groupLabel: (group: CategoryGroup) => string;
  legacyGroupLabel: string;
};

/** `<optgroup>` lists for a category `<select>`, grouped as in the taxonomy. */
export function CategoryOptions({ current, categoryLabel, groupLabel, legacyGroupLabel }: Props) {
  const legacy =
    current && isProductCategory(current) && !isSelectableProductCategory(current) ? current : null;

  return (
    <>
      {CATEGORY_GROUPS.map((group) => (
        <optgroup key={group} label={groupLabel(group)}>
          {selectableCategoriesInGroup(group).map((id) => (
            <option key={id} value={id}>
              {categoryLabel(id)}
            </option>
          ))}
        </optgroup>
      ))}
      {legacy ? (
        <optgroup label={legacyGroupLabel}>
          <option value={legacy}>{categoryLabel(legacy)}</option>
        </optgroup>
      ) : null}
    </>
  );
}
