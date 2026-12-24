import { X } from 'lucide-react';
import Avatar from './Avatar';
import { formatClock } from '../utils/chatTimeline';

/** 대화 말풍선 — 동호회 단체 채팅(ClubChat)과 가입 전 문의(ClubInquiry)가 함께 쓴다 */
export function DayDivider({ label }) {
  return (
    <li className="flex items-center gap-3 my-4 text-[11px] text-gray-400">
      <span className="flex-1 h-px bg-gray-100" />
      {label}
      <span className="flex-1 h-px bg-gray-100" />
    </li>
  );
}

export function SystemMessage({ message }) {
  return (
    <li className="flex justify-center py-1">
      <span className="px-3 py-1 rounded-full bg-gray-100 text-[12px] text-gray-500">{message.content}</span>
    </li>
  );
}

export function MyBubble({ message, showTime, onRetry, onDiscard }) {
  return (
    <li className={`flex justify-end items-end gap-1.5 ${showTime ? 'mb-2' : 'mb-0.5'}`}>
      <div className="flex flex-col items-end text-[11px] text-gray-400 shrink-0">
        {message.failed ? (
          <span className="flex gap-1">
            <button type="button" onClick={() => onRetry(message)} className="text-red-500 font-bold">
              다시 보내기
            </button>
            <button type="button" onClick={() => onDiscard(message)} aria-label="보내지 못한 메시지 삭제" className="hover:text-gray-600">
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </span>
        ) : message.pending ? (
          <span>보내는 중…</span>
        ) : (
          showTime && <span>{formatClock(message.created_at)}</span>
        )}
      </div>
      <p
        className={`max-w-[70%] px-3.5 py-2 rounded-2xl rounded-br-md text-[15px] leading-snug whitespace-pre-wrap break-words
          ${message.failed ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-brand-500 text-white'}
          ${message.pending ? 'opacity-70' : ''}`}
      >
        {message.content}
      </p>
    </li>
  );
}

export function OtherBubble({ message, showProfile, showTime }) {
  return (
    <li className={`flex items-start gap-2 ${showTime ? 'mb-2' : 'mb-0.5'}`}>
      <div className="w-9 shrink-0">
        {showProfile && <Avatar src={message.sender.profile_image} name={message.sender.nickname} size="w-9 h-9 text-sm" />}
      </div>
      <div className="min-w-0 max-w-[75%]">
        {showProfile && <p className="mb-1 text-xs font-bold text-gray-600">{message.sender.nickname}</p>}
        <div className="flex items-end gap-1.5">
          <p className="px-3.5 py-2 rounded-2xl rounded-tl-md bg-gray-100 text-gray-900 text-[15px] leading-snug whitespace-pre-wrap break-words">
            {message.content}
          </p>
          {showTime && <span className="shrink-0 text-[11px] text-gray-400">{formatClock(message.created_at)}</span>}
        </div>
      </div>
    </li>
  );
}
