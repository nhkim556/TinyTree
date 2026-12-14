export const HOVER_CONTROL_SELECTOR = [
  '.floating-controls',
  '.speech-bubble.urgent',
  '.speech-bubble.wellness',
  '.dday-pill',
  '.mailbox-open-btn',
  '.pomodoro-pill',
  '.upcoming-pill'
].join(', ')

export const INTERACTIVE_OVERLAY_SELECTOR = [
  '.popover-panel',
  '.collapsed-dock',
  HOVER_CONTROL_SELECTOR
].join(', ')

export interface ClosestCapable {
  closest(selector: string): unknown
}

export interface HitTestContext {
  target: ClosestCapable | null
  canvas: ClosestCapable | null
  isDragging: boolean
  isCanvasPointInteractive: () => boolean
}

/**
 * Determines whether a pointer coordinate inside the transparent Electron overlay
 * should capture mouse input. Returning `false` enables OS click-through so users
 * can click apps/IDEs behind transparent regions — even while a popover is open.
 */
export function shouldCaptureOverlayPointer(ctx: HitTestContext): boolean {
  if (ctx.isDragging) return true
  if (!ctx.target) return false
  if (ctx.canvas && ctx.target === ctx.canvas) {
    return ctx.isCanvasPointInteractive()
  }
  return Boolean(ctx.target.closest(INTERACTIVE_OVERLAY_SELECTOR))
}
