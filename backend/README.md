# WhereToPlay 백엔드

Express + PostgreSQL + socket.io. 프론트엔드 실행 방법은 `../frontend/README.md` 를 본다.

## 처음 한 번: Mac 에서 개발 환경 준비

1. **PostgreSQL 설치·실행** (둘 중 하나)
   - Homebrew: `brew install postgresql@16` → `brew services start postgresql@16`
   - 또는 [Postgres.app](https://postgresapp.com) 을 설치하고 Initialize 를 누른다.
   - 확인: `psql -d postgres -c 'select version()'` 이 버전을 보여 주면 된다.
2. **환경 변수 파일**
   ```bash
   cd backend
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # 나온 값을 .env 의 JWT_SECRET 에
   ```
   `DATABASE_URL` 은 기본값(`postgres://localhost:5432/wheretoplay`) 그대로 두면 된다.
   비밀번호를 정해 둔 PostgreSQL 이면 `postgres://사용자:비밀번호@localhost:5432/wheretoplay` 로 바꾼다.
3. **패키지 설치와 샘플 DB 만들기**
   ```bash
   npm install
   npm run setup-db   # DB가 없으면 만들고, 테이블을 새로 만든 뒤 샘플 데이터를 넣는다
   ```

## 실행

```bash
npm start            # http://localhost:5001
```

샘플 계정: `minsu@test.com` / `password123`, 최고 관리자: `admin@test.com` / `password123`

## 자주 쓰는 명령

| 명령 | 하는 일 |
| --- | --- |
| `npm run setup-db` | 앱 테이블을 모두 지우고 새로 만든 뒤 샘플 데이터를 넣는다 (개발 DB 초기화) |
| `npm run db:migrate` | 데이터는 그대로 두고, 아직 적용하지 않은 테이블 변경(`migrations/*.sql`)만 적용한다 |
| `npm run import:facilities -- <CSV> [--apply]` | 공공 데이터 체육시설 CSV 를 세어 보거나(기본) 장소로 넣는다(`--apply`). 아래 '체육시설 가져오기' |
| `npm test` | 테스트. 파일마다 임시 DB(`wtp_test_...`)를 만들었다가 지운다 (개발 DB는 건드리지 않는다) |

서버를 띄울 때 적용하지 않은 마이그레이션이 있으면 서버가 안내 문구를 보여 주고 멈춘다. 그때는 `npm run db:migrate` 를 실행한다.

## 체육시설 가져오기 (공공 데이터)

전국의 공공 체육시설을 장소(지도에 보이는 승인된 장소)로 미리 넣는다. 원본 CSV 는 저장소에 넣지 않는다.

1. **파일 받기**: 공공데이터포털(data.go.kr)에서 아래 이름으로 검색해 CSV 를 내려받는다.
   - `전국공공시설개방정보표준데이터`: 지자체가 개방하는 공공시설. 위도·경도가 들어 있다. 지금 넣는 장소는 거의 이 파일에서 나온다.
   - `생활_등록체육시설업` (행정안전부 지방행정 인허가 데이터): 골프장·스키장 같은 큰 시설이라 지금 6개 종목에 맞는 곳은 거의 없다. 좌표(EPSG:5174)는 스크립트가 위도·경도로 바꾼다.
   - 파일은 보통 CP949(EUC-KR) 인코딩이다. 그대로 넣으면 된다 (UTF-8 도 된다).
2. **세어 보기** (DB 를 바꾸지 않는다): 몇 줄이 어떤 종목으로 들어가는지, 무엇을 뺐는지 보여 준다.
   ```bash
   npm run import:facilities -- ~/Downloads/전국공공시설개방정보표준데이터.csv
   ```
3. **넣기**: `.env` 의 `DATABASE_URL` DB 에 넣는다. 먼저 `npm run setup-db` 나 `npm run db:migrate` 로 표가 최신이어야 한다.
   ```bash
   npm run import:facilities -- ~/Downloads/전국공공시설개방정보표준데이터.csv --apply
   ```

- 같은 파일을 다시 넣어도 장소가 두 번 생기지 않는다(`venues.source` + `source_id`). 이미 있는 장소는 이름·주소·좌표·전화·설명만 새 값으로 바뀌고, 관리자가 바꾼 대표 종목과 승인 상태는 그대로 둔다.
- 어떤 시설 유형을 어떤 종목으로 볼지는 `lib/facilityImport.js` 의 표(`TYPE_SPORTS`, `NAME_KEYWORDS` 등)에서 정한다. 규칙을 바꾸면 세어 보기로 결과를 먼저 확인한다.
- `npm run setup-db` 는 표를 모두 지우므로, 그 뒤에는 가져오기를 다시 실행해야 한다.

## DB 구조 바꾸기 (마이그레이션)

- 테이블 정의는 `migrations/` 의 SQL 파일이 기준이다. 이름 순서대로 한 번씩 적용되고, 적용한 파일은 `schema_migrations` 표에 기록된다.
- 이미 적용한 파일은 고치지 않는다. 바꿀 내용은 다음 번호의 새 파일(예: `003_xxx.sql`)로 더한다.
- 샘플 데이터는 `setup_db.js` 에 있다.

## SQLite 에서 옮겨 오면서 정한 것 (2026-12-16)

- 예전 `wheretoplay.db`(SQLite) 파일은 더 이상 쓰지 않는다. 그 안의 데이터는 옮기지 않았다. 개발 데이터는 `npm run setup-db` 로 다시 만든다.
- API 응답 모양은 그대로다. 시각은 예전처럼 `'YYYY-MM-DD HH:MM:SS'` 문자열로 나간다. 일정·채팅 시각은 현지 시각, `created_at` 은 UTC.
- 검색(장소·동호회·관리자 목록)은 예전 SQLite 처럼 영문 대소문자를 구분하지 않는다(`ILIKE`).
- 위치 검색 확장(PostGIS)은 쓰지 않았다. 지도 영역 검색은 위도·경도 범위 조건과 인덱스로 충분하고, PostGIS 를 쓰면 Mac·서버마다 확장 설치가 하나 더 필요해서다. 반경 검색·거리순 정렬을 DB에서 해야 할 때 다시 검토한다.
