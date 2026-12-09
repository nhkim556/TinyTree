import { useState, type FormEvent } from 'react'
import { ANONYMOUS_PRESETS, STAMP_EMOJI } from '@shared/mailboxCode'
import { formatClock } from '@shared/timeEngine'
import type { Letter, LetterStamp, MailboxProfile } from '@shared/types'

interface MailboxPopoverProps {
  profile: MailboxProfile
  letters: Letter[]
  unreadCount: number
  connected: boolean
  onUpdateProfile: (patch: Partial<MailboxProfile>) => void
  onSendLetter: (
    toCode: string,
    body: string,
    stamp: LetterStamp
  ) => Promise<{ ok: boolean; message: string }>
  onSendAnonymousCheer: (presetId: string) => Promise<{ ok: boolean; message: string }>
  onMarkRead: (letterId: string) => void
  onToggleArchive: (letterId: string) => void
  onClearRead: () => void
  onDeleteLetter: (letterId: string) => void
  onClose: () => void
}

type InboxFilter = 'all' | 'unread' | 'archived'

const STAMPS: readonly LetterStamp[] = [
  'tree',
  'blossom',
  'santa',
  'cat',
  'rudolph',
  'snowman',
  'sprout',
  'star'
]

export function MailboxPopover({
  profile,
  letters,
  unreadCount,
  connected,
  onUpdateProfile,
  onSendLetter,
  onSendAnonymousCheer,
  onMarkRead,
  onToggleArchive,
  onClearRead,
  onDeleteLetter,
  onClose
}: MailboxPopoverProps) {
  const [tab, setTab] = useState<'inbox' | 'compose'>('inbox')
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all')
  const [composeMode, setComposeMode] = useState<'friend' | 'anonymous'>('friend')
  const [openLetterId, setOpenLetterId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [showSettings, setShowSettings] = useState(false)

  // Compose state
  const [toCode, setToCode] = useState('')
  const [body, setBody] = useState('')
  const [stamp, setStamp] = useState<LetterStamp>('tree')
  const [selectedPresetId, setSelectedPresetId] = useState<string>(ANONYMOUS_PRESETS[0].id)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [sending, setSending] = useState(false)

  const openLetter = letters.find((l) => l.id === openLetterId) ?? null
  const activeLetters = letters.filter((l) => !l.archived)
  const archivedLetters = letters.filter((l) => Boolean(l.archived))
  const unreadActiveLetters = activeLetters.filter((l) => !l.readAt)
  const clearableReadCount = activeLetters.filter((l) => Boolean(l.readAt)).length

  const visibleLetters =
    inboxFilter === 'unread'
      ? unreadActiveLetters
      : inboxFilter === 'archived'
        ? archivedLetters
        : activeLetters

  const handleCopyCode = (): void => {
    void navigator.clipboard?.writeText(profile.myCode)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  const handleOpenLetter = (letter: Letter): void => {
    setOpenLetterId(letter.id)
    if (!letter.readAt) {
      onMarkRead(letter.id)
    }
  }

  const handleReply = (letter: Letter): void => {
    setToCode(letter.fromCode)
    setComposeMode('friend')
    setOpenLetterId(null)
    setTab('compose')
    setFeedback(null)
  }

  const handleSend = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    setSending(true)
    setFeedback(null)
    if (composeMode === 'anonymous') {
      const result = await onSendAnonymousCheer(selectedPresetId)
      setSending(false)
      setFeedback({ ok: result.ok, text: result.message })
      return
    }
    const result = await onSendLetter(toCode, body, stamp)
    setSending(false)
    setFeedback({ ok: result.ok, text: result.message })
    if (result.ok) {
      setBody('')
    }
  }

  return (
    <aside className="popover-panel mailbox-panel" aria-label="TinyTree 우체통">
      <header className="popover-header">
        <div className="mailbox-id-group">
          <span className="popover-title">📮 우체통</span>
          <button
            type="button"
            className="code-badge"
            onClick={handleCopyCode}
            title="내 우체통 코드 복사"
          >
            {copied ? '복사됨!' : profile.myCode}
          </button>
          <span
            className={`conn-dot ${connected ? 'online' : 'offline'}`}
            title={connected ? '실시간 우체국 서버 연결됨' : '로컬 모드 (서버 미연결)'}
          />
        </div>
        <div className="popover-header-actions">
          <button
            type="button"
            className="mini-btn"
            onClick={() => setShowSettings((prev) => !prev)}
            title="우체통 설정"
          >
            ⚙
          </button>
          <button type="button" className="mini-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
      </header>

      {showSettings && (
        <div className="mailbox-settings">
          <label className="setting-row">
            <span>닉네임</span>
            <input
              type="text"
              className="pixel-input"
              value={profile.nickname}
              maxLength={16}
              onChange={(e) => onUpdateProfile({ nickname: e.target.value })}
            />
          </label>
          <label className="setting-toggle-row">
            <input
              type="checkbox"
              checked={profile.acceptAnonymous !== false}
              onChange={(e) => onUpdateProfile({ acceptAnonymous: e.target.checked })}
            />
            <span>익명 응원 편지 받기</span>
          </label>
        </div>
      )}

      <div className="mailbox-tabs">
        <button
          type="button"
          className={`mini-btn tab-btn ${tab === 'inbox' ? 'primary' : ''}`}
          onClick={() => {
            setTab('inbox')
            setOpenLetterId(null)
          }}
        >
          📥 받은 편지 {unreadCount > 0 ? `(${unreadCount})` : `(${activeLetters.length})`}
        </button>
        <button
          type="button"
          className={`mini-btn tab-btn ${tab === 'compose' ? 'primary' : ''}`}
          onClick={() => {
            setTab('compose')
            setOpenLetterId(null)
            setFeedback(null)
          }}
        >
          ✉️ 편지 쓰기
        </button>
      </div>

      {tab === 'inbox' && openLetter ? (
        <article className="letter-card">
          <div className="letter-card-head">
            <span className="letter-stamp">{STAMP_EMOJI[openLetter.stamp]}</span>
            <div className="letter-sender">
              <strong>{openLetter.fromNickname}</strong>
              <span>
                {openLetter.isAnonymous ? '익명 응원' : openLetter.fromCode} ·{' '}
                {formatClock(new Date(openLetter.sentAt))}
              </span>
            </div>
          </div>
          <p className="letter-body">{openLetter.body}</p>
          <div className="letter-card-actions">
            <button
              type="button"
              className="mini-btn"
              onClick={() => setOpenLetterId(null)}
            >
              ← 목록
            </button>
            <div className="popover-header-actions">
              <button
                type="button"
                className={`mini-btn ${openLetter.archived ? 'star-active' : ''}`}
                onClick={() => onToggleArchive(openLetter.id)}
                title={openLetter.archived ? '보관함에서 꺼내기' : '보관함에 저장'}
              >
                {openLetter.archived ? '⭐ 보관중' : '☆ 보관'}
              </button>
              {!openLetter.isAnonymous && (
                <button
                  type="button"
                  className="mini-btn primary"
                  onClick={() => handleReply(openLetter)}
                >
                  ↩ 답장
                </button>
              )}
              <button
                type="button"
                className="mini-btn danger"
                onClick={() => {
                  onDeleteLetter(openLetter.id)
                  setOpenLetterId(null)
                }}
              >
                삭제
              </button>
            </div>
          </div>
        </article>
      ) : tab === 'inbox' ? (
        <>
          <div className="mailbox-filter-bar">
            <div className="mailbox-filter-pills" role="tablist" aria-label="편지함 필터">
              <button
                type="button"
                className={`filter-chip ${inboxFilter === 'all' ? 'active' : ''}`}
                onClick={() => setInboxFilter('all')}
              >
                전체 {activeLetters.length}
              </button>
              <button
                type="button"
                className={`filter-chip ${inboxFilter === 'unread' ? 'active' : ''}`}
                onClick={() => setInboxFilter('unread')}
              >
                안읽음 {unreadActiveLetters.length}
              </button>
              <button
                type="button"
                className={`filter-chip ${inboxFilter === 'archived' ? 'active' : ''}`}
                onClick={() => setInboxFilter('archived')}
              >
                ⭐ 보관함 {archivedLetters.length}
              </button>
            </div>
            {inboxFilter !== 'archived' && clearableReadCount > 0 && (
              <button
                type="button"
                className="clear-read-btn"
                onClick={onClearRead}
                title={`보관하지 않은 읽은 편지 ${clearableReadCount}통 정리`}
              >
                읽은 편지 비우기
              </button>
            )}
          </div>

          <ul className="schedule-list mailbox-list">
            {visibleLetters.length === 0 ? (
              <li className="schedule-empty">
                {inboxFilter === 'archived'
                  ? '보관한 편지가 없어요. 오래 간직하고 싶은 편지의 ☆ 버튼을 눌러 보관해 보세요!'
                  : inboxFilter === 'unread'
                    ? '안 읽은 편지가 없어요 ✨'
                    : `아직 도착한 편지가 없어요. 내 코드(${profile.myCode})를 친구에게 공유하거나 익명 응원을 보내 보세요!`}
              </li>
            ) : (
              visibleLetters.map((letter) => {
                const isUnread = !letter.readAt
                return (
                  <li
                    key={letter.id}
                    className={`schedule-item letter-row ${isUnread ? 'unread' : ''}`}
                    onClick={() => handleOpenLetter(letter)}
                  >
                    <div className="schedule-info">
                      <span className="letter-row-stamp">{STAMP_EMOJI[letter.stamp]}</span>
                      <span className="schedule-name">{letter.fromNickname}</span>
                      <span className="letter-preview">{letter.body}</span>
                    </div>
                    <div className="letter-row-right">
                      <button
                        type="button"
                        className={`star-btn ${letter.archived ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          onToggleArchive(letter.id)
                        }}
                        title={letter.archived ? '보관 해제' : '보관함에 저장'}
                        aria-label={letter.archived ? '보관 해제' : '보관함에 저장'}
                      >
                        {letter.archived ? '⭐' : '☆'}
                      </button>
                      <span className="schedule-meta">
                        {isUnread ? '🆕' : formatClock(new Date(letter.sentAt))}
                      </span>
                    </div>
                  </li>
                )
              })
            )}
          </ul>
        </>
      ) : (
        <form className="schedule-form" onSubmit={handleSend}>
          <div className="compose-mode-row">
            <button
              type="button"
              className={`mini-btn tab-btn ${composeMode === 'friend' ? 'primary' : ''}`}
              onClick={() => {
                setComposeMode('friend')
                setFeedback(null)
              }}
            >
              📮 친구에게
            </button>
            <button
              type="button"
              className={`mini-btn tab-btn ${composeMode === 'anonymous' ? 'primary' : ''}`}
              onClick={() => {
                setComposeMode('anonymous')
                setFeedback(null)
              }}
            >
              💌 익명 응원 (전체)
            </button>
          </div>

          {composeMode === 'friend' ? (
            <>
              <div className="form-row">
                <input
                  type="text"
                  className="pixel-input title-input"
                  placeholder="받는 친구 코드 (예: TREE-4K9M)"
                  value={toCode}
                  onChange={(e) => setToCode(e.target.value.toUpperCase())}
                  maxLength={9}
                />
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => setToCode(profile.myCode)}
                  title="내 코드 입력 (테스트용)"
                >
                  나에게
                </button>
              </div>

              {profile.friends.length > 0 && (
                <div className="preset-row">
                  {profile.friends.map((f) => (
                    <button
                      key={f.code}
                      type="button"
                      className="mini-btn"
                      onClick={() => setToCode(f.code)}
                    >
                      {f.code}
                    </button>
                  ))}
                </div>
              )}

              <div className="stamp-row">
                <span className="stamp-label">우표:</span>
                {STAMPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`mini-btn ${stamp === s ? 'primary' : ''}`}
                    onClick={() => setStamp(s)}
                  >
                    {STAMP_EMOJI[s]}
                  </button>
                ))}
              </div>

              <textarea
                className="pixel-input letter-textarea"
                rows={3}
                maxLength={300}
                placeholder="따뜻한 크리스마스 편지를 적어보세요..."
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />

              <div className="compose-footer">
                {feedback ? (
                  <span className={`feedback-text ${feedback.ok ? 'ok' : 'err'}`}>
                    {feedback.text}
                  </span>
                ) : (
                  <span className="schedule-meta">{body.length}/300</span>
                )}
                <button type="submit" className="mini-btn primary" disabled={sending}>
                  {sending ? '전송 중...' : '📮 보내기'}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="anon-hint">
                따뜻한 응원 문구를 골라 TinyTree 이웃 모두에게 익명으로 보내요 (10분마다 1회)
              </p>
              <div className="anon-preset-list" role="radiogroup" aria-label="익명 응원 문구 선택">
                {ANONYMOUS_PRESETS.map((preset) => {
                  const active = preset.id === selectedPresetId
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`anon-preset-btn ${active ? 'selected' : ''}`}
                      onClick={() => setSelectedPresetId(preset.id)}
                    >
                      <span className="anon-preset-stamp">{STAMP_EMOJI[preset.stamp]}</span>
                      <span className="anon-preset-text">{preset.body}</span>
                    </button>
                  )
                })}
              </div>

              <div className="compose-footer">
                {feedback ? (
                  <span className={`feedback-text ${feedback.ok ? 'ok' : 'err'}`}>
                    {feedback.text}
                  </span>
                ) : (
                  <span className="schedule-meta">직접 입력 없음 · 안심 전송</span>
                )}
                <button type="submit" className="mini-btn primary" disabled={sending}>
                  {sending ? '전송 중...' : '💌 익명 보내기'}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </aside>
  )
}
