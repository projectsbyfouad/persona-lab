"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { FolderView, PersonaFolderCounts } from "@/lib/persona-folder-view";
import type { PersonaFolderTreeNode } from "@/lib/types";

export type { FolderView } from "@/lib/persona-folder-view";

interface PersonaFolderNavProps {
  tree: PersonaFolderTreeNode[];
  view: FolderView;
  onViewChange: (view: FolderView) => void;
  personaCounts: PersonaFolderCounts;
  /** When true, hide folder create/rename/delete — browse-only for session selection. */
  readOnly?: boolean;
}

function findFolderNode(
  nodes: PersonaFolderTreeNode[],
  folderId: number,
): PersonaFolderTreeNode | null {
  for (const node of nodes) {
    if (node.id === folderId) {
      return node;
    }

    const childMatch = findFolderNode(node.children, folderId);
    if (childMatch) {
      return childMatch;
    }
  }

  return null;
}

/** Collect ids for a folder and every descendant in the in-memory tree. */
function collectSubtreeFolderIds(
  nodes: PersonaFolderTreeNode[],
  folderId: number,
): number[] {
  function collectAllIds(node: PersonaFolderTreeNode): number[] {
    return [node.id, ...node.children.flatMap(collectAllIds)];
  }

  const target = findFolderNode(nodes, folderId);
  return target ? collectAllIds(target) : [folderId];
}

function countPersonasInSubtree(
  folderId: number,
  tree: PersonaFolderTreeNode[],
  byFolder: Record<number, number>,
): number {
  const folderIds = collectSubtreeFolderIds(tree, folderId);
  return folderIds.reduce((total, id) => total + (byFolder[id] ?? 0), 0);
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
 * Sidebar navigation for persona folders with create, rename, and delete actions.
 */
export function PersonaFolderNav({
  tree,
  view,
  onViewChange,
  personaCounts,
  readOnly = false,
}: PersonaFolderNavProps) {
  const router = useRouter();
  const [isCreating, setIsCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [isRenamingSubmitting, setIsRenamingSubmitting] = useState(false);

  const [deleteStep, setDeleteStep] = useState<"idle" | "confirm" | "personas">(
    "idle",
  );
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const parentIdForCreate =
    view.type === "folder" ? view.folderId : null;

  const selectedFolder =
    view.type === "folder" ? findFolderNode(tree, view.folderId) : null;

  const selectedParentFolder =
    selectedFolder?.parent_id != null
      ? findFolderNode(tree, selectedFolder.parent_id)
      : null;

  const selectedFolderId = view.type === "folder" ? view.folderId : null;

  const personaCountInSelectedFolder =
    selectedFolderId != null
      ? countPersonasInSubtree(selectedFolderId, tree, personaCounts.byFolder)
      : 0;

  useEffect(() => {
    setIsRenaming(false);
    setRenameError(null);
    setDeleteStep("idle");
    setDeleteError(null);
  }, [selectedFolderId]);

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

  function startRename() {
    if (!selectedFolder) {
      return;
    }

    setRenameValue(selectedFolder.name);
    setRenameError(null);
    setIsRenaming(true);
    setDeleteStep("idle");
  }

  async function handleRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (view.type !== "folder" || isRenamingSubmitting) {
      return;
    }

    const name = renameValue.trim();
    if (!name) {
      return;
    }

    setIsRenamingSubmitting(true);
    setRenameError(null);

    try {
      const response = await fetch(`/api/folders/${view.folderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to rename folder");
      }

      setIsRenaming(false);
      router.refresh();
    } catch (error) {
      setRenameError(
        error instanceof Error ? error.message : "Failed to rename folder",
      );
    } finally {
      setIsRenamingSubmitting(false);
    }
  }

  function startDelete() {
    setDeleteError(null);
    setDeleteStep("confirm");
    setIsRenaming(false);
  }

  function cancelDelete() {
    setDeleteStep("idle");
    setDeleteError(null);
  }

  async function handleDelete(deletePersonas: boolean) {
    if (view.type !== "folder" || isDeleting) {
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/folders/${view.folderId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deletePersonas }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to delete folder");
      }

      setDeleteStep("idle");
      onViewChange({ type: "all" });
      router.refresh();
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "Failed to delete folder",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  function handleConfirmDeleteFolder() {
    if (personaCountInSelectedFolder > 0) {
      setDeleteStep("personas");
      return;
    }

    void handleDelete(false);
  }

  const createLabel =
    parentIdForCreate != null ? "New subfolder" : "New folder";

  const reparentLabel = selectedParentFolder?.name ?? "Unfiled";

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

      {!readOnly ? (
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
      ) : null}

      {!readOnly && view.type === "folder" && selectedFolder ? (
        <div className="mt-4 space-y-3 border-t border-stone-100 pt-4 dark:border-stone-800">
          {isRenaming ? (
            <form onSubmit={handleRename} className="space-y-2">
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                Rename folder
                <input
                  type="text"
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  placeholder="Folder name"
                  autoFocus
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
                />
              </label>
              {renameError ? (
                <p className="text-xs text-red-600">{renameError}</p>
              ) : null}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={!renameValue.trim() || isRenamingSubmitting}
                  className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
                >
                  {isRenamingSubmitting ? "Saving..." : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsRenaming(false);
                    setRenameError(null);
                  }}
                  disabled={isRenamingSubmitting}
                  className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-stone-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : deleteStep === "confirm" ? (
            <div>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                Delete &ldquo;{selectedFolder.name}&rdquo; and all subfolders?
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleConfirmDeleteFolder}
                  disabled={isDeleting}
                  className="rounded-full bg-red-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-400"
                >
                  {isDeleting ? "Deleting..." : "Delete folder"}
                </button>
                <button
                  type="button"
                  onClick={cancelDelete}
                  disabled={isDeleting}
                  className="rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 disabled:cursor-not-allowed dark:border-stone-600 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-200"
                >
                  Cancel
                </button>
              </div>
              {deleteError ? (
                <p className="mt-1 text-xs text-red-600">{deleteError}</p>
              ) : null}
            </div>
          ) : deleteStep === "personas" ? (
            <div>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                This folder contains {personaCountInSelectedFolder}{" "}
                {personaCountInSelectedFolder === 1 ? "persona" : "personas"}.
                Delete them too?
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleDelete(true)}
                  disabled={isDeleting}
                  className="rounded-full bg-red-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-400"
                >
                  {isDeleting ? "Deleting..." : "Delete personas too"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(false)}
                  disabled={isDeleting}
                  className="rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 disabled:cursor-not-allowed dark:border-stone-600 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-200"
                >
                  {isDeleting
                    ? "Moving..."
                    : `Keep personas (move to ${reparentLabel})`}
                </button>
                <button
                  type="button"
                  onClick={cancelDelete}
                  disabled={isDeleting}
                  className="rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 disabled:cursor-not-allowed dark:border-stone-600 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-200"
                >
                  Cancel
                </button>
              </div>
              {deleteError ? (
                <p className="mt-1 text-xs text-red-600">{deleteError}</p>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={startRename}
                className="rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 dark:border-stone-600 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-200"
              >
                Rename folder
              </button>
              <button
                type="button"
                onClick={startDelete}
                className="rounded-full border border-red-200 px-3 py-1 text-xs font-medium text-red-600 transition hover:border-red-300 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:border-red-700 dark:hover:bg-red-950/50"
              >
                Delete folder
              </button>
            </div>
          )}
        </div>
      ) : null}
    </nav>
  );
}
