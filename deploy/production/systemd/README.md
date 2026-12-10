# 每日备份定时（T-182）

把 `smart-sport-backup.{service,timer}` 放到服务器运行目录后启用：

```sh
sudo cp deploy/production/systemd/smart-sport-backup.service deploy/production/systemd/smart-sport-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now smart-sport-backup.timer
systemctl list-timers smart-sport-backup.timer
```

说明：

- `WorkingDirectory` 必须是仓库检出目录，`ExecStart` 里的 `deploy/production/backup.sh`
  会从该目录执行；`.env.production` 与备份目录已在 service 里写死，可按服务器实际路径改。
- `BACKUP_OFFSITE_DIR` 必须指向本机以外的已挂载存储（另一台服务器目录、对象存储挂载点等）；
  只有在同一台机器的另一个目录，不算异地。
- 手动备份一次：`sudo systemctl start smart-sport-backup.service`，或直接在仓库根执行
  `BACKUP_DIR=./backups sh deploy/production/backup.sh`（需先起生产 compose 的 postgres）。
- 恢复演练：`BACKUP_FILE=/opt/smart-sport/backups/smart_sport-xxx.dump sh deploy/production/backup-restore-check.sh`
  会把备份恢复到一次性空库并校验表数量与迁移条数，校验完自动删容器（`KEEP_CONTAINER=1` 可保留排查）。
- 保留期：`RETENTION_DAYS` 默认 7 天，仅删除本项目 `smart_sport-*.dump`，不动其他文件。
