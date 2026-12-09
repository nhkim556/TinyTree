import { useEffect, useState } from 'react'
import { evaluateScene } from '@shared/timeEngine'
import type { SceneSnapshot } from '@shared/types'

export function App() {
  const [snapshot, setSnapshot] = useState<SceneSnapshot>(() =>
    evaluateScene(new Date(), [])
  )

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSnapshot(evaluateScene(new Date(), []))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <main className="overlay-root">
      <section className="placeholder-badge">
        <strong>TinyTree</strong>
        <span>진행률 {Math.round(snapshot.decorationProgress * 100)}%</span>
        <span>
          {snapshot.santaPresent
            ? '산타 등장 중!'
            : snapshot.elvesWorking
              ? '엘프 트리 꾸미는 중'
              : '휴식 시간'}
        </span>
      </section>
    </main>
  )
}
