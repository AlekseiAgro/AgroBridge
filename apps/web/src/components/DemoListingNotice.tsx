type Props = {
  badge: string;
  explanation: string;
};

/** Visible marker that a catalog card or detail page is an example, not a real offer. */
export function DemoListingNotice({ badge, explanation }: Props) {
  return (
    <p className="demo-listing">
      <span className="demo-listing__badge">{badge}</span>
      <span className="demo-listing__text">{explanation}</span>
    </p>
  );
}
