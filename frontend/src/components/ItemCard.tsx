import { motion, useReducedMotion } from "motion/react";
import { Bookmark, CalendarDays, ImageOff, MapPin } from "lucide-react";
import type { Item } from "../lib/types";
import { dateLabel } from "../lib/format";
import { useSavedItems } from "../lib/saved";
import { useOptionalSession } from "../lib/session";
import { Badge, ITEM_LABELS, LOST_LABELS } from "./ui";

interface Props {
  item: Item;
  onOpen: (i: Item) => void;
}

/** Card in the item grid. The whole card opens the details view. */
export function ItemCard({ item, onOpen }: Props) {
  const reduce = useReducedMotion();
  const sess = useOptionalSession();
  const { isSaved, toggle } = useSavedItems(sess?.session.user.id);
  const saved = isSaved(item.id);
  const lost = item.kind === "lost";
  const when = item.occurred_on ?? item.reported_at;

  return (
    <motion.article
      layout
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: 0 } : undefined}
      className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg sm:rounded-3xl"
    >
      <div className="relative aspect-[4/3] bg-[var(--surface-soft)]">
        {item.photos[0] ? (
          <img
            src={item.photos[0]}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid size-full place-items-center text-[var(--text-secondary)]">
            <ImageOff className="size-9" aria-label="No photo" />
          </div>
        )}
        <span className="absolute left-2 top-2 sm:left-3 sm:top-3">
          {lost ? (
            <Badge
              status={item.status === "Available" ? "Removed" : item.status}
              label={item.status === "Available" ? "Lost" : LOST_LABELS[item.status]}
            />
          ) : (
            <Badge status={item.status} label={ITEM_LABELS[item.status]} />
          )}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggle(item.id);
          }}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${item.name} from saved items` : `Save ${item.name}`}
          className={`absolute right-2 top-2 z-10 grid size-8 place-items-center rounded-full border backdrop-blur-sm transition sm:right-3 sm:top-3 ${
            saved
              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-contrast)]"
              : "border-[var(--border-color)] bg-[var(--bg-secondary)]/85 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Bookmark className={`size-4 ${saved ? "fill-current" : ""}`} aria-hidden />
        </button>
        {item.photos.length > 1 && (
          <span className="absolute bottom-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white">
            {item.photos.length} photos
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-5">
        {item.category && (
          <span className="truncate text-[10px] font-bold uppercase tracking-wider text-[var(--accent-primary)] sm:text-[11px]">
            {item.category}
          </span>
        )}
        <h3 className="mt-1 line-clamp-2 text-[15px] font-bold leading-snug text-[var(--text-primary)] sm:text-lg">
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
          >
            {item.name}
          </button>
        </h3>
        <ul className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
          {item.location && (
            <li className="flex items-center gap-1.5">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{item.location}</span>
            </li>
          )}
          {when && (
            <li className="flex items-center gap-1.5">
              <CalendarDays className="size-3.5 shrink-0" aria-hidden />
              {lost ? "Lost" : "Found"} {dateLabel(when)}
            </li>
          )}
        </ul>
        <div className="mt-auto pt-3 sm:pt-4">
          <span className="block rounded-xl border border-[var(--border-color)] py-2 text-center text-xs font-semibold text-[var(--accent-primary)] transition group-hover:border-[var(--accent-primary)] group-hover:bg-[var(--accent-tint)] group-focus-within:ring-2 group-focus-within:ring-[var(--accent-primary)] sm:text-sm">
            View details
          </span>
        </div>
      </div>
    </motion.article>
  );
}
