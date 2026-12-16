import { unitOptionsForCategory, type ProductUnit } from '@agrobridge/shared';

type Props = {
  category: string | null | undefined;
  unitLabel: (unit: ProductUnit) => string;
  recommendedLabel: string;
  otherLabel: string;
  /** Marks the category's default unit, e.g. "Kilogram (suggested)". */
  suggestedUnit?: string | null;
  suggestedSuffix?: string;
};

/**
 * Unit `<option>`s: the category's units first, then every other unit. No unit
 * is ever removed, so a stored or manually chosen unit always stays selectable.
 */
export function UnitOptions({
  category,
  unitLabel,
  recommendedLabel,
  otherLabel,
  suggestedUnit,
  suggestedSuffix,
}: Props) {
  const { recommended, other } = unitOptionsForCategory(category);
  const option = (unit: ProductUnit) => (
    <option key={unit} value={unit}>
      {unitLabel(unit)}
      {suggestedSuffix && suggestedUnit === unit ? ` (${suggestedSuffix})` : ''}
    </option>
  );

  if (recommended.length === 0) {
    return <>{other.map(option)}</>;
  }
  return (
    <>
      <optgroup label={recommendedLabel}>{recommended.map(option)}</optgroup>
      <optgroup label={otherLabel}>{other.map(option)}</optgroup>
    </>
  );
}
