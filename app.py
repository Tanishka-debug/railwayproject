"""
AI-Powered Train Traffic Control System — Flask backend.

Architecture (matches project report section 8):
  frontend -> Flask backend API -> database/validation -> optimization module
  -> recommendations, alerts and metrics -> controller review / report

Run:
  pip install -r requirements.txt
  python app.py
Then open http://127.0.0.1:5000
"""
import os
from functools import wraps
from datetime import datetime

from flask import Flask, request, jsonify, session, send_from_directory

from models import (
    db, User, Station, Section, Route, RouteSegment, Train,
    Scenario, ScenarioTrain, Event, OptimizationRun, Recommendation, TrainMovement,
)
from optimizer import (
    build_scenario_data, detect_conflicts, optimize_scenario, compute_metrics,
    min_to_hhmm, hhmm_to_min,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = Flask(__name__, static_folder="static", template_folder="templates")
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "dev-secret-change-me")
app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///" + os.path.join(BASE_DIR, "railway.db")
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db.init_app(app)


# ---------------------------------------------------------------- helpers --
def login_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        if "user_id" not in session:
            return jsonify({"error": "Authentication required"}), 401
        return fn(*a, **kw)
    return wrapper


def admin_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        if "user_id" not in session:
            return jsonify({"error": "Authentication required"}), 401
        if session.get("role") != "admin":
            return jsonify({"error": "Administrator access required"}), 403
        return fn(*a, **kw)
    return wrapper


def bad_request(msg):
    return jsonify({"error": msg}), 400


def not_found(msg="Not found"):
    return jsonify({"error": msg}), 404


# ---------------------------------------------------------------- pages ----
@app.route("/")
def index():
    return send_from_directory(app.template_folder, "index.html")


# ---------------------------------------------------------------- auth -----
@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json(force=True) or {}
    for f in ("name", "email", "password"):
        if not data.get(f):
            return bad_request(f"'{f}' is required")
    if User.query.filter_by(email=data["email"]).first():
        return bad_request("Email already registered")
    user = User(name=data["name"], email=data["email"], role=data.get("role", "controller"))
    user.set_password(data["password"])
    db.session.add(user)
    db.session.commit()
    return jsonify(user.to_dict()), 201


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(force=True) or {}
    email = data.get("email")
    password = data.get("password")
    user = User.query.filter_by(email=email).first()
    if not user or not user.check_password(password or ""):
        return jsonify({"error": "Invalid email or password"}), 401
    session["user_id"] = user.id
    session["role"] = user.role
    return jsonify({"user": user.to_dict()})


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"ok": True})


@app.route("/api/me")
def me():
    if "user_id" not in session:
        return jsonify({"user": None})
    user = User.query.get(session["user_id"])
    return jsonify({"user": user.to_dict() if user else None})


# ------------------------------------------------------- network mgmt ------
@app.route("/api/stations", methods=["GET", "POST"])
@login_required
def stations():
    if request.method == "GET":
        return jsonify([s.to_dict() for s in Station.query.all()])
    data = request.get_json(force=True) or {}
    if not data.get("name") or not data.get("code"):
        return bad_request("'name' and 'code' are required")
    st = Station(name=data["name"], code=data["code"])
    db.session.add(st)
    db.session.commit()
    return jsonify(st.to_dict()), 201


@app.route("/api/stations/<int:sid>", methods=["DELETE"])
@admin_required
def delete_station(sid):
    st = Station.query.get(sid)
    if not st:
        return not_found()
    db.session.delete(st)
    db.session.commit()
    return jsonify({"ok": True})


@app.route("/api/sections", methods=["GET", "POST"])
@login_required
def sections():
    if request.method == "GET":
        return jsonify([s.to_dict() for s in Section.query.all()])
    data = request.get_json(force=True) or {}
    if not data.get("name"):
        return bad_request("'name' is required")
    sec = Section(
        name=data["name"], type=data.get("type", "track"),
        capacity=int(data.get("capacity", 1)),
        min_separation=int(data.get("min_separation", 3)),
        status=data.get("status", "active"),
    )
    db.session.add(sec)
    db.session.commit()
    return jsonify(sec.to_dict()), 201


@app.route("/api/sections/<int:sid>", methods=["PUT", "DELETE"])
@login_required
def section_detail(sid):
    sec = Section.query.get(sid)
    if not sec:
        return not_found()
    if request.method == "DELETE":
        if session.get("role") != "admin":
            return jsonify({"error": "Administrator access required"}), 403
        db.session.delete(sec)
        db.session.commit()
        return jsonify({"ok": True})
    data = request.get_json(force=True) or {}
    for f in ("name", "type", "capacity", "min_separation", "status"):
        if f in data:
            setattr(sec, f, data[f])
    db.session.commit()
    return jsonify(sec.to_dict())


@app.route("/api/routes", methods=["GET", "POST"])
@login_required
def routes():
    if request.method == "GET":
        return jsonify([r.to_dict() for r in Route.query.all()])
    data = request.get_json(force=True) or {}
    if not data.get("name") or not data.get("segments"):
        return bad_request("'name' and 'segments' (ordered list of section_id/travel_time) are required")
    route = Route(
        name=data["name"],
        source_station_id=data.get("source_station_id"),
        destination_station_id=data.get("destination_station_id"),
        total_distance=data.get("total_distance", 0),
    )
    db.session.add(route)
    db.session.flush()
    for i, seg in enumerate(data["segments"]):
        if not Section.query.get(seg.get("section_id")):
            db.session.rollback()
            return bad_request(f"Section {seg.get('section_id')} does not exist")
        db.session.add(RouteSegment(
            route_id=route.id, section_id=seg["section_id"],
            sequence=seg.get("sequence", i), travel_time=int(seg.get("travel_time", 5)),
        ))
    db.session.commit()
    return jsonify(route.to_dict()), 201


@app.route("/api/routes/<int:rid>", methods=["DELETE"])
@admin_required
def delete_route(rid):
    r = Route.query.get(rid)
    if not r:
        return not_found()
    db.session.delete(r)
    db.session.commit()
    return jsonify({"ok": True})


# ------------------------------------------------------- train mgmt --------
@app.route("/api/trains", methods=["GET", "POST"])
@login_required
def trains():
    if request.method == "GET":
        return jsonify([t.to_dict() for t in Train.query.all()])
    data = request.get_json(force=True) or {}
    for f in ("train_number", "route_id", "planned_time"):
        if not data.get(f):
            return bad_request(f"'{f}' is required")
    if not Route.query.get(data["route_id"]):
        return bad_request("Route does not exist")
    if Train.query.filter_by(train_number=data["train_number"]).first():
        return bad_request("train_number already exists")
    train = Train(
        train_number=data["train_number"], name=data.get("name", ""),
        type=data.get("type", "passenger"), route_id=data["route_id"],
        priority=data.get("priority", "normal"), planned_time=data["planned_time"],
        status=data.get("status", "scheduled"),
    )
    db.session.add(train)
    db.session.commit()
    return jsonify(train.to_dict()), 201


@app.route("/api/trains/<int:tid>", methods=["GET", "PUT", "DELETE"])
@login_required
def train_detail(tid):
    train = Train.query.get(tid)
    if not train:
        return not_found()
    if request.method == "GET":
        return jsonify(train.to_dict())
    if request.method == "DELETE":
        train.status = "cancelled"
        db.session.commit()
        return jsonify({"ok": True})
    data = request.get_json(force=True) or {}
    for f in ("name", "type", "priority", "planned_time", "status", "route_id"):
        if f in data:
            setattr(train, f, data[f])
    db.session.commit()
    return jsonify(train.to_dict())


# ------------------------------------------------------- scenarios ---------
@app.route("/api/scenarios", methods=["GET", "POST"])
@login_required
def scenarios():
    if request.method == "GET":
        return jsonify([s.to_dict() for s in Scenario.query.order_by(Scenario.created_at.desc()).all()])
    data = request.get_json(force=True) or {}
    if not data.get("name"):
        return bad_request("'name' is required")
    sc = Scenario(user_id=session["user_id"], name=data["name"], description=data.get("description", ""))
    db.session.add(sc)
    db.session.flush()
    for tid in data.get("train_ids", []):
        if not Train.query.get(tid):
            db.session.rollback()
            return bad_request(f"Train {tid} does not exist")
        db.session.add(ScenarioTrain(scenario_id=sc.id, train_id=tid))
    db.session.commit()
    return jsonify(sc.to_dict()), 201


@app.route("/api/scenarios/<int:sid>", methods=["GET", "DELETE"])
@login_required
def scenario_detail(sid):
    sc = Scenario.query.get(sid)
    if not sc:
        return not_found()
    if request.method == "DELETE":
        db.session.delete(sc)
        db.session.commit()
        return jsonify({"ok": True})
    return jsonify(sc.to_dict())


@app.route("/api/scenarios/<int:sid>/trains", methods=["POST"])
@login_required
def add_scenario_train(sid):
    sc = Scenario.query.get(sid)
    if not sc:
        return not_found()
    data = request.get_json(force=True) or {}
    train = Train.query.get(data.get("train_id"))
    if not train:
        return bad_request("Train does not exist")
    st = ScenarioTrain(
        scenario_id=sid, train_id=train.id,
        planned_time=data.get("planned_time"), priority=data.get("priority"),
    )
    db.session.add(st)
    db.session.commit()
    return jsonify(st.to_dict()), 201


# ------------------------------------------------------- events ------------
@app.route("/api/events", methods=["POST"])
@login_required
def create_event():
    data = request.get_json(force=True) or {}
    if not data.get("scenario_id") or not data.get("type"):
        return bad_request("'scenario_id' and 'type' are required")
    if not Scenario.query.get(data["scenario_id"]):
        return bad_request("Scenario does not exist")
    if data["type"] not in ("delay", "blockage", "priority_change", "time_change"):
        return bad_request("type must be one of delay|blockage|priority_change|time_change")
    ev = Event(
        scenario_id=data["scenario_id"], type=data["type"],
        description=data.get("description", ""),
        train_id=data.get("train_id"), section_id=data.get("section_id"),
        value=str(data.get("value", "")),
        start_time=data.get("start_time"), end_time=data.get("end_time"),
        impact_level=data.get("impact_level", "medium"),
    )
    db.session.add(ev)
    db.session.commit()
    return jsonify(ev.to_dict()), 201


@app.route("/api/scenarios/<int:sid>/events", methods=["GET"])
@login_required
def scenario_events(sid):
    return jsonify([e.to_dict() for e in Event.query.filter_by(scenario_id=sid).all()])


# ------------------------------------------------- validation + conflicts --
def _load_scenario_train_data(scenario):
    """Builds the list of dicts optimizer.build_scenario_data expects, and
    validates completeness (Step 2 of the pipeline in the report)."""
    errors = []
    scenario_trains = []
    for st in scenario.trains:
        train = st.train
        if not train:
            errors.append(f"Scenario train {st.id} references a missing train")
            continue
        route = train.route
        if not route or not route.segments:
            errors.append(f"Train {train.train_number} has no valid route/segments")
            continue
        segs = []
        for rs in sorted(route.segments, key=lambda x: x.sequence):
            if rs.section is None:
                errors.append(f"Route {route.name} references a missing section")
                continue
            segs.append({
                "section_id": rs.section_id,
                "sequence": rs.sequence,
                "travel_time": rs.travel_time,
                "min_separation": rs.section.min_separation,
            })
        planned_time = st.planned_time or train.planned_time
        if not planned_time:
            errors.append(f"Train {train.train_number} has no planned time")
        scenario_trains.append({
            "train_id": train.id, "train_number": train.train_number,
            "priority": st.priority or train.priority,
            "planned_time": planned_time, "segments": segs,
        })
    return scenario_trains, errors


@app.route("/api/scenarios/<int:sid>/validate", methods=["GET"])
@login_required
def validate_scenario(sid):
    scenario = Scenario.query.get(sid)
    if not scenario:
        return not_found()
    if not scenario.trains:
        return jsonify({"valid": False, "errors": ["Scenario has no trains"]})
    _, errors = _load_scenario_train_data(scenario)
    valid = len(errors) == 0
    if valid:
        scenario.status = "validated"
        db.session.commit()
    return jsonify({"valid": valid, "errors": errors})


@app.route("/api/scenarios/<int:sid>/conflicts", methods=["GET"])
@login_required
def scenario_conflicts(sid):
    scenario = Scenario.query.get(sid)
    if not scenario:
        return not_found()
    scenario_trains, errors = _load_scenario_train_data(scenario)
    if errors:
        return bad_request("; ".join(errors))
    events = [e.to_dict() for e in scenario.events]
    trains_data, blockages = build_scenario_data(scenario_trains, events)
    conflicts = detect_conflicts(trains_data)
    return jsonify({"conflicts": conflicts, "conflict_count": len(conflicts)})


# ------------------------------------------------------- optimization ------
@app.route("/api/optimization/run", methods=["POST"])
@login_required
def run_optimization():
    data = request.get_json(force=True) or {}
    sid = data.get("scenario_id")
    scenario = Scenario.query.get(sid) if sid else None
    if not scenario:
        return bad_request("Valid 'scenario_id' is required")
    if not scenario.trains:
        return bad_request("Scenario has no trains — cannot optimize")

    scenario_trains, errors = _load_scenario_train_data(scenario)
    if errors:
        return bad_request("Scenario is incomplete: " + "; ".join(errors))

    events = [e.to_dict() for e in scenario.events]
    trains_data, blockages = build_scenario_data(scenario_trains, events)
    baseline_conflicts = detect_conflicts(trains_data)

    run = OptimizationRun(scenario_id=sid, status="running")
    db.session.add(run)
    db.session.commit()

    try:
        result = optimize_scenario(trains_data, blockages)
    except Exception as exc:  # pragma: no cover - defensive
        run.status = "error"
        run.completed_at = datetime.utcnow()
        db.session.commit()
        return jsonify({"error": f"Optimizer failed: {exc}"}), 500

    run.status = result["status"]
    run.objective_value = result["objective"]
    run.completed_at = datetime.utcnow()

    if result["status"] == "infeasible":
        db.session.commit()
        return jsonify({"run": run.to_dict(), "baseline_conflicts": baseline_conflicts,
                         "message": "No feasible schedule found for the given constraints."})

    # Baseline metrics (unoptimized / planned) for comparison
    baseline_moves = {}
    for t in trains_data:
        clock = t["planned_min"]
        moves = []
        for seg in t["segments"]:
            moves.append((seg["section_id"], clock, clock + seg["travel_time"]))
            clock += seg["travel_time"]
        baseline_moves[t["train_id"]] = moves
    baseline_metrics = compute_metrics(trains_data, baseline_moves)
    baseline_metrics["conflicts"] = len(baseline_conflicts)

    optimized_metrics = compute_metrics(trains_data, result["movements_by_train"])
    optimized_metrics["conflicts"] = 0  # AddNoOverlap guarantees this when feasible

    # Persist recommendations + movements, ordered by recommended start time
    order_list = sorted(
        result["movements_by_train"].items(),
        key=lambda kv: kv[1][0][1] if kv[1] else 0,
    )
    for order_idx, (train_id, moves) in enumerate(order_list, start=1):
        t = next(x for x in trains_data if x["train_id"] == train_id)
        first_start = moves[0][1] if moves else t["planned_min"]
        delay = max(0, first_start - t["planned_min"])
        rec = Recommendation(
            run_id=run.id, train_id=train_id, new_order=order_idx,
            original_time=min_to_hhmm(t["planned_min"]),
            recommended_time=min_to_hhmm(first_start),
            expected_delay_min=delay,
            conflict_count=0,
            throughput_gain=0,
        )
        db.session.add(rec)
        for seq, (section_id, s, e) in enumerate(moves):
            db.session.add(TrainMovement(
                run_id=run.id, train_id=train_id, section_id=section_id,
                sequence=seq, start_minute=s, end_minute=e, status="recommended",
            ))
    scenario.status = "optimized"
    db.session.commit()

    return jsonify({
        "run": run.to_dict(),
        "baseline_conflicts": baseline_conflicts,
        "comparison": {"baseline": baseline_metrics, "optimized": optimized_metrics},
    })


@app.route("/api/optimization/runs/<int:run_id>", methods=["GET"])
@login_required
def get_run(run_id):
    run = OptimizationRun.query.get(run_id)
    if not run:
        return not_found()
    movements = TrainMovement.query.filter_by(run_id=run_id).all()
    return jsonify({"run": run.to_dict(), "movements": [m.to_dict() for m in movements]})


@app.route("/api/scenarios/<int:sid>/runs", methods=["GET"])
@login_required
def scenario_runs(sid):
    runs = OptimizationRun.query.filter_by(scenario_id=sid).order_by(OptimizationRun.started_at.desc()).all()
    return jsonify([r.to_dict() for r in runs])


# ------------------------------------------------------- reports -----------
@app.route("/api/reports/<int:run_id>", methods=["GET"])
@login_required
def report(run_id):
    run = OptimizationRun.query.get(run_id)
    if not run:
        return not_found()
    scenario = Scenario.query.get(run.scenario_id)
    scenario_trains, errors = _load_scenario_train_data(scenario)
    events = [e.to_dict() for e in scenario.events]
    trains_data, blockages = build_scenario_data(scenario_trains, events)
    baseline_conflicts = detect_conflicts(trains_data)

    movements = TrainMovement.query.filter_by(run_id=run_id).all()
    moves_by_train = {}
    for m in movements:
        moves_by_train.setdefault(m.train_id, []).append((m.section_id, m.start_minute, m.end_minute))

    baseline_moves = {}
    for t in trains_data:
        clock = t["planned_min"]
        moves = []
        for seg in t["segments"]:
            moves.append((seg["section_id"], clock, clock + seg["travel_time"]))
            clock += seg["travel_time"]
        baseline_moves[t["train_id"]] = moves

    baseline_metrics = compute_metrics(trains_data, baseline_moves)
    baseline_metrics["conflicts"] = len(baseline_conflicts)
    optimized_metrics = compute_metrics(trains_data, moves_by_train) if moves_by_train else None
    if optimized_metrics is not None:
        optimized_metrics["conflicts"] = 0

    return jsonify({
        "scenario": scenario.to_dict(),
        "run": run.to_dict(),
        "baseline": {"conflicts": baseline_conflicts, "metrics": baseline_metrics,
                      "movements_by_train": baseline_moves},
        "optimized": {"metrics": optimized_metrics, "movements_by_train": moves_by_train},
    })


# ------------------------------------------------------- seed / admin ------
@app.route("/api/admin/seed-demo", methods=["POST"])
@login_required
def seed_demo():
    """Loads a small demo network + trains so the dashboard isn't empty on
    first run. Safe to call multiple times (skips if data already exists)."""
    if Station.query.first():
        return jsonify({"ok": True, "message": "Demo data already present"})

    s1 = Station(name="Central Junction", code="S1")
    s2 = Station(name="Riverside", code="S2")
    s3 = Station(name="Eastgate Terminal", code="S3")
    db.session.add_all([s1, s2, s3])
    db.session.flush()

    sec_a = Section(name="Section A (S1-S3 main)", type="track", capacity=1, min_separation=5)
    sec_b = Section(name="Section B (S2-S3 branch)", type="track", capacity=1, min_separation=5)
    sec_c = Section(name="Section C (S3 approach)", type="junction", capacity=1, min_separation=4)
    sec_p = Section(name="Platform 1 (S3)", type="platform", capacity=1, min_separation=3)
    db.session.add_all([sec_a, sec_b, sec_c, sec_p])
    db.session.flush()

    route1 = Route(name="S1 to S3 via A", source_station_id=s1.id, destination_station_id=s3.id, total_distance=42)
    route2 = Route(name="S2 to S3 via B", source_station_id=s2.id, destination_station_id=s3.id, total_distance=30)
    db.session.add_all([route1, route2])
    db.session.flush()

    db.session.add_all([
        RouteSegment(route_id=route1.id, section_id=sec_a.id, sequence=0, travel_time=20),
        RouteSegment(route_id=route1.id, section_id=sec_c.id, sequence=1, travel_time=5),
        RouteSegment(route_id=route1.id, section_id=sec_p.id, sequence=2, travel_time=3),
        RouteSegment(route_id=route2.id, section_id=sec_b.id, sequence=0, travel_time=15),
        RouteSegment(route_id=route2.id, section_id=sec_c.id, sequence=1, travel_time=5),
        RouteSegment(route_id=route2.id, section_id=sec_p.id, sequence=2, travel_time=3),
    ])

    t_a = Train(train_number="TRN-A", name="Train A", type="express", route_id=route1.id,
                priority="high", planned_time="10:00", status="scheduled")
    t_b = Train(train_number="TRN-B", name="Train B", type="passenger", route_id=route2.id,
                priority="normal", planned_time="10:05", status="scheduled")
    t_c = Train(train_number="TRN-C", name="Train C", type="freight", route_id=route1.id,
                priority="low", planned_time="10:10", status="scheduled")
    db.session.add_all([t_a, t_b, t_c])
    db.session.flush()

    sc = Scenario(user_id=session["user_id"], name="Demo: Morning peak conflict",
                   description="Three trains converging on the shared junction/platform near S3.")
    db.session.add(sc)
    db.session.flush()
    db.session.add_all([
        ScenarioTrain(scenario_id=sc.id, train_id=t_a.id),
        ScenarioTrain(scenario_id=sc.id, train_id=t_b.id),
        ScenarioTrain(scenario_id=sc.id, train_id=t_c.id),
    ])
    db.session.add(Event(scenario_id=sc.id, type="delay", description="Train B delayed by 10 minutes",
                          train_id=t_b.id, value="10"))
    db.session.commit()
    return jsonify({"ok": True, "scenario_id": sc.id})


def create_default_admin():
    if not User.query.filter_by(email="admin@railway.local").first():
        admin = User(name="System Administrator", email="admin@railway.local", role="admin")
        admin.set_password("admin123")
        db.session.add(admin)
        db.session.commit()


with app.app_context():
    db.create_all()
    create_default_admin()

if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)
