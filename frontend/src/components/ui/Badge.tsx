const statusTone: Record<string, string> = {
  Available: "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
  Pending: "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
  Claimed: "bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  Returned: "bg-[var(--surface-soft)] text-[var(--text-secondary)]",
  Removed: "bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
  pending: "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
  approved: "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
  rejected: "bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
  collected: "bg-[var(--surface-soft)] text-[var(--text-secondary)]",
};

export const ITEM_LABELS: Record<string, string> = {
  Available: "Available",
  Pending: "Claim under review",
  Claimed: "Awaiting pickup",
  Returned: "Returned",
  Removed: "Removed",
};

export const LOST_LABELS: Record<string, string> = {
  Available: "Still missing",
  Returned: "Found",
  Removed: "Removed",
};

export const CLAIM_LABELS: Record<string, string> = {
  pending: "Under review",
  approved: "Approved: ready to collect",
  rejected: "Not approved",
  withdrawn: "Withdrawn",
  collected: "Collected",
  closed: "Closed",
};

export function Badge({
  status,
  label,
  className = "",
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        statusTone[status] ?? "bg-[var(--surface-soft)] text-[var(--text-secondary)]"
      } ${className}`}
    >
      {label ?? status}
    </span>
  );
}
