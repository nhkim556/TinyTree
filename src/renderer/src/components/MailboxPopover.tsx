import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ANONYMOUS_PRESETS,
  isValidMailboxCode,
  normalizeMailboxCode,
  STAMP_EMOJI
} from '@shared/mailboxCode'
import { formatClock } from '@shared/timeEngine'
import type { Letter, LetterStamp, MailboxProfile } from '@shared/types'

interface MailboxPopoverProps {
  profile: MailboxProfile
  letters: Letter[]
  sentLetters: Letter[]
  unreadCount: number
  connected: boolean
  onUpdateProfile: (patch: Partial<MailboxProfile>) => void
  onSendLetter: (
    toCode: string,
    body: string,
    stamp: LetterStamp
  ) => Promise<{ ok: boolean; message: string }>
  onEditSentLetter: (
    letterId: string,
    body: string,
    stamp: LetterStamp
  ) => Promise<{ ok: boolean; message: string }>
  onDeleteSentLetter: (letterId: string) => void
  onSendAnonymousCheer: (presetId: string) => Promise<{ ok: boolean; message: string }>
  onMarkRead: (letterId: string) => void
  onToggleArchive: (letterId: string) => void
  onClearRead: () => void
  onDeleteLetter: (letterId: string) => void
  onClose: () => void
}

type InboxFilter = 'all' | 'unread' | 'archived'
type MailboxTab = 'inbox' | 'sent' | 'compose'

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
  sentLetters,
  unreadCount,
  connected,
  onUpdateProfile,
  onSendLetter,
  onEditSentLetter,
  onDeleteSentLetter,
  onSendAnonymousCheer,
  onMarkRead,
  onToggleArchive,
  onClearRead,
  onDeleteLetter,
  onClose
}: MailboxPopoverProps) {
  const [tab, setTab] = useState<MailboxTab>('inbox')
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all')
  const [composeMode, setComposeMode] = useState<'friend' | 'anonymous'>('friend')
  const [openLetterId, setOpenLetterId] = useState<string | null>(null)
  const [openSentId, setOpenSentId] = useState<string | null>(null)
  const [editingSentId, setEditingSentId] = useState<string | null>(null)
  const [editBody, setEditBody] = useState('')
  const [editStamp, setEditStamp] = useState<LetterStamp>('tree')
  const [editSaving, setEditSaving] = useState(false)
  const [editFeedback, setEditFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showFriendBook, setShowFriendBook] = useState(false)
  const [friendCodeDraft, setFriendCodeDraft] = useState('')
  const [friendNameDraft, setFriendNameDraft] = useState('')

  // Compose state
  const [toCode, setToCode] = useState('')
  const [body, setBody] = useState('')
  const [stamp, setStamp] = useState<LetterStamp>('tree')
  const [selectedPresetId, setSelectedPresetId] = useState<string>(ANONYMOUS_PRESETS[0].id)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [sending, setSending] = useState(false)

  const friendNameByCode = useMemo(() => {
    const map = new Map<string, string>()
    for (const f of profile.friends) {
      if (f.nickname && f.nickname.trim() && f.nickname.trim() !== f.code) {
        map.set(f.code, f.nickname.trim())
      }
    }
    return map
  }, [profile.friends])

  const getDisplaySender = (letter: Letter): string => {
    if (letter.isAnonymous) return letter.fromNickname
    return friendNameByCode.get(letter.fromCode) ?? letter.fromNickname
  }

  const getDisplayRecipient = (letter: Letter): string => {
    if (letter.toCode === profile.myCode) return '나에게'
    return friendNameByCode.get(letter.toCode) ?? letter.toCode
  }

  const handleSaveFriend = (): void => {
    const normalized = normalizeMailboxCode(friendCodeDraft)
    if (!isValidMailboxCode(normalized)) {
      setFeedback({ ok: false, text: '올바른 코드 형식을 입력해 주세요 (예: TREE-4K9M)' })
      return
    }
    const nick = friendNameDraft.trim().slice(0, 12) || normalized
    const nextFriends = [
      { code: normalized, nickname: nick },
      ...profile.friends.filter((f) => f.code !== normalized)
    ].slice(0, 12)
    onUpdateProfile({ friends: nextFriends })
    setFriendCodeDraft('')
    setFriendNameDraft('')
    setFeedback({ ok: true, text: `${nick} (${normalized}) 친구로 저장했어요!` })
  }

  const handleRemoveFriend = (code: string): void => {
    onUpdateProfile({ friends: profile.friends.filter((f) => f.code !== code) })
  }

  const openLetter = letters.find((l) => l.id === openLetterId) ?? null
  const openSentLetter = sentLetters.find((l) => l.id === openSentId) ?? null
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

  const editSeqRef = useRef(0)

  const resetEditState = (): void => {
    editSeqRef.current += 1
    setEditingSentId(null)
    setEditBody('')
    setEditFeedback(null)
    setEditSaving(false)
  }

  const handleSwitchTab = (next: MailboxTab): void => {
    setTab(next)
    setOpenLetterId(null)
    setOpenSentId(null)
    resetEditState()
    if (next === 'compose') {
      setFeedback(null)
    }
  }

  const handleOpenLetter = (letter: Letter): void => {
    setOpenLetterId(letter.id)
    if (!letter.readAt) {
      onMarkRead(letter.id)
    }
  }

  const handleOpenSentLetter = (letter: Letter): void => {
    setOpenSentId(letter.id)
    resetEditState()
  }

  const handleStartEditSent = (letter: Letter): void => {
    editSeqRef.current += 1
    setEditingSentId(letter.id)
    setEditBody(letter.body)
    setEditStamp(letter.stamp)
    setEditFeedback(null)
    setEditSaving(false)
  }

  const handleSaveEditSent = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!openSentLetter || editingSentId !== openSentLetter.id || editSaving) return
    const trimmed = editBody.trim()
    if (!trimmed) {
      setEditFeedback({ ok: false, text: '편지 내용을 입력해 주세요' })
      return
    }
    const seq = ++editSeqRef.current
    setEditSaving(true)
    setEditFeedback(null)
    const result = await onEditSentLetter(openSentLetter.id, trimmed, editStamp)
    if (editSeqRef.current !== seq) return
    setEditSaving(false)
    if (result.ok) {
      setEditingSentId(null)
      setEditFeedback({ ok: true, text: result.message })
    } else {
      setEditFeedback({ ok: false, text: result.message })
    }
  }

  const handleReply = (letter: Letter): void => {
    setToCode(letter.fromCode)
    setComposeMode('friend')
    setOpenLetterId(null)
    setOpenSentId(null)
    resetEditState()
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
          onClick={() => handleSwitchTab('inbox')}
        >
          📥 받은 ({unreadCount > 0 ? unreadCount : activeLetters.length})
        </button>
        <button
          type="button"
          className={`mini-btn tab-btn ${tab === 'sent' ? 'primary' : ''}`}
          onClick={() => handleSwitchTab('sent')}
        >
          📤 보낸 ({sentLetters.length})
        </button>
        <button
          type="button"
          className={`mini-btn tab-btn ${tab === 'compose' ? 'primary' : ''}`}
          onClick={() => handleSwitchTab('compose')}
        >
          ✉️ 편지 쓰기
        </button>
      </div>

      {tab === 'inbox' && openLetter ? (
        <article className="letter-card">
          <div className="letter-card-head">
            <span className="letter-stamp">{STAMP_EMOJI[openLetter.stamp]}</span>
            <div className="letter-sender">
              <strong>{getDisplaySender(openLetter)}</strong>
              <span>
                {openLetter.isAnonymous ? '익명 응원' : openLetter.fromCode} ·{' '}
                {formatClock(new Date(openLetter.sentAt))}
                {openLetter.editedAt && <em className="letter-edited-tag"> · 수정됨</em>}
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
      ) : tab === 'sent' && openSentLetter ? (
        <article className="letter-card">
          <div className="letter-card-head">
            <span className="letter-stamp">
              {STAMP_EMOJI[editingSentId === openSentLetter.id ? editStamp : openSentLetter.stamp]}
            </span>
            <div className="letter-sender">
              <strong>To. {getDisplayRecipient(openSentLetter)}</strong>
              <span>
                {openSentLetter.toCode} · {formatClock(new Date(openSentLetter.sentAt))} ·{' '}
                <strong className={`sent-read-text ${openSentLetter.readAt ? 'read' : 'unread'}`}>
                  {openSentLetter.readAt ? '읽음' : '안읽음'}
                </strong>
                {openSentLetter.editedAt && <em className="letter-edited-tag"> · 수정됨</em>}
              </span>
            </div>
          </div>

          {editingSentId === openSentLetter.id ? (
            <form className="letter-edit-form" onSubmit={handleSaveEditSent}>
              <div className="letter-edit-stamps" role="group" aria-label="우표 변경">
                {STAMPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`mini-btn stamp-edit-btn ${editStamp === s ? 'primary' : ''}`}
                    onClick={() => setEditStamp(s)}
                    disabled={editSaving}
                  >
                    {STAMP_EMOJI[s]}
                  </button>
                ))}
              </div>
              <textarea
                className="pixel-input letter-textarea letter-edit-textarea"
                rows={3}
                maxLength={300}
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                placeholder="수정할 편지 내용을 적어보세요..."
                disabled={editSaving}
              />
              {editFeedback && (
                <span className={`feedback-text ${editFeedback.ok ? 'ok' : 'err'}`}>
                  {editFeedback.text}
                </span>
              )}
              <div className="letter-card-actions">
                <span className="letter-edit-count">{editBody.length}/300</span>
                <div className="popover-header-actions">
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={resetEditState}
                    disabled={editSaving}
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="mini-btn primary"
                    disabled={editSaving || !editBody.trim()}
                  >
                    {editSaving ? '저장 중...' : '수정 저장'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <>
              <p className="letter-body">{openSentLetter.body}</p>
              {editFeedback && (
                <span className={`feedback-text ${editFeedback.ok ? 'ok' : 'err'}`}>
                  {editFeedback.text}
                </span>
              )}
              <div className="letter-card-actions">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => {
                    setOpenSentId(null)
                    resetEditState()
                  }}
                >
                  ← 목록
                </button>
                <div className="popover-header-actions">
                  {!openSentLetter.isAnonymous && (
                    <button
                      type="button"
                      className="mini-btn primary"
                      onClick={() => handleStartEditSent(openSentLetter)}
                    >
                      ✏️ 수정
                    </button>
                  )}
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => {
                      onDeleteSentLetter(openSentLetter.id)
                      setOpenSentId(null)
                      resetEditState()
                    }}
                  >
                    삭제
                  </button>
                </div>
              </div>
            </>
          )}
        </article>
      ) : tab === 'sent' ? (
        <ul className="schedule-list mailbox-list">
          {sentLetters.length === 0 ? (
            <li className="schedule-empty">
              아직 보낸 편지가 없어요. 친구에게 따뜻한 편지를 보내면 여기에서 확인하고 수정할 수 있어요!
            </li>
          ) : (
            sentLetters.map((letter) => (
              <li
                key={letter.id}
                className="schedule-item letter-row"
                onClick={() => handleOpenSentLetter(letter)}
              >
                <div className="schedule-info">
                  <span className="letter-row-stamp">{STAMP_EMOJI[letter.stamp]}</span>
                  <span className="schedule-name">To. {getDisplayRecipient(letter)}</span>
                  <span className="letter-preview">
                    {letter.editedAt ? '(수정됨) ' : ''}
                    {letter.body}
                  </span>
                </div>
                <div className="letter-row-right">
                  <span className={`sent-status-badge ${letter.readAt ? 'read' : 'unread'}`}>
                    {letter.readAt ? '읽음' : '안읽음'}
                  </span>
                  <span className="schedule-meta">{formatClock(new Date(letter.sentAt))}</span>
                </div>
              </li>
            ))
          )}
        </ul>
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
                      <span className="schedule-name">{getDisplaySender(letter)}</span>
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
                  className={`mini-btn ${showFriendBook ? 'primary' : ''}`}
                  onClick={() => setShowFriendBook((prev) => !prev)}
                  title="친구 별명 등록 및 관리"
                >
                  👥 별명
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => setToCode(profile.myCode)}
                  title="내 코드 입력 (나에게 보내기)"
                >
                  나에게
                </button>
              </div>

              {showFriendBook && (
                <div className="friend-book">
                  <div className="form-row">
                    <input
                      type="text"
                      className="pixel-input friend-code-input"
                      placeholder="TREE-XXXX"
                      value={friendCodeDraft}
                      maxLength={9}
                      onChange={(e) => setFriendCodeDraft(e.target.value.toUpperCase())}
                    />
                    <input
                      type="text"
                      className="pixel-input title-input"
                      placeholder="별명 (예: 민지, 팀장님)"
                      value={friendNameDraft}
                      maxLength={12}
                      onChange={(e) => setFriendNameDraft(e.target.value)}
                    />
                    <button type="button" className="mini-btn primary" onClick={handleSaveFriend}>
                      저장
                    </button>
                  </div>
                  {profile.friends.length > 0 && (
                    <div className="friend-book-list">
                      {profile.friends.map((f) => (
                        <div key={f.code} className="friend-book-row">
                          <span className="friend-book-label">
                            <strong>{f.nickname}</strong> <small>({f.code})</small>
                          </span>
                          <div className="schedule-actions">
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() => {
                                setFriendCodeDraft(f.code)
                                setFriendNameDraft(f.nickname === f.code ? '' : f.nickname)
                              }}
                              title="별명 수정"
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              className="mini-btn danger"
                              onClick={() => handleRemoveFriend(f.code)}
                              title="친구 삭제"
                            >
                              ×
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {profile.friends.length > 0 && (
                <div className="preset-row">
                  {profile.friends.map((f) => (
                    <button
                      key={f.code}
                      type="button"
                      className={`mini-btn ${toCode === f.code ? 'primary' : ''}`}
                      onClick={() => setToCode(f.code)}
                      title={f.code}
                    >
                      {f.nickname !== f.code ? `${f.nickname}` : f.code}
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
