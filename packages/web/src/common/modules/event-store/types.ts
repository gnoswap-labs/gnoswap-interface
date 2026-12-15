export type EventStatus = "PENDING" | "SUCCESS" | "FAILED";

export interface Event<T = unknown> {
  id: string;
  status: EventStatus;
  emitNumber: number | null;
  data: T | null;
  errorType?: string;
  onUpdate: (event: Event<T>) => Promise<void>;
  onEmit: (event: Event<T>) => Promise<void>;
}
