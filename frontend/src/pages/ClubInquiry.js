import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, MessagesSquare } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { DayDivider, MyBubble, OtherBubble, SystemMessage } from '../components/ChatBubbles';
import { fetchInquiryMessages, fetchMyClubInquiry, markInquiryRead, sendInquiryMessage, startInquiry } from '../api/inquiries';
import { errorMessage } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { buildTimeline, isNearBottom, mergeMany } from '../utils/chatTimeline';

const MAX_LENGTH = 1000;
// 알림·소켓이 아직 없어서, 화면을 보고 있는 동안만 이 간격으로 새 답변을 확인한다
const POLL_MS = 5000;

const isMine = (message) => message.from === 'inquirer';

/** 가입 전 문의 대화 (문의하는 사람용). 한 동호회에 문의방은 하나라서 동호회 id 로 연다 */
export default function ClubInquiry() {
  const { clubId } = useParams();
  const location = useLocation();
  const { logout } = useAuth();
  const [inquiry, setInquiry] = useState(null); // 아직 보낸 문의가 없으면 null
  const [messages, setMessages] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [blockedReason, setBlockedReason] = useState(null);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const listRef = useRef(null);
  const inputRef = useRef(null);
  const scrollMode = useRef('bottom'); // 다음 렌더 후 스크롤 처리: 'bottom' | 'keep' | {prevHeight}
  const inquiryId = inquiry?.id ?? null;
  // 첫 문의 전에는 서버에 문의방이 없어서, 들어온 화면이 넘겨준 이름을 쓴다
  const clubName = inquiry?.club?.name || location.state?.clubName || '';

  /** 서버에서 받은 대화를 화면에 합친다. 맨 아래를 보고 있어서(seen) 새 답변이 보였으면 읽음으로 표시한다 */
  const applyConversation = useCallback((res, seen) => {
    setInquiry(res.inquiry);
    setBlockedReason(res.blocked_reason);
    setMessages((prev) => {
      const known = new Set((prev || []).map((m) => m.id));
      return prev && res.messages.every((m) => known.has(m.id)) ? prev : mergeMany(prev || [], res.messages);
    });
    const last = res.messages[res.messages.length - 1];
    // 실패해도 다음 확인 때 다시 표시한다
    if (seen && res.inquiry.has_new_reply && last && !document.hidden) markInquiryRead(res.inquiry.id, last.id).catch(() => {});
  }, []);

  // 1) 처음 열 때: 보낸 문의가 있으면 대화까지 불러온다
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mine = await fetchMyClubInquiry(clubId);
        if (cancelled) return;
        if (!mine.inquiry) {
          setBlockedReason(mine.blocked_reason);
          setMessages([]);
          return;
        }
        const res = await fetchInquiryMessages(mine.inquiry.id);
        if (cancelled) return;
        scrollMode.current = 'bottom';
        setHasMore(res.has_more);
        applyConversation(res, true);
      } catch (err) {
        if (cancelled) return;
        if (err?.response?.status === 401) logout();
        else setError(errorMessage(err, '문의를 불러오지 못했어요.'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clubId, applyConversation, logout]);

  // 2) 화면을 보고 있는 동안 새 답변 확인 (다른 탭에 있으면 쉬고, 돌아오면 바로 확인)
  const refresh = useCallback(
    async (id) => {
      try {
        const res = await fetchInquiryMessages(id);
        const nearBottom = isNearBottom(listRef.current);
        scrollMode.current = nearBottom ? 'bottom' : 'keep';
        applyConversation(res, nearBottom);
      } catch (err) {
        // 잠깐의 연결 오류는 다음 확인 때 풀리므로 조용히 넘어간다
        if (err?.response?.status === 401) logout();
      }
    },
    [applyConversation, logout]
  );

  useEffect(() => {
    if (!inquiryId) return undefined;
    const check = () => {
      if (!document.hidden) refresh(inquiryId);
    };
    const timer = setInterval(check, POLL_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [inquiryId, refresh]);

  // 3) 렌더 후 스크롤 위치 조정
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || !messages) return;
    const mode = scrollMode.current;
    if (mode === 'bottom') el.scrollTop = el.scrollHeight;
    else if (mode && typeof mode === 'object') el.scrollTop = el.scrollHeight - mode.prevHeight; // 이전 기록을 위에 붙여도 보던 위치 유지
    scrollMode.current = 'keep';
  }, [messages]);

  const loadOlder = async () => {
    if (!inquiryId || !messages?.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await fetchInquiryMessages(inquiryId, { before: messages[0].id });
      scrollMode.current = { prevHeight: listRef.current?.scrollHeight || 0 };
      setHasMore(res.has_more);
      setMessages((prev) => mergeMany(prev, res.messages));
    } catch (err) {
      if (err?.response?.status === 401) logout();
      else setSendError(errorMessage(err, '이전 대화를 불러오지 못했어요.'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async () => {
    const content = text.trim();
    if (!content || sending || blockedReason) return;
    setSending(true);
    setSendError('');
    try {
      const res = inquiryId ? await sendInquiryMessage(inquiryId, content) : await startInquiry(clubId, content);
      scrollMode.current = 'bottom';
      setMessages((prev) => mergeMany(prev || [], [res.sent]));
      setText('');
      if (inputRef.current) inputRef.current.style.height = '';
      const id = inquiryId || res.inquiry.id;
      if (res.inquiry) setInquiry(res.inquiry);
      // 답변 없이 보낼 수 있는 개수를 다 썼는지 등은 서버가 알려 준다
      await refresh(id);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401) logout();
      else if (status === 409) setBlockedReason(errorMessage(err)); // 쓰던 글은 지우지 않는다
      else setSendError(errorMessage(err, '문의를 보내지 못했어요. 다시 보내 주세요.'));
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e) => {
    // 한글 조합 중 Enter는 무시 (마지막 글자가 두 번 전송되는 문제 방지)
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const onInput = (e) => {
    setText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  };

  const items = useMemo(() => buildTimeline(messages, isMine), [messages]);

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="mx-auto max-w-[480px] h-[100dvh] bg-white shadow-xl flex flex-col">
        <PageHeader title={clubName ? `${clubName} 문의` : '동호회 문의'} back fallback="/my/inquiries" />

        {error ? (
          <div className="flex-1 px-4 py-20 text-center">
            <CircleAlert className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-600">{error}</p>
            <Link to="/explore" className="inline-flex items-center justify-center mt-5 h-11 px-5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
              동호회 찾아보기
            </Link>
          </div>
        ) : (
          <>
            <div ref={listRef} className="relative flex-1 overflow-y-auto px-3 py-3" aria-live="polite">
              {!messages && (
                <div className="space-y-3 animate-pulse">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className={`h-10 w-2/3 rounded-2xl bg-gray-100 ${i % 2 ? '' : 'ml-auto'}`} />
                  ))}
                </div>
              )}

              {hasMore && (
                <div className="flex justify-center mb-3">
                  <button
                    type="button"
                    onClick={loadOlder}
                    disabled={loadingOlder}
                    className="h-8 px-3 rounded-lg bg-gray-100 text-xs font-semibold text-gray-600 hover:bg-gray-200"
                  >
                    {loadingOlder ? '불러오는 중…' : '이전 대화 더보기'}
                  </button>
                </div>
              )}

              {messages && messages.length === 0 && (
                <div className="py-16 text-center">
                  <MessagesSquare className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
                  <p className="mt-3 text-sm font-bold text-gray-700">가입 전에 궁금한 점을 물어보세요</p>
                  <p className="mt-1 text-[13px] text-gray-500">
                    회장과 회원을 관리하는 운영진이 함께 보고 답해요.
                    <br />
                    답변은 마이페이지의 &lsquo;내 문의&rsquo;에서도 볼 수 있어요.
                  </p>
                </div>
              )}

              <ul aria-label="문의 대화">
                {items.map((it) =>
                  it.kind === 'day' ? (
                    <DayDivider key={it.key} label={it.label} />
                  ) : it.kind === 'system' ? (
                    <SystemMessage key={it.key} message={it.message} />
                  ) : it.kind === 'mine' ? (
                    <MyBubble key={it.key} message={it.message} showTime={it.showTime} />
                  ) : (
                    <OtherBubble key={it.key} message={it.message} showProfile={it.showProfile} showTime={it.showTime} />
                  )
                )}
              </ul>
            </div>

            {sendError && (
              <p role="alert" className="px-4 py-2 text-[13px] text-red-600 bg-red-50">
                {sendError}
              </p>
            )}
            {blockedReason && (
              <div role="status" className="px-4 py-3 text-center text-[13px] text-gray-600 bg-gray-50 border-t border-gray-100">
                {blockedReason}
                {inquiry?.closed && (
                  <Link to={`/clubs/${clubId}/chat`} className="block mt-1 font-bold text-brand-600">
                    동호회 채팅으로 가기 ›
                  </Link>
                )}
              </div>
            )}

            {/* 입력창 (서버가 보낼 수 없다고 하면 이유만 보여 준다) */}
            {messages && !blockedReason && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
                className="flex items-end gap-2 px-3 py-2.5 border-t border-gray-100 bg-white pb-[max(0.625rem,env(safe-area-inset-bottom))]"
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={text}
                  onChange={onInput}
                  onKeyDown={onKeyDown}
                  maxLength={MAX_LENGTH}
                  placeholder="예) 초보도 가입할 수 있나요?"
                  aria-label="문의 내용 입력"
                  className="flex-1 resize-none max-h-[120px] px-4 py-2.5 rounded-3xl bg-gray-100 text-[15px] text-gray-900 placeholder-gray-400 outline-none focus:ring-2 focus:ring-brand-500/40"
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  aria-label="문의 보내기"
                  className="w-11 h-11 shrink-0 rounded-full bg-brand-500 text-white flex items-center justify-center transition enabled:active:scale-90 disabled:bg-gray-200 disabled:text-gray-400"
                >
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden>
                    <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" />
                  </svg>
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
