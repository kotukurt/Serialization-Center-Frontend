// Writes out/demo/scan-sheet.md: the codes a handheld scanner would read during the recorded clips
// (units of the print/pack order in groups of one case, the released pallet for the shipping clip).
// Read-only. Usage: node scan-sheet.js   (after node run.js --demo)
const path = require('path');
const fs = require('fs');
const BE = path.resolve(__dirname, '..', '..', 'zero-touch-serialization');
const { Client } = require(`${BE}/node_modules/pg`);
require(`${BE}/node_modules/dotenv`).config({ path: `${BE}/.env` });
const TENANT = process.env.E2E_TENANT || 'kestrel-cmo';
const DB = process.env.E2E_DB || 'serialization_demo';
(async () => {
  const c = new Client({ host: process.env.DB_HOST, port: +process.env.DB_PORT, user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD, database: DB });
  await c.connect();
  await c.query('BEGIN READ ONLY');
  const q = async (sql, p) => (await c.query(sql, p)).rows;
  const pr = (await q(`SELECT w.order_number, w.id FROM work_orders w WHERE w.tenant_key=$1 AND w.status IN ('READY','IN_PROGRESS') ORDER BY w.created_at DESC LIMIT 1`, [TENANT]))[0];
  const units = pr ? (await q(`SELECT '(01)'||gtin||'(21)'||serial_number c FROM identifiers WHERE work_order_id=$1 AND level='UNIT' ORDER BY serial_number`, [pr.id])).map((r) => r.c) : [];
  const ship = await q(`SELECT w.order_number, '(00)'||i.sscc c FROM identifiers i JOIN work_orders w ON w.id=i.work_order_id
                         WHERE i.tenant_key=$1 AND i.level='PALLET' AND i.parent_id IS NULL AND i.container_closed_at IS NOT NULL AND w.status='QA_RELEASED'
                           AND NOT EXISTS (SELECT 1 FROM shipment_contents sc WHERE sc.identifier_id=i.id) ORDER BY w.order_number`, [TENANT]).catch(() => []);
  let md = `# Scan sheet (fictional demo data, tenant ${TENANT})\n\nPaste one block into "Scanned codes" per case. Case codes for the pallet are shown in the container table after each case closes.\n\n`;
  if (pr) {
    md += `## Clip 3 — ${pr.order_number}: unit codes (print the labels first; any 6 printed units fill a case)\n\n`;
    for (let k = 0; k < units.length; k += 6) md += `Case ${k / 6 + 1}\n\n\`\`\`\n${units.slice(k, k + 6).join('\n')}\n\`\`\`\n\n`;
  }
  md += `## Clip 5 — released pallets ready to ship ("Scanned containers")\n\n${ship.map((s) => `- ${s.order_number}: \`${s.c}\``).join('\n') || '- none'}\n`;
  const out = path.join(__dirname, 'out', 'demo', 'scan-sheet.md');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, md);
  console.log(md);
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
