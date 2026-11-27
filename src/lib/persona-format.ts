const GENDER_LABELS: Record<string, string> = {
  female: "Female",
  woman: "Female",
  women: "Female",
  male: "Male",
  man: "Male",
  men: "Male",
  "non-binary": "Non-binary",
  nonbinary: "Non-binary",
  "non binary": "Non-binary",
};

const US_STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR",
  california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID",
  illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS",
  kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
  missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM",
  "new york": "NY", "north carolina": "NC", "north dakota": "ND",
  ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA",
  "rhode island": "RI", "south carolina": "SC", "south dakota": "SD",
  tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV",
  wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};
const STATE_NAMES_BY_CODE = Object.fromEntries(
  Object.entries(US_STATES).map(([name, code]) => [code.toLowerCase(), name]),
);

export function canonicalGender(value: string | null | undefined): string {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return "";
  return GENDER_LABELS[normalized] ?? formatCapitalized(value);
}

export function formatGender(value: string | null | undefined): string {
  return canonicalGender(value);
}

export function formatIncomeRange(value: string | null | undefined): string {
  const text = value?.trim();
  if (!text) return "";

  const range = text.match(
    /^\s*\$?\s*([\d,.]+)\s*([kKmM])?\s*(?:-|–|—|to)\s*\$?\s*([\d,.]+)\s*([kKmM])?\s*$/i,
  );
  if (!range) return text;

  const [, low, lowUnit, high, highUnit] = range;
  const normalizeAmount = (amount: string, unit?: string) => {
    const number = Number(amount.replace(/,/g, ""));
    if (unit) {
      const suffix = unit.toLowerCase();
      return `${Number.isInteger(number) ? number : number.toString()}${suffix}`;
    }
    if (number >= 1000) {
      const thousands = number / 1000;
      return `${Number.isInteger(thousands) ? thousands : Number(thousands.toFixed(1))}k`;
    }
    return `${number}`;
  };
  return `$${normalizeAmount(low, lowUnit)}–$${normalizeAmount(high, highUnit)}`;
}

export function formatLocation(value: string | null | undefined): string {
  const text = value?.trim();
  if (!text) return "";
  const parts = text.split(",").map((part) => part.trim());
  if (parts.length < 2) return text;

  const finalRegion = parts[parts.length - 1].toLowerCase().replace(/\.$/, "");
  if (finalRegion === "ca" && parts[0].toLowerCase() === "toronto") {
    parts[parts.length - 1] = "Canada";
    return parts.join(", ");
  }
  for (let index = parts.length - 1; index > 0; index -= 1) {
    const region = parts[index].toLowerCase().replace(/\.$/, "");
    const stateCode =
      US_STATES[region] ??
      (STATE_NAMES_BY_CODE[region] ? region.toUpperCase() : null);
    if (stateCode) {
      parts[index] = stateCode;
      break;
    }
  }
  return parts.join(", ");
}

export function formatMaritalStatus(value: string | null | undefined): string {
  return formatCapitalized(value);
}

export function formatPersonaField(
  field: "gender" | "location" | "income_bracket" | "marital_status",
  value: string | null | undefined,
): string {
  switch (field) {
    case "gender": return formatGender(value);
    case "location": return formatLocation(value);
    case "income_bracket": return formatIncomeRange(value);
    case "marital_status": return formatMaritalStatus(value);
  }
}

function formatCapitalized(value: string | null | undefined): string {
  const text = value?.trim();
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}
