#!/bin/sh
# 每日全库备份：pg_dump 自定义格式 + pg_restore --list 校验，本地保留 7 天，
# 可选异地同步（BACKUP_OFFSITE_DIR 或 BACKUP_OFFSITE_CMD）。生产编排走 compose exec。
set -eu
umask 077
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
COMPOSE_FILE="${COMPOSE_FILE:-deploy/production/compose.yaml}"
ENV_FILE="${ENV_FILE:-.env.production}"
mkdir -p "$BACKUP_DIR"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup_file="$BACKUP_DIR/smart_sport-$stamp.dump"
trap 'rm -f "$backup_file.part"' EXIT HUP INT TERM
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" --format=custom --dbname="$POSTGRES_DB"' > "$backup_file.part"
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres pg_restore --list < "$backup_file.part" > /dev/null
mv "$backup_file.part" "$backup_file"
# 异地同步（二选一，均可选）：同步命令退出码即备份成败，失败不静默。
if [ -n "${BACKUP_OFFSITE_DIR:-}" ]; then
  mkdir -p "$BACKUP_OFFSITE_DIR"
  cp "$backup_file" "$BACKUP_OFFSITE_DIR/"
  chmod 600 "$BACKUP_OFFSITE_DIR"/smart_sport-"$stamp".dump
fi
if [ -n "${BACKUP_OFFSITE_CMD:-}" ]; then
  BACKUP_FILE="$backup_file" sh -c "$BACKUP_OFFSITE_CMD"
fi
# 本地保留期清理：只删本项目备份，不动其他文件。
find "$BACKUP_DIR" -name 'smart_sport-*.dump' -type f -mtime "+$RETENTION_DAYS" -delete
printf '数据库备份及目录校验完成：%s\n' "$backup_file"
