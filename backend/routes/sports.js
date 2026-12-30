/**
 * 종목 API — /api/sports
 *
 * server.js 에서 분리했다(동작은 그대로).
 *
 * 사용 예)
 *   app.use('/api/sports', createSportsRouter({ dbAll }));
 *
 * deps
 *   dbAll : db.js 의 헬퍼
 */
const express = require('express');

function createSportsRouter({ dbAll }) {
  const router = express.Router();

  /**
   * GET /api/sports — 활성 종목만, 노출 순서(sort_order) 오름차순
   * 200 → [{ id, name, icon, sort_order }]
   */
  router.get('/', async (req, res) => {
    const rows = await dbAll(
      'SELECT id, name, icon, sort_order FROM sports WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    );
    return res.json(rows);
  });

  return router;
}

module.exports = createSportsRouter;
