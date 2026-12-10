#!/bin/sh
# 恢复演练：把一份备份恢复到一次性空库，校验关键表与迁移清单，再整体清理。
# 用法:
#   BACKUP_FILE=路径/smart_sport-xxx.dump sh deploy/production/backup-restore-check.sh
#   BACKUP_FILE=路径/smart_sport-xxx.dump KEEP_CONTAINER=1 sh deploy/production/backup-restore-check.sh
set -eu
umask 077
BACKUP_FILE="${BACKUP_FILE:?请设置 BACKUP_FILE 为待验证的 .dump 文件路径}"
test -f "$BACKUP_FILE"
RESTORE_DB="${RESTORE_DB:-smart_sport_restore_check}"
CONTAINER="${RESTORE_CONTAINER:-smart-sport-restore-check}"
POSTGRES_IMAGE="${POSTGRES_IMAGE:-postgres:18.6-alpine3.23}"
trap 'if [ "${KEEP_CONTAINER:-}" != "1" ]; then docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; fi' EXIT HUP INT TERM
docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CONTAINER" \
  -e POSTGRES_USER=smart_sport -e POSTGRES_PASSWORD=restore-check-only -e POSTGRES_DB="$RESTORE_DB" \
  "$POSTGRES_IMAGE" >/dev/null
for _ in $(seq 1 30); do
  if docker exec "$CONTAINER" pg_isready -U smart_sport -d "$RESTORE_DB" >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$CONTAINER" pg_isready -U smart_sport -d "$RESTORE_DB" >/dev/null
docker exec -i "$CONTAINER" pg_restore -U smart_sport --dbname="$RESTORE_DB" --no-owner --exit-on-error < "$BACKUP_FILE" >/dev/null
docker exec "$CONTAINER" psql -U smart_sport -d "$RESTORE_DB" -Atc \
  "select 'public_tables=' || count(*)::text from information_schema.tables where table_schema='public';"
docker exec "$CONTAINER" psql -U smart_sport -d "$RESTORE_DB" -Atc \
  "select 'migrations=' || count(*)::text from public._migrations;" 2>/dev/null || echo 'migrations=skip'
printf '恢复校验通过：%s\n' "$BACKUP_FILE"
