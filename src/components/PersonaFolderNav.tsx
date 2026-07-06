"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { PersonaFolderTreeNode } from "@/lib/types";

/** Which slice of the library the user is browsing. */
export type FolderView =
  | { type: "all" }
  | { type: "unfiled" }
  | { type: "folder"; folderId: number };

interface PersonaFolderNavProps {
  tree: PersonaFolderTreeNode[];
  view: FolderView;
  onViewChange: (view: FolderView) => void;
  personaCounts: {
    all: number;
    unfiled: number;
    byFolder: Record<number, number>;
  };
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
  personaCounts: PersonaFolderNavProps["personaCounts"];
}) {
  const isSelected =
    view.type === "folder" && view.folderId === node.id;
  const count = personaCounts.byFolder[node.id] ?? 0;

  return (
    <li>
      <button
        type="button"
        onClick={() => onViewChange({ type: "folder", folderId: node.id })}
        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
          isSelected
            ? "bg-sky-100 font-medium text-sky-900 dark:bg-sky-900 dark:text-sky-200"
            : "text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
        }`}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
      >
        <span className="truncate">{node.name}</span>
        <span className="shrink-0 text-xs text-stone-400 dark:text-stone-500">{count}</span>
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
 * Sidebar navigation for persona folders with create and delete actions.
 */
export function PersonaFolderNav({
  tree,
  view,
  onViewChange,
  personaCounts,
}: PersonaFolderNavProps) {
  const router = useRouter();
  const [isCreating, setIsCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parentIdForCreate =
    view.type === "folder" ? view.folderId : null;

  async function handleCreateFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = newFolderName.trim();
    if (!name || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setCreateError(null);

    try {
      const response = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          parentId: parentIdForCreate,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to create folder");
      }

      setNewFolderName("");
      setIsCreating(false);
      onViewChange({ type: "folder", folderId: data.folder.id });
      router.refresh();
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : "Failed to create folder",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDeleteFolder() {
    if (view.type !== "folder") {
      return;
    }

    const folderId = view.folderId;
    const confirmed = window.confirm(
      "Delete this folder and all subfolders? Personas inside will become unfiled.",
    );
    if (!confirmed) {
      return;
    }

    try {
      const response = await fetch(`/api/folders/${folderId}`, {
        method: "DELETE",
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to delete folder");
      }

      onViewChange({ type: "all" });
      router.refresh();
    } catch (error) {
      window.alert(
        error instanceof Error ? error.message : "Failed to delete folder",
      );
    }
  }

  const createLabel =
    parentIdForCreate != null ? "New subfolder" : "New folder";

  return (
    <nav className="flex flex-col rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-700 dark:bg-stone-900">
      <h3 className="text-sm font-medium text-stone-700 dark:text-stone-300">Folders</h3>

      <ul className="mt-3 space-y-0.5">
        <li>
          <button
            type="button"
            onClick={() => onViewChange({ type: "all" })}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
              view.type === "all"
                ? "bg-sky-100 font-medium text-sky-900 dark:bg-sky-900 dark:text-sky-200"
                : "text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            }`}
          >
            <span>All personas</span>
            <span className="text-xs text-stone-400 dark:text-stone-500">{personaCounts.all}</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() => onViewChange({ type: "unfiled" })}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
              view.type === "unfiled"
                ? "bg-sky-100 font-medium text-sky-900 dark:bg-sky-900 dark:text-sky-200"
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
      ) : null}

      <div className="mt-4 border-t border-stone-100 pt-4 dark:border-stone-800">
        {isCreating ? (
          <form onSubmit={handleCreateFolder} className="space-y-2">
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
              {createLabel}
              <input
                type="text"
                value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)}
                placeholder="Folder name"
                autoFocus
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
              />
            </label>
            {createError ? (
              <p className="text-xs text-red-600">{createError}</p>
            ) : null}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={!newFolderName.trim() || isSubmitting}
                className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
              >
                {isSubmitting ? "Creating..." : "Create"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsCreating(false);
                  setNewFolderName("");
                  setCreateError(null);
                }}
                className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="w-full rounded-lg border border-dashed border-stone-300 px-3 py-2 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:bg-stone-50 dark:border-stone-600 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:bg-stone-800"
          >
            + {createLabel}
          </button>
        )}
      </div>

      {view.type === "folder" ? (
        <button
          type="button"
          onClick={handleDeleteFolder}
          className="mt-3 text-left text-xs text-red-600 transition hover:text-red-700"
        >
          Delete this folder
        </button>
      ) : null}
    </nav>
  );
}
