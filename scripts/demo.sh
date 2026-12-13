#!/usr/bin/env bash
# End to end demo on testnet with a fresh milestone, so it can be run any number of times.
#   ./scripts/demo.sh            milestone id = minutes since midnight (unique per run)
#   ./scripts/demo.sh 42         explicit milestone id
# Restores circuits/fair_price/input.json and the committed proof afterwards.
set -euo pipefail
cd "$(dirname "$0")/.."
LOG=./scripts/log.sh
M=${1:-$((10#$(date +%H) * 60 + 10#$(date +%M) + 100))}
ART=.artifacts/zk/fair_price
BK=$(mktemp -d)
cp circuits/fair_price/input.json "$ART"/proof.json "$ART"/public.json "$ART"/proof.soroban.json "$BK"/
restore() { cp "$BK"/input.json circuits/fair_price/; cp "$BK"/proof.json "$BK"/public.json "$BK"/proof.soroban.json "$ART"/; }
trap restore EXIT
pause() { [ -t 0 ] && read -rp $'\n▶ Enter para seguir: '"$1" || echo -e "\n▶ $1"; }

pause "1/6 el cliente publica los términos del hito $M (precios de referencia, cantidades certificadas, 5% de markup)"
$LOG npx ctg invoke invoices.set_milestone --network testnet --source octoul-zk-admin -y -- \
  --milestone_id "$M" --contractor "$(stellar keys address octoul-contractor)" --markup_bps 500 \
  --ref_price '[680000,5200,38000,42000]' --cert_qty '[120,9800,300,450]'

pause "2/6 el contratista prueba en su máquina, con sus precios privados (input.json)"
sed -i.bak "s/\"milestoneId\": \"[0-9]*\"/\"milestoneId\": \"$M\"/" circuits/fair_price/input.json && rm circuits/fair_price/input.json.bak
$LOG npx ctg zk prove fair_price
node scripts/gen-fixtures.mjs --no-rust >/dev/null
echo "public signals (lo único que ve la red):"; tr -d '\n ' < "$ART"/public.json; echo

pause "3/6 intenta cobrar de más (200.000.000) con la misma prueba"
$LOG node scripts/submit-invoice.mjs --milestone "$M" --total 200000000 || true

pause "4/6 intenta mandar una prueba alterada"
$LOG node scripts/submit-invoice.mjs --milestone "$M" --tamper-proof || true

pause "5/6 factura honesta"
$LOG node scripts/submit-invoice.mjs --milestone "$M"

pause "6/6 la factura queda registrada; reenviarla se rechaza"
$LOG npx ctg read invoices.invoice --network testnet -- --milestone_id "$M"
$LOG node scripts/submit-invoice.mjs --milestone "$M" 2>&1 | grep -o "Error(Contract, #2)" | head -1 | sed 's/$/  AlreadyInvoiced/' || true
