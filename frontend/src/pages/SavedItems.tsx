import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Bookmark } from "lucide-react";
import { api } from "../lib/api";
import { useSavedItems } from "../lib/saved";
import { useSession } from "../lib/session";
import type { Item } from "../lib/types";
import { ItemCard } from "../components/ItemCard";
import { ItemDetails } from "../components/ItemDetails";
import { ClaimModal } from "../components/ClaimModal";
import { ReportModal } from "../components/ReportModal";
import { EmptyState, Skeleton } from "../components/ui";

export function SavedItems() {
  const { session } = useSession();
  const { ids } = useSavedItems(session.user.id);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [claiming, setClaiming] = useState<Item | null>(null);
  const [foundMatch, setFoundMatch] = useState<Item | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (ids.length === 0) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all(ids.map((id) => api.get<Item>(`/api/v1/items/${id}`).catch(() => null)))
      .then((results) => {
        if (!cancelled) {
          setItems(results.filter((x): x is Item => x !== null));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ids]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-[var(--text-primary)]">Saved Items</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Bookmarked items from your campus catalog for quick tracking.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
          {Array.from({ length: Math.min(4, Math.max(2, ids.length)) }, (_, i) => (
            <Skeleton key={i} className="h-64" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="size-6" aria-hidden />}
          title="No saved items yet"
          action={
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast)]"
            >
              Browse catalog <ArrowRight className="size-4" aria-hidden />
            </Link>
          }
        >
          Tap the bookmark icon on any found or lost item card to save it here.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} onOpen={(x) => setOpenId(x.id)} />
          ))}
        </div>
      )}

      <ItemDetails
        itemId={openId}
        onClose={() => setOpenId(null)}
        onClaim={(i) => {
          setOpenId(null);
          setClaiming(i);
        }}
        onFound={(i) => {
          setOpenId(null);
          setFoundMatch(i);
        }}
      />
      <ClaimModal item={claiming} onClose={() => setClaiming(null)} onDone={() => setOpenId(null)} />
      <ReportModal
        open={!!foundMatch}
        onClose={() => setFoundMatch(null)}
        onDone={() => setFoundMatch(null)}
        initialKind="found"
        match={foundMatch}
        skipChoose
      />
    </div>
  );
}
