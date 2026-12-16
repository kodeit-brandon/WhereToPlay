-- 002. 한 장소에 여러 종목 + 중복 방지용 출처 칸
--
-- 1) venue_sports: 장소-종목 연결 표. 한 체육관에서 배드민턴·농구를 같이 하는 경우처럼
--    장소 하나에 종목을 여러 개 둘 수 있다.
--    venues.sport 는 '대표 종목'으로 그대로 둔다(지도 핀 아이콘·예전 화면용). 대표 종목은 항상
--    venue_sports 에도 들어 있게 아래 트리거가 맞춘다.
--    종목명은 sports.name 을 따르고, 관리자가 종목 이름을 바꾸면 ON UPDATE CASCADE 로 같이 바뀐다.
-- 2) venues.source / venues.source_id: 장소를 어디서 가져왔는지(예: 'public_facility_open', 'sports_facility_biz')와
--    그 데이터의 원래 번호. 같은 데이터를 다시 가져와도 같은 장소가 두 번 생기지 않게 (source, source_id) 를 유일하게 둔다.
--    사용자가 제보한 장소·샘플 데이터는 둘 다 NULL.

CREATE TABLE venue_sports (
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  sport    TEXT    NOT NULL REFERENCES sports(name) ON UPDATE CASCADE,
  PRIMARY KEY (venue_id, sport)
);
CREATE INDEX idx_venue_sports_sport ON venue_sports(sport, venue_id);

-- 기존 장소의 대표 종목을 연결 표로 옮긴다 (sports 에 없는 종목명은 옮기지 않는다)
INSERT INTO venue_sports (venue_id, sport)
SELECT v.id, v.sport FROM venues v JOIN sports s ON s.name = v.sport
ON CONFLICT DO NOTHING;

-- 대표 종목(venues.sport)이 생기거나 바뀌면 연결 표도 맞춘다.
-- 바뀔 때는 예전 대표 종목 줄을 지우고 새 대표 종목을 넣는다 (추가 종목 줄은 그대로).
CREATE FUNCTION venues_sync_main_sport() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.sport IS DISTINCT FROM NEW.sport THEN
    DELETE FROM venue_sports WHERE venue_id = NEW.id AND sport = OLD.sport;
  END IF;
  IF TG_OP = 'INSERT' OR OLD.sport IS DISTINCT FROM NEW.sport THEN
    INSERT INTO venue_sports (venue_id, sport) VALUES (NEW.id, NEW.sport) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_venues_sync_main_sport
AFTER INSERT OR UPDATE OF sport ON venues
FOR EACH ROW EXECUTE FUNCTION venues_sync_main_sport();

ALTER TABLE venues
  ADD COLUMN source    TEXT,
  ADD COLUMN source_id TEXT,
  ADD CONSTRAINT venues_source_id_needs_source CHECK (source_id IS NULL OR source IS NOT NULL),
  ADD CONSTRAINT venues_source_unique UNIQUE (source, source_id);
