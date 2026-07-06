-- Hierarchical folders for organizing personas in the library.
--
-- Why: Researchers need to group generated cohorts (e.g. by project or segment).
-- How: Self-referential parent_id for subfolders; personas.folder_id links each profile.

CREATE TABLE IF NOT EXISTS persona_folders (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        TEXT        NOT NULL,
    parent_id   BIGINT      REFERENCES persona_folders (id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sibling names must be unique within the same parent (including root-level folders).
CREATE UNIQUE INDEX IF NOT EXISTS idx_persona_folders_root_name
    ON persona_folders (name)
    WHERE parent_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_persona_folders_child_name
    ON persona_folders (parent_id, name)
    WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_persona_folders_parent
    ON persona_folders (parent_id);

ALTER TABLE personas
    ADD COLUMN IF NOT EXISTS folder_id BIGINT REFERENCES persona_folders (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_personas_folder
    ON personas (folder_id);

DROP TRIGGER IF EXISTS trg_persona_folders_updated_at ON persona_folders;
CREATE TRIGGER trg_persona_folders_updated_at
    BEFORE UPDATE ON persona_folders
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();
