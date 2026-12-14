import { describe, expect, it } from 'vitest'
import {
  INTERACTIVE_OVERLAY_SELECTOR,
  shouldCaptureOverlayPointer,
  type ClosestCapable
} from './overlayHitTest'

function fakeElement(matchedSelectors: string[] = []): ClosestCapable {
  return {
    closest(selector: string) {
      const parts = selector.split(',').map((s) => s.trim())
      return matchedSelectors.some((m) => parts.includes(m)) ? {} : null
    }
  }
}

describe('shouldCaptureOverlayPointer', () => {
  it('passes clicks through empty transparent regions above or beside an open popover', () => {
    const overlayRoot = fakeElement([])
    const canvas = fakeElement([])
    expect(
      shouldCaptureOverlayPointer({
        target: overlayRoot,
        canvas,
        isDragging: false,
        isCanvasPointInteractive: () => false
      })
    ).toBe(false)
    expect(
      shouldCaptureOverlayPointer({
        target: null,
        canvas,
        isDragging: false,
        isCanvasPointInteractive: () => false
      })
    ).toBe(false)
  })

  it('captures clicks inside popovers, pills, floating controls, and urgent/wellness bubbles', () => {
    const canvas = fakeElement([])
    for (const sel of [
      '.popover-panel',
      '.collapsed-dock',
      '.floating-controls',
      '.speech-bubble.urgent',
      '.speech-bubble.wellness',
      '.dday-pill',
      '.mailbox-open-btn',
      '.pomodoro-pill',
      '.upcoming-pill'
    ]) {
      expect(INTERACTIVE_OVERLAY_SELECTOR).toContain(sel)
      expect(
        shouldCaptureOverlayPointer({
          target: fakeElement([sel]),
          canvas,
          isDragging: false,
          isCanvasPointInteractive: () => false
        })
      ).toBe(true)
    }
  })

  it('does not block clicks on non-interactive hover hint bubbles', () => {
    const hintBubble = fakeElement(['.speech-bubble.hint'])
    expect(
      shouldCaptureOverlayPointer({
        target: hintBubble,
        canvas: fakeElement([]),
        isDragging: false,
        isCanvasPointInteractive: () => false
      })
    ).toBe(false)
  })

  it('delegates canvas hits to pixel opacity / controls bridge check', () => {
    const canvas = fakeElement([])
    expect(
      shouldCaptureOverlayPointer({
        target: canvas,
        canvas,
        isDragging: false,
        isCanvasPointInteractive: () => true
      })
    ).toBe(true)
    expect(
      shouldCaptureOverlayPointer({
        target: canvas,
        canvas,
        isDragging: false,
        isCanvasPointInteractive: () => false
      })
    ).toBe(false)
  })

  it('always captures pointer while actively dragging the overlay', () => {
    expect(
      shouldCaptureOverlayPointer({
        target: null,
        canvas: null,
        isDragging: true,
        isCanvasPointInteractive: () => false
      })
    ).toBe(true)
  })
})
