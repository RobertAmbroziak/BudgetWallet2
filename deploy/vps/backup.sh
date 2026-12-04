#!/usr/bin/env bash
# Daily PostgreSQL dump of BudgetWallet2, kept for 14 days (the privacy policy relies on this rotation).
# Install once on the VPS:  chmod +x backup.sh && (crontab -l 2>/dev/null; echo "30 3 * * * /opt/budgetwallet2/deploy/vps/backup.sh") | crontab -
set -euo pipefail
cd "$(dirname "$0")"
dir=/opt/budgetwallet2-backups
mkdir -p "$dir" && chmod 700 "$dir"
docker compose exec -T postgres pg_dump -U budgetwallet_owner budgetwallet | gzip > "$dir/bw2-$(date +%F).sql.gz"
chmod 600 "$dir"/bw2-*.sql.gz
find "$dir" -name 'bw2-*.sql.gz' -mtime +14 -delete
