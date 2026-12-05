import Image from "next/image";

/** Header-sized flask mark — matches generated favicon assets in `/public/icons`. */
const MARK_IMAGE = "/icons/favicon-48x48.png";

interface AppLogoMarkProps {
  size?: number;
  priority?: boolean;
  className?: string;
}

/**
 * Persona Lab flask icon (decorative). Pair with visible text or `aria-label` on the parent link.
 */
export function AppLogoMark({
  size = 40,
  priority = false,
  className = "",
}: AppLogoMarkProps) {
  return (
    <Image
      src={MARK_IMAGE}
      alt=""
      width={size}
      height={size}
      priority={priority}
      className={`shrink-0 rounded-md ${className}`.trim()}
    />
  );
}

interface AppBrandProps {
  /** Compact for auth cards; default matches the site header. */
  size?: "sm" | "md";
  priority?: boolean;
  subtitle?: string | null;
}

/**
 * Logo mark plus Persona Lab wordmark — used in the header and sign-in screen.
 */
export function AppBrand({
  size = "md",
  priority = false,
  subtitle = "Synthetic user research",
}: AppBrandProps) {
  const logoSize = size === "sm" ? 36 : 44;
  const eyebrowClass =
    size === "sm"
      ? "text-[11px] font-medium uppercase tracking-[0.18em] text-orange-700 dark:text-orange-400"
      : "text-xs font-medium uppercase tracking-[0.2em] text-orange-700 dark:text-orange-400";

  return (
    <div className="flex items-center gap-3">
      <AppLogoMark size={logoSize} priority={priority} />
      <div>
        <p className={eyebrowClass}>Persona Lab</p>
        {subtitle ? (
          <p className="text-sm text-stone-500 transition group-hover:text-stone-700 dark:text-stone-300 dark:group-hover:text-stone-100">
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
}