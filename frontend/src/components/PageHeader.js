import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

/** 고정 헤더. back=true면 왼쪽에 뒤로가기 버튼, right 로 오른쪽 액션을 넣을 수 있다 */
export default function PageHeader({ title, back = false, fallback = '/', right = null }) {
  const navigate = useNavigate();
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(fallback));
  return (
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-gray-200">
      <div className="relative flex items-center justify-center h-14 px-2">
        {back && (
          <button
            type="button"
            onClick={goBack}
            aria-label="뒤로가기"
            className="absolute left-1.5 p-2 rounded-xl text-gray-900 hover:bg-gray-100 transition-colors"
          >
            <ChevronLeft className="w-6 h-6" aria-hidden="true" />
          </button>
        )}
        <h1 className="px-12 text-[17px] font-bold text-gray-900 truncate">{title}</h1>
        {right && <div className="absolute right-2">{right}</div>}
      </div>
    </header>
  );
}
