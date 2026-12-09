import { useQuery } from '@tanstack/react-query';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', "Can't reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data?.error;
    if (!err && res.status >= 500) throw new ApiError(res.status, 'NETWORK', "Can't reach the server. Check your connection and try again.");
    throw new ApiError(res.status, err?.code ?? 'INTERNAL', err?.message ?? 'Something went wrong. Please try again.', err?.fields);
  }
  return data as T;
}

export type Role = 'organizer' | 'attendee';
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  startAt: string;
  startLocal: string;
  timeZone: string;
  venue: string;
  capacity: number;
  status: 'draft' | 'published' | 'canceled';
  activeRegistrationCount: number;
  placesRemaining: number;
  myRegistration?: { id: string; status: 'active' | 'canceled' } | null;
}

export interface Registration {
  id: string;
  event: EventItem;
}

/** The signed-in user, or null when logged out. */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return (await apiFetch<{ user: User }>('/auth/me')).user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: Infinity,
  });
}

/** E.g. "Sun, 20 Dec 2026, 7:00 pm GMT-5 · America/New_York" — always in the event's own zone. */
export function formatEventTime(startAt: string, timeZone: string): string {
  const text = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
    timeZoneName: 'shortOffset',
  }).format(new Date(startAt));
  return `${text} · ${timeZone}`;
}

export const hasStarted = (e: EventItem) => new Date(e.startAt).getTime() <= Date.now();
