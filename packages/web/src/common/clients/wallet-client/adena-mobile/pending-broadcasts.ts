/**
 * Transactions this tab sent to Adena Mobile that have not ended yet, or whose unknown outcome the user has not seen.
 * The SDK drops a request it restores after a reload when the session has expired or the request is past its recovery
 * window, without telling the page; this record is how the page still learns that such a transaction may have been
 * sent. Kept per tab, like the SDK's own requests.
 */
const PENDING_BROADCASTS_KEY = "gnoswap:adena-mobile:pending-broadcasts";

export const readPendingBroadcasts = (): string[] => {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(PENDING_BROADCASTS_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

/** Best effort: a storage failure must not stop or change a transaction. */
export const writePendingBroadcasts = (ids: string[]) => {
  try {
    if (ids.length > 0) sessionStorage.setItem(PENDING_BROADCASTS_KEY, JSON.stringify(ids));
    else sessionStorage.removeItem(PENDING_BROADCASTS_KEY);
  } catch (error) {
    console.warn("Could not record pending Adena Mobile transactions", error);
  }
};

export const addPendingBroadcast = (): string => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  writePendingBroadcasts([...readPendingBroadcasts(), id]);
  return id;
};

export const removePendingBroadcast = (id: string) => {
  writePendingBroadcasts(readPendingBroadcasts().filter(saved => saved !== id));
};
