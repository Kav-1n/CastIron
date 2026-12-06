import { ApiError, NO_STORE, errorResponse } from './errors.ts';
import { securityHeadersFor } from './security-headers.ts';

/**
 * The `500` a Worker answers with while its configuration is invalid. It is built outside the Hono app (which
 * can't exist without a config), so it adds the security headers and `no-store` itself (B3 review F15). The
 * body is the generic `server_error` envelope; the problems go to the log only, by variable name.
 */
export function misconfiguredResponse(request: Request): Response {
  const response = errorResponse(new ApiError('server_error'));
  for (const [name, value] of Object.entries(securityHeadersFor(request.url))) {
    response.headers.set(name, value);
  }
  response.headers.set('Cache-Control', NO_STORE);
  return response;
}
