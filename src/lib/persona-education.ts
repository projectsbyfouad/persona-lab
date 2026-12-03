/**
 * Standard education levels for personas — avoids dozens of free-text degree strings
 * in filters (e.g. "BFA Design" vs "B.F.A. in Graphic Design").
 */
export const ALLOWED_EDUCATION_LEVELS = [
  "Less than high school",
  "High school diploma",
  "Some college",
  "Associate degree",
  "Bachelor's degree",
  "Master's degree",
  "Doctorate or professional degree",
  "Trade or vocational certificate",
] as const;

export type EducationLevel = (typeof ALLOWED_EDUCATION_LEVELS)[number];

/** Map free-text or legacy values to a single allowed education level. */
export function canonicalEducation(value: string | null | undefined): string {
  const text = value?.trim();
  if (!text) {
    return "";
  }

  if ((ALLOWED_EDUCATION_LEVELS as readonly string[]).includes(text)) {
    return text;
  }

  const normalized = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[.]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (
    /\b(phd|ph d|doctorate|doctoral|doctor of philosophy|postdoc)\b/.test(normalized) ||
    /\b(jd|md|dds|dvm|pharmd|doctor of medicine|doctor of law)\b/.test(normalized)
  ) {
    return "Doctorate or professional degree";
  }

  if (
    /\b(master|masters|mba|m s|m a|m ed|mfa|graduate degree|postgraduate)\b/.test(
      normalized,
    )
  ) {
    return "Master's degree";
  }

  if (
    /\b(bachelor|bachelors|b s|b a|b ed|bfa|bsn|undergrad|college degree|university degree)\b/.test(
      normalized,
    ) ||
    /\bbs\b/.test(normalized) ||
    /\bba\b/.test(normalized) ||
    /\bbed\b/.test(normalized)
  ) {
    return "Bachelor's degree";
  }

  if (/\b(associate|associates|a a|a s|aa degree)\b/.test(normalized)) {
    return "Associate degree";
  }

  if (
    /\b(some college|college credits|partial college|unfinished degree)\b/.test(
      normalized,
    )
  ) {
    return "Some college";
  }

  if (
    /\b(trade school|vocational|apprenticeship|technical certificate|certification program)\b/.test(
      normalized,
    )
  ) {
    return "Trade or vocational certificate";
  }

  if (/\b(less than high school|no diploma|dropped out|elementary)\b/.test(normalized)) {
    return "Less than high school";
  }

  if (/\b(high school|ged|secondary school|hs diploma)\b/.test(normalized)) {
    return "High school diploma";
  }

  if (/\bdiploma\b/.test(normalized) && !/\b(associate|bachelor|master)\b/.test(normalized)) {
    return "High school diploma";
  }

  if (/\bdegree\b/.test(normalized)) {
    return "Bachelor's degree";
  }

  return text;
}

/** True when the value is one of the allowed levels (after trimming). */
export function isAllowedEducationLevel(value: string | null | undefined): boolean {
  const text = value?.trim();
  if (!text) {
    return false;
  }
  return (ALLOWED_EDUCATION_LEVELS as readonly string[]).includes(text);
}

export function formatEducation(value: string | null | undefined): string {
  return canonicalEducation(value);
}