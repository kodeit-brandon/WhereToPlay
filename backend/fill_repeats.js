/**
 * 반복 일정 채우기: npm run repeats:fill
 *  - 끝나는 날 없는 반복 일정마다 앞으로 8주치 날짜를 만든다 (lib/repeatFill.js).
 *  - 서버(npm start)가 켜져 있으면 서버가 6시간마다 알아서 하므로 따로 돌릴 필요가 없다.
 *  - 동호회 일정·홈 목록을 열 때도 모자란 날짜를 채우므로 꼭 필요하지는 않다. 원하면 하루 한 번 cron 으로 돌린다.
 */
require('dotenv').config({ quiet: true });
const createDb = require('./db');
const { createRepeatFiller } = require('./lib/repeatFill');

async function main() {
  const db = createDb(process.env.DATABASE_URL);
  try {
    const created = await createRepeatFiller(db).fillAllRepeats();
    console.log(`✅ 반복 일정 ${created}개를 새로 만들었습니다.`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('❌ 반복 일정 채우기 실패:', err.message);
  process.exit(1);
});
