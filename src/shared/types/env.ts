/** Environment-detection report shared between main, preload and renderer. */

export interface ToolCheck {
  /** Human label, e.g. "Node.js". */
  name: string
  /** True when the tool is present and satisfies the minimum requirement. */
  ok: boolean
  /** Short detail: the resolved version, or the failure reason. */
  detail: string
  /** Optional install/fix hint shown in the wizard. */
  hint?: string
}

export interface SourceDirCheck {
  /** The directory being checked (may be empty when not yet chosen). */
  path: string
  ok: boolean
  hasPackageJson: boolean
  hasCliEntry: boolean
  detail: string
}

export interface EnvReport {
  node: ToolCheck
  pnpm: ToolCheck
  npx: ToolCheck
  /** Null until a source directory has been supplied for checking. */
  sourceDir: SourceDirCheck | null
  checkedAt: number
}
