/**
 * 앱 공통 아이콘 — lucide-react 를 기존 이름 그대로 감싼다.
 * (기존 화면은 import 만 바꾸지 않고 그대로 쓰고, 새 화면은 lucide-react 를 직접 써도 된다)
 * 장식용이므로 기본으로 aria-hidden. 버튼에는 aria-label 을 따로 붙인다.
 */
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  House,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  UserRound,
  Users,
} from 'lucide-react';

const wrap = (Icon, defaultClass) =>
  function AppIcon({ className = defaultClass, filled, strokeWidth, ...rest }) {
    return (
      <Icon
        className={className}
        // 활성 탭 등 강조 상태는 채우기 대신 굵은 선으로 표현
        strokeWidth={strokeWidth ?? (filled ? 2.4 : 2)}
        aria-hidden="true"
        focusable="false"
        {...rest}
      />
    );
  };

export const BellIcon = wrap(Bell, 'w-6 h-6');
export const SearchIcon = wrap(Search, 'w-6 h-6');
export const ChevronDownIcon = wrap(ChevronDown, 'w-4 h-4');
export const ChevronRightIcon = wrap(ChevronRight, 'w-4 h-4');
export const ChevronLeftIcon = wrap(ChevronLeft, 'w-6 h-6');
export const HomeIcon = wrap(House, 'w-6 h-6');
export const UsersIcon = wrap(Users, 'w-6 h-6');
export const ChatIcon = wrap(MessageCircle, 'w-6 h-6');
export const UserIcon = wrap(UserRound, 'w-6 h-6');
export const PinIcon = wrap(MapPin, 'w-3.5 h-3.5');
export const ClockIcon = wrap(Clock, 'w-3.5 h-3.5');
export const PhoneIcon = wrap(Phone, 'w-3.5 h-3.5');
