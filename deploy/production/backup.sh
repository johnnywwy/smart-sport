#!/bin/sh
# 每日全库备份：pg_dump 自定义格式 + pg_restore --list 校验，保留 7 天。
# 异地存放不在本脚本内；把 BACKUP_DIR 指向已挂载的异地目录后用 cron/systemd timer 调用。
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
# 保留 7 天：删除早于保留期的 本项目 备份，不动其他文件。
find "$BACKUP_DIR" -name 'smart_sport-*.dump' -type f -mtime "+$RETENTION_DAYS" -delete
printf '数据库备份及目录校验完成：%s\n' "$backup_file"
