interface OnboardingCardProps {
  isMac: boolean
  autoLaunch?: boolean
  onToggleAutoLaunch?: (enabled: boolean) => void
  onDismiss: () => void
}

export function OnboardingCard({
  isMac,
  autoLaunch,
  onToggleAutoLaunch,
  onDismiss
}: OnboardingCardProps) {
  const hideKey = isMac ? '⌘⇧T' : 'Ctrl+Shift+T'
  const dndKey = isMac ? '⌘⇧D' : 'Ctrl+Shift+D'

  return (
    <aside className="popover-panel onboarding-card" aria-label="TinyTree 시작 가이드">
      <header className="popover-header">
        <span>✨ TinyTree에 오신 걸 환영해요!</span>
        <button type="button" className="mini-btn" onClick={onDismiss} aria-label="닫기">
          ✕
        </button>
      </header>
      <p className="onboarding-sub">소리 없이 화면 한켠을 지키는 나만의 작은 트리예요.</p>
      <ul className="onboarding-list">
        <li>
          <strong>🎄 트리 클릭</strong> — 꾸미기 시간 · D-Day · 물/스트레칭 · 투명도/크기
        </li>
        <li>
          <strong>📋 게시판 클릭</strong> — 오늘의 할 일 메모 & 완료 체크
        </li>
        <li>
          <strong>🕰️ 가로등 클릭</strong> — 일정 · 구글 캘린더 · 🍅 집중 타이머
        </li>
        <li>
          <strong>📮 우체통 클릭</strong> — 친구 편지 · 익명 응원 · 친구 별명 주소록
        </li>
      </ul>
      {typeof autoLaunch === 'boolean' && onToggleAutoLaunch && (
        <label className="setting-toggle-row onboarding-autolaunch">
          <input
            type="checkbox"
            checked={autoLaunch}
            onChange={(e) => onToggleAutoLaunch(e.target.checked)}
          />
          <span>🚀 PC 시작 시 자동 실행 (시계 옆 트리 아이콘에서 언제든 변경)</span>
        </label>
      )}
      <div className="onboarding-footer">
        <span className="onboarding-shortcut">
          {hideKey} 숨기기 · {dndKey} 방해금지
        </span>
        <button type="button" className="mini-btn primary" onClick={onDismiss}>
          시작하기
        </button>
      </div>
    </aside>
  )
}
