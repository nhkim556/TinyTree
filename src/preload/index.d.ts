import type { TinyTreeBridge } from '@shared/types'

declare global {
  interface Window {
    tinytree?: TinyTreeBridge
  }
}

export {}
