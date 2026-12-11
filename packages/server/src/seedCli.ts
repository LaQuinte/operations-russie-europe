import { ensureDb } from "./db.js";
import { insertIncident, rescore } from "./seed.js";
import { SEED_INCIDENTS } from "./seedData.js";

const args = process.argv.slice(2);
const rescoreOnly = args.includes("--rescore");

const conn = ensureDb();
if (rescoreOnly) {
  rescore(conn);
}
for (const incident of SEED_INCIDENTS) {
  insertIncident(conn, incident);
}
const count = (conn.prepare("SELECT COUNT(*) as n FROM incidents").get() as { n: number }).n;
console.log(`Base initialisée : ${count} incidents, sources incluses.`);
