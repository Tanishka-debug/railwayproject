"""
Database models for the AI-Powered Train Traffic Control System.
Mirrors the ER design in the project report:
Users, Stations, Sections, Routes, RouteSegments, Trains, Scenarios,
ScenarioTrains, Events, OptimizationRuns, Recommendations, TrainMovements.
"""
from datetime import datetime
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash

db = SQLAlchemy()


class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(100), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="controller")  # controller | admin
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def set_password(self, pw):
        self.password_hash = generate_password_hash(pw)

    def check_password(self, pw):
        return check_password_hash(self.password_hash, pw)

    def to_dict(self):
        return {"id": self.id, "name": self.name, "email": self.email, "role": self.role}


class Station(db.Model):
    __tablename__ = "stations"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    code = db.Column(db.String(20), nullable=False, unique=True)

    def to_dict(self):
        return {"id": self.id, "name": self.name, "code": self.code}


class Section(db.Model):
    """A track section / block / platform that only one train (or the min-separation
    gap) may occupy at a time."""
    __tablename__ = "sections"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    type = db.Column(db.String(20), default="track")  # track | junction | platform
    capacity = db.Column(db.Integer, default=1)
    min_separation = db.Column(db.Integer, default=3)  # minutes required between movements
    status = db.Column(db.String(20), default="active")  # active | blocked

    def to_dict(self):
        return {
            "id": self.id, "name": self.name, "type": self.type,
            "capacity": self.capacity, "min_separation": self.min_separation,
            "status": self.status,
        }


class Route(db.Model):
    __tablename__ = "routes"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    source_station_id = db.Column(db.Integer, db.ForeignKey("stations.id"))
    destination_station_id = db.Column(db.Integer, db.ForeignKey("stations.id"))
    total_distance = db.Column(db.Float, default=0)

    source_station = db.relationship("Station", foreign_keys=[source_station_id])
    destination_station = db.relationship("Station", foreign_keys=[destination_station_id])
    segments = db.relationship("RouteSegment", backref="route", order_by="RouteSegment.sequence",
                                cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id, "name": self.name,
            "source_station": self.source_station.name if self.source_station else None,
            "destination_station": self.destination_station.name if self.destination_station else None,
            "total_distance": self.total_distance,
            "segments": [s.to_dict() for s in self.segments],
        }


class RouteSegment(db.Model):
    """One ordered hop of a route: from_section -> to_section (sections are visited
    in sequence order by any train following this route)."""
    __tablename__ = "route_segments"
    id = db.Column(db.Integer, primary_key=True)
    route_id = db.Column(db.Integer, db.ForeignKey("routes.id"), nullable=False)
    section_id = db.Column(db.Integer, db.ForeignKey("sections.id"), nullable=False)
    sequence = db.Column(db.Integer, nullable=False)  # order along the route, 0-based
    travel_time = db.Column(db.Integer, default=5)  # minutes to traverse this section

    section = db.relationship("Section")

    def to_dict(self):
        return {
            "id": self.id, "section_id": self.section_id,
            "section_name": self.section.name if self.section else None,
            "sequence": self.sequence, "travel_time": self.travel_time,
        }


class Train(db.Model):
    __tablename__ = "trains"
    id = db.Column(db.Integer, primary_key=True)
    train_number = db.Column(db.String(20), nullable=False, unique=True)
    name = db.Column(db.String(100))
    type = db.Column(db.String(20), default="passenger")  # passenger | freight | express
    route_id = db.Column(db.Integer, db.ForeignKey("routes.id"), nullable=False)
    priority = db.Column(db.String(10), default="normal")  # high | normal | low
    planned_time = db.Column(db.String(5), default="00:00")  # HH:MM departure from route start
    status = db.Column(db.String(20), default="scheduled")  # scheduled|running|delayed|completed|cancelled

    route = db.relationship("Route")

    def to_dict(self):
        return {
            "id": self.id, "train_number": self.train_number, "name": self.name,
            "type": self.type, "route_id": self.route_id,
            "route_name": self.route.name if self.route else None,
            "priority": self.priority, "planned_time": self.planned_time,
            "status": self.status,
        }


class Scenario(db.Model):
    __tablename__ = "scenarios"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    status = db.Column(db.String(20), default="draft")  # draft|validated|optimized

    trains = db.relationship("ScenarioTrain", backref="scenario", cascade="all, delete-orphan")
    events = db.relationship("Event", backref="scenario", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id, "name": self.name, "description": self.description,
            "created_at": self.created_at.isoformat(), "status": self.status,
            "trains": [t.to_dict() for t in self.trains],
            "events": [e.to_dict() for e in self.events],
        }


class ScenarioTrain(db.Model):
    """A train included in a scenario, with the planned time/priority to use for
    THIS scenario (may differ from the train's master record)."""
    __tablename__ = "scenario_trains"
    id = db.Column(db.Integer, primary_key=True)
    scenario_id = db.Column(db.Integer, db.ForeignKey("scenarios.id"), nullable=False)
    train_id = db.Column(db.Integer, db.ForeignKey("trains.id"), nullable=False)
    planned_time = db.Column(db.String(5))
    priority = db.Column(db.String(10))

    train = db.relationship("Train")

    def to_dict(self):
        return {
            "id": self.id, "train_id": self.train_id,
            "train_number": self.train.train_number if self.train else None,
            "planned_time": self.planned_time or (self.train.planned_time if self.train else None),
            "priority": self.priority or (self.train.priority if self.train else None),
        }


class Event(db.Model):
    """A simulated disruption applied to a scenario: delay, blockage, priority
    change, or altered running time."""
    __tablename__ = "events"
    id = db.Column(db.Integer, primary_key=True)
    scenario_id = db.Column(db.Integer, db.ForeignKey("scenarios.id"), nullable=False)
    type = db.Column(db.String(30), nullable=False)  # delay|blockage|priority_change|time_change
    description = db.Column(db.Text)
    train_id = db.Column(db.Integer, db.ForeignKey("trains.id"), nullable=True)
    section_id = db.Column(db.Integer, db.ForeignKey("sections.id"), nullable=True)
    value = db.Column(db.String(50))  # e.g. delay minutes, or new priority value
    start_time = db.Column(db.String(5))
    end_time = db.Column(db.String(5))
    impact_level = db.Column(db.String(20), default="medium")

    def to_dict(self):
        return {
            "id": self.id, "type": self.type, "description": self.description,
            "train_id": self.train_id, "section_id": self.section_id,
            "value": self.value, "start_time": self.start_time, "end_time": self.end_time,
            "impact_level": self.impact_level,
        }


class OptimizationRun(db.Model):
    __tablename__ = "optimization_runs"
    id = db.Column(db.Integer, primary_key=True)
    scenario_id = db.Column(db.Integer, db.ForeignKey("scenarios.id"), nullable=False)
    started_at = db.Column(db.DateTime, default=datetime.utcnow)
    completed_at = db.Column(db.DateTime)
    algorithm = db.Column(db.String(50), default="cp-sat")
    status = db.Column(db.String(20), default="running")  # running|feasible|infeasible|error
    objective_value = db.Column(db.Float)

    recommendations = db.relationship("Recommendation", backref="run", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id, "scenario_id": self.scenario_id,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "algorithm": self.algorithm, "status": self.status,
            "objective_value": self.objective_value,
            "recommendations": [r.to_dict() for r in self.recommendations],
        }


class Recommendation(db.Model):
    __tablename__ = "recommendations"
    id = db.Column(db.Integer, primary_key=True)
    run_id = db.Column(db.Integer, db.ForeignKey("optimization_runs.id"), nullable=False)
    train_id = db.Column(db.Integer, db.ForeignKey("trains.id"), nullable=False)
    new_order = db.Column(db.Integer)
    original_time = db.Column(db.String(5))
    recommended_time = db.Column(db.String(5))
    expected_delay_min = db.Column(db.Float, default=0)
    conflict_count = db.Column(db.Integer, default=0)
    throughput_gain = db.Column(db.Float, default=0)

    train = db.relationship("Train")

    def to_dict(self):
        return {
            "id": self.id, "train_id": self.train_id,
            "train_number": self.train.train_number if self.train else None,
            "new_order": self.new_order,
            "original_time": self.original_time, "recommended_time": self.recommended_time,
            "expected_delay_min": self.expected_delay_min,
            "conflict_count": self.conflict_count, "throughput_gain": self.throughput_gain,
        }


class TrainMovement(db.Model):
    """Planned / recommended section entry-exit times for a train within a run."""
    __tablename__ = "train_movements"
    id = db.Column(db.Integer, primary_key=True)
    run_id = db.Column(db.Integer, db.ForeignKey("optimization_runs.id"), nullable=False)
    train_id = db.Column(db.Integer, db.ForeignKey("trains.id"), nullable=False)
    section_id = db.Column(db.Integer, db.ForeignKey("sections.id"), nullable=False)
    sequence = db.Column(db.Integer)
    start_minute = db.Column(db.Integer)  # minutes from day start (00:00)
    end_minute = db.Column(db.Integer)
    status = db.Column(db.String(20), default="planned")

    section = db.relationship("Section")

    def to_dict(self):
        return {
            "id": self.id, "train_id": self.train_id, "section_id": self.section_id,
            "section_name": self.section.name if self.section else None,
            "sequence": self.sequence,
            "start_minute": self.start_minute, "end_minute": self.end_minute,
            "status": self.status,
        }
