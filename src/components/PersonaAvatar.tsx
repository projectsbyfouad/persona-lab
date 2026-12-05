import { getAvatarColorClass, getPersonaInitials } from "@/lib/persona-avatar";

type AvatarSize = "sm" | "md";

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: "size-8 text-xs",
  md: "size-9 text-sm",
};

interface PersonaAvatarProps {
  personaId: number;
  name: string;
  size?: AvatarSize;
  className?: string;
}

/**
 * Rounded initials avatar for personas in lists and thread timelines.
 */
export function PersonaAvatar({
  personaId,
  name,
  size = "sm",
  className = "",
}: PersonaAvatarProps) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-lg font-semibold ${SIZE_CLASSES[size]} ${getAvatarColorClass(personaId)} ${className}`}
    >
      {getPersonaInitials(name)}
    </span>
  );
}

interface UserChatAvatarProps {
  size?: AvatarSize;
}

/**
 * Neutral avatar for the researcher ("You") in channel-style message rows.
 */
export function UserChatAvatar({ size = "sm" }: UserChatAvatarProps) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-stone-800 text-xs font-semibold text-white dark:bg-stone-600 ${SIZE_CLASSES[size]}`}
    >
      Y
    </span>
  );
}