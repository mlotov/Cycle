#!/usr/bin/env node
// Собирает React-приложение из app/ в один index.html и раскладывает статику в корень
// репозитория — именно из корня GitHub Pages раздаёт сайт https://mlotov.github.io/Cycle/.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(root, "app");
const distDir = path.join(appDir, "dist");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

function run(args, cwd) {
  const cmd = [npm, ...args].join(" ");
  console.log(`$ ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit", shell: true });
}

if (!existsSync(path.join(appDir, "node_modules"))) {
  run(["ci", "--no-audit", "--no-fund"], appDir);
}
run(["run", "build"], appDir);

const staticFiles = ["index.html", "prediction.js", "sw.js", "manifest.webmanifest", "icon.svg"];
// Текстовые файлы всегда пишем с LF: тогда сборка не зависит от ОС и настроек git.
for (const file of staticFiles) {
  const from = path.join(distDir, file);
  if (!existsSync(from)) throw new Error(`После сборки не найден файл ${file}`);
  // Vite может добавить лишний \r к переводу строки, если исходник скопирован с CRLF.
  const text = readFileSync(from, "utf8").replace(/\r+\n/g, "\n").replace(/\r/g, "\n");
  writeFileSync(path.join(root, file), text, "utf8");
}
console.log(`Готово: ${staticFiles.join(", ")} обновлены в корне репозитория.`);
