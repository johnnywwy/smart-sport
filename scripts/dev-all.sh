#!/bin/sh
# 本地一站式启动：依赖装好后只跑这一条即可把本地环境跑起来。
# 顺序：env:init（缺才生成）→ infra:up → 迁移 → 构建 →
#       区划/目录同步（已导入则跳过）→ 常驻 server、worker、前端，
#       Ctrl+C 时三个子进程一起退出。
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export DOCKER_HOST="${DOCKER_HOST:-unix:///Users/johnny/.orbstack/run/docker.sock}"

pnpm env:init
pnpm infra:up
set -a; [ -f .env ] && . ./.env; set +a
pnpm db:migrate
pnpm build
# 区划与目录同步：重复执行无副作用；区划已有则跳过避免重复导入开销。
regions_count=$(docker exec "${COMPOSE_PROJECT:-smart-sport-dev}-postgres-1" \
  psql -U "${POSTGRES_USER:-smart_sport}" -d "${POSTGRES_DB:-smart_sport}" -Atc \
  "select count(*) from public.regions;" 2>/dev/null || echo 0)
if [ "${regions_count:-0}" = "0" ]; then
  pnpm regions:import
fi
pnpm catalog:sync

cleanup() {
  echo ""
  echo "正在停止本地开发进程..."
  kill "${SERVER_PID:-}" "${WORKER_PID:-}" "${WEB_PID:-}" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "本地环境已就绪：前端 http://127.0.0.1:5173，后端 http://127.0.0.1:3000/health/ready"
pnpm --filter @smart-sport/server start > /tmp/smart-sport-dev-server.log 2>&1 &
SERVER_PID=$!
pnpm --filter @smart-sport/worker start > /tmp/smart-sport-dev-worker.log 2>&1 &
WORKER_PID=$!
pnpm dev > /tmp/smart-sport-dev-web.log 2>&1 &
WEB_PID=$!
wait "${SERVER_PID}" "${WORKER_PID}" "${WEB_PID}"
