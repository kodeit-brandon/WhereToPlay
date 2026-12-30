import { useEffect, useState } from 'react';
import { MessagesSquare } from 'lucide-react';
import { Link } from 'react-router-dom';
import Badge from '../components/Badge';
import PageHeader from '../components/PageHeader';
import { SportIconTile } from '../components/SportIcon';
import { fetchMyInquiries } from '../api/inquiries';
import { errorMessage } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { formatListTime } from '../utils/chatTimeline';

function InquiryRow({ inquiry }) {
  const { club, last_message: last } = inquiry;
  return (
    <li>
      <Link
        to={`/clubs/${club.id}/inquiry`}
        state={{ clubName: club.name }}
        className="flex items-center gap-3 p-4 bg-white rounded-2xl shadow-card hover:bg-gray-50 transition-colors"
      >
        <SportIconTile name={club.sport} className="w-11 h-11 rounded-xl" iconClassName="w-5 h-5" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[15px] font-bold text-gray-900 truncate">{club.name}</h2>
            {inquiry.has_new_reply && <Badge className="bg-red-50 text-red-500">새 답변</Badge>}
            {inquiry.closed && <Badge className="bg-gray-100 text-gray-500">가입함</Badge>}
          </div>
          <p className="mt-0.5 text-[13px] text-gray-500 truncate">
            {last.from === 'inquirer' ? '나: ' : ''}
            {last.content}
          </p>
        </div>
        <span className="shrink-0 self-start text-[11px] text-gray-400">{formatListTime(last.created_at)}</span>
      </Link>
    </li>
  );
}

/** 내가 동호회에 보낸 가입 전 문의 목록 */
export default function MyInquiries() {
  const { logout } = useAuth();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetchMyInquiries()
      .then((res) => !cancelled && setList(res.inquiries))
      .catch((err) => {
        if (cancelled) return;
        if (err?.response?.status === 401) logout();
        else setError(errorMessage(err, '문의를 불러오지 못했어요.'));
      });
    return () => {
      cancelled = true;
    };
  }, [logout]);

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="mx-auto max-w-[480px] min-h-screen bg-gray-50 pb-10 shadow-xl">
        <PageHeader title="내 문의" back fallback="/my" />
        {error && <p className="m-4 p-4 rounded-2xl bg-red-50 text-sm text-red-600">{error}</p>}
        {!error && !list && <div className="m-4 h-40 bg-white rounded-2xl shadow-card animate-pulse" />}
        {list && list.length === 0 && (
          <div className="m-4 py-12 text-center bg-white rounded-2xl shadow-card">
            <MessagesSquare className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-500">아직 보낸 문의가 없어요.</p>
            <Link to="/explore" className="mt-3 inline-block text-sm font-bold text-brand-600">
              동호회 찾아보기 ›
            </Link>
          </div>
        )}
        {list && list.length > 0 && (
          <ul className="m-4 space-y-2" aria-label="내 문의">
            {list.map((q) => (
              <InquiryRow key={q.id} inquiry={q} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
