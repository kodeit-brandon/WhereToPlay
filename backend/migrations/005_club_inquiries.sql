-- 005. 가입 전 문의: 비회원과 동호회 운영진의 문의방 (2026-12-23, 1차 서버)
--
-- 기존 채팅방(chat_rooms)·메시지(messages) 테이블을 함께 쓴다. 방 종류에 'inquiry' 를 더한다.
--   inquiry: club_id(문의받는 동호회) + inquirer_id(문의한 사람). 한 사람은 한 동호회에 문의방 하나만 둔다.
--            운영진 쪽은 특정 사람이 아니라 '동호회'다. 볼 수 있는 운영진은 요청할 때마다 권한으로 확인하므로
--            회장이 바뀌거나 운영진이 나가도 문의가 이어진다.
-- 회장 한 명과의 1:1 방(direct)으로 하지 않은 이유: 회장이 바뀌면 문의가 끊기고, 다른 운영진이 대신 답할 수 없다.
--
-- inquirer_read_id: 문의한 사람이 여기까지 읽었다(messages.id). 새 답변이 왔는지 표시하는 데 쓴다.
--   운영진 쪽은 여러 명이 함께 보므로 읽음 대신 '마지막 메시지가 문의한 사람의 것인지'로 답변 필요를 정한다.
--
-- 지금까지 club_id 는 UNIQUE(동호회 단체방 하나)였다. 문의방은 동호회에 여러 개라 단체방에만 걸리는 UNIQUE 로 바꾼다.

ALTER TABLE chat_rooms
  ADD COLUMN inquirer_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
  ADD COLUMN inquirer_read_id INTEGER;

ALTER TABLE chat_rooms
  DROP CONSTRAINT chat_rooms_type_check,
  DROP CONSTRAINT chat_rooms_check,
  DROP CONSTRAINT chat_rooms_club_id_key;

ALTER TABLE chat_rooms
  ADD CONSTRAINT chat_rooms_type_check CHECK (type IN ('direct', 'club', 'inquiry')),
  ADD CONSTRAINT chat_rooms_check CHECK (
    (type = 'club'    AND club_id IS NOT NULL AND user_a_id IS NULL AND user_b_id IS NULL AND inquirer_id IS NULL) OR
    (type = 'inquiry' AND club_id IS NOT NULL AND user_a_id IS NULL AND user_b_id IS NULL AND inquirer_id IS NOT NULL) OR
    (type = 'direct'  AND club_id IS NULL AND inquirer_id IS NULL
                      AND user_a_id IS NOT NULL AND user_b_id IS NOT NULL AND user_a_id < user_b_id)
  );

CREATE UNIQUE INDEX idx_chat_rooms_club ON chat_rooms(club_id) WHERE type = 'club';
CREATE UNIQUE INDEX idx_chat_rooms_inquiry ON chat_rooms(club_id, inquirer_id) WHERE type = 'inquiry';
CREATE INDEX idx_chat_rooms_inquirer ON chat_rooms(inquirer_id) WHERE type = 'inquiry';
