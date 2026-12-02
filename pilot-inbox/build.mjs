import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
const read = file => readFile(new URL(file, import.meta.url), "utf8");
const out = file => new URL("dist/" + file, import.meta.url);
const [worker, form, owner] = await Promise.all(["worker.js", "form.html", "owner.html"].map(read));
await mkdir(out("server/"), { recursive: true });
await mkdir(out(".openai/"), { recursive: true });
await writeFile(out("server/index.js"), "const FORM_HTML = " + JSON.stringify(form) +
  ";\nconst OWNER_HTML = " + JSON.stringify(owner) + ";\n" + worker);
await cp(new URL(".openai/hosting.json", import.meta.url), out(".openai/hosting.json"));
await cp(new URL("drizzle/", import.meta.url), out(".openai/drizzle/"), { recursive: true });
