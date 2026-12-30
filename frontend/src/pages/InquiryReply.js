import { useCallback, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import InquiryRoom from '../components/InquiryRoom';
import { fetchInquiryMessages } from '../api/inquiries';

/** 받은 문의에 답하는 대화 (회장·회원 관리 권한이 있는 운영진용) */
export default function InquiryReply() {
  const { inquiryId } = useParams();
  const location = useLocation();
  const [myOwn, setMyOwn] = useState(null); // 내가 보낸 문의를 이 주소로 열었으면 그 동호회 id

  const open = useCallback(async () => {
    const res = await fetchInquiryMessages(inquiryId);
    if (res.my_side === 'inquirer') setMyOwn(res.inquiry.club.id);
    return res;
  }, [inquiryId]);

  if (myOwn) return <Navigate to={`/clubs/${myOwn}/inquiry`} replace />;

  const clubId = location.state?.clubId;
  return (
    <InquiryRoom
      side="staff"
      open={open}
      title={(inquiry) => (inquiry?.inquirer ? `${inquiry.inquirer.nickname}님의 문의` : '받은 문의')}
      fallback={clubId ? `/clubs/${clubId}/inquiries` : '/my-clubs'}
      placeholder="답변을 입력하세요"
      inputLabel="답변 입력"
      sendLabel="답변 보내기"
      sendFailText="답변을 보내지 못했어요. 다시 보내 주세요."
      errorLink={{ to: '/my-clubs', label: '내 모임으로' }}
      notice={(inquiry) =>
        inquiry.member_status === 'pending' && (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-orange-50 text-[13px] text-orange-700">
            <span className="flex-1">가입 신청도 하고 승인을 기다리는 분이에요.</span>
            <Link to={`/clubs/${inquiry.club.id}/manage`} className="shrink-0 font-bold">
              가입 신청 보기 ›
            </Link>
          </div>
        )
      }
      blockedLink={(inquiry) =>
        inquiry?.closed && (
          <Link to={`/clubs/${inquiry.club.id}/chat`} className="block mt-1 font-bold text-brand-600">
            동호회 채팅으로 가기 ›
          </Link>
        )
      }
    />
  );
}
