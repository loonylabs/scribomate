// tests/security/helpers/api.ts
// HTTP fetch wrapper for security API tests.
// Sends authenticated or anonymous requests to the local Next.js server.

// `localhost`, not `127.0.0.1`: the dev server binds via `--hostname localhost`
// and refuses the connection on the numeric address, which fails the whole suite
// with ECONNREFUSED before a single assertion runs.
const BASE_URL = process.env.SECURITY_TEST_BASE_URL ?? 'http://localhost:3000';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  cookie?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

async function securityFetch(
  method: HttpMethod,
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = { ...options.headers };

  if (options.cookie) {
    headers['Cookie'] = options.cookie;
  }

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  return fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    redirect: 'manual',
  });
}

export const api = {
  get: (path: string, cookie?: string) =>
    securityFetch('GET', path, { cookie }),

  post: (path: string, body?: unknown, cookie?: string) =>
    securityFetch('POST', path, { cookie, body: body ?? {} }),

  put: (path: string, body?: unknown, cookie?: string) =>
    securityFetch('PUT', path, { cookie, body }),

  patch: (path: string, body?: unknown, cookie?: string) =>
    securityFetch('PATCH', path, { cookie, body }),

  delete: (path: string, cookie?: string) =>
    securityFetch('DELETE', path, { cookie }),
};
