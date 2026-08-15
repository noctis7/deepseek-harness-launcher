/** Lifecycle state shared between the main process, preload and renderer. */
export type LifecycleState =
  | 'idle'
  | 'starting'
  | 'waiting-ready'
  | 'running'
  | 'stopping'
  | 'failed'
  | 'already-running'
