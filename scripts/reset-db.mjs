#!/usr/bin/env node
/**
 * 清空本地数据库。下次启动服务时会自动重新建表并写入示例书。
 * 只删 data/ 下的 sqlite 文件，不碰任何其他内容。
 */
import fs from "node:fs";
import path from "node:path";

const dir = path.join(process.cwd(), "data");
if (!fs.existsSync(dir)) {
  console.log("data/ 不存在，无需清理。");
  process.exit(0);
}

const targets = fs.readdirSync(dir).filter((f) => f.startsWith("app.db"));
for (const f of targets) {
  fs.rmSync(path.join(dir, f), { force: true });
  console.log("已删除", path.join("data", f));
}

console.log(targets.length ? "完成。重启服务后会写入示例书。" : "没有需要清理的库文件。");
