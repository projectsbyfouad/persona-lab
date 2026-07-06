"use client";

import type { PersonaFolderTreeNode } from "@/lib/types";

interface PersonaFolderPickerProps {
  tree: PersonaFolderTreeNode[];
  value: number | null;
  onChange: (folderId: number | null) => void;
  id?: string;
  allowUnfiled?: boolean;
}

function renderFolderOptions(
  nodes: PersonaFolderTreeNode[],
  depth: number,
): React.ReactNode[] {
  return nodes.flatMap((node) => [
    <option key={node.id} value={node.id}>
      {"\u00A0".repeat(depth * 2)}
      {depth > 0 ? "↳ " : ""}
      {node.name}
    </option>,
    ...renderFolderOptions(node.children, depth + 1),
  ]);
}

/**
 * Dropdown for choosing which folder new personas should be placed in.
 *
 * Why: Bulk generation should land in the researcher’s current organizational context.
 * How: Indented options mirror the folder tree; null means unfiled at library root.
 */
export function PersonaFolderPicker({
  tree,
  value,
  onChange,
  id = "persona-folder-picker",
  allowUnfiled = true,
}: PersonaFolderPickerProps) {
  return (
    <label className="block text-sm" htmlFor={id}>
      <span className="font-medium text-stone-700 dark:text-stone-300">Save to folder</span>
      <select
        id={id}
        value={value ?? ""}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === "" ? null : Number(next));
        }}
        className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
      >
        {allowUnfiled ? <option value="">Unfiled (no folder)</option> : null}
        {renderFolderOptions(tree, 0)}
      </select>
    </label>
  );
}
