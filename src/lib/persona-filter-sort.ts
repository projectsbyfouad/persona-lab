import { ALLOWED_INCOME_BRACKETS } from "@/lib/persona-income-brackets";
import {
  ALLOWED_EDUCATION_LEVELS,
  canonicalEducation,
} from "@/lib/persona-education";
import { formatIncomeRange } from "@/lib/persona-format";
import type { TechSavviness } from "@/lib/types";

const TECH_SAVVINESS_ORDER: TechSavviness[] = [
  "low",
  "moderate",
  "high",
  "expert",
];

function orderIndex(order: readonly string[], value: string): number {
  const index = order.indexOf(value);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

/** Lower bound of an income string for sorting unknown legacy brackets. */
function incomeLowerBound(value: string): number {
  const formatted = formatIncomeRange(value);
  if (formatted.startsWith("<")) {
    const match = formatted.match(/[\d.]+/);
    return match ? Number(match[0]) * 1000 - 1 : 0;
  }
  if (formatted.includes("+")) {
    const match = formatted.match(/[\d.]+/);
    return match ? Number(match[0]) * 1000 : 1_000_000;
  }
  const range = formatted.match(/\$?([\d.]+)(k)?/i);
  if (!range) {
    return Number.MAX_SAFE_INTEGER - 1;
  }
  const amount = Number(range[1]);
  const multiplier = range[2]?.toLowerCase() === "k" || amount < 1000 ? 1000 : 1;
  return amount * multiplier;
}

export function compareIncomeBracketOptions(left: string, right: string): number {
  const leftFormatted = formatIncomeRange(left);
  const rightFormatted = formatIncomeRange(right);
  const leftOrder = orderIndex(ALLOWED_INCOME_BRACKETS, leftFormatted);
  const rightOrder = orderIndex(ALLOWED_INCOME_BRACKETS, rightFormatted);
  if (leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }
  return incomeLowerBound(leftFormatted) - incomeLowerBound(rightFormatted);
}

export function compareTechSavvinessOptions(left: string, right: string): number {
  const leftOrder = orderIndex(
    TECH_SAVVINESS_ORDER,
    left.toLowerCase() as TechSavviness,
  );
  const rightOrder = orderIndex(
    TECH_SAVVINESS_ORDER,
    right.toLowerCase() as TechSavviness,
  );
  if (leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }
  return left.localeCompare(right, undefined, { sensitivity: "base" });
}

export function compareEducationOptions(left: string, right: string): number {
  const leftCanonical = canonicalEducation(left);
  const rightCanonical = canonicalEducation(right);
  const leftOrder = orderIndex(ALLOWED_EDUCATION_LEVELS, leftCanonical);
  const rightOrder = orderIndex(ALLOWED_EDUCATION_LEVELS, rightCanonical);
  if (leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }
  return leftCanonical.localeCompare(rightCanonical, undefined, { sensitivity: "base" });
}

export function sortFilterFieldOptions(
  field:
    | "gender"
    | "location"
    | "income_bracket"
    | "occupation"
    | "education"
    | "marital_status"
    | "tech_savviness",
  values: string[],
): string[] {
  const unique = [...new Set(values.filter(Boolean))];
  switch (field) {
    case "income_bracket":
      return unique.sort(compareIncomeBracketOptions);
    case "tech_savviness":
      return unique.sort(compareTechSavvinessOptions);
    case "education":
      return unique
        .map((value) => canonicalEducation(value))
        .filter(Boolean)
        .filter((value, index, array) => array.indexOf(value) === index)
        .sort(compareEducationOptions);
    default:
      return unique.sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base" }),
      );
  }
}