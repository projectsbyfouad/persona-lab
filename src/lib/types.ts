export type AttributeCategory =
  | "value"
  | "preference"
  | "pain_point"
  | "interest"
  | "trait";

export type MessageRole = "user" | "assistant" | "system" | "persona";

export type SessionStatus = "active" | "completed" | "archived";

export type SynthesisReportStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export type TechSavviness = "low" | "moderate" | "high" | "expert";

export interface Persona {
  id: number;
  name: string;
  age: number | null;
  gender: string | null;
  occupation: string | null;
  location: string | null;
  education: string | null;
  income_bracket: string | null;
  marital_status: string | null;
  tech_savviness: TechSavviness | null;
  backstory: string | null;
  motivations: string | null;
  biases: string | null;
  communication_style: string | null;
  is_active: boolean;
  folder_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface PersonaAttribute {
  id: number;
  persona_id: number;
  category: AttributeCategory;
  attribute: string;
  created_at: string;
}

export interface PersonaWithAttributes extends Persona {
  attributes: PersonaAttribute[];
}

export interface ResearchSession {
  id: number;
  title: string | null;
  topic: string | null;
  summary: string | null;
  status: SessionStatus;
  created_at: string;
  updated_at: string;
  persona_count?: number;
}

export interface Message {
  id: number;
  session_id: number;
  role: MessageRole;
  persona_id: number | null;
  parent_message_id?: number | null;
  thread_root_id?: number | null;
  content: string;
  model?: string | null;
  temperature?: number | null;
  prompt_version?: string | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  created_at: string;
}

/** One channel-visible exchange: a user question and persona replies in the main timeline. */
export interface ChannelTurn {
  userMessage: Message;
  personaReplies: Message[];
}

export interface SessionWithDetails extends ResearchSession {
  persona_ids: number[];
  messages: Message[];
}

export interface ListSessionsOptions {
  query?: string;
  limit?: number;
  offset?: number;
}

export interface CreateSessionInput {
  title: string;
  topic?: string;
  personaIds: number[];
}

export interface UpdateSessionInput {
  title?: string | null;
  topic?: string | null;
}

export interface AddSessionPersonasInput {
  personaIds: number[];
}

export interface ChatResult {
  userMessage: Message;
  userMessages?: Message[];
  personaMessages: Message[];
  session?: ResearchSession;
}

export interface SynthesisResponse {
  id: number;
  synthesis_report_id: number;
  persona_id: number;
  /** Populated via JOIN when listing responses; absent on older API payloads. */
  persona_name?: string | null;
  content: string;
  model?: string | null;
  temperature?: number | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  created_at: string;
}

export interface SynthesisReport {
  id: number;
  session_id: number;
  question: string;
  report: string | null;
  status: SynthesisReportStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface SynthesisReportWithResponses extends SynthesisReport {
  responses: SynthesisResponse[];
}

export interface GroupSynthesisResult {
  report: SynthesisReportWithResponses;
}

export interface CreatePersonaAttributeInput {
  category: AttributeCategory;
  attribute: string;
}

/** Persona fields accepted when inserting into the database (no id/timestamps). */
export interface CreatePersonaInput {
  name: string;
  age?: number | null;
  gender?: string | null;
  occupation?: string | null;
  location?: string | null;
  education?: string | null;
  income_bracket?: string | null;
  marital_status?: string | null;
  tech_savviness?: TechSavviness | null;
  backstory?: string | null;
  motivations?: string | null;
  biases?: string | null;
  communication_style?: string | null;
  attributes?: CreatePersonaAttributeInput[];
  folder_id?: number | null;
}

export interface PersonaFolder {
  id: number;
  name: string;
  parent_id: number | null;
  created_at: string;
  updated_at: string;
}

/** Folder node with nested children for tree navigation UI. */
export interface PersonaFolderTreeNode extends PersonaFolder {
  children: PersonaFolderTreeNode[];
}

export interface CreatePersonaFolderInput {
  name: string;
  parent_id?: number | null;
}

export interface UpdatePersonaFolderInput {
  name: string;
}

/** Controls whether personas in a deleted folder subtree are removed or reparented. */
export interface DeletePersonaFolderOptions {
  deletePersonas: boolean;
}

/** Request body for AI bulk persona generation from a plain-language brief. */
export interface GeneratePersonasInput {
  count: number;
  description: string;
  folderId?: number | null;
}
