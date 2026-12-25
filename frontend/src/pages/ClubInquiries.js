import { useEffect, useState } from 'react';
import { Lock, MessagesSquare } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar';
import Badge from '../components/Badge';
import PageHeader from '../components/PageHeader';
import { fetchClubInquiries } from '../api/inquiries';
import { errorMessage } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { formatListTime } from '../utils/chatTimeline';

function InquiryRow({ inquiry, clubId }) {
  const { inquirer, last_message: last } = inquiry;
  return (
    <li>
      <Link
        to={`/inquiries/${inquiry.id}`}
        state={{ clubId }}
        className="flex items-center gap-3 p-4 bg-white rounded-2xl shadow-card hover:bg-gray-50 transition-colors"
      >
        <Avatar src={inquirer.profile_image} name={inquirer.nickname} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[15px] font-bold text-gray-900 truncate">{inquirer.nickname}</h2>
            {inquiry.needs_reply && <Badge className="bg-red-50 text-red-500">답변 필요</Badge>}
            {inquiry.member_status === 'pending' && <Badge className="bg-orange-50 text-orange-600">가입 대기</Badge>}
            {inquiry.closed && <Badge className="bg-gray-100 text-gray-500">회원이 됨</Badge>}
          </div>
          <p className="mt-0.5 text-[13px] text-gray-500 truncate">
            {last.from === 'staff' ? '운영진: ' : ''}
            {last.content}
          </p>
        </div>
        <span className="shrink-0 self-start text-[11px] text-gray-400">{formatListTime(last.created_at)}</span>
      </Link>
    </li>
  );
}

/** 동호회가 받은 가입 전 문의 목록 (회장·회원 관리 권한). 답변이 필요한 문의가 먼저 온다 */
export default function ClubInquiries() {
  const { clubId } = useParams();
  const { logout } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetchClubInquiries(clubId)
      .then((res) => !cancelled && setData(res))
      .catch((err) => {
        if (cancelled) return;
        if (err?.response?.status === 401) logout();
        else setError(errorMessage(err, '문의를 불러오지 못했어요.'));
      });
    return () => {
      cancelled = true;
    };
  }, [clubId, logout]);

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="mx-auto max-w-[480px] min-h-screen bg-gray-50 pb-10 shadow-xl">
        <PageHeader title="받은 문의" back fallback={`/clubs/${clubId}/manage`} />

        {error && (
          <div className="px-4 py-20 text-center">
            <Lock className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-600">{error}</p>
            <Link
              to="/my-clubs"
              className="inline-flex items-center justify-center mt-5 h-11 px-5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
            >
              내 모임으로
            </Link>
          </div>
        )}
        {!error && !data && <div className="m-4 h-40 bg-white rounded-2xl shadow-card animate-pulse" />}

        {data && data.inquiries.length === 0 && (
          <div className="m-4 py-12 px-4 text-center bg-white rounded-2xl shadow-card">
            <MessagesSquare className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-600">아직 받은 문의가 없어요.</p>
            <p className="mt-1 text-[13px] text-gray-500">
              가입을 고민하는 분이 동호회 카드의 &lsquo;문의하기&rsquo;로 보낸 글이 여기에 모여요.
            </p>
          </div>
        )}
        {data && data.inquiries.length > 0 && (
          <>
            <p className="mx-4 mt-4 text-[13px] text-gray-500">
              {data.needs_reply_count > 0 ? (
                <>
                  답변을 기다리는 문의가 <b className="text-red-500">{data.needs_reply_count}개</b> 있어요.
                </>
              ) : (
                '모든 문의에 답했어요.'
              )}
            </p>
            <ul className="m-4 mt-3 space-y-2" aria-label="받은 문의">
              {data.inquiries.map((q) => (
                <InquiryRow key={q.id} inquiry={q} clubId={clubId} />
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
