"""
AI / Optimization Engine.

Implements:
  - build_timeline(): turns a scenario (trains + route segments + events) into a
    baseline timeline (no optimization, first-come-first-served / planned times).
  - detect_conflicts(): finds section-occupancy overlaps that violate minimum
    separation.
  - optimize_scenario(): builds a CP-SAT constraint model (Google OR-Tools) that
    reorders / re-times trains through shared sections to minimise weighted delay
    while respecting section capacity, minimum separation, blockages and route
    precedence, and returns a feasible recommended schedule.

This mirrors section 7.3 / 15.4 of the project report: hard constraints prevent
incompatible section occupancy and enforce minimum separation; soft objective
terms penalise delay, waiting and priority violations.
"""
from ortools.sat.python import cp_model

PRIORITY_WEIGHT = {"high": 5, "normal": 2, "low": 1}
DAY_MINUTES = 24 * 60
HORIZON = DAY_MINUTES * 2  # allow schedules to spill past midnight


def hhmm_to_min(hhmm):
    if not hhmm:
        return 0
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def min_to_hhmm(minute):
    minute = int(minute) % DAY_MINUTES
    return f"{minute // 60:02d}:{minute % 60:02d}"


def _apply_events(trains_data, events):
    """Mutates trains_data in place applying delay / priority_change / time_change
    events, and returns a list of (section_id, start_min, end_min) blockage windows
    from 'blockage' events."""
    blockages = []
    by_train = {t["train_id"]: t for t in trains_data}

    for ev in events:
        etype = ev["type"]
        if etype == "delay" and ev.get("train_id") in by_train:
            mins = int(ev.get("value") or 0)
            by_train[ev["train_id"]]["planned_min"] += mins
            by_train[ev["train_id"]]["delay_applied"] = mins
        elif etype == "priority_change" and ev.get("train_id") in by_train:
            by_train[ev["train_id"]]["priority"] = ev.get("value") or by_train[ev["train_id"]]["priority"]
        elif etype == "time_change" and ev.get("train_id") in by_train:
            by_train[ev["train_id"]]["planned_min"] = hhmm_to_min(ev.get("value"))
        elif etype == "blockage" and ev.get("section_id"):
            start = hhmm_to_min(ev.get("start_time")) if ev.get("start_time") else 0
            end = hhmm_to_min(ev.get("end_time")) if ev.get("end_time") else DAY_MINUTES
            if end <= start:
                end += DAY_MINUTES
            blockages.append((ev["section_id"], start, end))
    return blockages


def build_scenario_data(scenario_trains, events):
    """scenario_trains: list of dicts already carrying train_id, priority,
    planned_time, and 'segments': [{section_id, sequence, travel_time, min_separation}]
    Returns (trains_data, blockages)."""
    trains_data = []
    for st in scenario_trains:
        trains_data.append({
            "train_id": st["train_id"],
            "train_number": st["train_number"],
            "priority": st["priority"] or "normal",
            "planned_min": hhmm_to_min(st["planned_time"]),
            "delay_applied": 0,
            "segments": st["segments"],  # ordered list
        })
    blockages = _apply_events(trains_data, events)
    return trains_data, blockages


def detect_conflicts(trains_data):
    """Baseline (unoptimized / first-come-first-served) conflict detection: walks
    each train through its segments at planned_min + cumulative travel_time and
    flags any pair of trains whose occupancy windows on the same section overlap
    within the section's minimum separation."""
    occ = []  # (section_id, start, end, train_id, min_sep)
    for t in trains_data:
        clock = t["planned_min"]
        for seg in t["segments"]:
            dur = seg["travel_time"]
            occ.append((seg["section_id"], clock, clock + dur, t["train_id"], seg.get("min_separation", 3)))
            clock += dur

    conflicts = []
    by_section = {}
    for o in occ:
        by_section.setdefault(o[0], []).append(o)

    for section_id, items in by_section.items():
        items.sort(key=lambda x: x[1])
        for i in range(len(items) - 1):
            a = items[i]
            b = items[i + 1]
            gap_needed = max(a[4], b[4])
            if b[1] < a[2] + gap_needed:  # next train starts before required gap after 'a' ends
                conflicts.append({
                    "section_id": section_id,
                    "train_a": a[3], "train_b": b[3],
                    "a_window": [min_to_hhmm(a[1]), min_to_hhmm(a[2])],
                    "b_window": [min_to_hhmm(b[1]), min_to_hhmm(b[2])],
                })
    return conflicts


def compute_metrics(trains_data, movements_by_train):
    """movements_by_train: train_id -> list of (section_id, start, end) in the
    OPTIMIZED schedule. Returns throughput / delay / waiting summary."""
    total_delay = 0
    total_wait = 0
    for t in trains_data:
        moves = movements_by_train.get(t["train_id"], [])
        if not moves:
            continue
        first_start = moves[0][1]
        delay = max(0, first_start - t["planned_min"])
        total_delay += delay
        # waiting = sum of idle gaps between consecutive section end/next start
        wait = 0
        for i in range(len(moves) - 1):
            wait += max(0, moves[i + 1][1] - moves[i][2])
        total_wait += wait
    n = max(1, len(trains_data))
    return {
        "trains_completed": len(trains_data),
        "avg_delay_min": round(total_delay / n, 2),
        "total_waiting_min": total_wait,
    }


def optimize_scenario(trains_data, blockages, time_limit_seconds=8):
    """Builds and solves a CP-SAT model.

    Decision variables: start_i_k = time train i enters the k-th section on its
    route. Hard constraints: sequencing along a train's own route; no-overlap
    (with minimum separation) between any two trains sharing a section; blocked
    time windows on a section act as a fixed dummy occupant.

    Objective: minimize sum(priority_weight * delay) where delay = start of the
    train's first section - its planned time.
    """
    model = cp_model.CpModel()

    starts = {}     # (train_id, seq_index) -> IntVar
    ends = {}
    intervals_by_section = {}  # section_id -> list of (interval_var, is_present or None)

    for t in trains_data:
        tid = t["train_id"]
        prev_end = None
        for idx, seg in enumerate(t["segments"]):
            sec_id = seg["section_id"]
            dur = max(1, seg["travel_time"])
            min_sep = seg.get("min_separation", 3)
            lb = t["planned_min"] if idx == 0 else 0
            start_var = model.NewIntVar(0, HORIZON, f"start_{tid}_{idx}")
            end_var = model.NewIntVar(0, HORIZON, f"end_{tid}_{idx}")
            model.Add(end_var == start_var + dur)
            if idx == 0:
                model.Add(start_var >= t["planned_min"])
            else:
                model.Add(start_var >= prev_end)
            # pad the interval by min_separation/2 on each side conceptually by
            # widening the interval used for no-overlap, added when building
            # per-section intervals below.
            starts[(tid, idx)] = start_var
            ends[(tid, idx)] = end_var
            prev_end = end_var

            sep_pad = max(0, min_sep)
            padded_end = model.NewIntVar(0, HORIZON + sep_pad, f"pend_{tid}_{idx}")
            model.Add(padded_end == end_var + sep_pad)
            size_var = model.NewIntVar(0, HORIZON + sep_pad, f"size_{tid}_{idx}")
            model.Add(size_var == padded_end - start_var)
            interval = model.NewIntervalVar(start_var, size_var, padded_end, f"iv_{tid}_{idx}")
            intervals_by_section.setdefault(sec_id, []).append(interval)

    # Blockage windows -> fixed intervals on that section
    for i, (sec_id, bstart, bend) in enumerate(blockages):
        blocked = model.NewIntervalVar(bstart, bend - bstart, bend, f"block_{i}")
        intervals_by_section.setdefault(sec_id, []).append(blocked)

    for sec_id, ivals in intervals_by_section.items():
        if len(ivals) > 1:
            model.AddNoOverlap(ivals)

    # Objective: weighted delay on the first section of each train
    delay_terms = []
    for t in trains_data:
        tid = t["train_id"]
        if (tid, 0) not in starts:
            continue
        w = PRIORITY_WEIGHT.get(t["priority"], 2)
        delay_var = model.NewIntVar(0, HORIZON, f"delay_{tid}")
        model.Add(delay_var == starts[(tid, 0)] - t["planned_min"])
        delay_terms.append(w * delay_var)
    if delay_terms:
        model.Minimize(sum(delay_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_seconds
    solver.parameters.num_search_workers = 8
    status = solver.Solve(model)

    result = {"status": None, "objective": None, "movements_by_train": {}}
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        result["status"] = "feasible" if status == cp_model.FEASIBLE else "optimal"
        result["objective"] = solver.ObjectiveValue()
        for t in trains_data:
            tid = t["train_id"]
            moves = []
            for idx, seg in enumerate(t["segments"]):
                if (tid, idx) not in starts:
                    continue
                s = solver.Value(starts[(tid, idx)])
                e = solver.Value(ends[(tid, idx)])
                moves.append((seg["section_id"], s, e))
            result["movements_by_train"][tid] = moves
    else:
        result["status"] = "infeasible"

    return result
