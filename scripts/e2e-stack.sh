#!/bin/sh
# T-180 隔离端到端栈：一次性 Postgres/Redis/MinIO + 已构建的 server/worker + Vite 预览。
# 由 playwright.config.ts 的 webServer 拉起（E2E_MANAGED_STACK=1）或 CI 直接调用。
# 端口整体偏移避免与本机开发栈（15432/16379/19000、3000、5173）冲突；
# 结束时回收全部子进程与容器，数据不落本机开发库。
set -eu
# 全过程输出落盘到栈日志：Playwright 会吞掉 webServer 的 stdout，失败时无从追溯。
# CI 的失败诊断 artifact 会上传该文件；本地也可直接 tail 查看。
STACK_LOG=/tmp/smart-sport-e2e-stack.log
: > "$STACK_LOG"
exec >>"$STACK_LOG" 2>&1
set -x
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PG_PORT=15433
REDIS_PORT=16380
MINIO_PORT=19002
MINIO_CONSOLE_PORT=19003
API_PORT=13000
WEB_PORT=15173
PROJECT="${E2E_COMPOSE_PROJECT:-smart-sport-e2e}"
# 本机默认走 OrbStack；CI 无该 socket 时不设置，走默认 docker。
if [ -z "${DOCKER_HOST:-}" ] && [ -S /Users/johnny/.orbstack/run/docker.sock ]; then
  export DOCKER_HOST=unix:///Users/johnny/.orbstack/run/docker.sock
fi

cleanup() {
  echo "正在回收隔离端到端栈..."
  kill "${WEB_PID:-}" "${WORKER_PID:-}" "${SERVER_PID:-}" 2>/dev/null || true
  wait 2>/dev/null || true
  # 不用 compose down：退出时随机凭据变量虽仍在导出中，但按项目名直删更稳，
  # 且不依赖 compose 文件插值。仅删本项目容器与卷，不碰开发栈。
  docker ps -aq --filter "name=^${PROJECT}-" | xargs -r docker rm -f >/dev/null 2>&1 || true
  docker volume ls -q --filter "name=^${PROJECT}_" | xargs -r docker volume rm >/dev/null 2>&1 || true
  docker network ls -q --filter "name=^${PROJECT}_" | xargs -r docker network rm >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

# 随机凭据只在进程内生成，不写仓库 .env、不进日志。
# 用十六进制而非 base64：base64 含 /、+、=，直接拼进 DATABASE_URL/REDIS_URL 会让 URL 解析失败（约一半概率）。
secret() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
PG_PASS="$(secret)"
REDIS_PASS="$(secret)"
MINIO_PASS="$(secret)"
export POSTGRES_USER=smart_sport POSTGRES_DB=smart_sport POSTGRES_PASSWORD="$PG_PASS"
export POSTGRES_PORT="$PG_PORT"
export REDIS_PASSWORD="$REDIS_PASS" REDIS_PORT="$REDIS_PORT"
export MINIO_ROOT_USER=smart_sport MINIO_ROOT_PASSWORD="$MINIO_PASS"
export MINIO_PORT MINIO_CONSOLE_PORT
export DATABASE_URL="postgresql://smart_sport:${PG_PASS}@127.0.0.1:${PG_PORT}/smart_sport"
export REDIS_URL="redis://:${REDIS_PASS}@127.0.0.1:${REDIS_PORT}/0"
export S3_ENDPOINT="http://127.0.0.1:${MINIO_PORT}"
export NODE_ENV=test HOST=127.0.0.1 PORT="$API_PORT"
export S3_REGION=us-east-1 S3_BUCKET=smart-sport S3_ACCESS_KEY_ID=smart_sport S3_SECRET_ACCESS_KEY="$MINIO_PASS"
export FIELD_ENCRYPTION_KEY="$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
export STUDENT_HMAC_KEY="$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
# Ed25519 私钥由 Node 现场生成（与 scripts/init-env.mjs 同口径，不落盘）。
export JWT_PRIVATE_KEY="$(node --input-type=module -e 'import {generateKeyPairSync} from "node:crypto"; const {privateKey}=generateKeyPairSync("ed25519"); process.stdout.write(privateKey.export({type:"pkcs8",format:"der"}).toString("base64"))')"
export JWT_KEY_ID=e2e-v1 WORKER_QUEUE_PREFIX=smart-sport-e2e
export INIT_ADMIN_USERNAME=admin INIT_ADMIN_PASSWORD=123456 INIT_ADMIN_NAME=超级管理员

echo "启动隔离依赖（Postgres/Redis/MinIO）..."
# 先清理同名残留：上一轮的容器删除可能是异步的，卷若未删净会以旧密码建库，
# 与本轮随机凭据不一致导致 password authentication failed（概率性跨轮次污染）。
docker ps -aq --filter "name=^${PROJECT}-" | xargs -r docker rm -f >/dev/null 2>&1 || true
docker volume ls -q --filter "name=^${PROJECT}_" | xargs -r docker volume rm >/dev/null 2>&1 || true
docker network ls -q --filter "name=^${PROJECT}_" | xargs -r docker network rm >/dev/null 2>&1 || true
if ! docker compose -p "$PROJECT" -f deploy/compose.e2e.yaml up -d --wait; then
  echo "隔离依赖启动失败，容器状态与日志：" >&2
  docker compose -p "$PROJECT" -f deploy/compose.e2e.yaml ps >&2 || true
  docker compose -p "$PROJECT" -f deploy/compose.e2e.yaml logs --tail=60 >&2 || true
  exit 1
fi

echo "构建后端与前端产物（如未构建）..."
# 不走 turbo：其 env 过滤会剥掉本脚本导出的隔离变量，导致构建后的校验读到空 DATABASE_URL。
pnpm --filter @smart-sport/config build
pnpm --filter @smart-sport/contracts build
pnpm --filter @smart-sport/domain build
pnpm --filter @smart-sport/api-client build
pnpm --filter @smart-sport/server build
pnpm --filter @smart-sport/worker build
pnpm --filter @smart-sport/web build

echo "隔离空库初始化（迁移、目录、区划、超管、当前学年）..."
# pg_isready 只证明实例在监听，首次建库期间密码尚未生效时真实连接会被拒。
# 初始化前用 server 的 pg 驱动做一次真实连接探针（select 1），有界等待 60 秒。
if ! node --input-type=module -e '
import pg from "./apps/server/node_modules/pg/lib/index.js";
const deadline = Date.now() + 60000;
for (;;) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  try { await client.connect(); await client.query("select 1"); await client.end(); break; }
  catch (e) {
    await client.end().catch(() => {});
    if (Date.now() > deadline) { console.error(e.message); process.exit(1); }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
'; then
  echo "隔离数据库真实连接未就绪" >&2
  exit 1
fi
if ! node apps/server/dist/init-cli.js; then
  echo "隔离空库初始化失败，服务日志：" >&2
  tail -n 60 /tmp/smart-sport-e2e-server.log /tmp/smart-sport-e2e-worker.log >&2 || true
  exit 1
fi

echo "启动 API / worker / 前端预览..."
node apps/server/dist/main.js > /tmp/smart-sport-e2e-server.log 2>&1 &
SERVER_PID=$!
node apps/worker/dist/main.js > /tmp/smart-sport-e2e-worker.log 2>&1 &
WORKER_PID=$!
# 预览端口与代理目标：/api 与 /health 代理到隔离 API 端口。
VITE_API_PROXY_TARGET="http://127.0.0.1:${API_PORT}" pnpm --filter @smart-sport/web exec vite preview --host 127.0.0.1 --port "$WEB_PORT" --strictPort > /tmp/smart-sport-e2e-web.log 2>&1 &
WEB_PID=$!

echo "等待前端可用（http://127.0.0.1:${WEB_PORT}）..."
i=0
while [ "$i" -lt 300 ]; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null || ! kill -0 "$WORKER_PID" 2>/dev/null || ! kill -0 "$WEB_PID" 2>/dev/null; then
    echo "隔离栈进程提前退出，服务日志：" >&2
    tail -n 60 /tmp/smart-sport-e2e-web.log /tmp/smart-sport-e2e-server.log /tmp/smart-sport-e2e-worker.log >&2 || true
    exit 1
  fi
  if curl -fsS "http://127.0.0.1:${WEB_PORT}/" >/dev/null 2>&1; then
    echo "隔离栈就绪。"
    break
  fi
  i=$((i + 1))
  sleep 2
  if [ "$i" -eq 300 ]; then
    echo "前端未就绪，日志尾部：" >&2
    tail -n 60 /tmp/smart-sport-e2e-web.log /tmp/smart-sport-e2e-server.log >&2 || true
    exit 1
  fi
done

# 前端就绪后继续监测后台进程，避免 worker 退出后测试只表现为页面超时。
while kill -0 "$SERVER_PID" 2>/dev/null && kill -0 "$WORKER_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do
  sleep 2
done
echo "隔离栈进程提前退出，服务日志：" >&2
tail -n 60 /tmp/smart-sport-e2e-web.log /tmp/smart-sport-e2e-server.log /tmp/smart-sport-e2e-worker.log >&2 || true
exit 1
