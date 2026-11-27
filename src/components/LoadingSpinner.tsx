export function LoadingSpinner({ label = "Loading" }: { label?: string }) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      className="inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent align-[-3px]"
    />
  );
}
