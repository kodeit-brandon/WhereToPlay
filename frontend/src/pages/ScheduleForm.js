import { useEffect, useState } from 'react';
import { Lock, MapPin } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { FormError, SubmitButton, TextField } from '../components/AuthLayout';
import { createSchedule, fetchClubSchedules, fetchSchedule, updateSchedule } from '../api/schedules';
import { errorMessage } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { toDateInput } from '../utils/datetime';
import { PinIcon } from '../components/Icons';
import { SportIconTile } from '../components/SportIcon';
import VenueSearchPicker from '../components/VenueSearchPicker';
import { WEEKDAY_LABELS, WEEKDAY_ORDER, addDays, previewRepeat, repeatLabel, shortDate, weekdayOf } from '../utils/repeat';

const fieldBox =
  'w-full px-4 py-3 min-h-[52px] rounded-xl bg-white text-[15px] text-gray-900 placeholder-gray-400 border border-gray-200 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10';

function Label({ htmlFor, children }) {
  return (
    <label htmlFor={htmlFor} className="block text-sm font-bold text-gray-700 mb-1.5 pl-1">
      {children}
    </label>
  );
}

function validate(f) {
  if (!f.title.trim()) return '일정 제목을 입력해 주세요.';
  if (f.title.trim().length > 50) return '일정 제목은 50자 이내로 입력해 주세요.';
  if (!f.date || !f.startTime) return '모임 날짜와 시작 시간을 입력해 주세요.';
  const start = new Date(`${f.date}T${f.startTime}`);
  if (start <= new Date()) return '모임 시작 일시는 지금 이후여야 해요.';
  if (f.endTime && f.endTime <= f.startTime) return '종료 시간은 시작 시간 이후여야 해요.';
  if (f.capacity && (!Number.isInteger(Number(f.capacity)) || Number(f.capacity) < 1 || Number(f.capacity) > 999))
    return '정원은 1~999명 사이로 입력해 주세요.';
  if (f.fee && (!Number.isInteger(Number(f.fee)) || Number(f.fee) < 0)) return '참가비는 0원 이상의 숫자로 입력해 주세요.';
  // 반복 일정에는 게스트·투표 마감을 정하지 않는다 (날짜마다 일정 창에서 게스트 필요를 켠다)
  if (f.repeatOn) return repeatPreview(f).error || '';
  // '앞으로 전부' 수정도 게스트·투표 마감은 날짜마다 따로라서 보내지 않는다
  if (f.scope === 'following') return '';
  if (f.guestOn) {
    const n = Number(f.guestSlots);
    if (!f.guestSlots || !Number.isInteger(n) || n < 1 || n > 99) return '게스트 인원은 1~99명 사이로 입력해 주세요.';
    if (f.capacity && n > Number(f.capacity)) return '게스트 인원은 정원보다 많을 수 없어요.';
    if (n < f.guestApproved) return `게스트가 이미 ${f.guestApproved}명 확정됐어요. ${f.guestApproved}명 이상으로 정해 주세요.`;
  }
  if (f.deadline) {
    const d = new Date(f.deadline);
    if (d <= new Date() || d > start) return '투표 마감은 지금 이후, 모임 시작 전이어야 해요.';
  }
  return '';
}

/** 반복 조건 → 만들어질 날짜 (서버와 같은 규칙, utils/repeat.js). 끝나는 날이 없으면 처음 만들어질 8주치 */
function repeatPreview(f) {
  return previewRepeat(f.date, { weekdays: f.weekdays, intervalWeeks: f.intervalWeeks, until: f.untilOn ? f.until : '' });
}

/** 서버 일정(현지 시각 'YYYY-MM-DD HH:MM:SS') → 폼 값 */
function scheduleToForm(s) {
  return {
    title: s.title,
    date: s.start_at.slice(0, 10),
    startTime: s.start_at.slice(11, 16),
    endTime: s.end_at ? s.end_at.slice(11, 16) : '',
    venueId: s.venue ? String(s.venue.id) : '',
    capacity: s.capacity != null ? String(s.capacity) : '',
    fee: s.fee ? String(s.fee) : '',
    deadline: s.rsvp_deadline ? s.rsvp_deadline.slice(0, 16).replace(' ', 'T') : '',
    description: s.description || '',
    guestOn: s.guest?.slots != null,
    guestSlots: s.guest?.slots != null ? String(s.guest.slots) : '',
    guestApproved: s.guest?.approved || 0,
    guestWasOn: s.guest?.slots != null,
    repeat: s.repeat || null, // 반복으로 만든 일정이면 반복 규칙
    scope: 'one', // 반복 일정 수정 범위: 'one' 이 날짜만 | 'following' 앞으로 전부
    origDate: s.start_at.slice(0, 10),
  };
}

/**
 * '게스트 필요' 칸 → API 의 guest_slots
 * 켜면 인원(숫자). 끄면 수정할 때 원래 게스트를 받던 일정만 null(끄기)을 보내고,
 * 원래 게스트를 받지 않았으면 키를 보내지 않는다(서버는 키가 없으면 그대로 둔다).
 */
function guestSlotsBody(f) {
  if (f.guestOn) return Number(f.guestSlots);
  return f.guestWasOn ? null : undefined;
}

/**
 * 새 일정 만들기 + 일정 수정 (scheduleId 가 있으면 수정 모드)
 * 새 일정은 '한 번만'(날짜 하나) 또는 '반복'(요일 여러 개, 매주·격주, 끝나는 날 또는 계속)을 고른다 (2026-12-21).
 * 반복이면 서버가 날짜마다 일정을 따로 만든다. 끝나는 날이 없으면 8주치를 먼저 만들고 서버가 이어서 채운다.
 * 반복으로 만든 일정을 고칠 때는 '이 날짜만' 또는 '앞으로 전부'를 고른다.
 */
export default function ScheduleForm() {
  const { clubId, scheduleId } = useParams();
  const isEdit = Boolean(scheduleId);
  const [started, setStarted] = useState(false);
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [info, setInfo] = useState(null); // { club, can_manage }
  const [venue, setVenue] = useState(null); // 고른 장소 { id, name, sport?, address? }
  const [picking, setPicking] = useState(false); // 다른 장소 찾기 펼침
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    title: '',
    date: toDateInput(new Date(Date.now() + 86400000)), // 기본값: 내일
    startTime: '19:00',
    endTime: '21:00',
    venueId: '',
    capacity: '',
    fee: '',
    deadline: '',
    description: '',
    guestOn: false, // '게스트 필요'(비회원 게스트 초대) 켜기
    guestSlots: '',
    guestApproved: 0, // 이미 확정된 게스트 수 (수정할 때)
    guestWasOn: false, // 수정 전 일정이 게스트를 받고 있었는지
    repeatOn: false, // 반복 일정 (새 일정만)
    weekdays: [], // 반복 요일 0 일 ~ 6 토
    weekdaysAuto: false, // 요일이 모임 날짜를 따라 자동으로 채워진 상태인지 (직접 고르면 false)
    intervalWeeks: 1, // 1 매주, 2 격주
    untilOn: false, // 끝나는 날 정하기 (기본은 끝나는 날 없이 계속 반복, 2026-12-21)
    until: '', // 반복 끝나는 날 'YYYY-MM-DD'
    untilAuto: false, // 끝나는 날이 모임 날짜 + 8주로 자동으로 채워진 상태인지
    repeat: null,
    scope: 'one',
    origDate: '',
  });

  useEffect(() => {
    // 장소 목록 전체는 받지 않는다. 기본은 동호회 장소(새 일정) 또는 일정의 기존 장소(수정)이고,
    // 바꾸고 싶을 때만 '다른 장소 찾기'에서 검색한다. (승인 대기 장소도 기존 값이면 그대로 둔다)
    Promise.all([fetchClubSchedules(clubId), isEdit ? fetchSchedule(scheduleId) : null])
      .then(([res, schedule]) => {
        setInfo(res);
        const clubVenue = { id: res.club.venue_id, name: res.club.venue_name, sport: res.club.sport };
        if (schedule) {
          const v = schedule.venue;
          setVenue(v ? { ...v, sport: v.id === clubVenue.id ? clubVenue.sport : v.sport } : clubVenue);
          setForm(scheduleToForm(schedule));
          setStarted(schedule.close_reason === 'started');
        } else {
          setVenue(clubVenue);
          setForm((f) => ({ ...f, venueId: String(res.club.venue_id) }));
        }
      })
      .catch((err) => {
        if (err?.response?.status === 401) logout();
        else setLoadError(errorMessage(err, '동호회 정보를 불러오지 못했어요.'));
      });
  }, [clubId, scheduleId, isEdit, logout]);

  const pickVenue = (v) => {
    setVenue(v);
    setForm((f) => ({ ...f, venueId: String(v.id) }));
    setPicking(false);
  };

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => {
      const next = { ...f, [name]: value };
      if (name === 'until') next.untilAuto = false;
      // '반복'을 누른 뒤 모임 날짜를 바꾸면, 아직 직접 고르지 않은 요일·끝나는 날도 새 날짜에 맞춘다
      const wd = name === 'date' ? weekdayOf(value) : null;
      if (wd != null && f.weekdaysAuto) next.weekdays = [wd];
      if (wd != null && f.untilAuto) next.until = addDays(value, 55);
      return next;
    });
  };

  // 한 번만 ↔ 반복. 반복을 처음 켜면 모임 날짜의 요일과 8주 뒤 끝나는 날을 채워 둔다
  const setRepeat = (on) =>
    setForm((f) => {
      if (!on) return { ...f, repeatOn: false };
      const wd = weekdayOf(f.date);
      return {
        ...f,
        repeatOn: true,
        weekdays: f.weekdays.length ? f.weekdays : wd == null ? [] : [wd],
        weekdaysAuto: f.weekdays.length ? f.weekdaysAuto : true,
        until: f.until || (f.date ? addDays(f.date, 55) : ''),
        untilAuto: f.until ? f.untilAuto : true,
      };
    });

  const toggleWeekday = (d) =>
    setForm((f) => ({
      ...f,
      weekdaysAuto: false,
      weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d].sort(),
    }));

  // 반복 일정 수정 범위. '앞으로 전부'는 날짜를 옮길 수 없어서 원래 날짜로 되돌린다
  const setScope = (scope) => setForm((f) => ({ ...f, scope, date: scope === 'following' ? f.origDate : f.date }));
  const following = isEdit && form.scope === 'following';

  const preview = form.repeatOn ? repeatPreview(form) : null;

  const onSubmit = async (e) => {
    e.preventDefault();
    const msg = validate(form);
    if (msg) {
      setError(msg);
      return;
    }
    setError('');
    setLoading(true);
    const body = {
      title: form.title.trim(),
      start_at: `${form.date}T${form.startTime}`,
      end_at: form.endTime ? `${form.date}T${form.endTime}` : undefined,
      venue_id: form.venueId ? Number(form.venueId) : undefined,
      capacity: form.capacity ? Number(form.capacity) : undefined,
      fee: form.fee ? Number(form.fee) : 0,
      rsvp_deadline: form.deadline || undefined,
      description: form.description.trim() || undefined,
    };
    if (form.repeatOn) {
      // 반복 일정: 게스트·투표 마감 없이 요일·주기·끝나는 날(정했으면)만 보낸다
      delete body.rsvp_deadline;
      body.repeat = { weekdays: form.weekdays, interval_weeks: form.intervalWeeks };
      if (form.untilOn) body.repeat.until = form.until;
    } else if (following) {
      // 앞으로 전부: 게스트·투표 마감은 날짜마다 따로라 보내지 않는다
      delete body.rsvp_deadline;
      body.scope = 'following';
    } else {
      if (isEdit && form.repeat) body.scope = 'one';
      const guestSlots = guestSlotsBody(form);
      if (guestSlots !== undefined) body.guest_slots = guestSlots;
    }
    try {
      if (isEdit) {
        const res = await updateSchedule(scheduleId, body);
        const toast = following ? res?.message || '앞으로의 반복 일정을 수정했어요 ✏️' : '일정을 수정했어요 ✏️';
        navigate(`/clubs/${clubId}`, { replace: true, state: { toast } });
      } else {
        const res = await createSchedule(clubId, body);
        let toast = '새 일정이 등록되었어요 🎉';
        if (form.repeatOn) {
          toast = form.untilOn
            ? `반복 일정 ${res?.count ?? ''}개가 등록되었어요 🎉`
            : `반복 일정이 등록되었어요 🎉 앞으로 8주치 ${res?.count ?? ''}개를 만들었고, 계속 이어서 만들어요`;
        }
        navigate(`/clubs/${clubId}`, { replace: true, state: { toast } });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        logout();
        return;
      }
      setError(errorMessage(err, isEdit ? '일정을 수정하지 못했어요.' : '일정을 등록하지 못했어요.'));
      setLoading(false);
    }
  };

  const denied = loadError || (info && !info.can_manage) || (isEdit && started);

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="mx-auto max-w-[480px] min-h-screen bg-gray-50 pb-10 shadow-xl">
        <PageHeader title={isEdit ? '일정 수정하기' : '새 일정 만들기'} back fallback={`/clubs/${clubId}`} />

        {denied && (
          <div className="px-4 py-20 text-center">
            <Lock className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-600">{loadError ||
                (info && !info.can_manage ? '회장 또는 일정 관리 권한이 있는 운영진만 일정을 만들 수 있어요.' : '이미 시작했거나 지난 일정은 수정할 수 없어요.')}</p>
            <Link to={`/clubs/${clubId}`} className="inline-flex items-center justify-center mt-5 h-11 px-5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors">
              돌아가기
            </Link>
          </div>
        )}

        {!denied && !info && <div className="m-4 h-96 bg-white rounded-2xl shadow-card animate-pulse" />}

        {!denied && info && (
          <form onSubmit={onSubmit} noValidate className="px-5 pt-5 space-y-5">
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <span className="px-2 py-0.5 rounded-md bg-brand-50 text-brand-600 font-semibold text-xs">{info.club.name}</span>
              {isEdit ? '의 일정을 수정해요' : '에 새 운동 일정을 올려요'}
            </div>

            <TextField
              id="title"
              name="title"
              label="일정 제목 *"
              placeholder="예) 토요 정기 운동"
              maxLength={50}
              value={form.title}
              onChange={onChange}
            />

            {/* 한 번만 / 반복 (새 일정만). 등산처럼 그때그때 정하는 동호회는 한 번만, 정기 모임은 반복 */}
            {!isEdit && (
              <div>
                <span className="block text-sm font-bold text-gray-700 mb-1.5 pl-1">일정 방식</span>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="일정 방식">
                  {[
                    { on: false, label: '한 번만' },
                    { on: true, label: '반복' },
                  ].map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      aria-pressed={form.repeatOn === o.on}
                      onClick={() => setRepeat(o.on)}
                      className={`h-11 rounded-xl border text-sm font-semibold transition-colors ${
                        form.repeatOn === o.on
                          ? 'bg-brand-500 border-brand-500 text-white'
                          : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 반복으로 만든 일정 수정: 이 날짜만 / 앞으로 전부 (2026-12-21) */}
            {isEdit && form.repeat && (
              <div data-testid="edit-scope">
                <span className="block text-sm font-bold text-gray-700 mb-1.5 pl-1">
                  수정 범위 <span className="font-medium text-gray-400">· {repeatLabel(form.repeat)} 반복 일정</span>
                </span>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="수정 범위">
                  {[
                    { v: 'one', label: '이 날짜만' },
                    { v: 'following', label: '앞으로 전부' },
                  ].map((o) => (
                    <button
                      key={o.v}
                      type="button"
                      aria-pressed={form.scope === o.v}
                      onClick={() => setScope(o.v)}
                      className={`h-11 rounded-xl border text-sm font-semibold transition-colors ${
                        form.scope === o.v
                          ? 'bg-brand-500 border-brand-500 text-white'
                          : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 pl-1 text-xs text-gray-400">
                  {following
                    ? '이 날짜와 그 뒤 반복 일정이 모두 바뀌어요. 날짜는 옮길 수 없고, 참석 투표와 게스트 설정은 날짜마다 그대로예요. 따로 고친 날짜는 건드리지 않아요.'
                    : "이 날짜만 바뀌어요. 나중에 '앞으로 전부'로 고쳐도 이 날짜는 그대로예요."}
                </p>
              </div>
            )}

            <div>
              <Label htmlFor="date">모임 날짜 *</Label>
              <input id="date" name="date" type="date" className={`${fieldBox} disabled:bg-gray-100 disabled:text-gray-500`} value={form.date} onChange={onChange} min={toDateInput(new Date())} disabled={following} />
              {form.repeatOn && <p className="mt-1.5 pl-1 text-xs text-gray-400">이 날부터 반복해요.</p>}
            </div>

            {form.repeatOn && (
              <div className="p-4 rounded-2xl bg-white border border-gray-200 space-y-4" data-testid="repeat-section">
                <div>
                  <span className="block text-sm font-bold text-gray-700 mb-1.5">반복 요일 *</span>
                  <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="반복 요일">
                    {WEEKDAY_ORDER.map((d) => {
                      const on = form.weekdays.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleWeekday(d)}
                          className={`h-10 rounded-lg border text-sm font-semibold transition-colors ${
                            on
                              ? 'bg-brand-500 border-brand-500 text-white'
                              : `bg-white border-gray-200 hover:bg-gray-50 ${d === 0 ? 'text-red-500' : 'text-gray-600'}`
                          }`}
                        >
                          {WEEKDAY_LABELS[d]}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <span className="block text-sm font-bold text-gray-700 mb-1.5">주기</span>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="반복 주기">
                    {[
                      { v: 1, label: '매주' },
                      { v: 2, label: '격주' },
                    ].map((o) => (
                      <button
                        key={o.v}
                        type="button"
                        aria-pressed={form.intervalWeeks === o.v}
                        onClick={() => setForm((f) => ({ ...f, intervalWeeks: o.v }))}
                        className={`h-10 rounded-lg border text-sm font-semibold transition-colors ${
                          form.intervalWeeks === o.v
                            ? 'bg-brand-50 border-brand-500 text-brand-600'
                            : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block text-sm font-bold text-gray-700 mb-1.5">끝나는 날</span>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="끝나는 날">
                    {[
                      { on: false, label: '계속 반복' },
                      { on: true, label: '끝나는 날 정하기' },
                    ].map((o) => (
                      <button
                        key={o.label}
                        type="button"
                        aria-pressed={form.untilOn === o.on}
                        onClick={() => setForm((f) => ({ ...f, untilOn: o.on }))}
                        className={`h-10 rounded-lg border text-sm font-semibold transition-colors ${
                          form.untilOn === o.on
                            ? 'bg-brand-50 border-brand-500 text-brand-600'
                            : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {form.untilOn && (
                    <>
                      <label htmlFor="until" className="sr-only">
                        반복 끝나는 날
                      </label>
                      <input id="until" name="until" type="date" className={`${fieldBox} mt-2`} value={form.until} onChange={onChange} min={form.date} />
                    </>
                  )}
                </div>
                <p className="text-xs" data-testid="repeat-preview" aria-live="polite">
                  {preview?.error ? (
                    <span className="text-red-500">{preview.error}</span>
                  ) : preview.endless ? (
                    <span className="text-gray-600">
                      앞으로 8주치 <b className="text-brand-600">{preview.dates.length}개</b>를 먼저 만들고, 그 뒤로도 계속 이어서 만들어요 · 첫 일정{' '}
                      {shortDate(preview.dates[0])}
                    </span>
                  ) : (
                    <span className="text-gray-600">
                      일정 <b className="text-brand-600">{preview.dates.length}개</b>가 만들어져요 · {shortDate(preview.dates[0])}
                      {preview.dates.length > 1 && ` ~ ${shortDate(preview.dates[preview.dates.length - 1])}`}
                    </span>
                  )}
                </p>
                <p className="text-xs text-gray-400">
                  날짜마다 따로 만들어져서, 하루만 시간·장소를 바꾸거나 지울 수 있어요. 그만하려면 일정 창에서 '반복 그만하기'를 눌러요.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="startTime">시작 시간 *</Label>
                <input id="startTime" name="startTime" type="time" className={fieldBox} value={form.startTime} onChange={onChange} />
              </div>
              <div>
                <Label htmlFor="endTime">종료 시간</Label>
                <input id="endTime" name="endTime" type="time" className={fieldBox} value={form.endTime} onChange={onChange} />
              </div>
            </div>

            <div>
              <span className="block text-sm font-bold text-gray-700 mb-1.5 pl-1">장소</span>
              {venue && (
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-white shadow-card" data-testid="selected-venue">
                  <SportIconTile name={venue.sport} className="w-12 h-12 rounded-xl" iconClassName="w-6 h-6" />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="font-bold text-gray-900 truncate">{venue.name}</span>
                      {venue.id === info.club.venue_id && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-brand-50 text-[11px] font-semibold text-brand-600">기본 장소</span>
                      )}
                    </span>
                    {venue.address && (
                      <span className="flex items-center gap-1 text-xs text-gray-500 truncate">
                        <PinIcon className="w-3 h-3 shrink-0" />
                        {venue.address}
                      </span>
                    )}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => setPicking((p) => !p)}
                aria-expanded={picking}
                className="mt-2 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold text-brand-600 hover:bg-brand-50 transition-colors"
              >
                <MapPin className="w-4 h-4" aria-hidden />
                {picking ? '장소 찾기 닫기' : '다른 장소 찾기'}
              </button>
              {picking && (
                <VenueSearchPicker
                  ariaLabel="일정 장소"
                  selected={venue}
                  onSelect={pickVenue}
                  badge={(v) => (v.id === info.club.venue_id ? '기본 장소' : null)}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <TextField
                id="capacity"
                name="capacity"
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                label="정원 (명)"
                placeholder="제한 없음"
                value={form.capacity}
                onChange={onChange}
              />
              <TextField
                id="fee"
                name="fee"
                type="number"
                inputMode="numeric"
                min={0}
                step={1000}
                label="참가비 (원)"
                placeholder="0"
                value={form.fee}
                onChange={onChange}
              />
            </div>

            {!form.repeatOn && !following && (
            <div>
              <Label htmlFor="deadline">투표 마감 (선택)</Label>
              <input id="deadline" name="deadline" type="datetime-local" className={fieldBox} value={form.deadline} onChange={onChange} />
              <p className="mt-1.5 pl-1 text-xs text-gray-400">비워두면 모임 시작 전까지 투표할 수 있어요.</p>
            </div>
            )}

            {/* 게스트 필요: 그날 사람이 모자라면 비회원 게스트를 초대한다 (2026-12-20 급구 3차, 2026-12-21 이름 변경).
                반복 일정에는 없다. 매주 필요한 게 아니라서 모자란 날의 일정 창에서 켠다. */}
            {form.repeatOn || following ? (
              <p className="px-4 py-3 rounded-2xl bg-gray-100 text-xs text-gray-600">
                게스트는 매주 필요한 게 아니라서 반복 일정에는 넣지 않아요. 사람이 모자란 날, 그 일정을 눌러 '게스트 필요'를 켜면 돼요.
              </p>
            ) : (
            <div className="p-4 rounded-2xl bg-white border border-gray-200">
              <label htmlFor="guestOn" className="flex items-start gap-3 cursor-pointer">
                <input
                  id="guestOn"
                  name="guestOn"
                  type="checkbox"
                  className="mt-1 w-5 h-5 accent-brand-500"
                  checked={form.guestOn}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setForm((f) => ({ ...f, guestOn: on, guestSlots: on && !f.guestSlots ? '1' : f.guestSlots }));
                  }}
                />
                <span>
                  <span className="block text-sm font-bold text-gray-700">게스트 필요</span>
                  <span className="block mt-0.5 text-xs text-gray-500">
                    사람이 모자란 날 켜요. 회원이 아닌 사람도 홈의 '게스트 모집'에서 이 일정을 보고 참여를 신청할 수 있어요. 운영진이 승인해야 확정돼요.
                  </span>
                </span>
              </label>
              {form.guestOn && (
                <div className="mt-3">
                  <TextField
                    id="guestSlots"
                    name="guestSlots"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={99}
                    label="게스트 인원 (명)"
                    placeholder="예) 2"
                    value={form.guestSlots}
                    onChange={onChange}
                  />
                  <p className="mt-1.5 pl-1 text-xs text-gray-400">
                    정원이 있으면 회원 참석과 확정된 게스트를 합쳐서 세요.
                    {form.guestApproved > 0 && ` 지금 확정된 게스트 ${form.guestApproved}명.`}
                  </p>
                </div>
              )}
              {!form.guestOn && form.guestWasOn && form.guestApproved > 0 && (
                <p className="mt-2 text-xs text-gray-500">'게스트 필요'를 꺼도 이미 확정된 게스트 {form.guestApproved}명은 그대로 참여해요.</p>
              )}
            </div>
            )}

            <div>
              <Label htmlFor="description">설명 (선택)</Label>
              <textarea
                id="description"
                name="description"
                rows={4}
                maxLength={500}
                placeholder="준비물, 진행 방식 등을 적어주세요"
                className={`${fieldBox} resize-none`}
                value={form.description}
                onChange={onChange}
              />
            </div>

            <FormError message={error} />
            <SubmitButton loading={loading}>{isEdit ? '수정 완료' : '일정 등록하기'}</SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
