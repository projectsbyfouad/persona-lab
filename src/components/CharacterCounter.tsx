interface CharacterCounterProps {
  value: string;
  maxLength: number;
  id?: string;
}

/** Live character count for inputs and textareas with a maxLength constraint. */
export function CharacterCounter({ value, maxLength, id }: CharacterCounterProps) {
  const remaining = maxLength - value.length;
  const isNearLimit = remaining <= 20;

  return (
    <p
      id={id}
      className={`mt-1 text-xs ${
        isNearLimit ? "text-orange-700 dark:text-orange-400" : "text-stone-400 dark:text-stone-500"
      }`}
      aria-live="polite"
    >
      {value.length}/{maxLength}
    </p>
  );
}
