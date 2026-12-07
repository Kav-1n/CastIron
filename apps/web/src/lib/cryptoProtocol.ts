/**
 * The crypto worker's handshake, shared by the worker and its main-thread client. Kept in its own module so the client
 * does not import the worker module (and hash-wasm) into the main thread.
 *
 * The worker posts `{ type: CRYPTO_READY_MESSAGE }` once `Comlink.expose` has run. Comlink ignores messages without an
 * `id`, so the handshake never reaches its pending-call table.
 */
export const CRYPTO_READY_MESSAGE = 'castiron-crypto-ready';
