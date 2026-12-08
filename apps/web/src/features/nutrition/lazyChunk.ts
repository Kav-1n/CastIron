/** Re-export of the shared K36 unload-quiet lazy chunk helper (`@/lib/quietLazy`). */
export {
  CHUNK_FAILURE_GRACE_MS,
  quietChunk,
  resetQuietChunkForTests,
  retryableLazy,
} from '@/lib/quietLazy';
