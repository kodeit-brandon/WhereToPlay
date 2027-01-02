-- 006. 운영진이 확정한 게스트를 취소한 시각 (2027-01-02)
--
-- 확정을 취소하면 schedule_guests.status 는 'rejected'(운영진이 받지 않음, 다시 신청할 수 없음)가 되고 removed_at 이 채워진다.
--   removed_at 이 NULL 인 rejected: 승인 대기에서 거절한 신청
--   removed_at 이 있는 rejected:    확정됐다가 운영진이 취소한 게스트
-- 둘을 나누는 이유: 확정된 사람은 올 준비를 하고 있으므로 게스트 안내 화면과 내 일정에 '확정 취소됨'을 따로 보여 줘야 한다.
-- 상태 값을 새로 더하지 않아, 인원을 세거나 신청을 막는 기존 쿼리는 그대로 맞다.

ALTER TABLE schedule_guests ADD COLUMN removed_at TIMESTAMP(0);
