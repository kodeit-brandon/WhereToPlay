# 자동 개선 작업 로그

최신 기록이 맨 위에 온다. 작업 규칙은 `RULES.md`를 본다.

## 2026-12-28
- 한 일: 새 기능 없이, 아직 다시 보지 않은 기능(장소 화면·관리자 장소·체육시설 가져오기·활동 지표·가입·동호회 채팅·장소 직접 등록)을 검토해 버그 7가지를 고쳤다. 월요일이라 `WEEKLY.md` 에 주간 요약도 더했다. **정식 테스트를 돌리지 못해 auto-dev 에는 이 로그와 주간 요약만 올렸다.** 코드는 `claude/wheretoplay-night-1228-rqnskh` 브랜치에 있고(4dfd880), 2026-12-27 의 `claude/project-thread-bgun42`(가입 전 문의 화면, 버그 수정 7가지)를 모두 포함한다.
  - 고친 버그(모두 지금 auto-dev, 그러니까 PR #2 에도 있다. 2026-12-27 의 7가지와는 다른 것이다):
    1. 장소 화면의 '○○동에서 1.2km' 가 한 번도 보이지 않았다. `GET /api/venues/:venueId/clubs` 가 위도·경도를 주지 않았다.
    2. 관리자 장소 목록이 500곳까지만 오고 검색도 그 안에서만 했다. 체육시설을 넣은 DB(승인 1,499곳)에서는 999곳을 찾을 수 없었다. 이제 서버에서 검색하고, 일부만 보일 때는 안내한다. 검색어는 제보자 닉네임도 찾는다.
    3. 관리자가 대표 종목만 바꿔도(배드민턴·농구를 하는 체육관을 농구로) 예전 종목이 장소에서 사라져 검색에서 빠졌다. 이미 하는 종목으로 바꾸면 둘 다 남는다. 하지 않던 종목으로 바꾸면 예전처럼 바뀐다.
    4. 이름이 30자를 넘는 가져온 장소(실제 파일에 2곳)는 관리자가 전화번호만 고쳐도 저장되지 않았다. 관리자는 이름 60자·주소 200자까지(가져오기와 같은 한도). 사용자 제보는 그대로 30자·100자.
    5. 탈퇴했다가 다시 가입 신청하면 신청일이 처음 신청한 날로 남아, 가입 대기 목록에서 먼저 신청한 사람보다 위에 나왔다.
    6. 동호회 채팅이 끊긴 동안 메시지가 50개 넘게 쌓이면, 다시 연결됐을 때 중간이 빠진 채 이어 붙고 빠진 부분을 볼 방법이 없었다. 이제 최신부터 다시 보여 주고 앞부분은 '이전 대화 더보기'로 이어진다.
    7. 동호회 만들기에서 지도에 위치를 찍고 '목록에서 고르기' 탭에 다녀오면, 위치와 주소가 말없이 잠실로 바뀌었다. 그대로 제출하면 다른 동네의 장소로 등록된다.
  - 버그를 찾지 못한 곳: 활동 지표 계산, 체육시설 CSV 읽기·좌표 변환·다시 넣기(실제 파일로 1,493곳 확인), 회장 위임·직책·내보내기, 장소 고르기.
- 이유: 테스트하지 못한 코드 위에 새 기능을 얹지 않고, 브랜든이 PR #2 를 머지하기 전에 쓰게 될 화면을 점검했다.
- 변경 파일: auto-dev 는 이 로그와 docs/autodev/WEEKLY.md. 브랜치는 backend/server.js, backend/routes/venues.js·admin.js, backend/lib/venues.js, frontend/src/pages/ClubChat.js·ClubCreate.js, frontend/src/components/LocationPicker.js, frontend/src/admin/AdminVenues.js, frontend/src/api/admin.js 와 테스트 5개 파일
- 테스트: 정식 Jest 는 돌리지 못함(`npm ci` 허락 대기). 새 테스트는 서버 6개, 화면 3개. 7가지 모두 고치기 전 코드와 auto-dev 코드에서 실패하는 것을 확인한 뒤 고쳤다. 설치 없는 임시 실행기(저장소에 넣지 않음) 결과:
  - 서버 523/525 (임시 PostgreSQL). 못 돌린 2개는 소켓 테스트다.
  - 화면 App.test.js 176/176, utils 29/29.
  - 못 한 것: 정식 Jest, 진짜 React, 빌드, 소켓, 실제 카카오맵, 실제 브라우저 화면.
- 로컬에서 할 일: 새 마이그레이션 없음. 005 를 아직 안 했다면 `cd backend && npm run db:migrate`.
- 다음 할 일:
  1. 이어받을 브랜치는 `claude/wheretoplay-night-1228-rqnskh`(맨 위 커밋은 4dfd880 에 auto-dev 로그를 합친 것)이다. 패키지 설치 허락이 있으면 여기서 `npm ci`, 백엔드·프론트엔드 테스트, 빌드를 돌리고, 통과하면 auto-dev 에 합치고 '가입 전 문의' 체크박스를 `[x]` 로 바꾼다. `bgun42`·`ijqt3j`·`0b2kqo`·`ertciu` 는 따로 합치지 않아도 된다.
  2. 허락이 아직 없으면 새 기능을 얹지 않는다.
- 결정 필요:
  - 밤 작업이 작업용 클라우드에서 `npm ci` 로 프로젝트 패키지를 설치해도 되는지 (2026-12-24 부터 대기).
- 제안:
  - 가져온 체육시설에 이름이 같고 100m 안에 있는 쌍이 33개 있다(같은 시설을 두 기관이 올렸거나 주소 표기가 다르다. 예: 광양축구전용구장). 지도에 핀이 두 개로 보인다. 가져오기에서 합치려면 이미 넣은 장소를 지우거나 합쳐야 하고 동호회가 붙어 있을 수도 있어 고치지 않았다. 출시 전에 관리자 화면의 '중복 장소 합치기'로 하면 좋겠다.
  - 관리자 장소 수정 화면에는 종목을 여러 개 고르는 칸이 아직 없다(API 는 있음). 가져온 장소의 종목이 틀렸을 때 필요하다.
  - 장소 직접 등록의 지도가 늘 잠실에서 시작한다. 전국 서비스이니 설정한 동네에서 시작하는 편이 맞다.

## 2026-12-27
- 한 일: 새 기능 없이 최근 기능(반복 일정, 게스트 필요, 조건 검색)을 검토해 버그 7가지를 고쳤다. **정식 테스트를 돌리지 못해 auto-dev 에는 이 로그만 올렸다.** 코드는 `claude/project-thread-bgun42` 브랜치에 있고(1b732f7), 가입 전 문의 화면(12-24~12-26, `claude/project-thread-ijqt3j`)을 모두 포함한다.
  - 임시 실행기에서 늘 실패하던 화면 테스트 3개의 원인: 셋 다 앱 버그가 아니라 임시 실행기 한계였다. 실행기를 고치니 auto-dev 코드에서도 통과한다.
    - '원형 현재 위치 버튼': 실행기가 지도가 직접 붙인 요소(내 위치 점)를 다시 그릴 때 지웠다. 진짜 React 는 자기가 만든 요소만 지운다.
    - '이름 변경은 장소가 있으면 확인창': 실행기가 `getByLabelText` 의 `selector` 옵션을 무시했다.
    - '일정이 많으면 3개만': 테스트 자료의 날짜 순서가 섞여 같은 달 묶음이 두 번 생겼고(React key 겹침), 실행기는 이것을 오류로 봤다. 서버는 늘 날짜순으로 주므로 앱에서는 생기지 않는다. 테스트 자료를 날짜순으로 고쳤다.
  - 고친 버그(모두 지금 auto-dev, 그러니까 PR #2 에도 있다):
    1. 참석 투표가 동시에 몰리면 정원을 넘었다(정원 2명에 4명까지 들어가는 것을 재현). 게스트 승인도 같았다. PostgreSQL 에서는 확인과 저장을 한 문장으로 해도 동시에 온 요청끼리 서로를 못 본다. 일정 줄을 먼저 잠근다(`FOR UPDATE`).
    2. 게스트로 확정된 사람이 동호회 회원이 되어 투표하면 두 자리로 셌다. 이제 투표하면 게스트 신청은 취소된다. 정원이 찼어도 자기 자리로는 참석할 수 있다(`can_attend`).
    3. 다가오는 일정이 30개까지만 나와, 평일 매일 반복(8주 40개)이면 마지막 10개가 안 보였다. 300개까지 준다. 주 2회 반복 하나(16개)는 문제가 없었다.
    4. 반복을 등록하는 순간 다른 회원이 일정을 열면 "해당 요일이 없어요"로 실패할 수 있었다.
    5. 조건 검색이 '토요일 3시간'·'토·일 3시간'·'화 7~9 월 8~10' 의 요일과 '초보자~고수'·'중급자 이상'·'초보는 사절' 의 실력을 잘못 읽었다.
    6. 일정 양식에서 '반복'을 먼저 누르고 모임 날짜를 바꾸면 요일이 예전 날짜(내일)에 남아, 원하지 않은 요일까지 만들어질 수 있었다. 직접 고르기 전까지는 요일·끝나는 날이 날짜를 따라간다.
    7. 느린 통신에서 일정 창을 닫고 다른 일정을 열면, 늦게 온 앞 일정이 창에 보인 채 투표는 지금 연 일정에 들어갈 수 있었다.
- 이유: 테스트하지 못한 코드가 쌓여 새 기능을 얹지 않고, 브랜든이 곧 Mac 에서 써 볼 코드를 점검했다.
- 변경 파일: auto-dev 는 이 로그만. 브랜치는 backend/routes/schedules.js·scheduleGuests.js, backend/lib/schedules.js·clubFilter.js, backend/server.js, frontend/src/pages/ClubDetail.js·ScheduleForm.js, frontend/src/components/ScheduleSheet.js 와 테스트 4개 파일
- 테스트: 정식 Jest 는 돌리지 못함(`npm ci` 허락 대기). 새 테스트는 서버 17개, 화면 3개이고, 고치기 전 코드에서 버그 7가지를 테스트로 재현한 뒤 고쳤다. 설치 없는 임시 실행기(저장소에 넣지 않음) 결과:
  - 서버 517/519 (임시 PostgreSQL). 못 돌린 2개는 소켓 테스트다.
  - 화면 App.test.js 173/173, utils 29/29.
  - 못 한 것: 정식 Jest, 진짜 React, 빌드, 소켓, 실제 브라우저 화면.
- 로컬에서 할 일: 새 마이그레이션 없음. 005 를 아직 안 했다면 `cd backend && npm run db:migrate`.
- 다음 할 일:
  1. 패키지 설치 허락이 있으면 `claude/project-thread-bgun42` 에서 `npm ci`, 백엔드·프론트엔드 테스트, 빌드를 돌리고, 통과하면 auto-dev 에 합치고 '가입 전 문의' 체크박스를 `[x]` 로 바꾼다. `ijqt3j`·`0b2kqo`·`ertciu` 는 따로 합치지 않아도 된다.
  2. 허락이 아직 없으면 새 기능을 얹지 않는다.
- 결정 필요:
  - 밤 작업이 작업용 클라우드에서 `npm ci` 로 프로젝트 패키지를 설치해도 되는지 (2026-12-24 부터 대기).
- 제안:
  - 투표 마감이 지나면 '게스트 필요'를 켜도 신청을 받지 못한다(2026-12-18 기본 규칙). 사람이 모자란 것은 투표가 끝난 뒤에 알게 되는 일이 많으니, 게스트 신청은 모임 시작 전까지 받는 편이 맞아 보인다. 규칙이라 고치지 않았다.
  - 홈 번개 모임은 전국에서 시작이 가까운 20개를 받아 그 안에서 가까운 순으로 고른다. 동호회가 늘면 내 동네 모임이 밀려나므로 출시 전에 `/api/meetups` 에 위치 기준(`near`)을 더하면 좋겠다.
  - 가입 승인의 동호회 정원 확인도 1번과 같은 방식이라 운영진 둘이 같은 순간에 승인하면 한 명 넘을 수 있다. 드문 일이라 이번에는 두었다.
  - 이미 확정한 게스트를 운영진이 취소할 방법이 없다(본인만 취소).

## 2026-12-26
- 한 일: 새 기능 없이, 테스트하지 못한 채 쌓여 있던 가입 전 문의 화면(두 회차 분량)을 문의 서버와 맞춰 검토하고 고쳤다. **정식 Jest·빌드를 돌리지 못해 이번에도 auto-dev 에는 넣지 않았다.** 최신 코드는 `claude/project-thread-ijqt3j` 브랜치의 `90452f6`(그 위에 auto-dev 로그를 합친 `b17fc61`)이고, `claude/project-thread-0b2kqo` 의 커밋을 모두 포함한다. auto-dev 에는 이 로그만 올렸다.
  - 맞는 것을 확인: API 주소·응답 모양, 권한(회장·회원 관리 권한만, 총무·일반 회원·가입 대기자는 목록과 대화 모두 막힘), 답변 없이 5개까지, 읽음 표시, 가입 뒤 읽기만, 동호회 폐쇄.
  - 고친 것:
    1. 로그인하지 않고 '문의하기'를 누른 뒤 로그인하면 첫 문의 화면 제목에 동호회 이름이 없었다. 같은 길로 들어온 동호회 회원은 "동호회 채팅을 이용해 주세요"만 보고 채팅으로 갈 링크가 없었다. `GET /api/clubs/:clubId/inquiries/me` 응답에 `club`·`is_member` 를 더해 해결했다.
    2. '내 문의'(`MyInquiries.js`)에서 로그인이 만료되면 오류 문구만 나왔다. 다른 화면처럼 로그인 화면으로 보낸다.
    3. 2026-12-25 에 쓴 서버 테스트(`inquiry_count`)가 틀려 있었다. 앞 테스트가 7번 동호회 회장을 바꾸는데 예전 회장으로 확인해서, 정식으로 돌렸으면 실패했을 것이다. 앱 코드의 문제는 아니었다.
  - 화면 테스트 5개 추가: 문의한 적 없는 회원 안내, 5개 한도에서 닫혔다가 답변이 오면 다시 열림, 이전 대화 더보기, '내 문의' 빈 목록·로그인 만료, 대화 중 권한 상실·폐쇄.
- 이유: 2026-12-25 의 "다음 할 일" 2번(테스트하지 못한 코드 위에 새 기능을 쌓지 않는다). 패키지 설치 허락은 아직 없다. 체크박스는 아직 `[ ]`.
- 변경 파일: auto-dev 는 이 로그만. 브랜치는 backend/routes/inquiries.js, backend/tests/inquiries.test.js, frontend/src/App.test.js, api/inquiries.js, components/InquiryRoom.js, pages/ClubInquiry.js·InquiryReply.js·MyInquiries.js
- 테스트: 정식 Jest 는 돌리지 못함(`npm ci` 허락 대기). 프로젝트 패키지를 설치하지 않고, 저장소에 넣지 않은 임시 실행기로 확인했다.
  - 서버: 작업용 클라우드에 원래 있던 Express 5.3.0 과 임시 PostgreSQL 로 실제 `server.js` 를 돌렸다(pg·jsonwebtoken·bcrypt·supertest 는 임시로 흉내 냄). 502개 중 500개 통과, 2개는 소켓 채팅 테스트라 돌리지 못했다.
  - 화면: React 를 흉내 낸 실행기로 App.test.js 170개 중 167개 통과(문의 20개, 단체 채팅 7개 모두 통과). 나머지 3개(지도 현재 위치, 내 일정 전체 보기, 종목 이름 변경)는 문의 화면이 없는 auto-dev 코드에서도 같은 실행기로 똑같이 실패한다. utils 테스트 29개 통과.
  - 화면과 서버를 이어서: 로그인부터 문의·답변·읽음·승인·폐쇄까지 26단계 통과.
  - 못 한 것: 정식 Jest, 진짜 React, 빌드, 소켓, 브라우저에서 화면 모양.
- 로컬에서 할 일: 없음. 005 를 아직 안 했다면 `cd backend && npm run db:migrate`.
- 다음 할 일:
  1. 브랜든이 패키지 설치를 허락했으면 `claude/project-thread-ijqt3j` 에서 백엔드·프론트엔드 테스트와 빌드를 돌리고, 통과하면 auto-dev 에 합치고 '가입 전 문의' 체크박스를 `[x]` 로 바꾼다. `0b2kqo`·`ertciu` 브랜치는 따로 합치지 않아도 된다.
  2. 허락이 아직 없으면 이 화면은 더 검토할 것이 많지 않다. 새 기능을 이 위에 쌓지 않는다.
- 결정 필요:
  - 밤 작업이 작업용 클라우드에서 `npm ci` 로 프로젝트 패키지를 설치해도 되는지 (2026-12-24 부터 대기).
- 제안: 동호회 관리의 실력·활동 시간 수정 칸(2026-12-22 제안)은 여전히 답을 기다린다.

## 2026-12-25
- 한 일: 가입 전 문의 2차의 나머지인 운영진 화면을 작성했다. **Jest 테스트를 돌리지 못해 이번에도 auto-dev 에는 넣지 않았다.** 코드는 `claude/project-thread-0b2kqo` 브랜치에 있고(어젯밤 `claude/project-thread-ertciu` 의 커밋을 모두 포함), auto-dev 에는 이 로그만 올렸다.
  - '받은 문의' 목록(`pages/ClubInquiries.js`, `/clubs/:clubId/inquiries`): 답변 필요·가입 대기·회원이 됨 표시, 답변이 필요한 문의가 먼저.
  - 답변 화면(`pages/InquiryReply.js`, `/inquiries/:inquiryId`): 운영진 쪽 글은 오른쪽, 다른 운영진이 보낸 답변에는 이름을 붙인다. 가입 대기 중인 사람이면 가입 신청으로 가는 안내, 회원이 됐으면 입력창 대신 채팅 안내.
  - 동호회 관리(`ClubManage.js`)에 '받은 문의' 줄과 답변 필요 수. 내 모임(`MyClubs.js`)의 관리 버튼 숫자는 가입 대기 + 답변할 문의. 둘 다 회원 관리 권한이 있는 사람에게만.
  - 서버: `GET /api/me/clubs` 에 `inquiry_count` 를 더했다(회원 관리 권한이 없으면 주지 않는다). 새 마이그레이션 없음.
  - 대화 화면을 `components/InquiryRoom.js` 로 모아 문의하는 사람과 운영진이 함께 쓴다. 대화를 보는 중에 권한이 없어지거나 동호회가 폐쇄되면(404) 안내를 보여 준다.
  - 어젯밤 테스트 1개를 고쳤다: 보낸 글이 입력창에 남아 있는 순간 입력창을 말풍선으로 잘못 찾을 수 있었다.
- 이유: 2026-12-24 의 "다음 할 일" 2번. 1번(테스트 후 합치기)은 패키지 설치 허락이 아직 없어 하지 못했다. 체크박스는 아직 `[ ]`.
- 변경 파일: auto-dev 는 이 로그만. 브랜치는 위 파일과 backend/routes/inquiries.js, backend/server.js, backend/tests/inquiries.test.js, frontend/src/App.js, App.test.js, api/inquiries.js, pages/ClubInquiry.js
- 테스트: Jest 는 돌리지 못함(`npm ci` 허락 대기). 새로 쓴 테스트는 화면 7개, 서버 1개. 설치 없이 확인한 것:
  - 화면: React 를 흉내 낸 임시 실행기(저장소에 넣지 않음)로 App.test.js 를 돌렸다. 가입 전 문의 15개와 단체 채팅 7개 통과. 다른 화면 테스트 중 일부는 실행기가 지원하지 않는 기능 때문에 돌지 않지만, auto-dev 코드에서 통과하던 것은 모두 그대로 통과한다. 진짜 React 결과를 대신하지는 못한다.
  - 서버: 임시 PostgreSQL 에 마이그레이션 001~005 를 적용하고, `inquiry_count` SQL 이 받은 문의 목록의 답변 필요 수와 같은지 10가지 상황에서 확인했다. API 를 실제로 띄워 보지는 못했다.
  - 문법·없는 이름·없는 파일 import 검사 통과. 빌드와 브라우저 화면 모양은 확인하지 못했다.
- 로컬에서 할 일: 없음. 005 를 아직 안 했다면 `cd backend && npm run db:migrate`.
- 다음 할 일:
  1. 브랜든이 패키지 설치를 허락했으면 `claude/project-thread-0b2kqo` 에서 백엔드·프론트엔드 테스트와 빌드를 돌리고, 통과하면 auto-dev 에 합치고 '가입 전 문의' 체크박스를 `[x]` 로 바꾼다. `claude/project-thread-ertciu` 는 따로 합치지 않아도 된다.
  2. 허락이 아직 없으면 그 위에 새 기능을 더 쌓지 않는 것을 권한다(테스트하지 못한 코드가 이미 두 회차 분량이다).
- 결정 필요:
  - 밤 작업이 작업용 클라우드에서 `npm ci` 로 프로젝트 패키지를 설치해도 되는지 (2026-12-24 부터 대기).
- 제안: 동호회 관리의 실력·활동 시간 수정 칸(2026-12-22 제안)은 여전히 답을 기다린다.

## 2026-12-24
- 한 일: 가입 전 문의 2차 중 '문의하는 사람' 화면을 작성했다. **테스트를 돌리지 못해 auto-dev 에는 넣지 않았다.** 코드는 `claude/project-thread-ertciu` 브랜치에 있고, auto-dev 에는 이 로그만 올렸다.
  - 테스트를 못 돌린 이유: `npm ci`(프로젝트가 적어 둔 패키지 설치)는 브랜든의 허락이 필요한데, 밤 작업 중에는 물어볼 수 없었다. 이전 회차들은 묻지 않고 설치했다.
  - 동호회 카드(`components/ClubCard.js`): '문의하기' 버튼을 따로 두고 '가입/문의'는 '가입 신청'으로 바꿨다. 모집 마감이면 '문의하기'만, 회원에게는 '문의하기'가 없다. 비로그인이면 로그인한 뒤 문의 화면으로 간다.
  - 문의 대화 화면(`pages/ClubInquiry.js`, `/clubs/:clubId/inquiry`): 첫 문의·이어 보내기, 이전 대화 더보기, 읽음 표시, 보낼 수 없을 때 이유 안내. 화면을 보고 있는 동안 5초마다 새 답변을 확인한다(`POLL_MS`).
  - '내 문의' 목록(`pages/MyInquiries.js`, `/my/inquiries`)과 마이페이지의 '내 문의' 줄(새 답변 수).
  - 말풍선(`components/ChatBubbles.js`)과 대화 계산(`utils/chatTimeline.js`)을 `ClubChat.js` 에서 옮겨 단체 채팅과 함께 쓴다.
- 이유: 직전 회차의 "다음 할 일" 1~2번. 운영진의 '받은 문의'(3번)는 다음 회차로 나눴다. 체크박스는 아직 `[ ]`.
- 변경 파일: auto-dev 는 이 로그만. 브랜치는 위 파일과 frontend/src/api/inquiries.js(신규), App.js, App.test.js, pages/VenueDetail.js·MyPage.js·ClubChat.js, utils/chatTimeline.test.js(신규)
- 테스트: 돌리지 못함(위 이유). 화면 테스트 8개를 새로 썼고 기존 테스트의 버튼 이름을 고쳤지만 실행 전이다. 설치 없이 되는 것만 했다: 문법·없는 이름·없는 파일 import 검사 통과, 대화 계산 테스트 4개는 간이 실행기로 통과. 빌드와 브라우저 화면은 확인하지 못했다.
- 로컬에서 할 일: 없음(이번에 새 마이그레이션 없음). 005 를 아직 안 했다면 `cd backend && npm run db:migrate`.
- 다음 할 일:
  1. 브랜든이 패키지 설치를 허락했으면 `claude/project-thread-ertciu` 에서 프론트엔드 테스트·빌드를 돌리고, 통과하면 auto-dev 에 합친다. 같은 화면을 새로 만들지 않는다.
  2. 그다음 운영진 화면: 동호회 관리에 '받은 문의' 목록(답변 필요 수)과 답변 화면(`/inquiries/:id`).
- 결정 필요:
  - 밤 작업이 작업용 클라우드에서 `npm ci` 로 프로젝트 패키지를 설치해도 되는지. 허락이 없으면 앞으로도 테스트를 돌릴 수 없어 코드를 auto-dev 에 넣지 못한다.
- 제안: 동호회 관리의 실력·활동 시간 수정 칸(2026-12-22 제안)은 여전히 답을 기다린다.

## 2026-12-23
- 한 일: 가입 전 문의 1차(서버). 동호회 회원이 아닌 사람이 운영진에게 묻고, 운영진이 답한다. 화면은 아직 없다.
  - 문의방은 '문의한 사람 ↔ 동호회' 사이의 방이다. 회장 한 명과의 1:1 방으로 하면 회장이 바뀔 때 문의가 끊기고 다른 운영진이 대신 답할 수 없어서, 운영진이 함께 보는 방으로 했다. 볼 수 있는 운영진은 요청할 때마다 권한으로 확인한다.
  - `backend/migrations/005_club_inquiries.sql`(신규): 기존 `chat_rooms`·`messages` 를 함께 쓴다. 방 종류 `inquiry`, `inquirer_id`(문의한 사람), `inquirer_read_id`(여기까지 읽음)를 더했다. `club_id` UNIQUE 는 단체방에만 걸리게 바꿨다. 한 사람은 한 동호회에 문의방 하나.
  - `backend/routes/inquiries.js`(신규):
    - `POST /api/clubs/:clubId/inquiries` `{ content }`: 문의 보내기. 방이 없으면 첫 메시지와 함께 만들고, 있으면 이어서 보낸다. 회원은 409(동호회 채팅 안내).
    - `GET /api/clubs/:clubId/inquiries/me`: 이 동호회에 보낸 내 문의와 `can_send`·`blocked_reason`('문의하기' 버튼용).
    - `GET /api/me/inquiries`: 내가 보낸 문의 목록, `has_new_reply`·`new_reply_count`.
    - `GET /api/clubs/:clubId/inquiries`: 받은 문의 목록. 답변 필요(`needs_reply`) 먼저, 최근 순, `needs_reply_count`. 문의한 사람의 가입 상태(`member_status`)도 준다.
    - `GET`·`POST /api/inquiries/:id/messages`: 대화 보기(`before`·`limit`)와 보내기. 메시지마다 `from: 'inquirer' | 'staff'`. 문의한 사람도 운영진도 아니면 404(문의가 있다는 것도 알리지 않는다). 서비스 관리자도 볼 수 없다.
    - `PUT /api/inquiries/:id/read` `{ last_message_id }`: 문의한 사람의 읽음 표시. 화면에 보인 곳까지만 읽음이 된다.
  - 이메일·전화번호는 내보내지 않는다. 문의한 사람이 회원이 되면 방은 읽기만 되고, 탈퇴하면 다시 이어진다. 동호회를 폐쇄하면 문의도 지운다.
  - `backend/lib/chat.js`(신규): 메시지 조회·모양·글자 검사를 `server.js` 에서 옮겨 단체 채팅과 문의가 함께 쓴다(단체 채팅 응답은 그대로).
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 2단계 항목. 화면이 남아 체크박스는 아직 `[ ]`.
- 변경 파일: backend/migrations/005_club_inquiries.sql(신규), backend/routes/inquiries.js(신규), backend/lib/chat.js(신규), backend/server.js, backend/tests/inquiries.test.js(신규)
- 테스트: 통과 — 백엔드 501개(신규 23). 대화 보기의 권한 검사를 일부러 없애면 2개가 실패하는 것도 확인했다(확인 후 원복). 샘플 데이터가 있는 004 상태의 DB 에 005 를 적용해 기존 채팅방 4개·메시지 8개가 그대로인 것과, 서버를 띄워 문의·받은 문의 목록 응답을 확인했다. 프론트엔드는 바뀐 것이 없어 이번에는 돌리지 않았다.
- 로컬에서 할 일: `cd backend && npm run db:migrate` (005 적용, 데이터는 그대로).
- 다음 할 일: 가입 전 문의 2차 — 화면.
  1. 동호회 카드(장소 화면)에 '문의하기' 버튼 → 문의 대화 화면(신규, 예: `/inquiries/:id`, 첫 문의는 동호회 기준 화면). `can_send`·`blocked_reason` 으로 입력창을 막고 안내한다.
  2. 마이페이지에 '내 문의' 목록(새 답변 표시).
  3. 동호회 관리 화면에 '받은 문의' 목록(답변 필요 수). `GET /api/me/clubs` 에 회원 관리 권한이 있는 사람에게만 답변 필요 수를 더하면 내 동호회 목록에서도 보인다.
  4. 새 메시지는 우선 화면이 열려 있을 때 몇 초마다 다시 받는 방식이 쉽다. 소켓은 `chat:*` 이 동호회 단위라 문의용 이벤트를 따로 만들어야 한다.
  - 크면 1~2번(문의하는 사람)과 3번(운영진)을 나눠 두 회차로 한다. 끝나면 체크박스를 `[x]` 로.
- 결정 필요: 없음(아래 기본값은 쉽게 바꿀 수 있다)
  - 문의를 보는 운영진: 회장 + '회원 관리' 권한(`INQUIRY_PERMISSION`). 기본 직책 중 부회장은 보고, 일정 권한만 있는 총무는 못 본다.
  - 도배 막기: 답변이 없으면 한 문의방에 연달아 5개까지(`MAX_UNANSWERED`), 새 문의는 하루 10곳까지(`MAX_NEW_PER_DAY`).
  - 모집 마감·비공개 동호회에도, 가입 대기·거절·탈퇴한 사람도 문의할 수 있다(가입 거절 안내 문구가 이미 "회장에게 문의해 주세요"다).
- 제안:
  - 동호회 관리에 실력·활동 시간 수정 칸을 더하는 제안(2026-12-22)은 브랜든의 답을 기다리는 중이라 하지 않았다.
  - 알림(3단계)이 없어서 운영진은 앱을 열어야 문의가 온 것을 안다. 앱 푸시를 붙일 때 '새 문의'·'문의 답변'을 첫 알림 종류에 넣으면 좋겠다.
  - 운영진이 특정 사람의 문의를 막는 기능은 아직 없다. 실제로 괴롭힘이 생기면 '이 문의 차단'을 더한다.

## 2026-12-22
- 한 일: 동호회 검색 강화. 탐색 화면에서 실력·활동 요일·월 회비로 동호회를 거를 수 있다. 체육시설 1,500곳 대부분은 아직 동호회가 없어서, 동호회를 찾는 사람에게는 '조건에 맞는 동호회가 있는 장소만' 보이는 것이 중요하다.
  - 서버 `GET /api/venues` 에 `skill=beginner,intermediate,advanced`, `days=0~6`, `fee_max=원` 을 더했다. 하나라도 보내면 조건에 모두 맞는 동호회가 있는 장소만 주고, `clubs`·`club_count` 도 맞는 동호회만이다. 지도 영역·종목·검색어·거리순과 함께 쓸 수 있고 잘못된 값은 400. 조건이 없으면 예전과 같다. 동호회마다 `skill_level`·`activity_time`·`monthly_fee` 를 더했다.
  - `backend/lib/clubFilter.js`(신규): 회장이 자유롭게 적은 글자를 읽는다.
    - 실력: 초보·중수·고수 세 단계. '초보~중수', '중수 이상', '누구나', '초중급', 배드민턴 급수(초심·D조 → 초보, C조 → 중수, B조부터 고수), 테니스 NTRP(3.0 미만 초보, 3점대 중수, 4.0부터 고수).
    - 요일: 돌아가는 반복 일정의 요일 + 활동 시간 글자의 요일('매주 화·목', '평일', '월~금'). 둘 다 없으면 최근 30일에 모인 요일. '월 2회'·'12월'의 월은 요일로 읽지 않는다.
  - 동호회 이름으로 검색했는데 그 동호회가 조건에 안 맞으면, 같은 장소의 다른 동호회를 대신 보여 주지 않는다.
  - 탐색 화면(`pages/Explore.js`): 종목 칩 왼쪽에 '조건' 버튼(고른 조건 수 표시) → 시트(`components/ClubFilterSheet.js`)에서 고르고 '적용하기'. 조건은 URL(`skill`·`days`·`fee`)에 남아 뒤로 와도 그대로다. 제목이 '조건에 맞는 동호회 N개', 아래 줄이 '초보 · 화·목 · 3만원 이하'로 바뀐다. 맞는 곳이 없으면 '조건 지우기'. 장소 요약 카드의 동호회마다 실력·활동 시간·회비 한 줄을 더했다.
  - 동호회 만들기: 실력 칸 아래 빠른 선택(누구나·초보·초보~중수·중수 이상). 누르면 칸에 들어가고, 직접 적어도 된다.
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 2단계 항목. 체크박스를 `[x]` 로 바꿨다.
- 변경 파일: backend/lib/clubFilter.js(신규), backend/routes/venues.js, backend/tests/clubFilter.test.js(신규), frontend/src/components/ClubFilterSheet.js(신규), frontend/src/utils/clubFilter.js·clubFilter.test.js(신규), frontend/src/api/explore.js, frontend/src/pages/Explore.js·ClubCreate.js, frontend/src/App.test.js, docs/PLANNING.md
- 테스트: 통과 — 백엔드 478개(신규 78), 프론트엔드 183개(신규 10). 프론트엔드 빌드(`CI=true npm run build`)도 통과. 샘플 DB로 서버를 띄워 조건 응답을 확인했다. 실제 브라우저로 화면 모양은 보지 못했다.
- 로컬에서 할 일: 없음(마이그레이션 없음).
- 다음 할 일: 2단계에 남은 것은 '사진 업로드'(저장소 결정 필요)와 '가입 전 문의: 운영진과 1:1 채팅'이다. 다음 회차는 '가입 전 문의' 1차(서버: 비회원이 동호회에 문의방을 열고 운영진이 답하는 API·권한 테스트)를 권한다. 지금 `chat_rooms` 의 1:1 방은 두 사람 사이라, 회장 한 명과의 방으로 할지 운영진이 함께 보는 동호회 문의방으로 할지부터 정한다(회장이 바뀌어도 문의가 이어지는 동호회 문의방을 권한다. 그러면 마이그레이션이 필요하다).
- 결정 필요: 없음(아래 기본값은 쉽게 바꿀 수 있다)
  - 실력·요일을 적지 않은 동호회는 그 조건을 고르면 빠진다(시트에 안내 문구가 있다).
  - 배드민턴 급수·NTRP 를 세 단계로 나눈 기준, 회비 구간(없음·1·2·3·5만원 이하).
- 제안:
  - 동호회를 만든 뒤에는 실력과 활동 시간을 고칠 화면이 없다(관리 화면에 칸이 없다). 조건 검색에 쓰이게 됐으니 동호회 관리에 두 칸을 더하는 작은 항목을 먼저 하면 좋겠다.
  - 실력을 글자로만 두면 읽지 못하는 말이 생긴다. 동호회가 늘기 전에 실력 단계를 고르는 칸(여러 개 선택)과 자유 설명을 나누면 정확해진다(마이그레이션 필요).
  - 조건을 골랐을 때 '모집 중인 동호회만' 보기를 시트에 더하면 가입하려는 사람에게 더 편하다.

## 2026-12-21 (밤 회차)
- 한 일: 동호회 활동 지표. 장소 화면의 동호회 카드에서 가입 전에 실제로 모이는 동호회인지 비교할 수 있게 했다.
  - 서버 `lib/clubActivity.js`(신규) `loadClubActivity(dbAll, clubIds)`: 최근 30일 안에 이미 시작한 일정만 센다. 앞으로의 일정·반복으로 미리 만든 날짜는 빼서, 반복만 걸어 두고 모이지 않는 동호회가 활발해 보이지 않게 했다. 장소의 동호회 전부를 쿼리 한 번으로 센다.
    - `recent_schedule_count`: 최근 30일 일정 수
    - `avg_attendance`: 일정당 평균 참가 인원(참석 응답 + 확정 게스트, 소수 첫째 자리). 일정이 없으면 null
    - `attendance_rate`: 참석률(%) = 지금 회원인 사람의 참석 응답 ÷ (일정 수 × 지금 회원 수). 탈퇴한 사람의 응답은 평균에만 들어가고 참석률에서는 빠진다. 일정·회원이 없으면 null
  - `GET /api/venues/:venueId/clubs` 의 동호회마다 `activity` 를 더했다. 비로그인·비공개 동호회도 숫자만 보인다(일정 제목·참석자 명단은 내보내지 않는다).
  - 화면 `components/ClubCard.js`: '회원 수' 아래에 '활동량'(최근 한 달 일정 8번 · 평균 12명, 일정이 없으면 '최근 한 달 일정 없음')과 '참석률'(41%, 일정이 없으면 숨김). 문구는 `utils/clubActivity.js`(신규). 서버가 activity 를 안 주면 두 줄 모두 숨긴다.
- 이유: 1단계 남은 항목(배포·개인정보처리방침·약관)은 '출시 전 확인'이라 고르지 않는다. 2단계 첫 항목 '사진 업로드'는 사진 저장소를 정해야 해서(결정 필요) 건너뛰고, 직전 회차가 권한 '동호회 활동 지표'를 했다. 체크박스를 `[x]` 로 바꿨다.
- 변경 파일: backend/lib/clubActivity.js(신규), backend/routes/venues.js, backend/tests/clubActivity.test.js(신규), frontend/src/components/ClubCard.js, frontend/src/utils/clubActivity.js·clubActivity.test.js(신규), frontend/src/App.test.js, docs/PLANNING.md
- 테스트: 통과 — 백엔드 400개(신규 8), 프론트엔드 173개(신규 4, 동호회 카드 테스트에 활동 줄 확인 추가). 프론트엔드 빌드(`CI=true npm run build`)도 통과.
- 로컬에서 할 일: 없음(마이그레이션 없음).
- 다음 할 일: 2단계 '동호회 검색 강화: 실력·활동 요일·회비 범위 필터'를 권한다. '사진 업로드'는 저장소 결정 뒤, '가입 전 문의(1:1 채팅)'는 그다음. 활동 요일 필터는 반복 일정 규칙(`schedule_repeats.weekdays`)을 쓰면 자유 글자인 `activity_time` 보다 정확하다.
- 결정 필요: 없음(아래 기본값은 쉽게 바꿀 수 있다)
  - 기간 30일(`ACTIVITY_WINDOW_DAYS`), 참석은 '참석' 투표 기준(실제 출석 체크는 아직 없다).
  - 비공개 동호회도 숫자는 보인다(회원 수가 이미 보이는 것과 같은 수준).
- 제안:
  - 참석률은 투표 기준이라 투표를 잘 안 하는 동호회는 실제보다 낮게 나온다. 운영진이 일정이 끝난 뒤 실제 온 사람을 체크하는 '출석 확인'을 3단계 '참석 통계'와 함께 만들면 지표가 정확해진다.
  - 회원이 많은 동호회는 참석률이 낮아 보이기 쉽다. 가입하려는 사람에게는 '평균 N명'이 더 와닿아서 카드에는 평균을 먼저 두었다. 참석률을 아예 숨기고 동호회 상세(회원용)로 옮기는 것도 고려할 만하다.
  - 지도 탐색 화면의 장소 시트(동호회 간단 목록)에는 아직 지표를 넣지 않았다. 넣으려면 `GET /api/venues` 에도 같은 함수를 붙이면 되지만 장소 수백 곳의 동호회를 함께 세게 되므로, 넣는다면 '최근 한 달 일정 N번' 하나만 권한다.

## 2026-12-21 (브랜든 요청, 오후 작업 2)
- 한 일: 일정을 볼 때 모자란 반복 날짜를 그 자리에서 채운다(브랜든: "그것도 넣어 줘"). 서버가 잠드는 호스팅이라 6시간 타이머가 한동안 안 돌아도 사용자 눈에는 8주치가 늘 보인다.
  - `lib/repeatFill.js`: `fillDueRepeats({ clubId })` 는 멈추지 않았고 만든 곳(`generated_until`)이 끝나는 날 또는 오늘+8주에 못 미치는 규칙만 채운다. 채울 게 없으면 SELECT 한 번이다. `fillClubRepeats`(오류가 나도 목록은 보여 줌), `fillDueRepeatsThrottled`(같은 서버에서 10분에 한 번까지, 동시에 들어온 요청은 한 번만 돌림).
  - `GET /api/clubs/:clubId/schedules`(다가오는 일정)는 그 동호회를, `GET /api/meetups`(홈 번개 모임·게스트 모집)는 전체를 10분에 한 번까지 먼저 채운다. 지난 일정 목록·일정 상세·내 일정은 채우지 않는다(내 일정은 투표한 날짜만 보여서 새 날짜가 나올 일이 없다).
  - 같은 규칙·날짜 UNIQUE 와 `ON CONFLICT DO NOTHING` 그대로라 동시에 채워도 겹치지 않는다. 6시간 타이머와 `npm run repeats:fill` 도 그대로 둔다(cron 은 이제 필요 없음).
- 이유: 브랜든 요청(2026-12-21).
- 변경 파일: backend/lib/repeatFill.js, backend/routes/schedules.js, backend/tests/scheduleRepeatEndless.test.js, docs/PLANNING.md
- 테스트: 통과 — 백엔드 392개(신규 2), 프론트엔드는 바뀐 것 없음(169개).
- 로컬에서 할 일: 마이그레이션 추가 없음. 아직 004 를 안 했다면 `npm run db:migrate`.
- 다음 할 일: 이전 회차와 같다.
- 결정 필요: 없음 (홈 목록 채우기 간격 10분은 `fillDueRepeatsThrottled` 기본값)

## 2026-12-21 (브랜든 요청, 오후 작업)
- 한 일: 끝나는 날 없는 반복 일정, 동호회 만들기 '선택 정보'. 브랜든이 밤 작업 대신 바로 해 달라고 했다.
  - 서버: 반복 규칙을 `schedule_repeats` 에 저장(마이그레이션 `004_schedule_repeats.sql`, `schedules` 에 `repeat_id`·`repeat_date`·`repeat_custom` 추가). `repeat.until` 을 빼면 끝없이 반복한다. `lib/repeatFill.js` 가 앞으로 8주치(56일)를 채운다: 반복을 만들 때 바로, 서버를 켤 때 한 번, 그 뒤 6시간마다(`server.js`), 또는 `npm run repeats:fill`. `generated_until` 뒤의 날짜만 만들어서 지운 날짜는 다시 생기지 않고, `(repeat_id, repeat_date)` UNIQUE 라 두 번 돌려도 겹치지 않는다. 지난 날짜·시각은 만들지 않는다. 끝나는 날이 있는 반복도 규칙을 저장하고 예전처럼 끝나는 날까지 한 번에 만든다(6개월·60개 한도 그대로).
  - `POST /api/schedule-repeats/:id/stop` 반복 그만하기: 더 만들지 않고, 앞으로의 날짜 중 참석 투표·게스트 신청·게스트 필요가 없고 따로 고치지 않은 일정은 지운다. 나머지는 남긴다(`{ removed, kept }`).
  - `PUT /api/schedules/:id` 에 `scope`: `one`(기본, 이 날짜만 → `repeat_custom=1`) / `following`(이 날짜부터 뒤의 시작 전 날짜 + 규칙을 바꿈, 따로 고친 날짜는 건너뜀). following 은 날짜 이동·투표 마감 400, 어느 날짜든 이미 잡힌 인원보다 정원을 줄이면 400, guest_slots 는 무시.
  - 일정 응답에 `repeat: { id, weekdays, interval_weeks, until, active, custom }`. 동호회 폐쇄 때 반복 규칙도 지운다.
  - 화면: 일정 양식 반복의 '끝나는 날'이 '계속 반복'(기본) / '끝나는 날 정하기'. 계속 반복이면 "앞으로 8주치 N개를 먼저 만들고, 그 뒤로도 계속 이어서 만들어요" 미리보기. 반복 일정 수정 화면에 '수정 범위: 이 날짜만 / 앞으로 전부'(앞으로 전부면 날짜 잠금, 투표 마감·게스트 칸 숨김). 일정 창에 "매주 화·목 반복" 한 줄과 운영진용 '반복 그만하기'(확인창).
  - 동호회 만들기(`pages/ClubCreate.js`): 정원·월 회비를 접힌 '선택 정보'로 옮겼다(접힌 상태에서 "정원 제한 없음 · 회비 없음" 요약). 동호회 카드에서 정원이 없으면 "N명 · 정원 제한 없음"(회비 없음은 원래 있었다).
- 이유: 브랜든 요청(2026-12-21). 주 2회 정기 모임 동호회는 한 번 만들면 다시 손대지 않아야 한다.
- 변경 파일: backend/migrations/004_schedule_repeats.sql(신규), backend/lib/repeat.js·repeatFill.js(신규)·schedules.js, backend/routes/schedules.js, backend/server.js, backend/setup_db.js, backend/fill_repeats.js(신규), backend/package.json, backend/tests/scheduleRepeatEndless.test.js(신규), frontend/src/pages/ScheduleForm.js·ClubDetail.js·ClubCreate.js, frontend/src/components/ScheduleSheet.js·ClubCard.js, frontend/src/api/schedules.js, frontend/src/utils/repeat.js·repeat.test.js, frontend/src/App.test.js, docs/PLANNING.md
- 테스트: 통과 — 백엔드 390개(신규 10), 프론트엔드 169개(신규 8). 프론트엔드 빌드(`CI=true npm run build`)도 통과.
- 로컬에서 할 일: `cd backend && npm run db:migrate` (004 적용, 데이터는 그대로).
- 다음 할 일: 이전 회차와 같다(2단계 '동호회 활동 지표'부터 권함).
- 결정 필요: 없음(아래 기본값은 쉽게 바꿀 수 있다)
  - 미리 만들어 두는 기간 8주(`REPEAT_HORIZON_DAYS`), 서버 채우기 간격 6시간(`FILL_INTERVAL_MS`).
  - 새 반복의 기본은 '계속 반복'.
  - 반복 그만하기 때 손이 간 날짜(응답·게스트·따로 고침)는 남긴다.
  - 앞으로 전부 수정은 따로 고친 날짜를 건너뛴다.
- 제안:
  - 배포 호스팅은 늘 켜진 서버여야 한다(잠드는 호스팅이면 `npm run repeats:fill` cron). 기획서 '출시 전 확인'에 적었다.
  - 요일·주기를 바꾸는 수정은 지금은 '그만하고 새로 만들기'다. 자주 필요하면 '앞으로 전부'에서 요일 변경을 받게 늘릴 수 있다.

## 2026-12-21 (브랜든 요청, 낮 작업)
- 한 일: 반복 일정과 '게스트 필요'. 브랜든이 밤 작업 대신 바로 해 달라고 했다.
  - 반복 일정 서버: `POST /api/clubs/:clubId/schedules` 에 `repeat: { weekdays: [0~6], interval_weeks: 1|2, until: 'YYYY-MM-DD' }` 를 주면 `start_at` 의 날짜부터 끝나는 날까지 고른 요일마다 같은 시각·내용으로 일정을 하나씩 만든다(한 트랜잭션, 하나라도 실패하면 하나도 안 만든다). 응답은 `{ message, count, schedule_ids, schedule: 첫 일정 }`. 반복 묶음은 따로 저장하지 않아 DB 구조는 그대로다(마이그레이션 없음). 날짜 계산은 `backend/lib/repeat.js`.
  - 반복 일정에는 `guest_slots`·`rsvp_deadline` 을 함께 보내면 400 이다(브랜든: 게스트는 "매주 그만큼 필요한게 아니니"). 권한은 일반 일정 등록과 같다(회장·일정 관리).
  - 날짜별 게스트 필요: `PUT /api/schedules/:id/guest-slots` `{ guest_slots: 1~99 | null }`. 회장·일정 관리 권한만, 시작한 일정 409, 정원보다 많게·확정된 게스트보다 적게 400. 끄더라도 확정된 게스트는 남는다.
  - 일정 양식(`pages/ScheduleForm.js`): 새 일정에 '한 번만 / 반복'. 반복이면 요일 버튼(월~일, 처음엔 모임 날짜의 요일), 매주·격주, 반복 끝나는 날(처음엔 8주 뒤), "일정 N개가 만들어져요 · 첫 날 ~ 마지막 날" 미리보기(`utils/repeat.js`, 서버와 같은 규칙). 반복이면 투표 마감·게스트 칸을 숨기고 "모자란 날 일정 창에서 켜면 돼요" 안내. 수정 화면에는 고르기가 없다(하루씩 수정).
  - 일정 창(`components/ScheduleSheet.js` + 신규 `GuestNeedToggle.js`): 운영진에게는 시작 전 일정마다 게스트 칸이 보이고, '게스트 필요 켜기' → 인원 −/+ → 'N명 게스트 받기'. 켜진 일정은 '인원 바꾸기'·'게스트 필요 끄기'. 저장하면 일정 상세를 다시 받는다.
  - 화면 문구 '급구' → '게스트 필요'(일정 카드 '게스트 필요 1/3 · 대기 2', 번개 카드 '게스트 필요', 홈 게스트 목록 '게스트 N자리'·'게스트 마감', 양식, 일정 창, 신청 목록). 서버가 화면에 내보내는 오류 문구도 바꿨다. 코드·API·테이블 이름은 그대로.
  - 기획서: 반복 일정을 1단계 완료로 옮기고, 급구 → 게스트 필요 개념을 적고, 배포·개인정보처리방침·약관을 '출시 전 확인'으로 옮겼다(브랜든: "앱 출시전에 확인하는 걸로").
- 이유: 브랜든 요청(2026-12-21). 브랜든 동호회가 일주일에 두 번 정기 모임을 한다.
- 변경 파일: backend/lib/repeat.js(신규), backend/routes/schedules.js·scheduleGuests.js, backend/lib/schedules.js, backend/server.js, backend/tests/scheduleRepeat.test.js(신규)·scheduleGuests.test.js, frontend/src/pages/ScheduleForm.js, frontend/src/components/ScheduleSheet.js·GuestNeedToggle.js(신규)·ScheduleCard.js·MeetupCarousel.js·GuestScheduleList.js·GuestApplications.js, frontend/src/api/scheduleGuests.js, frontend/src/utils/repeat.js(신규)·repeat.test.js(신규), frontend/src/App.test.js, docs/PLANNING.md
- 테스트: 통과 — 백엔드 380개(신규 12), 프론트엔드 161개(신규 10, 문구 바뀐 기존 테스트 수정). 프론트엔드 빌드(`CI=true npm run build`)도 통과.
- 다음 할 일: 1단계에 남은 배포·개인정보처리방침·약관은 '출시 전 확인'으로 옮겨 밤 작업이 고르지 않는다. 다음은 2단계다. 첫 항목 '사진 업로드'는 저장소를 정해야 해서(결정 필요) 건너뛰고 '동호회 활동 지표'(회원 수, 최근 한 달 일정 수·참석률)부터 권한다. 브랜든이 다른 순서를 원하면 그것을 따른다.
- 결정 필요: 없음(아래 기본값은 쉽게 바꿀 수 있다)
  - 반복 한도: 첫 날짜부터 183일(약 6개월), 한 번에 60개. `backend/lib/repeat.js`·`frontend/src/utils/repeat.js` 상수.
  - 격주: 첫 날짜가 있는 주(월요일 시작)를 1주차로 보고 1·3·5…주차에 만든다.
  - 반복 끝나는 날 기본값: 모임 날짜 + 55일(8주).
  - 반복 일정에는 투표 마감을 정하지 않는다(날짜마다 시작 전까지 투표).
- 제안:
  - 반복 묶음을 저장하지 않아서 "이 반복 일정 전부 지우기·시간 한꺼번에 바꾸기"는 아직 안 된다. 필요해지면 `schedules` 에 반복 묶음 칸(예: `repeat_group`)을 더하는 마이그레이션 하나면 된다.
  - 6개월이 지나면 운영진이 반복을 다시 만들어야 한다. 끝나는 날이 가까워지면 일정 목록에 "반복이 곧 끝나요" 안내를 띄우면 좋겠다(위 묶음 칸이 있어야 한다).

## 2026-12-20
- 한 일: 동호회 급구 3차(운영진 화면 + 내 일정). 이번으로 급구 기능이 운영진 설정 → 비회원 신청 → 운영진 승인 → 내 일정까지 이어져 로드맵 항목을 끝냈다.
  - 일정 등록·수정 화면(`pages/ScheduleForm.js`): '급구로 게스트 모집' 체크와 급구 인원 칸(1~99, 정원 이하, 수정 때는 이미 확정된 게스트 수 이상). 새 일정은 켰을 때만 `guest_slots` 를 보내고, 수정은 원래 급구 중이던 일정을 끌 때만 `guest_slots: null` 을 보낸다(급구가 아니던 일정은 키를 안 보내 서버가 그대로 둔다). 끌 때 "확정된 게스트는 그대로 참여" 안내.
  - 일정 바텀시트(`components/ScheduleSheet.js`): 급구 칸(확정/모집 인원, 모집중·모집 마감·급구 끔 표시, 확정된 게스트 닉네임). 참석자 제목에 "+ 게스트 N". 게스트 명단은 회원 명단과 같은 조건(투표했거나 운영진)에서만 보인다.
  - `components/GuestApplications.js`(신규, 운영진만): 승인 대기 신청 목록(닉네임·한마디)과 승인·거절. 거절은 확인창. 처리하면 일정 상세를 다시 받아 확정 인원·정원 마감·목록 카드를 갱신한다. 409(인원 참·다른 운영진이 먼저 처리)면 안내를 남기고 목록을 새로 받는다. 지난 일정은 버튼을 막는다.
  - 동호회 일정 카드(`components/ScheduleCard.js`): '급구 확정/모집 · 대기 N' 표시. 참석 인원 막대는 회원 참석 + 확정 게스트로 센다(서버 정원 계산과 같은 기준).
  - 백엔드 `GET /api/users/me/schedules`: `responses` 에 attend 가 있으면 급구로 확정된 다른 동호회의 예정 일정도 넣는다(`is_guest: true`, `my_response: 'attend'`). 회원 투표로 이미 들어간 일정은 두 번 넣지 않는다. 모든 항목에 `is_guest` 를 더했다.
  - 내 일정 카드(`components/MyScheduleCard.js`): 게스트 일정은 '게스트' 표시, 누르면 동호회 화면 대신 급구 안내 화면(`/schedules/:id/guest`)으로 간다(회원이 아니라 동호회 일정 화면을 볼 수 없다).
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 1단계에서 아직 안 끝난 첫 항목. 끝나서 체크박스를 `[x]` 로 바꿨다.
- 변경 파일: backend/routes/schedules.js, backend/tests/scheduleGuests.test.js, frontend/src/pages/ScheduleForm.js·ClubDetail.js, frontend/src/components/ScheduleSheet.js·ScheduleCard.js·MyScheduleCard.js·GuestApplications.js(신규), frontend/src/api/scheduleGuests.js, frontend/src/App.test.js
- 테스트: 통과 — 백엔드 368개(신규 3), 프론트엔드 151개(신규 9). 프론트엔드 빌드(`CI=true npm run build`)도 경고 없이 통과.
- 다음 할 일: 1단계에 남은 것은 '배포 환경'과 '개인정보처리방침·이용약관'이다. 배포는 호스팅을 정해야 해서 자동 작업으로 못 한다(결정 필요). 다음 회차는 개인정보처리방침·이용약관 **초안**을 권한다: 앱이 실제로 모으는 정보(이메일·닉네임·전화번호·프로필·동네 위치·채팅·참석 응답·급구 신청)를 코드에서 정리해 `docs/legal/` 에 초안으로 두고, 운영자 이름·연락처·보관 기간처럼 브랜든이 정할 칸은 비워 둔다. 화면 연결(가입 화면 동의 문구, 마이페이지 링크)은 초안 확인 뒤에.
- 결정 필요: 배포 호스팅(서버·PostgreSQL·사진 저장소를 어디에 둘지). 1차에서 둔 급구 기본 규칙 4가지 확인도 아직 남아 있다(틱틱에 이미 있음).
- 제안:
  - 운영진이 승인·거절해도 신청자에게 알릴 방법이 아직 없다(알림은 3단계). 그 전까지는 신청자가 급구 안내 화면이나 내 일정에서 상태를 확인해야 한다. 앱 푸시를 붙일 때 '급구 승인·거절'을 첫 알림 종류에 넣으면 좋겠다.
  - 운영진이 새 급구 신청을 알 수 있는 곳이 일정 카드의 '대기 N' 뿐이다. 동호회 관리 화면의 가입 신청 목록 옆에 '급구 신청 대기' 모아 보기를 두면 놓치는 신청이 줄어든다.
  - 2차에서 제안한 비로그인 급구 안내(신청할 때만 로그인)는 아직 하지 않았다.

## 2026-12-19
- 한 일: 동호회 급구 2차. 비회원이 급구 일정을 찾고 참여를 신청·취소하는 곳을 만들었다. 운영진 화면은 아직 없다.
  - 백엔드 `GET /api/meetups`: 모든 일정에 `guest: { slots, approved, open }` 를 더했다. `guest=1` 이면 급구 중인 일정만 주고, 비공개 동호회의 급구 일정도 넣는다(1차 기본값 4번을 따랐다). 인원이 찬 급구도 `open=false` 로 남긴다. 기본 목록(공개 동호회만)은 그대로다.
  - `attend_count` 는 이제 회원 참석 + 확정된 급구 참가자를 합친 참가 인원이고, `is_closed` 도 이 합으로 정원을 본다(일정 API 의 정원 계산과 같은 기준).
  - 프론트엔드 홈: 카테고리 '게스트 모집'(전에는 아무 동작이 없었다)을 누르면 장소 목록 대신 2주 안의 급구 일정 목록(`components/GuestScheduleList.js`)을 보여 준다. 신청할 수 있는 급구를 먼저, 그 안에서 가까운 순. 카드에 '급구 N자리'·'급구 마감'.
  - 번개 카드: 급구 일정에는 '급구' 표시가 붙고, 누르면 급구 안내 화면으로 간다(급구가 아닌 일정은 예전처럼 장소 화면).
  - `pages/GuestApply.js`(신규, `/schedules/:scheduleId/guest`, 로그인 필요): 일정 안내(동호회·시간·장소·참가비·게스트 확정 인원·전체 인원), 한마디(100자)와 함께 참여 신청, 승인 대기·확정 상태에서 취소, 거절·마감 안내, 회원이면 동호회로 안내, 급구가 아니면 홈 링크. `api/scheduleGuests.js`(신규).
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 1단계에서 아직 안 끝난 첫 항목. 3차(운영진 화면)가 남아 체크박스는 아직 `[ ]`.
- 변경 파일: backend/routes/schedules.js, backend/tests/scheduleGuests.test.js, frontend/src/api/meetups.js, frontend/src/api/scheduleGuests.js(신규), frontend/src/utils/meetups.js·meetups.test.js, frontend/src/components/MeetupCarousel.js, frontend/src/components/GuestScheduleList.js(신규), frontend/src/pages/GuestApply.js(신규), frontend/src/pages/Home.js, frontend/src/App.js, frontend/src/App.test.js
- 테스트: 통과 — 백엔드 365개(신규 3), 프론트엔드 142개(신규 10). 프론트엔드 빌드(`CI=true npm run build`)도 경고 없이 통과.
- 다음 할 일: 급구 3차 — 운영진 화면. 일정 등록·수정 화면에 급구 인원 칸(`guest_slots`, 끄기 포함), 일정 상세(ScheduleSheet)에 급구 현황과 신청 목록 승인·거절(`GET/PUT …/guest-applications`), 회원 일정 상세에 확정된 게스트 닉네임. 그다음 내 일정(`/api/users/me/schedules`)에 확정된 급구 일정을 넣으면 체크박스를 `[x]` 로 바꿀 수 있다.
- 결정 필요: 새로 생긴 것 없음. 1차에서 둔 급구 기본 규칙 4가지 확인은 아직 남아 있다(틱틱에 이미 있음).
- 제안:
  - 급구 안내 화면은 로그인해야 볼 수 있다(API 가 로그인 필요). 비로그인 사용자도 안내는 보고 신청할 때만 로그인하게 하면 처음 온 사람이 덜 막힌다. `/api/meetups` 처럼 비로그인 안내 API 를 따로 두는 방식이 쉽다.
  - 내가 신청한 급구를 모아 볼 곳이 아직 없다. 마이페이지의 '다가오는 내 일정'에 승인 대기·확정 급구를 함께 보여 주면 좋겠다.

## 2026-12-18
- 한 일: 동호회 급구 1차(서버). 운영진이 일정에 급구 인원을 정하면 비회원이 참여를 신청하고 운영진이 승인·거절한다. 화면은 아직 없다.
  - `backend/migrations/003_schedule_guests.sql`(신규): `schedules.guest_slots`(급구 인원 1~99, NULL 이면 급구 아님), `schedule_guests`(신청: pending·approved·rejected·cancelled, 한마디, 처리한 운영진). 한 사람은 한 일정에 신청 하나.
  - 일정 등록·수정 API 에 `guest_slots`. 수정 때 키가 없으면 그대로 둔다(지금 화면은 이 칸을 안 보내므로 기존 값이 지워지지 않게). `null` 이면 급구를 끈다(확정된 참가자는 남는다). 정원보다 크거나, 확정된 급구 인원보다 작게는 못 정한다(400).
  - `backend/routes/scheduleGuests.js`(신규):
    - `GET /api/schedules/:id/guest`(로그인): 급구 안내(제목·시간·장소·참가비·인원)와 내 신청. 설명·참석자 명단은 내보내지 않는다. 급구가 아니고 내 신청도 없으면 404.
    - `POST /api/schedules/:id/guest-applications`: 비회원만(회원·회장 409, 가입 대기자는 신청 가능). 중복 409, 거절된 사람 재신청 409, 취소했던 사람은 같은 줄이 다시 승인 대기. 지난 일정·투표 마감·인원 마감 409.
    - `DELETE …/guest-applications/me`: 본인 취소(대기·확정 모두, 시작 후 409).
    - `GET …/guest-applications`, `PUT …/guest-applications/:guestId`: 회장·일정 관리 권한만(일반 회원·비회원·다른 동호회 회장·서비스 관리자 403). 승인 대기만 처리(409), 급구 인원·정원이 남아야 승인(인원 확인과 승인을 한 문장으로), 신청 뒤 회원이 된 사람은 승인 409. 목록에 이메일·전화번호 없음.
  - 정원은 이제 회원 참석 + 확정된 급구 참가자를 합쳐 센다(참석 투표·일정 수정·`close_reason`). 급구 참가자가 없으면 예전과 같다.
  - 일정 응답에 `guest: { slots, approved, pending, open }`, 일정 상세 `attendees.guests`(닉네임만)를 더했다. `counts` 모양은 그대로다.
  - 일정 삭제·동호회 폐쇄 때 급구 신청도 지운다. `setup_db.js` 의 지울 표 목록에 `schedule_guests`.
  - 권한 검사(운영 권한·회원 막기)를 일부러 없애면 5개가 실패하는 것도 확인했다(확인 후 원복).
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 1단계에서 아직 안 끝난 첫 항목. 크므로 1차는 서버만 했고 체크박스는 아직 `[ ]`.
- 변경 파일: backend/migrations/003_schedule_guests.sql(신규), backend/routes/scheduleGuests.js(신규), backend/routes/schedules.js, backend/lib/schedules.js, backend/server.js, backend/setup_db.js, backend/tests/scheduleGuests.test.js(신규)
- 테스트: 통과 — 백엔드 362개(신규 28), 프론트엔드 132개.
- 다음 할 일: 급구 2차 — 비회원이 급구를 찾는 곳. `GET /api/meetups` 에 급구 일정을 넣거나(급구 인원·남은 자리, 비공개 동호회 급구 포함 여부) 급구 전용 목록을 만들고, 홈 카드에서 급구 안내 화면(`GET /api/schedules/:id/guest` + 신청·취소 버튼)으로 가게 한다. 그다음 3차로 운영진 화면(일정 등록·수정의 급구 인원 칸, 신청 목록 승인·거절)과 내 일정에 확정된 급구 일정 넣기. `/api/meetups` 의 `attend_count`·`is_closed` 도 급구 참가자를 합치게 고친다.
- 결정 필요: 기획서에 없는 급구 규칙을 바꾸기 쉬운 기본값으로 두었다. 이대로 둘지 브랜든 확인이 필요하다.
  - 신청은 운영진 승인을 거쳐야 확정된다(선착순 자동 확정 아님).
  - 앱에서 참가비를 받지 않는다(일정 참가비는 안내로만 보인다).
  - 정원은 회원 + 급구 참가자를 합쳐 센다.
  - 비공개 동호회도 운영진이 급구를 켜면 그 일정의 안내(제목·시간·장소·인원)는 비회원에게 보인다.
- 제안:
  - 급구 참가자와 운영진이 연락할 길이 없다(채팅은 회원 전용). 확정된 참가자에게 장소 안내를 보내려면 알림(3단계)이나 일정별 짧은 공지 칸이 있으면 좋겠다.
  - 급구로 자주 오는 사람에게 운영진이 가입을 권할 수 있게, 신청 목록에서 바로 가입 초대를 보내는 기능을 나중 후보로 둘 만하다.

## 2026-12-17
- 한 일: 동호회 개설·일정 등록의 장소 고르기를 검색형으로 바꿨다. 두 화면 모두 승인된 장소 전체(체육시설을 넣은 뒤 1,500곳 이상)를 한 번에 받지 않는다.
  - 백엔드: `GET /api/venues` 에 `near=위도,경도` 를 더했다. 주면 가까운 순으로 정렬하고 각 장소에 `distance_km`(소수 둘째 자리)를 붙인다. 거리는 위도·경도 평면 근사(PostGIS 없이)이고 샘플 장소에서 하버사인과 1% 안쪽으로 맞는 것을 테스트로 확인했다. `q`·`sport`·`limit` 와 함께 쓸 수 있고 `near` 가 있으면 기본 300곳까지만 준다(넘으면 `X-Venues-Truncated`). 잘못된 값은 400. `near` 가 없으면 응답은 예전과 같다.
  - `frontend/src/components/VenueSearchPicker.js`(신규): 검색창 + 종목 칩 + 결과 라디오 목록. 설정한 동네에서 가까운 순으로 30곳을 받고 거리를 보여 준다. 검색어는 0.3초 멈춘 뒤 서버로 보내고(전국에서 찾되 가까운 순), 종목 칩도 서버 조건으로 보낸다. 늦게 온 응답은 버린다. 고른 장소가 검색 결과에서 빠져도 맨 위에 선택된 채로 남긴다. 30곳보다 많으면 "검색해 보세요" 안내.
  - 동호회 개설: 예전 목록 고르기를 이 컴포넌트로 바꿨다. 직접 등록하려던 장소가 이미 승인돼 있어 서버가 409 + 기존 장소를 알려 주면, 목록에 있든 없든 그 장소를 골라 둔다.
  - 일정 등록·수정: 장소 `select`(전체 목록)를 없애고 고른 장소 카드(동호회 장소면 '기본 장소' 표시) + '다른 장소 찾기' 버튼으로 바꿨다. 버튼을 누르면 같은 검색형 고르기가 펼쳐진다. 일정의 기존 장소가 승인 대기 장소여도 그대로 보여 준다(예전에는 목록에 끼워 넣었다).
  - `api/schedules.js` 의 `fetchVenues`(전체 목록)를 `pickVenues({ q, sport, near, limit })` 로 바꿨다.
  - 임시 DB로 `node server.js` 를 띄워 잠실동 기준 가까운 순 응답(올림픽공원 테니스장 2.06km → 잠실 배드민턴 체육관 2.4km → …)과 잘못된 `near` 400을 확인했다.
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 1단계에서 아직 안 끝난 첫 항목.
- 변경 파일: backend/routes/venues.js, backend/tests/venues.test.js, frontend/src/components/VenueSearchPicker.js(신규), frontend/src/api/schedules.js, frontend/src/pages/ClubCreate.js, frontend/src/pages/ScheduleForm.js, frontend/src/App.test.js, docs/PLANNING.md(체크박스)
- 테스트: 통과 — 백엔드 334개(신규 5), 프론트엔드 132개(신규 3, 일정 생성 테스트를 새 장소 고르기에 맞게 수정). 프론트엔드 빌드(`CI=true npm run build`)도 경고 없이 통과.
- 다음 할 일: 로드맵 1단계 다음 항목 "동호회 급구"(동호회 일정에 부족 인원을 공개 모집하고 비회원이 참여 신청). 크므로 1차는 백엔드 — 일정에 급구 칸(모집 인원, 공개 여부)과 비회원 참여 신청 API·권한 테스트부터. 참가비를 받는지, 운영진 승인이 필요한지처럼 기획서에 없는 부분은 나중에 바꾸기 쉬운 기본값(운영진 승인 필요, 결제 없음)으로 만들고 로그에 남긴다.
- 결정 필요: 없음 (지난 회차의 종목 규칙·족구/배구 추가 여부는 그대로 남아 있다)
- 제안:
  - 동호회 개설의 '직접 등록하기'에서 이름을 입력하면 근처의 비슷한 이름 장소를 먼저 보여 주면 좋겠다. 체육시설 1,500곳이 들어와 이미 있는 장소를 새로 제보하는 일이 늘 수 있다(지금은 이름이 정확히 같고 아주 가까울 때만 409로 막는다).
  - 이제 화면 어디에서도 조건 없는 `GET /api/venues`(승인된 장소 전부)를 쓰지 않는다. 배포 전에 조건이 없을 때도 기본 개수 제한을 걸면 전국 데이터가 한 번에 나가는 일을 막을 수 있다.

## 2026-12-16 (추가 회차 5: 체육시설 가져오기)
- 한 일: 공공 데이터 체육시설 CSV 를 장소로 넣는 스크립트를 만들고, 브랜든이 올린 두 파일로 세어 본 뒤 개발 DB에 넣었다.
  - `backend/lib/facilityImport.js`(신규): 인코딩 자동 판별(UTF-8 → 안 되면 CP949, Node 내장 TextDecoder), CSV 읽기, 파일 종류 판별, 시설 유형 → 종목 표, 같은 장소 묶기, 대표 종목 고르기, EPSG:5174 → WGS84 좌표 변환(새 패키지 없이 직접 구현), DB 넣기(한 트랜잭션, `(source, source_id)` 로 다시 넣어도 중복 없음).
  - `backend/import_facilities.js`(신규, `npm run import:facilities -- <CSV> [--apply]`): 기본은 세기만 하고, `--apply` 면 `DATABASE_URL` DB 에 넣는다.
  - 원본 CSV 는 저장소에 넣지 않았다. 받는 곳과 실행 방법은 `backend/README.md` '체육시설 가져오기'.
- 결과 (세어 보기 → 개발 DB `wheretoplay_dev` 에 넣기):
  - 전국공공시설개방정보표준데이터: 7,390줄. 6개 종목에 맞는 줄 2,104(그중 국외 좌표 3줄 제외), 맞는 종목이 없는 줄 5,286(회의실·강의실·강당·다목적실·전시실이 약 2,800줄, 족구장 176, 골프장 70 등). 장소 1,493곳으로 묶었고 종목 2개 이상이 907곳. 종목별(추가 종목 포함) 축구 597, 풋살 569, 농구 564, 배드민턴 561, 테니스 249, 야구 92. 같은 파일을 두 번 넣어 새 장소 0곳·갱신 1,493곳으로 중복이 안 생기는 것을 확인했다.
  - 생활_등록체육시설업: 5줄(자동차경주장 4, 종합체육시설 1). 6개 종목에 맞는 곳이 없어 0곳. 좌표 변환은 이 5곳(영암 서킷, 인제 스피디움 등)이 실제 위치에 맞게 나오는 것으로 확인했다.
  - 서버를 띄워 서울 영역 조회 79곳, 전국 영역 조회는 300곳에서 잘리고 안내 헤더가 붙는 것을 확인했다.
- 종목 규칙: 기획서 '실제 파일 확인 결과'와 '시설 유형 → 종목 연결'에 적었다. 운동장 → 축구, 체육센터 → 배드민턴·농구처럼 이름으로 정한 부분은 브랜든 확인이 필요하다.
- 변경 파일: backend/lib/facilityImport.js·import_facilities.js(신규), backend/tests/facilityImport.test.js(신규), backend/package.json(`import:facilities`), backend/README.md, docs/PLANNING.md
- 테스트: 통과 — 백엔드 329개(신규 14), 프론트엔드 129개.
- 다음 할 일: 동호회 개설·일정 등록의 장소 고르기를 검색형으로(기획서에 항목 추가). 그다음 1단계 순서대로 동호회 급구.
- 결정 필요: 이름으로 정한 종목 규칙(운동장 → 축구, 체육센터 → 배드민턴·농구)을 이대로 둘지. 족구·배구를 종목으로 더할지.
- 제안: 사설 풋살장·테니스장은 등록체육시설업이 아닌 다른 업종 파일에 있을 수 있어, 체육시설업 업종 목록을 한 번 훑어보면 좋다.

## 2026-12-16 (추가 회차 4: 한 장소에 여러 종목 + 출처 칸)
- 한 일: `backend/migrations/002_venue_sports_and_source.sql` 추가.
  - `venue_sports`(장소-종목 연결 표): 장소 하나에 종목 여러 개. 종목명은 `sports.name` 을 따르고(외래키), 관리자가 종목 이름을 바꾸면 DB가 함께 바꾼다. `venues.sport` 는 대표 종목으로 그대로 두고, 대표 종목이 생기거나 바뀌면 트리거가 연결 표를 맞춘다(바뀔 때 예전 대표 종목 줄만 바꾸고 추가 종목은 남긴다). 기존 장소는 대표 종목을 연결 표로 옮겼다.
  - `venues.source`, `venues.source_id`: 어디서 가져온 장소인지와 원래 번호. `(source, source_id)` 가 유일해서 같은 데이터를 다시 가져와도 두 번 생기지 않는다. 사용자 제보·샘플은 둘 다 비워 둔다.
  - API: 장소 목록·메뉴판·관리자 장소 응답에 `sports`(대표 종목이 맨 앞)를 더했다. `sport` 는 그대로 있어 예전 화면도 동작한다. `?sport=` 필터는 추가 종목도 찾는다. 관리자 `PUT /api/admin/venues/:id` 에 `sports` 배열(통째로 바꾸기, 최대 10개, 없는 종목 400). 관리자 종목 목록의 장소 수는 추가 종목까지 센다(쓰는 장소가 있으면 삭제 막기도 같다). 관리자 장소 응답에 `source`, `source_id`.
  - 프론트엔드: 탐색 목록·요약 카드와 장소 메뉴판에 종목 배지를 모두 보여 준다. 홈 종목 메뉴와 동호회 개설의 장소 고르기도 추가 종목으로 걸린다(`utils/venues.js`).
  - 샘플 데이터: 마포 구민 체육센터에 탁구를 추가 종목으로 넣었다.
  - `db.js` 의 `dbRun` 은 INSERT 에 `RETURNING id` 를 붙이므로, id 칸이 없는 `venue_sports` 에 넣을 때는 `RETURNING venue_id` 를 직접 적는다.
- 이유: 브랜든이 정한 순서(2026-12-16)의 4번. 5번 체육시설 가져오기의 준비.
- 변경 파일: backend/migrations/002_venue_sports_and_source.sql(신규), backend/setup_db.js, backend/lib/venues.js, backend/routes/venues.js, backend/routes/admin.js, backend/db.js(주석), backend/tests/venueSports.test.js(신규), frontend/src/utils/venues.js·venues.test.js(신규), frontend/src/pages/Explore.js·Home.js·ClubCreate.js·VenueDetail.js, frontend/src/App.test.js
- 테스트: 통과 — 백엔드 315개(신규 12), 프론트엔드 129개(신규 2). 001만 적용되고 장소가 있는 DB에 002를 적용해 기존 장소가 연결 표로 옮겨지는 것도 확인했다.
- 다음 할 일: 5번 체육시설 가져오기.
- 결정 필요: 없음
- 제안: 관리자 장소 편집 화면에 종목 여러 개 고르기 칸을 더하면 운영자가 직접 고칠 수 있다(API 는 준비됨). 동호회 개설 때 새 장소 제보도 종목을 여러 개 고를 수 있게 할지 나중에 정하면 된다.

## 2026-12-16 (추가 회차 3: 지도 영역만 불러오기)
- 한 일: 장소 목록 API(`GET /api/venues`)가 지도에 보이는 영역만 돌려주게 했다.
  - 백엔드: `bounds=남서위도,남서경도,북동위도,북동경도` 를 주면 그 사각형 안의 승인된 장소만 준다(잘못된 값은 400). 영역이나 검색어(`q`)가 있으면 한 번에 최대 300곳(`limit` 로 1~500 조정)만 주고, 더 있으면 응답 헤더 `X-Venues-Truncated: 1` 로 알린다(CORS 로 프론트엔드에서 읽을 수 있게 열었다). `bounds`·`q` 둘 다 없으면 예전처럼 전체(동호회 개설·일정 등록 화면이 아직 이렇게 쓴다).
  - 탐색 화면: 처음에는 설정한 동네 반경 약 5km 로 요청하고, 카카오맵이 뜨면 지도를 옮기거나 확대·축소해 멈출 때(idle)마다 보이는 영역으로 다시 요청한다(같은 영역이면 다시 안 부른다). 종목 칩은 보이는 영역 안에서 거르고 지도를 옮기지 않는다. 검색어가 있으면 영역과 상관없이 전국에서 찾고 지도를 결과에 맞춘다(예전 동작). 잘렸으면 "지도를 확대해 보세요" 안내.
  - 홈 화면: '주변 장소'를 설정한 동네 반경 약 15km 안에서만 받는다. 동네를 바꾸면 다시 받는다.
- 이유: 브랜든이 정한 순서(2026-12-16)의 3번. 체육시설 전국 데이터를 넣으면 장소가 수천 곳이 된다.
- 변경 파일: backend/routes/venues.js, backend/server.js(CORS 노출 헤더), backend/tests/venues.test.js, frontend/src/api/explore.js, frontend/src/components/ExploreMap.js, frontend/src/pages/Explore.js, frontend/src/pages/Home.js, frontend/src/location/geo.js(`boundsAround`, `formatBounds`), frontend/src/App.test.js
- 테스트: 통과 — 백엔드 303개(신규 6), 프론트엔드 127개(신규 3, 종목 칩이 지도를 옮기지 않게 바뀐 기존 테스트 1개 수정).
- 다음 할 일: 4번 한 장소에 여러 종목 + 출처 칸.
- 결정 필요: 없음
- 제안: 동호회 개설·일정 등록의 장소 고르기도 체육시설을 넣은 뒤에는 전체 목록 대신 검색형(이름·주소 검색 + 가까운 순)으로 바꿔야 한다.

## 2026-12-16 (추가 회차 2: PostgreSQL 전환, 개발용)
- 한 일: 백엔드 DB를 SQLite(sqlite3)에서 PostgreSQL(pg)로 옮겼다. 개발·테스트용 로컬 PostgreSQL 기준이고 호스팅은 정하지 않았다. API 응답 모양은 그대로다.
  - `backend/db.js`: pg 연결 풀. SQL 은 계속 `?` 로 쓰고 보내기 직전에 `$1…` 로 바꾼다(따옴표·주석 안은 그대로). `dbRun` 은 INSERT 에 `RETURNING id` 를 붙여 `{ lastID, changes }` 를 유지한다. bigint→숫자, timestamp→'YYYY-MM-DD HH:MM:SS' 문자열, date→문자열로 받는다. 연결 시간대를 Node 프로세스 시간대로 맞춰 SQLite `datetime('now','localtime')` 과 같은 기준이 되게 했다. `dbTransaction` 은 한 연결에서 BEGIN~COMMIT. `isConstraintError`(오류 코드 23xxx)가 `SQLITE_CONSTRAINT` 검사를 대신한다.
  - 테이블: `backend/migrations/001_initial_schema.sql` (+ `lib/migrate.js`, `npm run db:migrate`). 적용한 파일은 `schema_migrations` 에 남는다. 서버는 적용 안 된 마이그레이션이 있으면 안내하고 멈춘다. `setup_db.js` 는 DB가 없으면 만들고, 테이블을 지운 뒤 마이그레이션 + 샘플 데이터. SQLite 전용 `migrate_club_roles.js` 는 지웠다.
  - SQL 수정: `datetime(...)` → `LOCALTIMESTAMP(0)` 등, `CURRENT_TIMESTAMP` → `(now() AT TIME ZONE 'UTC')`(SQLite 처럼 UTC), 참/거짓 식은 `::int`, `SUM(x = 'y')` → `SUM((x = 'y')::int)`, `INSERT OR IGNORE` → `ON CONFLICT DO NOTHING`, `LIKE` → `ILIKE`(SQLite 처럼 영문 대소문자 무시), `GROUP BY` 에 함께 고르는 표의 id 추가, 참석 투표 INSERT…SELECT 의 자리표시자 형 지정, `maxOrder` 별칭 따옴표, 관리자 종목 이름 바꾸기의 수동 BEGIN 을 `dbTransaction` 으로.
  - 테스트: 파일마다 임시 PostgreSQL DB(`wtp_test_…`)를 만들고 끝나면 지운다(`TEST_DATABASE_URL` → `.env` 의 `DATABASE_URL` 서버 사용). 시간대 UTC·Asia/Seoul·America/Los_Angeles 로 돌려 모두 통과했다.
  - 문서: `backend/README.md`(신규, Mac 설치·실행), `backend/.env.example`(DATABASE_URL), 기획서 기술 구조 표.
  - PostGIS 는 쓰지 않았다. 지도 영역 검색은 위경도 범위 + 인덱스로 충분하고, 쓰면 Mac·서버마다 확장 설치가 하나 더 필요하다. 반경·거리순을 DB에서 해야 할 때 다시 본다.
- 이유: 브랜든이 정한 순서(2026-12-16)의 2번.
- 변경 파일: backend/db.js, backend/lib/migrate.js·migrate.js·migrations/001_initial_schema.sql(신규), backend/setup_db.js, backend/server.js, backend/routes/admin.js·auth.js·schedules.js·venues.js, backend/lib/schedules.js, backend/tests/helpers.js, backend/package.json(pg 추가, sqlite3 제거, db:migrate), backend/README.md(신규), backend/.env.example, frontend 주석 3곳
- 테스트: 통과 — 백엔드 297개(PostgreSQL 16), 프론트엔드 124개. 임시 DB로 `node server.js` 를 띄워 로그인·장소·번개·일정·채팅·내 동호회 응답 확인.
- 다음 할 일: 3번 지도 영역만 불러오기.
- 결정 필요: 없음 (예전 SQLite 개발 데이터는 옮기지 않았다. 샘플 데이터로 다시 만든다)
- 제안: 시각 칸을 지금은 SQLite 때 동작에 맞춰 '시간대 없는 시각'으로 두었다. 실제 배포 전에 `timestamptz` 로 바꾸고 응답을 ISO 형식으로 통일하면 서버 위치(시간대)에 덜 묶인다. 프론트엔드 날짜 표시도 함께 바꿔야 해서 따로 하는 게 좋다.

## 2026-12-16 (추가 회차 1: server.js 분리 4차)
- 한 일: `server.js` 기능별 분리 4차(일정·참석 + 동호회 권한 함수). 동작은 바꾸지 않고 코드를 옮기기만 했다. `server.js`는 1,627줄 → 1,090줄.
  - 옮기기 전에 테스트를 먼저 추가했다: `schedules.test.js` 19개. 일정 목록(401·403·400·404, 예정/지난 구분과 정렬, 참석 집계, 마감 사유, `can_manage`), 일정 상세(응답자 명단, 이메일·전화번호 없음), 참석 투표(잘못된 값, 지난 일정·투표 마감 409, 정원 마감 시 참석만 409, 한마디 유지·100자 자르기, 같은 사람은 한 줄), 내 일정(참석만·시작 순, `responses` 필터, 탈퇴한 동호회 제외), 번개(비공개 동호회 제외, `days`·`limit`, 정원 찬 일정, 승인 안 된 장소면 동호회 기본 장소). 옮기기 전 코드에서 모두 통과한 것을 확인하고 따로 커밋했다.
  - `backend/lib/clubAuth.js`(신규): 직책 상수, `roleLabel`, `myRoleFields`, `createClubAuth({ dbGet })` → `getClubContext`·`getAuthorizedClubContext`.
  - `backend/lib/schedules.js`(신규): `RSVP_RESPONSES`, `SCHEDULE_SELECT`, `scheduleDto`, `normalizeDateTime`, `nowLocal`, `createScheduleHelpers({ dbGet, dbAll })` → `getScheduleDetail`·`validateScheduleInput`.
  - `backend/lib/params.js`(신규): `optionalInt`, `idParamPlain` (동호회 개설과 일정이 같이 쓴다).
  - `backend/routes/schedules.js`(신규): 일정 목록·등록·상세·투표·수정·삭제, 내 일정, 번개를 `createSchedulesRouter({ dbGet, dbAll, dbRun, clubAuth })`로. 주소가 여러 갈래라 `/api`에 붙이고 `router.use(authMiddleware)`는 쓰지 않았다(번개는 비로그인도 본다).
  - 탈퇴·강퇴 때 투표를 지우는 `cleanupDepartedMember`는 소켓(`io`)을 쓰므로 `server.js`에 남겼다.
  - 라우터 연결을 끊으면 34개가 실패하는 것을 확인했다(확인 후 원복). 임시 DB로 `node server.js`를 띄워 번개 200, 일정 API 비로그인 401, 없는 주소 404를 확인했다.
- 이유: 브랜든이 정한 순서(2026-12-16)의 1번. 남은 동호회 회원·운영·직책·채팅 API는 `server.js`에 있지만, 로드맵에서 정한 분리 범위(관리자·인증·내 정보·장소·일정)는 끝나 체크박스를 `[x]`로 바꿨다.
- 변경 파일: backend/lib/clubAuth.js·schedules.js·params.js(신규), backend/routes/schedules.js(신규), backend/server.js, backend/tests/schedules.test.js(신규), backend/tests/usersMe.test.js(테스트 이름)
- 테스트: 통과 — 백엔드 297개(기존 278 + 신규 19), 프론트엔드 124개.
- 다음 할 일: 2번 PostgreSQL 전환(개발용).
- 결정 필요: 없음
- 제안: 동호회 회원·운영·직책 API(약 600줄)도 나중에 `routes/clubs.js`로 옮기면 `server.js`가 연결·소켓만 남는다. 급하지 않다.

## 2026-12-16
- 한 일: `server.js` 기능별 분리 3차(종목 + 장소·제보). 동작은 바꾸지 않고 코드를 옮기기만 했다. `server.js`는 1,861줄 → 1,627줄.
  - 옮기기 전에 테스트를 먼저 추가했다: `venues.test.js` 40개. 종목 목록(비활성 제외·노출 순서), 장소 목록(승인된 장소만, 종목·검색어 필터, `%`·`_` 글자 그대로 검색, 동호회 정렬, 로그인 시 내 가입 상태, 잘못된 토큰은 비로그인 처리), 장소별 동호회 목록(400·404 포함), 장소 제보(401, 입력 검증 12가지, 비활성 종목, 근처 같은 이름 409, 항상 승인 대기로 저장, 위경도 6자리, 승인 대기 10개 한도), 동호회 개설의 새 장소(승인 대기 장소 재사용, 승인된 장소면 409와 기존 장소 안내, 한도). 옮기기 전 코드에서 모두 통과한 것을 확인하고 따로 커밋했다.
  - `backend/lib/venues.js`(신규): `createVenueHelpers({ dbGet, dbRun })`가 `parseNewVenue`·`findNearbyVenue`·`countPendingReports`·`insertPendingVenue`를 만든다. `MAX_PENDING_REPORTS`·`KOREA_BOUNDS`도 여기로. 장소 라우터, 동호회 개설(`server.js`), 관리자 라우터가 같은 함수를 쓴다.
  - `backend/lib/clubs.js`(신규): `RECRUIT_STATUS_LABEL`. 동호회 API를 나눌 때 공용 함수를 이 파일에 모으면 된다.
  - `backend/routes/sports.js`(신규): `GET /api/sports`.
  - `backend/routes/venues.js`(신규): `GET /api/venues`, `POST /api/venues`, `GET /api/venues/:venueId/clubs`를 `createVenuesRouter({ dbGet, dbAll, venueHelpers })`로. 비로그인도 보는 API가 있어 `router.use(authMiddleware)`는 쓰지 않았다.
  - 두 라우터 연결을 끊으면 각각 42개·2개가 실패하는 것을 확인했다(확인 후 원복). 임시 DB로 `node server.js`를 실제로 띄워 종목·장소·장소별 동호회·번개 200, 잘못된 ID 400, 없는 주소 404, 비로그인 제보 401을 확인했다.
- 이유: 직전 회차의 "다음 할 일"(로드맵 1단계 넷째 항목의 3차 — 장소·제보). 분리가 남아 있어 체크박스는 아직 `[ ]`.
- 변경 파일: backend/lib/venues.js(신규), backend/lib/clubs.js(신규), backend/routes/sports.js(신규), backend/routes/venues.js(신규), backend/server.js, backend/tests/venues.test.js(신규)
- 테스트: 통과 — 백엔드 278개(기존 238 + 신규 40), 프론트엔드 124개.
- 다음 할 일: `server.js` 분리 4차 — **일정·참석**. `/api/clubs/:clubId/schedules`(GET·POST), `/api/schedules/:scheduleId`(GET·PUT·DELETE), `/api/schedules/:scheduleId/rsvp`, `/api/users/me/schedules`, 그리고 일정 함수(`scheduleDto`, `SCHEDULE_SELECT`, `normalizeDateTime`, `validateScheduleInput`, `getScheduleManageContext`, `RSVP_RESPONSES`)를 `routes/schedules.js`와 `lib/schedules.js`로 옮긴다. 일정 API는 동호회 권한 함수(`getAuthorizedClubContext` 등)에 기대므로, 그 함수들을 먼저 `lib/clubAuth.js`로 빼고(인자로 DB 헬퍼를 받는 방식) 일정 라우터에 넘기는 순서가 자연스럽다. 일정 조회·참석 응답 테스트가 적으면 먼저 추가한다. `/api/meetups`도 일정 데이터를 쓰므로 함께 옮길지 그때 판단한다.
- 결정 필요: 없음
- 제안:
  - 전국 출시와 공공 체육시설 데이터 미리 채우기가 정해졌는데, `GET /api/venues`는 승인된 장소 **전부**를 동호회 목록까지 붙여 한 번에 돌려준다. 장소가 수천 곳이 되면 지도 첫 화면이 느려진다. 지도에 보이는 영역(남서·북동 좌표)이나 현재 위치 반경으로 거르는 파라미터를 로드맵 1단계 "공공 체육시설 데이터" 항목 앞에 작은 항목으로 넣는 것을 제안한다(PostgreSQL로 옮길 때 PostGIS를 쓰면 이 검색이 쉬워진다).
  - 근처 중복 장소 검사는 이름이 정확히 같아야 걸린다. "잠실 배드민턴장"과 "잠실배드민턴장"은 다른 장소로 제보된다. 공공 데이터를 넣으면 사용자 제보와 이름 표기가 달라 중복이 생기기 쉬우니, 그 항목을 할 때 공백을 무시하고 비교하거나 관리자 승인 화면에 근처 장소를 같이 보여 주는 것을 고려하면 좋겠다.

## 2026-12-15
- 한 일: `server.js` 기능별 분리 2차(인증 + 내 정보). 동작은 바꾸지 않고 코드를 옮기기만 했다. `server.js`는 2,005줄 → 1,861줄.
  - 옮기기 전에 테스트를 먼저 추가했다: `auth.test.js`(가입·로그인·내 정보 조회 25개)와 `usersMe.test.js`(프로필 수정·비밀번호 변경 24개). 이메일 소문자 처리, 본문의 `is_admin`·`email`이 무시되는지, 틀린 비밀번호와 없는 이메일이 같은 401 메시지인지, 비밀번호가 bcrypt 해시로 저장되는지, 지워진 계정 토큰 처리 등. 옮기기 전 코드에서 모두 통과한 것을 확인하고 따로 커밋했다.
  - `backend/lib/users.js`(신규): `createSignToken(secret, expiresIn)`, `publicUser`, `EMAIL_RE`, `BCRYPT_ROUNDS`. `server.js`는 `signToken = createSignToken(JWT_SECRET, JWT_EXPIRES_IN)`을 만들어 라우터에 넘긴다.
  - `backend/routes/auth.js`(신규): `/api/auth` 3개(register, login, me)를 `createAuthRouter({ dbGet, dbRun, signToken })`로.
  - `backend/routes/users.js`(신규): `PUT /api/users/me`, `PUT /api/users/me/password`를 `createUsersRouter({ dbGet, dbRun, signToken })`로. `GET /api/users/me/schedules`는 일정 함수(`RSVP_RESPONSES` 등)에 기대므로 `server.js`에 남겼다. 그래서 이 라우터는 `router.use(authMiddleware)`를 쓰지 않고 라우트마다 붙였다(쓰면 남은 라우트·없는 주소까지 먼저 401이 된다).
  - 라우터 연결 확인 테스트 4개 추가(남은 내 일정 API 200·401, `/api/users`·`/api/auth`의 없는 주소 404). 두 라우터 연결을 끊으면 48개, 라우터에 `use(authMiddleware)`를 걸면 1개가 실패하는 것을 확인했다(확인 후 원복).
  - 임시 DB로 `node server.js`를 실제로 띄워 로그인·내 정보·프로필 수정·내 일정·가입·종목 목록이 정상 응답하는 것을 확인했다.
- 이유: 직전 회차의 "다음 할 일"(로드맵 1단계 넷째 항목의 2차 — 인증 + 내 정보). 분리가 남아 있어 체크박스는 아직 `[ ]`. 12-15 밤 루틴 회차는 저장소 푸시 권한 문제로 실패해 그때 만든 테스트가 남지 않았고, 이번 회차에서 같은 범위를 다시 만들었다.
- 변경 파일: backend/lib/users.js(신규), backend/routes/auth.js(신규), backend/routes/users.js(신규), backend/server.js, backend/tests/auth.test.js(신규), backend/tests/usersMe.test.js(신규)
- 테스트: 통과 — 백엔드 238개(기존 185 + 신규 53), 프론트엔드 124개.
- 다음 할 일: `server.js` 분리 3차. 남은 구역은 장소·제보, 동호회·권한, 일정·참석, 채팅 REST, 동호회 개설, 번개(`/api/meetups`), 운영 CRUD, 회장 전용, 소켓. 3차로 **장소·제보**(`/api/sports`, `/api/venues` GET·POST, `parseNewVenue` 등)를 `routes/venues.js`로 옮기는 것을 권한다. `parseNewVenue`는 관리자 라우터도 쓰므로 `lib/venues.js`로 빼서 두 곳이 같이 쓰게 한다. 장소 API 테스트가 적으면 먼저 몇 개 추가하고 시작한다. 그 다음이 일정·참석(+ `/api/users/me/schedules`), 마지막이 동호회 권한 함수(`lib/clubAuth.js`).
- 결정 필요: 없음
- 제안:
  - 가입은 비밀번호 길이 상한이 없는데 비밀번호 변경은 72자로 막는다. bcrypt는 72바이트 뒤를 버리므로, 가입 때 72자보다 긴 비밀번호를 쓰면 앞 72바이트만 맞아도 로그인된다. 가입에도 같은 상한을 두면 좋겠다(이번 회차는 동작을 바꾸지 않는 분리라 테스트에 넣지 않았다).
  - 지워진 계정의 토큰으로 요청하면 `GET /api/auth/me`는 404, `PUT /api/users/me`와 비밀번호 변경은 401로 다르다. 프론트엔드가 둘 다 "다시 로그인"으로 처리하는지 확인하고, 하나로 맞추면 좋겠다.
  - 가입 때 닉네임은 앞뒤 공백만 지우는데, 프로필 수정은 연속 공백도 하나로 줄인다. 같은 규칙으로 맞추면 좋겠다.

## 2026-12-12
- 한 일: `server.js` 기능별 분리 1차. 동작은 바꾸지 않고 코드를 옮기기만 했다. `server.js`는 2,469줄 → 2,006줄.
  - `backend/db.js`(신규): DB 연결, `club_roles` 마이그레이션 확인, `dbGet`/`dbAll`/`dbRun`/`dbTransaction`을 `createDb(DB_PATH)` 하나로 모았다. `server.js`는 `const { db, dbGet, ... } = createDb(DB_PATH)`로 받는다. 앞으로 나눌 라우트 파일도 이 헬퍼를 인자로 받으면 된다.
  - `backend/routes/admin.js`(신규): 관리자 API 13개를 `createAdminRouter({ dbGet, dbAll, dbRun, parseNewVenue, onClubDeleted })`로 옮겼다(본문은 그대로, 들여쓰기만). 공유 함수는 전역에서 꺼내지 않고 인자로 넘기는 방식으로 정했다 — 파일이 무엇에 기대는지 맨 위에서 보인다.
  - socket.io(`io`)는 `server.js`에 남기고, 관리자의 동호회 삭제 뒤 채팅방 정리는 `onClubDeleted` 콜백으로 넘겼다. 이 연결은 기존 테스트가 잡지 못해서, 실제 소켓으로 채팅방에 들어간 뒤 관리자가 동호회를 지우면 메시지를 못 보내는지 확인하는 테스트(`adminClubDeleteSocket.test.js`)를 추가했다. 콜백을 일부러 끊으면 실패하는 것도 확인했다(확인 후 원복). 이를 위해 `socket.io-client`를 백엔드 개발 의존성으로 넣고, `tests/helpers.js`가 `server`도 돌려주게 했다.
  - 임시 DB로 `node server.js`를 실제로 띄워 공개 API 200, 관리자 API 비로그인 401, 없는 API 404를 확인했다.
- 이유: 직전 회차의 "다음 할 일"(로드맵 1단계 넷째 항목의 1차 — 의존성이 적은 관리자 API부터). 분리가 남아 있어 체크박스는 아직 `[ ]`.
- 변경 파일: backend/db.js(신규), backend/routes/admin.js(신규), backend/server.js, backend/tests/adminClubDeleteSocket.test.js(신규), backend/tests/helpers.js, backend/package.json, backend/package-lock.json
- 테스트: 통과 — 백엔드 185개(기존 184 + 신규 1), 프론트엔드 124개.
- 다음 할 일: `server.js` 분리 2차. 남은 구역은 장소·제보(127~222행), 인증(223~), 동호회·권한(306~762), 일정·참석(763~), 채팅 REST(1034~), 동호회 개설(1101~), 내 정보(1253~), 운영 CRUD(1430~), 회장 전용(1636~), 소켓(1910~). 2차로 의존성이 적은 **인증 + 내 정보(프로필·비밀번호)**를 `routes/auth.js`·`routes/users.js`로 옮기는 것을 권한다. `signToken`·`publicUser`·`EMAIL_RE`는 `backend/lib/` 같은 공용 파일로 빼고, `/api/users/me/schedules`는 일정 쪽 함수(`scheduleDto` 등)에 기대므로 일정 분리 때 함께 옮긴다. 인증 API는 테스트가 거의 없으니 옮기기 전에 회원가입·로그인·내 정보 수정 테스트를 먼저 몇 개 추가하고 시작하면 안전하다. 동호회 권한 함수(`getClubContext` 등)는 여러 구역이 함께 쓰므로 마지막에 `lib/clubAuth.js`로 뺀다.
- 결정 필요: 없음
- 제안:
  - 기획서 "기술 구조"의 `server.js` 약 2,400줄, 폴더 구조(`backend/server.js: 모든 API`)는 분리가 끝나면 고쳐야 한다. 분리가 모두 끝난 회차에 고칠 내용을 로그에 정리해 두겠다(자동 작업은 체크박스만 바꾼다).
  - 관리자 API를 옮기면서 보니 URL의 숫자 ID 검사 함수가 두 벌(`idParam` — 관리자, `idParamPlain` — 일정 운영)이다. 같은 일을 하므로 분리 막바지에 공용 함수 하나로 합치면 좋다.

## 2026-12-11
- 한 일: 백엔드 권한 테스트 3차(관리자 API). 테스트 102개를 2개 파일로 추가했다(서버 코드는 바꾸지 않음). 이로써 로드맵 "백엔드 권한 테스트" 항목을 `[x]`로 표시했다.
  - 접근 권한(`adminAccess.test.js`): `/api/admin/*` 13개 API 전부에 대해 토큰 없음·다른 비밀키 토큰 401, 만료 토큰 401, 삭제된 계정 401, 일반 회원·동호회 회장·부회장 403, 관리자는 통과. 권한 없는 요청은 실제 ID로 보내고 DB가 그대로인지 확인. 관리자 권한을 해제하거나 새로 주면 이미 발급된 토큰에도 바로 반영됨.
  - 동작(`adminActions.test.js`): 제보 장소는 승인 대기·지도 비노출 → 승인하면 지도에 나오고, 반려하면 사라짐. 승인 대기 목록은 오래된 순·제보자 표시. 잘못된 상태 값·빈 요청 400, 없는 장소 404, 국외 좌표 수정 400. 관리자 권한 — 본인 해제 400, 잘못된 값 400, 없는 회원 404, 부여 즉시 관리자 API 사용 가능, 다른 관리자 해제 가능. 동호회가 있는 장소 삭제 409 / force 시 동호회까지 삭제, 관리자 동호회 삭제 시 회원·일정·투표·채팅방·직책·장부 삭제, 쓰는 장소가 있는 종목 삭제 409, 종목 이름 변경 시 장소 종목명 동기화·중복 409, 비활성 종목은 공개 목록에서 빠짐.
  - 관리자 미들웨어의 403 검사와 "본인 권한 해제 금지" 검사를 일부러 없애면 각각 46개·3개가 실패하는 것도 확인했다(확인 후 원복).
- 이유: 직전 회차의 "다음 할 일"(백엔드 권한 테스트 3차), 로드맵 1단계 셋째 항목의 마지막 부분.
- 변경 파일: backend/tests/adminAccess.test.js(신규), backend/tests/adminActions.test.js(신규), docs/PLANNING.md(체크박스)
- 테스트: 통과 — 백엔드 184개(기존 82 + 신규 102), 프론트엔드 124개. 테스트를 쓰면서 발견한 버그는 없다.
- 다음 할 일: 로드맵 1단계 넷째 항목 — `server.js`(약 2,400줄)를 기능별 파일로 분리. 동작은 그대로 두고 백엔드 테스트 184개로 확인한다. 한 번에 다 하지 말고 1차로 관리자 API(`adminRouter`, 파일 끝부분, 의존성이 적음)를 `backend/routes/admin.js` 같은 파일로 옮기고, `dbGet`/`dbAll`/`dbRun`·`io`·`parseNewVenue` 같은 공유 함수를 어떻게 넘길지(예: `backend/db.js` 분리) 정하는 것부터 시작한다.
- 결정 필요: 없음
- 제안:
  - 지난 기록에 관리자 API가 14개라고 적었는데 실제 라우트는 13개다(통계 1, 장소 4, 동호회 2, 회원 2, 종목 4). 기획서의 "관리자 14개 포함"도 13개로 고치면 정확하다.
  - "마지막 남은 관리자는 해제할 수 없다(409)" 검사는 API로는 닿을 수 없는 코드다. 요청자는 항상 관리자이고 본인 해제는 먼저 400으로 막히므로, 관리자가 1명이면 해제할 사람이 없다. 해롭지는 않으니 방어 코드로 두되, 나중에 "관리자 스스로 물러나기"를 허용하려면 그때 의미가 생긴다.
  - 관리자가 장소를 지우면(`force=true`) 동호회·일정·채팅이 함께 지워지는데, 그 동호회 회원들에게 알릴 방법이 없다. 알림 기능(3단계)을 만들 때 함께 고려하면 좋겠다.

## 2026-12-10
- 한 일: 백엔드 권한 테스트 2차. 테스트 53개를 3개 파일로 추가했다(서버 코드는 바꾸지 않음).
  - 직책(`clubRoles.test.js`): 직책 목록·만들기·수정·삭제·부여는 회장만. 모든 권한이 켜진 부회장·일반 회원·비회원·서비스 관리자는 403. 예약어(회장)·중복 이름·잘못된 권한 값 거부, 다른 동호회 직책 ID로 수정·부여 404, 회장 본인 직책 변경 400, 직책 부여·해제 시 권한이 실제로 생기고 사라짐, 직책 삭제 시 그 직책 회원이 일반 회원이 되어 관리 화면 403.
  - 일정(`schedulePermission.test.js`): 등록·수정·삭제는 회장·부회장·총무(일정 관리)만. 일반 회원·비회원·다른 동호회 회장 403, 직책의 일정 권한을 끄면 총무도 403, 지난 일정 수정 409(권한 없는 사람은 403이 먼저), 다른 동호회 일정 수정 403, 삭제 시 참석 투표도 삭제.
  - 운영(`clubGovernance.test.js`): 강퇴 — 총무·일반 회원·비회원 403, 부회장은 회장·직책 있는 운영진을 못 내보냄, 본인 400, 내보낸 회원은 다가오는 일정 투표 삭제·재가입 409, 회장은 운영진도 내보냄. 동호회 정보 수정 — 정보 관리 권한 없으면 403. 회장 위임 — 회장만, 본인 400, 비회원 404, 동호회 10개 회장에게 409, 위임 후 이전 회장은 위임·폐쇄·직책 관리 403. 동호회 폐쇄 — 부회장 포함 회장 외 403, 폐쇄 시 일정·투표·장부·채팅방·메시지·회원·직책 모두 삭제되고 다른 동호회는 그대로.
  - 직책 API의 회장 검사와 강퇴의 "운영진은 일반 회원만" 검사를 일부러 느슨하게 바꾸면 14개가 실패하는 것도 확인했다(확인 후 원복).
- 이유: 직전 회차의 "다음 할 일"(백엔드 권한 테스트 2차), 로드맵 1단계 셋째 항목. 관리자 API(3차)는 다음 회차로 남겨 체크박스는 아직 `[ ]`.
- 변경 파일: backend/tests/clubRoles.test.js(신규), backend/tests/schedulePermission.test.js(신규), backend/tests/clubGovernance.test.js(신규)
- 테스트: 통과 — 백엔드 82개(기존 29 + 신규 53), 프론트엔드 124개. 테스트를 쓰면서 발견한 버그는 없다.
- 다음 할 일: 백엔드 권한 테스트 3차 — 관리자 API(`/api/admin/*`, 14개). 비로그인 401, `is_admin` 아닌 사용자(동호회 회장 포함) 403, 관리자는 통과. 장소 승인·반려, 관리자 권한 부여(자기 권한 해제 등 예외 처리)를 중심으로. 끝나면 로드맵 체크박스를 `[x]`로 바꾸고 다음 항목(`server.js` 기능별 분리)으로 넘어간다.
- 결정 필요: 없음
- 제안:
  - 강퇴된 회원은 상태가 `rejected`가 되어 가입 거절된 사람과 구분되지 않고, 다시는 가입 신청할 수 없다. "거절"과 "강퇴"를 나누거나, 운영진이 강퇴를 풀어 줄 수 있게 할지 정해 두면 좋겠다(지금 동작은 테스트로 고정해 두었다).
  - 원격 저장소 주소가 `kodeit-brandon/WhereToPlay`로 바뀌었다는 안내가 푸시 때 나온다. 동작에는 문제없다.

## 2026-12-09
- 한 일: 백엔드 권한 테스트 1차. 백엔드에 Jest + supertest 테스트 환경을 만들고(`cd backend && npm ci && npm test`), 가입 신청·승인·거절 테스트 29개를 추가했다. 테스트 파일마다 임시 폴더에 새 SQLite DB를 만들어 `setup_db.js` 샘플 데이터를 넣으므로 개발용 DB는 건드리지 않는다. `server.js`는 직접 실행할 때만 포트를 열고 app/server/db를 내보내도록 마지막 몇 줄만 바꿨다(동작 변경 없음, 실제 실행 확인). 승인 API의 권한 검사를 일부러 느슨하게 바꾸면 테스트 7개가 실패하는 것도 확인했다.
  - 가입 신청: 비로그인·잘못된 토큰 401, 잘못된/없는 동호회 400·404, 중복·이미 가입·거절된 사람 409, 탈퇴 후 재신청(직책 초기화), 모집 마감·정원 초과 409, 삭제된 계정 401
  - 승인·거절: 일반 회원·총무(일정 권한만)·비회원·서비스 관리자·신청자 본인·다른 동호회 회장은 403, 부회장·회장은 처리 가능, 한 번 처리된 신청은 409, 정원 초과 시 승인 409, 직책에서 회원 관리 권한을 빼면 부회장도 403, 회원 목록에 이메일·전화번호 없음
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 1단계 셋째 항목. 범위가 커서 이번에는 테스트 환경 + 가입 승인 부분만 했다(체크박스는 아직 `[ ]`).
- 변경 파일: backend/server.js(끝부분), backend/package.json(test 스크립트·jest 설정·devDependencies), backend/package-lock.json, backend/tests/helpers.js(신규), backend/tests/clubJoin.test.js(신규), backend/tests/clubMemberApproval.test.js(신규)
- 테스트: 통과 — 백엔드 29개(신규), 프론트엔드 124개. 테스트를 쓰면서 발견한 버그는 없다.
- 다음 할 일: 백엔드 권한 테스트 2차 — 직책 권한(직책 만들기·수정·삭제·부여는 회장만, 일정 생성·수정·삭제는 일정 관리 권한), 강퇴(`DELETE /api/clubs/:clubId/members/:userId`), 회장 위임, 동호회 삭제. 그다음 3차로 관리자 API(`is_admin` 아닌 사용자 403). 3차까지 끝나면 체크박스를 `[x]`로. `tests/helpers.js`의 `loadTestServer()`, `authHeader()`, `USERS`를 그대로 쓰면 된다.
- 결정 필요: 없음
- 제안:
  - `RULES.md` 6번 테스트 명령에 백엔드 `cd backend && npm ci && npm test`를 적어 두면 다음 회차가 헷갈리지 않는다(규칙 파일은 브랜든이 고쳐 주세요).
  - 지금은 서비스 관리자(`is_admin`)도 동호회 회원이 아니면 동호회 가입 승인 등을 할 수 없다. 운영팀이 문제 동호회에 개입해야 할 일이 있다면 백오피스 쪽 기능으로 따로 두는 게 낫다(현재 동작을 테스트로 고정해 두었으니 바꾸려면 테스트도 같이 바꾸면 된다).

## 2026-12-08
- 한 일: 카카오맵 키 정리. `frontend/.env.example`에서 실제 JavaScript 키 값을 지우고 도메인 제한 안내를 보강했다. `frontend/README.md` 맨 위에 실행 방법과 카카오맵 키 설정 방법(한국어)을 추가했다. 예시 파일에 키처럼 보이는 값이 들어가거나 `public/index.html`에 키가 하드코딩되면 실패하는 테스트(`src/envExample.test.js`)를 추가했고, 일부러 키를 넣어 테스트가 실패하는 것도 확인했다.
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 1단계 둘째 항목.
- 변경 파일: frontend/.env.example, frontend/README.md, frontend/src/envExample.test.js(신규), docs/PLANNING.md(체크박스)
- 테스트: 통과 — 프론트엔드 124개(기존 121 + 신규 3), `CI=true npm run build` 경고 없음.
- 다음 할 일: 로드맵 1단계 셋째 항목 — 백엔드 권한 테스트. 범위가 크므로 먼저 테스트 환경(Jest + supertest, 테스트용 임시 SQLite DB)을 만들고 가입 신청·승인·거절 API부터 시작한다. `server.js`가 import 시 바로 서버를 띄우는 구조라면 app만 내보내도록 최소한으로 손봐야 할 수 있다.
- 결정 필요:
  - **카카오맵 키 (사람이 해야 함):** 키 `f6cb…51fb`는 커밋 1110e98부터 git 기록에 남아 있어 파일에서 지워도 공개 상태다. 카카오 개발자 콘솔 → 앱 설정 → 플랫폼 → Web 사이트 도메인을 실제 쓰는 주소(localhost:3000, 서비스 도메인)로만 제한하거나 키를 재발급하고, 각자 `frontend/.env.local`에 넣어 주세요. git 기록 정리(강제 푸시)는 규칙상 자동 작업이 하지 않는다. 로드맵 체크박스는 코드 쪽 작업이 끝나 `[x]`로 표시했지만, 이 콘솔 작업이 끝나야 실제로 완료다.
- 제안:
  - 루트에 README가 없다. 백엔드 실행 방법(`.env`의 JWT_SECRET 생성, `setup_db.js`)까지 담은 루트 README를 작은 항목으로 추가하면 새 기여자가 시작하기 쉽다.

## 2026-12-07
- 한 일: 홈 번개 모임 카드를 실제 데이터로 교체. 공개 API `GET /api/meetups`(공개 동호회·승인된 장소의 7일 안 일정, 제목·시간·장소·인원만 공개)를 추가하고, 홈에서 설정한 동네 기준 가까운 순으로 최대 10개를 보여준다. 카드를 누르면 동호회 기본 장소 화면(동호회 목록·가입 신청)으로 간다. 일정이 없으면 안내 문구, 불러오기 실패 시 카드 영역만 숨긴다. 제목은 "오늘의 번개 모임" → "다가오는 번개 모임". 추가로 `frontend/package-lock.json`이 package.json과 어긋나 `npm ci`가 실패하던 문제를 고쳤다(tailwindcss의 선택 의존성 yaml 항목 1개 추가, 별도 커밋).
- 이유: 직전 회차의 "다음 할 일"이자 로드맵 1단계 첫 항목.
- 변경 파일: backend/server.js, frontend/src/api/meetups.js(신규), frontend/src/utils/meetups.js(신규), frontend/src/pages/Home.js, frontend/src/components/MeetupCarousel.js, frontend/src/App.test.js, frontend/src/utils/meetups.test.js(신규), frontend/package-lock.json, docs/PLANNING.md(체크박스)
- 테스트: 통과 — 프론트엔드 121개(기존 112 + 신규 9), `CI=true npm run build` 경고 없음. 백엔드는 자동 테스트가 없어 샘플 DB로 수동 확인(비공개 동호회 제외, 정원 찬 일정 is_closed, 7일 범위 밖 제외).
- 다음 할 일: 로드맵 1단계 둘째 항목 — 카카오맵 키 정리. `frontend/.env.example`의 실제 키 값을 비우고 README 등에 설정 방법 안내. (허용 도메인 제한은 카카오 개발자 콘솔에서 사람이 해야 하는 일)
- 결정 필요:
  - 기획서 "번개 모임의 위치": 이번 구현은 로드맵 1단계 문구대로 "동호회 일정을 공개하는 방식"을 따랐다. 4단계 방식(누구나 여는 번개)으로 정하면 `/api/meetups`에 그 모임을 합치면 된다.
  - 공개 동호회의 일정 제목·시간·장소·참석 인원이 로그인 없이 보이게 됐다. 동호회가 일정별로 공개 여부를 고를 수 있어야 하는지 정해 주세요(현재는 동호회가 공개면 일정도 공개).
  - 카카오맵 키: 이미 공개 저장소에 노출됐으므로 카카오 개발자 콘솔에서 허용 도메인 제한 또는 키 재발급이 필요하다(자동 작업으로는 못 함).
- 제안:
  - 정렬 기준: 지금은 "가까운 거리 순"(같은 거리면 빠른 시간 순), 범위는 7일. 오늘 일정을 맨 앞에 두는 방식이 더 나을 수 있다. 값은 Home.js·`/api/meetups` 파라미터라 쉽게 바꿀 수 있다.
  - 기획서 "현재 구현된 기능" 표와 "현재 단계" 설명에 아직 "홈 번개 모임: 임시 데이터"로 적혀 있다. 브랜든이 표를 고쳐 주면 좋겠다(자동 작업은 체크박스만 바꾼다).
  - 카드의 "전체보기" 버튼은 아직 누를 곳이 없다. 번개 모임 전체 목록 화면을 작은 항목으로 로드맵에 넣는 것을 제안.

## 2026-12-07 (준비)
- 한 일: 자동 개선 작업 시작 준비. `auto-dev` 브랜치, 작업 규칙(RULES.md), 로그 파일 생성
- 이유: 매 회차가 이어서 작업할 수 있도록 기억 장치를 마련
- 변경 파일: docs/autodev/RULES.md, docs/autodev/LOG.md
- 테스트: 해당 없음
- 다음 할 일: 로드맵 1단계 첫 항목 — 홈 번개 모임 카드를 실제 데이터로 교체 (공개 동호회의 다가오는 일정을 가까운 순으로). 현재는 frontend/src/pages/Home.js의 MEETUP_TEMPLATES 임시 데이터를 쓴다.
- 결정 필요: 없음
- 제안: 없음
