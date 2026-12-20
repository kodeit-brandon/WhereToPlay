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
  if (f.guestOn) {
    const n = Number(f.guestSlots);
    if (!f.guestSlots || !Number.isInteger(n) || n < 1 || n > 99) return '급구 인원은 1~99명 사이로 입력해 주세요.';
    if (f.capacity && n > Number(f.capacity)) return '급구 인원은 정원보다 많을 수 없어요.';
    if (n < f.guestApproved) return `급구로 이미 ${f.guestApproved}명이 확정됐어요. ${f.guestApproved}명 이상으로 정해 주세요.`;
  }
  if (f.deadline) {
    const d = new Date(f.deadline);
    if (d <= new Date() || d > start) return '투표 마감은 지금 이후, 모임 시작 전이어야 해요.';
  }
  return '';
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
  };
}

/**
 * 급구 칸 → API 의 guest_slots
 * 켜면 인원(숫자). 끄면 수정할 때 원래 급구 중이었던 일정만 null(끄기)을 보내고,
 * 원래 급구가 아니었으면 키를 보내지 않는다(서버는 키가 없으면 그대로 둔다).
 */
function guestSlotsBody(f) {
  if (f.guestOn) return Number(f.guestSlots);
  return f.guestWasOn ? null : undefined;
}

/** 새 일정 만들기 + 일정 수정 (scheduleId 가 있으면 수정 모드) */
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
    guestOn: false, // 급구(비회원 모집) 켜기
    guestSlots: '',
    guestApproved: 0, // 이미 확정된 급구 게스트 수 (수정할 때)
    guestWasOn: false, // 수정 전 일정이 급구 중이었는지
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

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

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
    const guestSlots = guestSlotsBody(form);
    if (guestSlots !== undefined) body.guest_slots = guestSlots;
    try {
      if (isEdit) {
        await updateSchedule(scheduleId, body);
        navigate(`/clubs/${clubId}`, { replace: true, state: { toast: '일정을 수정했어요 ✏️' } });
      } else {
        await createSchedule(clubId, body);
        navigate(`/clubs/${clubId}`, { replace: true, state: { toast: '새 일정이 등록되었어요 🎉' } });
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

            <div>
              <Label htmlFor="date">모임 날짜 *</Label>
              <input id="date" name="date" type="date" className={fieldBox} value={form.date} onChange={onChange} min={toDateInput(new Date())} />
            </div>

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

            <div>
              <Label htmlFor="deadline">투표 마감 (선택)</Label>
              <input id="deadline" name="deadline" type="datetime-local" className={fieldBox} value={form.deadline} onChange={onChange} />
              <p className="mt-1.5 pl-1 text-xs text-gray-400">비워두면 모임 시작 전까지 투표할 수 있어요.</p>
            </div>

            {/* 급구: 모자란 인원을 비회원 게스트로 모집 (2026-12-20 급구 3차) */}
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
                  <span className="block text-sm font-bold text-gray-700">급구로 게스트 모집</span>
                  <span className="block mt-0.5 text-xs text-gray-500">
                    켜면 회원이 아닌 사람도 홈의 '게스트 모집'에서 이 일정을 보고 참여를 신청할 수 있어요. 운영진이 승인해야 확정돼요.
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
                    label="급구 인원 (명)"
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
                <p className="mt-2 text-xs text-gray-500">급구를 꺼도 이미 확정된 게스트 {form.guestApproved}명은 그대로 참여해요.</p>
              )}
            </div>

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
