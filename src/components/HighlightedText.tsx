interface HighlightedTextProps {
  children: string;
  query: string;
}

/** Render matching query terms with an accessible, theme-aware highlight. */
export function HighlightedText({ children, query }: HighlightedTextProps) {
  const terms = query.trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0 || !children) return children;

  const matcher = new RegExp(
    `(${terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "ig",
  );
  return children.split(matcher).map((part, index) =>
    terms.some((term) => part.toLowerCase() === term.toLowerCase()) ? (
      <mark
        key={`${part}-${index}`}
        className="rounded bg-orange-200 px-0.5 text-stone-950 dark:bg-orange-700 dark:text-white"
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
