#!/usr/bin/env bash
# Rebuild every number in the docs from scratch. About 45 minutes on a laptop.
set -euo pipefail
cd "$(dirname "$0")"
RAW="${1:-./rawdata}"
mkdir -p "$RAW"
for y in $(seq 0 25); do
  a=$(printf "%02d" "$y"); b=$(printf "%02d" $(( (y + 1) % 100 )))
  f="$RAW/season-$a$b.csv"
  [ -s "$f" ] || curl -sf -o "$f" "https://raw.githubusercontent.com/datasets/football-datasets/main/datasets/premier-league/season-$a$b.csv"
done
python3 calibrate.py "$RAW"
python3 tune_engine.py
python3 balance_sliders.py 0 1 2 5
python3 balance_sliders.py 3
python3 balance_sliders.py 4
python3 tune_engine.py
python3 tactic_lab.py
python3 situational_lab.py
python3 january_lab.py
python3 rotation_lab.py
python3 progression_model.py
python3 export_fixtures.py
