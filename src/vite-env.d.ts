/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * SHA-256 (hex) of the owner passphrase, or `sha256:<hex>`.
   * A plain string is also accepted for local convenience.
   * Client-side only: this is a deterrent, not real authentication — see
   * HANDOFF.md §6 / §3.19.
   */
  readonly VITE_OWNER_PASS_HASH?: string
  /** Optional human hint shown under the passphrase field. */
  readonly VITE_OWNER_PASS_HINT?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
