"use client";

import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import { useToast } from "@/components/ToastProvider";
import {
  ALLOWED_EDUCATION_LEVELS,
  canonicalEducation,
} from "@/lib/persona-education";
import type {
  AttributeCategory,
  CreatePersonaInput,
  PersonaWithAttributes,
  TechSavviness,
} from "@/lib/types";

const CATEGORIES: AttributeCategory[] = [
  "value",
  "preference",
  "pain_point",
  "interest",
  "trait",
];
const TECH_LEVELS: TechSavviness[] = ["low", "moderate", "high", "expert"];

interface DraftAttribute {
  category: AttributeCategory;
  attribute: string;
}

interface PersonaEditFormProps {
  persona: PersonaWithAttributes;
  headingId: string;
  onCancel: () => void;
  onSaved: () => void;
}

function getDraft(persona: PersonaWithAttributes) {
  return {
    name: persona.name,
    age: persona.age?.toString() ?? "",
    gender: persona.gender ?? "",
    occupation: persona.occupation ?? "",
    location: persona.location ?? "",
    education: canonicalEducation(persona.education) || "",
    income_bracket: persona.income_bracket ?? "",
    marital_status: persona.marital_status ?? "",
    tech_savviness: persona.tech_savviness ?? "",
    backstory: persona.backstory ?? "",
    motivations: persona.motivations ?? "",
    biases: persona.biases ?? "",
    communication_style: persona.communication_style ?? "",
  };
}

const fieldClass =
  "mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100";
const labelClass = "block text-sm font-medium text-stone-700 dark:text-stone-300";

export function PersonaEditForm({
  persona,
  headingId,
  onCancel,
  onSaved,
}: PersonaEditFormProps) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState(() => getDraft(persona));
  const [attributes, setAttributes] = useState<DraftAttribute[]>(() =>
    persona.attributes.map(({ category, attribute }) => ({ category, attribute })),
  );
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const saveInFlightRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const ageNumber = draft.age.trim() ? Number(draft.age) : null;
  const ageIsValid =
    ageNumber == null ||
    (Number.isInteger(ageNumber) && ageNumber >= 0 && ageNumber <= 120);
  const invalidAttributeIndex = attributes.findIndex(
    (attribute) =>
      !attribute.attribute.trim() || attribute.attribute.trim().length > 200,
  );
  const canSave =
    Boolean(draft.name.trim()) &&
    draft.name.trim().length <= 200 &&
    ageIsValid &&
    invalidAttributeIndex === -1;

  function updateDraft<Key extends keyof ReturnType<typeof getDraft>>(
    key: Key,
    value: ReturnType<typeof getDraft>[Key],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
    setError(null);
  }

  function updateAttribute(
    index: number,
    update: Partial<DraftAttribute>,
  ) {
    setAttributes((current) =>
      current.map((attribute, position) =>
        position === index ? { ...attribute, ...update } : attribute,
      ),
    );
    setError(null);
  }

  async function savePersona() {
    if (!canSave || saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    setIsSaving(true);
    setError(null);
    const profile: CreatePersonaInput = {
      name: draft.name.trim(),
      age: ageNumber,
      gender: draft.gender.trim() || null,
      occupation: draft.occupation.trim() || null,
      location: draft.location.trim() || null,
      education: (() => {
        const level = canonicalEducation(draft.education.trim());
        return level || null;
      })(),
      income_bracket: draft.income_bracket.trim() || null,
      marital_status: draft.marital_status.trim() || null,
      tech_savviness: (draft.tech_savviness || null) as TechSavviness | null,
      backstory: draft.backstory.trim() || null,
      motivations: draft.motivations.trim() || null,
      biases: draft.biases.trim() || null,
      communication_style: draft.communication_style.trim() || null,
      attributes: attributes.map(({ category, attribute }) => ({
        category,
        attribute: attribute.trim(),
      })),
    };

    try {
      const response = await fetch(`/api/personas/${persona.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to save persona");
      setIsConfirmOpen(false);
      showToast(`Saved changes to ${persona.name}.`, "success");
      onSaved();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : "Failed to save persona";
      setError(message);
      setIsConfirmOpen(false);
      showToast(message, "error");
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave) return;
        setIsConfirmOpen(true);
      }}
      className="space-y-5"
    >
      <header>
        <h3 id={headingId} className="text-2xl font-semibold text-stone-900 dark:text-stone-100">
          Edit {persona.name}
        </h3>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Update demographics, profile details, and attributes.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>
          Name
          <input className={fieldClass} value={draft.name} maxLength={200} required onChange={(event) => updateDraft("name", event.target.value)} />
        </label>
        <label className={labelClass}>
          Age
          <input
            className={fieldClass}
            type="number"
            min={0}
            max={120}
            step={1}
            value={draft.age}
            aria-invalid={!ageIsValid}
            onChange={(event) => updateDraft("age", event.target.value)}
          />
          {!ageIsValid ? <span className="mt-1 block text-xs text-red-700 dark:text-red-300">Use a whole number from 0 to 120.</span> : null}
        </label>
        <label className={labelClass}>
          Gender
          <input className={fieldClass} value={draft.gender} maxLength={100} onChange={(event) => updateDraft("gender", event.target.value)} />
        </label>
        <label className={labelClass}>
          Occupation
          <input className={fieldClass} value={draft.occupation} maxLength={200} onChange={(event) => updateDraft("occupation", event.target.value)} />
        </label>
        <label className={labelClass}>
          Location
          <input className={fieldClass} value={draft.location} maxLength={200} onChange={(event) => updateDraft("location", event.target.value)} />
        </label>
        <label className={labelClass}>
          Education
          <select
            className={fieldClass}
            value={draft.education}
            onChange={(event) => updateDraft("education", event.target.value)}
          >
            <option value="">Not specified</option>
            {ALLOWED_EDUCATION_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Income range
          <input className={fieldClass} value={draft.income_bracket} maxLength={100} placeholder="$70k–$90k" onChange={(event) => updateDraft("income_bracket", event.target.value)} />
        </label>
        <label className={labelClass}>
          Marital status
          <input className={fieldClass} value={draft.marital_status} maxLength={100} onChange={(event) => updateDraft("marital_status", event.target.value)} />
        </label>
        <label className={labelClass}>
          Tech savviness
          <select className={fieldClass} value={draft.tech_savviness} onChange={(event) => updateDraft("tech_savviness", event.target.value as typeof draft.tech_savviness)}>
            <option value="">Not specified</option>
            {TECH_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
          </select>
        </label>
      </div>

      <div className="grid gap-3">
        {([
          ["backstory", "Backstory"],
          ["motivations", "Motivations"],
          ["biases", "Biases"],
          ["communication_style", "Communication style"],
        ] as const).map(([key, label]) => (
          <label key={key} className={labelClass}>
            {label}
            <textarea
              className={fieldClass}
              rows={3}
              maxLength={2000}
              value={draft[key]}
              onChange={(event) => updateDraft(key, event.target.value)}
            />
          </label>
        ))}
      </div>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-stone-800 dark:text-stone-200">Attributes</h4>
          <button
            type="button"
            onClick={() => setAttributes((current) => [...current, { category: "trait", attribute: "" }])}
            className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            Add attribute
          </button>
        </div>
        {attributes.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">No attributes yet.</p>
        ) : null}
        <ul className="mt-2 space-y-2">
          {attributes.map((attribute, index) => (
            <li key={`${index}-${attribute.category}`} className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
              <label className="sr-only" htmlFor={`persona-${persona.id}-attribute-category-${index}`}>Attribute category</label>
              <select
                id={`persona-${persona.id}-attribute-category-${index}`}
                className={fieldClass}
                value={attribute.category}
                onChange={(event) => updateAttribute(index, { category: event.target.value as AttributeCategory })}
              >
                {CATEGORIES.map((category) => <option key={category} value={category}>{category.replace("_", " ")}</option>)}
              </select>
              <label className="sr-only" htmlFor={`persona-${persona.id}-attribute-text-${index}`}>Attribute</label>
              <input
                id={`persona-${persona.id}-attribute-text-${index}`}
                className={fieldClass}
                value={attribute.attribute}
                maxLength={200}
                aria-invalid={!attribute.attribute.trim()}
                onChange={(event) => updateAttribute(index, { attribute: event.target.value })}
                placeholder="Attribute text"
              />
              <button
                type="button"
                aria-label={`Remove attribute ${index + 1}`}
                onClick={() => setAttributes((current) => current.filter((_, position) => position !== index))}
                className="rounded-full border border-red-300 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/50"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        {invalidAttributeIndex >= 0 ? (
          <p className="mt-2 text-xs text-red-700 dark:text-red-300" role="alert">
            Enter text (up to 200 characters) for each attribute or remove the empty row.
          </p>
        ) : null}
      </section>

      {error ? <p className="text-sm text-red-700 dark:text-red-300" role="alert">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2 border-t border-stone-200 pt-4 dark:border-stone-700">
        <button type="submit" disabled={!canSave || isSaving} className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-700 disabled:cursor-not-allowed dark:bg-stone-100 dark:text-stone-900">
          {isSaving ? <><LoadingSpinner label="Saving persona" /> <span className="ml-2">Saving…</span></> : "Save changes"}
        </button>
        <button type="button" disabled={isSaving} onClick={onCancel} className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 dark:border-stone-600 dark:text-stone-300">
          Cancel
        </button>
        {!canSave ? <p className="text-xs text-stone-600 dark:text-stone-400">Fix the highlighted fields before saving.</p> : null}
      </div>

      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Save persona changes?"
        description={`Save the updated demographics, profile text, and attributes for ${persona.name}?`}
        confirmLabel="Save changes"
        isConfirming={isSaving}
        onConfirm={() => void savePersona()}
        onCancel={() => {
          if (!isSaving) setIsConfirmOpen(false);
        }}
      />
    </form>
  );
}
