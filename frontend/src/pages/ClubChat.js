import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Lock, MessagesSquare } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { DayDivider, MyBubble, OtherBubble, SystemMessage } from '../components/ChatBubbles';
import { fetchChatMessages } from '../api/chat';
import { errorMessage } from '../api/auth';
import { createChatSocket } from '../realtime/chatSocket';
import { getToken } from '../auth/tokenStorage';
import { useAuth } from '../auth/AuthContext';
import { pad2 } from '../utils/datetime';
import { buildTimeline, isNearBottom, mergeMany } from '../utils/chatTimeline';

const MAX_LENGTH = 1000;
const SEND_TIMEOUT_MS = 8000;

function nowLocalString() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** 서버 메시지를 목록에 합친다: 같은 id는 무시, 내가 보낸 임시 메시지(client_id)는 교체 */
function mergeMessage(list, incoming) {
  if (incoming.client_id) {
    const idx = list.findIndex((m) => m.client_id === incoming.client_id && m.pending);
    if (idx !== -1) {
      const next = [...list];
      next[idx] = { ...incoming, pending: false, failed: false };
      return next;
    }
  }
  if (list.some((m) => m.id === incoming.id)) return list;
  return [...list, incoming];
}

/* ---------- 화면 ---------- */
export default function ClubChat() {
  const { clubId } = useParams();
  const { user, logout } = useAuth();
  const [club, setClub] = useState(null);
  const [messages, setMessages] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('connecting'); // connecting | online | offline
  const [text, setText] = useState('');
  const [newBelow, setNewBelow] = useState(false);

  const socketRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const messagesRef = useRef(null); // 소켓 콜백에서 지금 목록을 읽기 위해
  messagesRef.current = messages;
  const scrollMode = useRef('bottom'); // 다음 렌더 후 스크롤 처리: 'bottom' | 'keep' | {prevHeight}
  const myId = user?.id;

  const fail = useCallback(
    (err, fallback) => {
      const status401 = err?.response?.status === 401 || err?.status === 401;
      if (status401) logout();
      else setError(err?.error || errorMessage(err, fallback));
    },
    [logout]
  );

  // 1) 이전 대화 불러오기
  useEffect(() => {
    let cancelled = false;
    fetchChatMessages(clubId)
      .then((res) => {
        if (cancelled) return;
        setClub(res.club);
        setHasMore(res.has_more);
        scrollMode.current = 'bottom';
        setMessages((prev) => mergeMany(prev || [], res.messages));
      })
      .catch((err) => !cancelled && fail(err, '채팅을 불러오지 못했어요.'));
    return () => {
      cancelled = true;
    };
  }, [clubId, fail]);

  // 2) 소켓 연결 + 입장 + 실시간 수신
  useEffect(() => {
    const socket = createChatSocket(getToken());
    socketRef.current = socket;
    let joinedOnce = false;

    socket.on('connect', () => {
      // 다시 입장하기 전까지 마지막으로 받은 메시지 (입장 뒤에 오는 새 메시지와 구분)
      const lastId = Math.max(0, ...(messagesRef.current || []).map((m) => m.id || 0));
      socket.emit('chat:join', { clubId: Number(clubId) }, (res) => {
        if (!res?.ok) {
          setStatus('offline');
          fail(res, '채팅방에 입장하지 못했어요.');
          return;
        }
        setStatus('online');
        // 재연결이면 끊긴 동안 놓친 메시지를 채운다
        if (joinedOnce) {
          fetchChatMessages(clubId)
            .then((r) => {
              // 한 번에 받는 수보다 많이 놓쳤으면 예전 목록과 사이가 빈다. 이어 붙이지 않고 최신부터 다시
              // 보여 주고, 그 앞은 '이전 대화 더보기'로 이어서 받는다
              const gap = r.has_more && r.messages[0]?.id > lastId;
              scrollMode.current = gap || isNearBottom(listRef.current) ? 'bottom' : 'keep';
              if (gap) setHasMore(true);
              setMessages((prev) => mergeMany((prev || []).filter((m) => !gap || !m.id || m.id > lastId), r.messages));
            })
            .catch(() => {});
        }
        joinedOnce = true;
      });
    });
    socket.on('disconnect', () => setStatus('offline'));
    socket.on('connect_error', (err) => {
      if (err?.message === 'UNAUTHORIZED') logout();
      else setStatus('offline');
    });
    socket.on('chat:message', (msg) => {
      const mine = msg.sender?.id === myId;
      const near = isNearBottom(listRef.current);
      scrollMode.current = mine || near ? 'bottom' : 'keep';
      if (!mine && !near) setNewBelow(true);
      setMessages((prev) => mergeMessage(prev || [], msg));
    });

    return () => {
      socket.emit('chat:leave', { clubId: Number(clubId) });
      socket.disconnect();
      socketRef.current = null;
    };
  }, [clubId, myId, fail, logout]);

  // 3) 렌더 후 스크롤 위치 조정
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || !messages) return;
    const mode = scrollMode.current;
    if (mode === 'bottom') {
      el.scrollTop = el.scrollHeight;
      setNewBelow(false);
    } else if (mode && typeof mode === 'object') {
      el.scrollTop = el.scrollHeight - mode.prevHeight; // 이전 기록을 위에 붙여도 보던 위치 유지
    }
    scrollMode.current = 'keep';
  }, [messages]);

  const loadOlder = async () => {
    if (!messages?.length || loadingOlder) return;
    const oldest = messages.find((m) => m.id);
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const res = await fetchChatMessages(clubId, { before: oldest.id });
      scrollMode.current = { prevHeight: listRef.current?.scrollHeight || 0 };
      setHasMore(res.has_more);
      setMessages((prev) => mergeMany(prev, res.messages));
    } catch (err) {
      fail(err, '이전 대화를 불러오지 못했어요.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const emitSend = (local) => {
    const socket = socketRef.current;
    if (!socket) return;
    socket.timeout(SEND_TIMEOUT_MS).emit(
      'chat:send',
      { clubId: Number(clubId), content: local.content, clientId: local.client_id },
      (timeoutErr, res) => {
        if (!timeoutErr && res?.ok) {
          setMessages((prev) => mergeMessage(prev, { ...res.message, client_id: local.client_id }));
          return;
        }
        if (res?.status === 403) fail(res, '');
        setMessages((prev) =>
          prev.map((m) =>
            m.client_id === local.client_id ? { ...m, pending: false, failed: true, error: res?.error || '전송 시간이 초과됐어요.' } : m
          )
        );
      }
    );
  };

  const send = () => {
    const content = text.trim();
    if (!content || !user) return;
    const local = {
      client_id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: 'text',
      content,
      created_at: nowLocalString(),
      sender: { id: user.id, nickname: user.nickname, profile_image: user.profile_image },
      pending: true,
    };
    scrollMode.current = 'bottom';
    setMessages((prev) => [...(prev || []), local]);
    setText('');
    if (inputRef.current) inputRef.current.style.height = '';
    emitSend(local);
  };

  const retry = (msg) => {
    setMessages((prev) => prev.map((m) => (m.client_id === msg.client_id ? { ...m, pending: true, failed: false } : m)));
    emitSend(msg);
  };
  const discard = (msg) => setMessages((prev) => prev.filter((m) => m.client_id !== msg.client_id));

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

  // 날짜 구분선, 프로필/시간 표시 여부 계산
  const items = useMemo(() => buildTimeline(messages, (m) => m.sender.id === myId), [messages, myId]);

  const canSend = status === 'online' && text.trim().length > 0 && text.length <= MAX_LENGTH;

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="mx-auto max-w-[480px] h-[100dvh] bg-white shadow-xl flex flex-col">
        <PageHeader
          title={club ? club.name : '단체 채팅'}
          back
          fallback={`/clubs/${clubId}`}
        />
        {club && !error && (
          <div className="flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-gray-400 border-b border-gray-50">
            <span
              className={`w-1.5 h-1.5 rounded-full ${status === 'online' ? 'bg-brand-500' : status === 'connecting' ? 'bg-amber-400' : 'bg-red-400'}`}
            />
            {status === 'online' ? `회원 ${club.member_count}명` : status === 'connecting' ? '연결 중…' : '연결이 끊겼어요. 다시 연결하는 중…'}
          </div>
        )}

        {error ? (
          <div className="flex-1 px-4 py-20 text-center">
            <Lock className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-600">{error}</p>
            <Link to="/my-clubs" className="inline-flex items-center justify-center mt-5 h-11 px-5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
              내 모임으로
            </Link>
          </div>
        ) : (
          <>
            <div ref={listRef} className="relative flex-1 overflow-y-auto px-3 py-3" aria-live="polite">
              {!messages && (
                <div className="space-y-3 animate-pulse">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className={`h-10 w-2/3 rounded-2xl bg-gray-100 ${i % 2 ? 'ml-auto' : ''}`} />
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
                  <p className="mt-3 text-sm text-gray-500">첫 인사를 건네보세요!</p>
                </div>
              )}

              <ul aria-label="채팅 메시지">
                {items.map((it) =>
                  it.kind === 'day' ? (
                    <DayDivider key={it.key} label={it.label} />
                  ) : it.kind === 'system' ? (
                    <SystemMessage key={it.key} message={it.message} />
                  ) : it.kind === 'mine' ? (
                    <MyBubble key={it.key} message={it.message} showTime={it.showTime} onRetry={retry} onDiscard={discard} />
                  ) : (
                    <OtherBubble key={it.key} message={it.message} showProfile={it.showProfile} showTime={it.showTime} />
                  )
                )}
              </ul>
            </div>

            {newBelow && (
              <button
                type="button"
                onClick={() => {
                  listRef.current.scrollTop = listRef.current.scrollHeight;
                  setNewBelow(false);
                }}
                className="self-center -mt-12 mb-2 z-10 px-3 py-1.5 rounded-full bg-gray-900/80 text-white text-xs font-bold shadow"
              >
                새 메시지 ↓
              </button>
            )}

            {/* 입력창 */}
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
                placeholder={status === 'online' ? '메시지를 입력하세요' : '연결 중이에요…'}
                aria-label="메시지 입력"
                className="flex-1 resize-none max-h-[120px] px-4 py-2.5 rounded-3xl bg-gray-100 text-[15px] text-gray-900 placeholder-gray-400 outline-none focus:ring-2 focus:ring-brand-500/40"
              />
              <button
                type="submit"
                disabled={!canSend}
                aria-label="전송"
                className="w-11 h-11 shrink-0 rounded-full bg-brand-500 text-white flex items-center justify-center transition enabled:active:scale-90 disabled:bg-gray-200 disabled:text-gray-400"
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden>
                  <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" />
                </svg>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
