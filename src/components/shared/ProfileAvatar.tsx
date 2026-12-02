import { cn } from "../../utils/cn";

export interface AvatarPerson {
  full_name: string;
  display_name: string;
  email: string;
  avatar_from: string;
  avatar_to: string;
}

/** Name to show for a person: full name, else short name, else email. */
export function personName(p: Pick<AvatarPerson, "full_name" | "display_name" | "email">) {
  return p.full_name || p.display_name || p.email;
}

/** Short name for greetings and compact lists: short name, else first word of the full name. */
export function personShortName(p: Pick<AvatarPerson, "full_name" | "display_name" | "email">) {
  return p.display_name || p.full_name.split(/\s+/)[0] || p.email.split("@")[0];
}

/** Round initial avatar for a real (Supabase) person, using their profile colours. */
export function ProfileAvatar({ person, size = 28, className }: { person: AvatarPerson; size?: number; className?: string }) {
  const name = personName(person);
  return (
    <span
      title={name}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white select-none", className)}
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${person.avatar_from}, ${person.avatar_to})`, fontSize: Math.max(10, size * 0.4) }}
    >
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}
