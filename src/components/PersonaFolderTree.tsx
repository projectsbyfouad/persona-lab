"use client";

import type {
  FolderView,
  PersonaFolderCounts,
} from "@/lib/persona-folder-view";
import type { PersonaFolderTreeNode } from "@/lib/types";

interface PersonaFolderTreeProps {
  tree: PersonaFolderTreeNode[];
  view: FolderView;
  onViewChange: (view: FolderView) => void;
  personaCounts: PersonaFolderCounts;
}

function FolderTreeItem({
  node,
  depth,
  view,
  onViewChange,
  personaCounts,
}: {
  node: PersonaFolderTreeNode;
  depth: number;
  view: FolderView;
  onViewChange: (view: FolderView) => void;
  personaCounts: PersonaFolderCounts;
}) {
  const isSelected = view.type === "folder" && view.folderId === node.id;
  const count = personaCounts.byFolder[node.id] ?? 0;

  return (
    <li>
      <button
        type="button"
        onClick={() => onViewChange({ type: "folder", folderId: node.id })}
        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
          isSelected
            ? "bg-orange-100 font-medium text-orange-900 dark:bg-orange-950 dark:text-orange-200"
            : "text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
        }`}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
      >
        <span className="truncate">{node.name}</span>
        <span className="shrink-0 text-xs text-stone-400 dark:text-stone-500">
          {count}
        </span>
      </button>
      {node.children.length > 0 ? (
        <ul className="mt-0.5 space-y-0.5">
          {node.children.map((child) => (
            <FolderTreeItem
              key={child.id}
              node={child}
              depth={depth + 1}
              view={view}
              onViewChange={onViewChange}
              personaCounts={personaCounts}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * Pure folder navigation list ("All personas", "Unfiled", and recursive folder hierarchy).
 */
export function PersonaFolderTree({
  tree,
  view,
  onViewChange,
  personaCounts,
}: PersonaFolderTreeProps) {
  return (
    <>
      <ul className="mt-3 space-y-0.5">
        <li>
          <button
            type="button"
            onClick={() => onViewChange({ type: "all" })}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
              view.type === "all"
                ? "bg-orange-100 font-medium text-orange-900 dark:bg-orange-950 dark:text-orange-200"
                : "text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            }`}
          >
            <span>All personas</span>
            <span className="text-xs text-stone-400 dark:text-stone-500">
              {personaCounts.all}
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() => onViewChange({ type: "unfiled" })}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
              view.type === "unfiled"
                ? "bg-orange-100 font-medium text-orange-900 dark:bg-orange-950 dark:text-orange-200"
                : "text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            }`}
          >
            <span>Unfiled</span>
            <span className="text-xs text-stone-400 dark:text-stone-500">
              {personaCounts.unfiled}
            </span>
          </button>
        </li>
      </ul>

      {tree.length > 0 ? (
        <ul className="mt-2 space-y-0.5 border-t border-stone-100 pt-2 dark:border-stone-800">
          {tree.map((node) => (
            <FolderTreeItem
              key={node.id}
              node={node}
              depth={0}
              view={view}
              onViewChange={onViewChange}
              personaCounts={personaCounts}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-3 border-t border-stone-100 pt-3 text-xs leading-5 text-stone-500 dark:border-stone-800 dark:text-stone-400">
          No folders yet. You can create folders in the persona library.
        </p>
      )}
    </>
  );
}
