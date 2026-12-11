import { buildApp } from "./server.js";

const port = Number(process.env.PORT ?? 8000);
const host = process.env.HOST ?? "127.0.0.1";

const app = await buildApp();
await app.listen({ port, host });
console.log(`API prête : http://localhost:${port}`);
