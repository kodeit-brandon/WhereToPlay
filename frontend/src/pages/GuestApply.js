import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarClock, MapPin, UserPlus, Users, Wallet } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { SportIconTile } from '../components/SportIcon';
import { fetchGuestSchedule, applyGuest, cancelGuest } from '../api/scheduleGuests';
import { errorMessage } from '../api/auth';
import { formatDate, formatTimeRange, won } from '../utils/datetime';

const MESSAGE_MAX = 100;

/** 내 신청 상태 안내 문구 */
const APPLICATION_STATUS = {
  pending: { label: '승인 대기 중', tone: 'bg-amber-50 text-amber-700', text: '운영진이 확인하면 참여가 확정돼요.' },
  approved: { label: '참여 확정', tone: 'bg-brand-50 text-brand-700', text: '참여가 확정됐어요. 시간에 맞춰 장소로 가 주세요.' },
  rejected: { label: '신청 거절', tone: 'bg-gray-100 text-gray-600', text: '운영진이 이번 신청을 받지 않았어요.' },
  // 확정됐다가 운영진이 취소함 (서버는 rejected + removed_at 으로 준다)
  removed: {
    label: '확정 취소됨',
    tone: 'bg-red-50 text-red-600',
    text: '운영진이 참여 확정을 취소했어요. 이 일정에는 참여할 수 없으니 장소로 가지 마세요.',
  },
};

function InfoRow({ Icon, children }) {
  return (
    <li className="flex items-start gap-2 text-sm text-gray-700">
      <Icon className="mt-0.5 w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </li>
  );
}

/**
 * 동호회 게스트 참여 안내·신청 (비회원용, 2026-12-19 급구 2차, 2026-12-21 '게스트 필요'로 이름 변경)
 * GET /api/schedules/:id/guest 로 안내와 내 신청을 받고, 신청·취소한 뒤 다시 불러온다.
 */
export default function GuestApply() {
  const { scheduleId } = useParams();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(
    () =>
      fetchGuestSchedule(scheduleId)
        .then((res) => {
          setData(res);
          setLoadError('');
        })
        .catch((err) =>
          setLoadError(
            err?.response?.status === 404 ? '지금 게스트를 구하는 일정이 아니에요.' : errorMessage(err, '일정을 불러오지 못했어요.')
          )
        ),
    [scheduleId]
  );

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action) => {
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const res = await action();
      setNotice(res?.message || '');
      setMessage('');
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onApply = (e) => {
    e.preventDefault();
    run(() => applyGuest(scheduleId, message.trim()));
  };
  const onCancel = () => {
    if (!window.confirm('참여 신청을 취소할까요?')) return;
    run(() => cancelGuest(scheduleId));
  };

  const s = data?.schedule;
  const mine = data?.my_application;
  const activeApp = mine && APPLICATION_STATUS[mine.status] ? mine : null; // 취소한 신청은 없는 것으로 본다
  const status = activeApp ? APPLICATION_STATUS[activeApp.removed_at ? 'removed' : activeApp.status] : null;
  const canApply = s && !data.is_member && !activeApp && s.guest_open;

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="mx-auto max-w-[480px] min-h-screen bg-gray-50 pb-10 shadow-xl">
        <PageHeader title="게스트 참여 신청" back fallback="/" />

        {loadError && (
          <div className="m-4 py-10 px-4 text-center bg-white rounded-2xl shadow-card">
            <UserPlus className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-600">{loadError}</p>
            <Link to="/" className="mt-3 inline-block text-sm font-bold text-brand-600">
              홈으로 가기 ›
            </Link>
          </div>
        )}
        {!loadError && !data && <div className="m-4 h-56 bg-white rounded-2xl shadow-card animate-pulse" />}

        {s && (
          <>
            <section className="m-4 p-4 bg-white rounded-2xl shadow-card">
              <div className="flex items-center gap-3">
                <SportIconTile name={s.sport} className="w-12 h-12 rounded-xl" iconClassName="w-6 h-6" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-brand-600 truncate">{s.club.name}</p>
                  <h2 className="text-lg font-bold text-gray-900 truncate">{s.title}</h2>
                </div>
              </div>
              <ul className="mt-4 space-y-2">
                <InfoRow Icon={CalendarClock}>
                  {formatDate(s.start_at)} {formatTimeRange(s.start_at, s.end_at)}
                </InfoRow>
                <InfoRow Icon={MapPin}>
                  <p className="font-medium text-gray-900">{s.venue.name}</p>
                  {s.venue.address && <p className="text-xs text-gray-500">{s.venue.address}</p>}
                </InfoRow>
                <InfoRow Icon={Wallet}>참가비 {won(s.fee)}</InfoRow>
                <InfoRow Icon={Users}>
                  게스트 {s.guest_count} / {s.guest_slots ?? 0}명 확정
                  {s.capacity != null && (
                    <span className="text-gray-500">
                      {' '}
                      · 전체 {s.attend_count + s.guest_count} / {s.capacity}명
                    </span>
                  )}
                </InfoRow>
              </ul>
            </section>

            <section className="mx-4 p-4 bg-white rounded-2xl shadow-card">
              {notice && <p className="mb-3 p-3 rounded-xl bg-brand-50 text-sm text-brand-700">{notice}</p>}
              {actionError && (
                <p role="alert" className="mb-3 p-3 rounded-xl bg-red-50 text-sm text-red-600">
                  {actionError}
                </p>
              )}

              {data.is_member ? (
                <div className="text-sm text-gray-700">
                  <p>이 동호회 회원이에요. 동호회 일정에서 참석 투표를 해 주세요.</p>
                  <Link to={`/clubs/${s.club.id}`} className="mt-2 inline-block font-bold text-brand-600">
                    동호회로 가기 ›
                  </Link>
                </div>
              ) : status ? (
                <div>
                  <span className={`inline-block text-xs font-bold px-2 py-1 rounded-md ${status.tone}`}>{status.label}</span>
                  <p className="mt-2 text-sm text-gray-700">{status.text}</p>
                  {activeApp.message && <p className="mt-1 text-xs text-gray-500">내 한마디: {activeApp.message}</p>}
                  {(activeApp.status === 'pending' || activeApp.status === 'approved') && (
                    <button
                      type="button"
                      onClick={onCancel}
                      disabled={busy}
                      className="mt-4 w-full h-11 rounded-xl border border-gray-300 text-sm font-bold text-gray-700 disabled:opacity-50"
                    >
                      {activeApp.status === 'approved' ? '참여 취소' : '신청 취소'}
                    </button>
                  )}
                </div>
              ) : canApply ? (
                <form onSubmit={onApply}>
                  <p className="text-sm text-gray-700">
                    동호회에 가입하지 않아도 이 일정에만 참여할 수 있어요. 운영진이 확인하면 참여가 확정돼요.
                  </p>
                  <label htmlFor="guest-message" className="mt-3 block text-xs font-semibold text-gray-500">
                    운영진에게 한마디 (선택)
                  </label>
                  <textarea
                    id="guest-message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
                    rows={2}
                    maxLength={MESSAGE_MAX}
                    placeholder="예) 구력 2년, 복식 위주로 쳐요"
                    className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                  <p className="text-right text-[11px] text-gray-400">
                    {message.length}/{MESSAGE_MAX}
                  </p>
                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-2 w-full h-12 rounded-xl bg-brand-500 text-white text-sm font-bold disabled:opacity-50"
                  >
                    참여 신청하기
                  </button>
                  <p className="mt-2 text-[11px] text-gray-400">참가비는 앱에서 받지 않아요. 동호회 안내를 따라 주세요.</p>
                </form>
              ) : (
                <p className="text-sm text-gray-600">{s.closed_reason || '지금은 참여 신청을 받지 않아요.'}</p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
