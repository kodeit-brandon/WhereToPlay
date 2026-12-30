import { useCallback, useState } from 'react';
import { MessagesSquare } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import InquiryRoom from '../components/InquiryRoom';
import { fetchInquiryMessages, fetchMyClubInquiry, markInquiryRead, startInquiry } from '../api/inquiries';

const EMPTY = (
  <div className="py-16 text-center">
    <MessagesSquare className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
    <p className="mt-3 text-sm font-bold text-gray-700">가입 전에 궁금한 점을 물어보세요</p>
    <p className="mt-1 text-[13px] text-gray-500">
      회장과 회원을 관리하는 운영진이 함께 보고 답해요.
      <br />
      답변은 마이페이지의 &lsquo;내 문의&rsquo;에서도 볼 수 있어요.
    </p>
  </div>
);

/** 새 답변이 화면에 보였으면 읽음으로 표시한다. 실패해도 다음 확인 때 다시 표시한다 */
const markSeen = (inquiry, last) => {
  if (inquiry.has_new_reply) markInquiryRead(inquiry.id, last.id).catch(() => {});
};

/** 가입 전 문의 대화 (문의하는 사람용). 한 동호회에 문의방은 하나라서 동호회 id 로 연다 */
export default function ClubInquiry() {
  const { clubId } = useParams();
  const location = useLocation();
  const [info, setInfo] = useState(null); // 서버가 준 동호회 이름과 내가 회원인지

  const open = useCallback(async () => {
    const mine = await fetchMyClubInquiry(clubId);
    setInfo({ name: mine.club?.name, isMember: Boolean(mine.is_member) });
    return mine.inquiry ? fetchInquiryMessages(mine.inquiry.id) : mine;
  }, [clubId]);
  const start = useCallback((content) => startInquiry(clubId, content), [clubId]);

  // 첫 문의 전에는 문의방이 없어서 동호회 이름을 따로 받는다. 받기 전에는 들어온 화면이 넘겨준 이름을 쓴다
  const title = (inquiry) => {
    const name = inquiry?.club?.name || info?.name || location.state?.clubName;
    return name ? `${name} 문의` : '동호회 문의';
  };

  return (
    <InquiryRoom
      side="inquirer"
      open={open}
      start={start}
      onSeen={markSeen}
      title={title}
      fallback="/my/inquiries"
      empty={info?.isMember ? null : EMPTY}
      placeholder="예) 초보도 가입할 수 있나요?"
      inputLabel="문의 내용 입력"
      sendLabel="문의 보내기"
      sendFailText="문의를 보내지 못했어요. 다시 보내 주세요."
      errorLink={{ to: '/explore', label: '동호회 찾아보기' }}
      blockedLink={(inquiry) =>
        (inquiry ? inquiry.closed : info?.isMember) && (
          <Link to={`/clubs/${clubId}/chat`} className="block mt-1 font-bold text-brand-600">
            동호회 채팅으로 가기 ›
          </Link>
        )
      }
    />
  );
}
