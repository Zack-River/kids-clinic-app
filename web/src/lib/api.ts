import {
  keepPreviousData,
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

/** Any refusal by the server, in the one shape the API uses. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    body: { code?: string; fields?: Record<string, string>; details?: Record<string, unknown> },
  ) {
    super(body.code ?? 'no_answer');
    this.status = status;
    this.code = body.code ?? 'no_answer';
    this.fields = body.fields ?? {};
    this.details = body.details ?? {};
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export async function call<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  let reply: Response;
  try {
    reply = await fetch(`/api${path}`, {
      method,
      headers: body === undefined || isForm ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, {});
  }
  const text = await reply.text();
  const isJson = reply.headers.get('content-type')?.includes('json');
  if (!reply.ok) throw new ApiError(reply.status, isJson ? JSON.parse(text) : {});
  return (text && isJson ? JSON.parse(text) : null) as T;
}

/** When the server says the session is over, ask who is signed in. That answer moves the page to sign-in. */
const onError = (error: Error) => {
  if (error instanceof ApiError && error.status === 401) {
    void queryClient.invalidateQueries({
      predicate: ({ queryKey: [path] }) => path === '/auth/me' || path === '/portal/me',
    });
  }
};
const onReadError = (error: Error, { queryKey: [path] }: { queryKey: readonly unknown[] }) => {
  if (path !== '/auth/me' && path !== '/portal/me') onError(error);
};

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onReadError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (count, error) => count < 2 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
    },
  },
});

/** Reads a path. The path is the cache key, so two parts of a page share one request. */
export const useRead = <T>(path: string | null, every?: number) =>
  useQuery<T, ApiError>({
    queryKey: [path],
    queryFn: () => call<T>('GET', path!),
    enabled: path !== null,
    refetchInterval: every,
  });

/** Reads a report. The last one stays on the screen until the one for a new period is here. */
export const useReport = <T>(path: string) =>
  useQuery<T, ApiError>({
    queryKey: [path],
    queryFn: () => call<T>('GET', path),
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });

/** Sends a change, then reads again whatever is on the screen. */
export function useSend<T = { id: number }>() {
  const client = useQueryClient();
  return useMutation<T, ApiError, { method?: Method; path: string; body?: unknown }>({
    mutationFn: ({ method = 'POST', path, body }) =>
      call<T>(method, path, body ?? (method === 'DELETE' ? undefined : {})),
    onSettled: () => client.invalidateQueries(),
  });
}

export const search = (values: Record<string, string | number | undefined | null>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
};
