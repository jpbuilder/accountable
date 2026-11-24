"""Sample data and reset (spec 4.11, R3, R18, R19).

The data comes from a fixed random seed, so every run on the same day gives the same records. Dates
are relative to the day the data loads, so the app always looks current. All names are invented.

Reset from the command line (repo root):

    npm run seed                       asks first, then replaces all data with the sample data
    npm run seed -- --yes              no question
    npm run seed -- --yes --profile large   500 deals and 1,000 contacts, for the capacity tests
"""

from __future__ import annotations

import argparse
import calendar
import random
import sys
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from sqlalchemy import Engine, delete, insert, select
from sqlalchemy.exc import IntegrityError

from app.crm import rules
from app.crm.tables import activities, app_state, contacts, deals, organizations, stage_changes
from app.db import create_tables, database_path, make_engine, utc_timestamp, write_transaction

SAMPLE_DATA_FLAG = "sample_data_loaded"
RANDOM_SEED = 20261123

INDUSTRIES = ("Software", "Manufacturing", "Retail", "Healthcare", "Logistics", "Professional services")

# 20 invented organizations for the default profile, with their industry.
ORGANIZATIONS = [
    ("Northgate Logistics", "Logistics"),
    ("Bluepine Foods", "Retail"),
    ("Summit Freight", "Logistics"),
    ("Kestrel Dental", "Healthcare"),
    ("Marlow Print Co", "Manufacturing"),
    ("Tern Software", "Software"),
    ("Ridgeway Builders", "Manufacturing"),
    ("Oakhurst Clinic", "Healthcare"),
    ("Quayside Marine", "Logistics"),
    ("Alder & Vine Studio", "Professional services"),
    ("Ironside Fabrication", "Manufacturing"),
    ("Quill & Co Legal", "Professional services"),
    ("Harbor Kitchen", "Retail"),
    ("Lumen Analytics", "Software"),
    ("Brightwell Pharmacy", "Healthcare"),
    ("Fernhill Garden Centre", "Retail"),
    ("Copperleaf Accounting", "Professional services"),
    ("Driftwood Systems", "Software"),
    ("Sablewood Furniture", "Manufacturing"),
    ("Pinecrest Physio", "Healthcare"),
]

_ORG_PREFIXES = [
    "Amber", "Ash", "Beacon", "Birch", "Blackwater", "Bramble", "Cedar", "Clearwater", "Cobalt", "Crest",
    "Dale", "Eastwick", "Elm", "Falcon", "Fox", "Glen", "Granite", "Hawthorn", "Heron", "Holly", "Iris",
    "Juniper", "Kingfisher", "Larch", "Linden", "Maple", "Meadow", "Moss", "Nettle", "Oriel", "Osprey",
    "Pebble", "Quarry", "Raven", "Redwood", "Rowan", "Saffron", "Silver", "Slate", "Sorrel", "Stone",
    "Teal", "Thistle", "Umber", "Vale", "Westbrook", "Willow", "Wren", "Yarrow", "Zephyr",
]
_ORG_SUFFIXES = {
    "Software": ["Software", "Systems", "Labs", "Digital", "Data"],
    "Manufacturing": ["Fabrication", "Works", "Components", "Engineering", "Plastics"],
    "Retail": ["Foods", "Market", "Outfitters", "Home", "Goods"],
    "Healthcare": ["Clinic", "Dental", "Health", "Physio", "Pharmacy"],
    "Logistics": ["Logistics", "Freight", "Haulage", "Couriers", "Shipping"],
    "Professional services": ["Legal", "Accounting", "Consulting", "Studio", "Partners"],
}

_FIRST_NAMES = [
    "Priya", "Owen", "Ana", "Ben", "Chloe", "Daniel", "Elena", "Farid", "Grace", "Hugo", "Isla", "Jonah",
    "Keiko", "Liam", "Maya", "Nikhil", "Olivia", "Pavel", "Quinn", "Rosa", "Samir", "Tara", "Umar",
    "Vera", "Wes", "Ximena", "Yusuf", "Zara", "Aisha", "Bruno", "Carmen", "Dev", "Esme", "Felix",
    "Gemma", "Hamza", "Ines", "Jack", "Kira", "Leon", "Mei", "Noah", "Orla", "Pedro", "Ruth", "Sean",
]
_LAST_NAMES = [
    "Shah", "Reyes", "Diaz", "Okafor", "Lindqvist", "Moreau", "Novak", "Haddad", "Brennan", "Castillo",
    "Achterberg", "Fischer", "Kowalski", "Nakamura", "Osei", "Petrov", "Quinlan", "Rossi", "Sato",
    "Thorne", "Underwood", "Varga", "Whitlock", "Yilmaz", "Zielinski", "Adeyemi", "Bauer", "Chen",
    "Dubois", "Eriksen", "Ferreira", "Gallagher", "Hughes", "Ivanova", "Jensen", "Khan", "Larsen",
]
_JOB_TITLES = [
    "Operations director", "Head of procurement", "Office manager", "Finance director", "Practice manager",
    "IT manager", "Managing director", "Purchasing lead", "Fleet manager", "Marketing manager",
    "Owner", "Head of facilities", "Commercial director", "Clinic lead", "Project manager",
]
_DEAL_TOPICS = [
    "depot software", "annual licence", "site survey", "fleet tracking", "brand refresh", "training pack",
    "pilot renewal", "print contract", "catering POS", "menu rollout", "retainer", "intake system",
    "analytics add-on", "support plan", "phase one", "phase two", "hardware refresh", "booking system",
    "inventory module", "warehouse scanners", "staff portal", "payroll setup", "website rebuild",
    "data migration", "maintenance contract", "expansion", "integration", "audit", "upgrade",
]
_NOTE_LINES = [
    "Prefers email over calls.",
    "Budget is set each April.",
    "Decision needs sign-off from the board.",
    "Asked for a reference customer in the same industry.",
    "Long-standing customer, renews every year.",
    "",
    "",
]
_ACTIVITY_TEXT = {
    "call": [
        "Called about the quote", "Call to confirm pilot dates", "Follow-up call on pricing",
        "Discovery call with the team", "Called to check on the trial", "Call about renewal terms",
    ],
    "email": [
        "Sent the revised proposal", "Emailed the contract draft", "Sent case studies",
        "Emailed pricing options", "Sent meeting notes", "Replied to questions about support",
    ],
    "note": [
        "Met at the trade show", "Interested in a three-year term", "Wants a demo for the wider team",
        "Competitor quote came in lower", "Asked for a phased rollout", "Waiting on budget approval",
    ],
}
_FOLLOW_UP_TEXT = [
    "Call {name} about the quote", "Send revised prices to {org}", "Confirm pilot dates with {name}",
    "Book a demo with {org}", "Email contract draft to {name}", "Check in with {name} on renewal",
    "Send references to {org}", "Book a site visit with {name}",
]


@dataclass(frozen=True)
class Profile:
    organizations: int
    contacts: dict[str, int]  # status -> count
    contacts_without_organization: int
    # Won deals for each of the last 12 months, oldest first.
    won_per_month: tuple[int, ...]
    lost: int
    open_deals: dict[str, int]  # open stage -> count, including the late ones
    late: tuple[int, ...]  # days late, one per late deal
    deals_without_contact: int
    deals_without_organization: int
    activities: int
    follow_ups_overdue: int
    follow_ups_coming_up: int
    follow_ups_later: int
    follow_ups_done: int


DEFAULT = Profile(
    organizations=20,
    contacts={"lead": 15, "qualified": 10, "customer": 30},
    contacts_without_organization=5,
    won_per_month=(2, 1, 3, 2, 2, 1, 3, 2, 2, 3, 1, 2),
    lost=8,
    open_deals={"new": 8, "qualified": 7, "proposal": 7, "negotiation": 6},
    late=(6, 11, 19, 27),
    deals_without_contact=5,
    deals_without_organization=3,
    activities=120,
    follow_ups_overdue=4,
    follow_ups_coming_up=6,
    follow_ups_later=3,
    follow_ups_done=5,
)

LARGE = Profile(
    organizations=150,
    contacts={"lead": 400, "qualified": 250, "customer": 350},
    contacts_without_organization=60,
    won_per_month=(14, 16, 15, 17, 18, 16, 15, 17, 19, 16, 18, 14),
    lost=60,
    open_deals={"new": 70, "qualified": 60, "proposal": 60, "negotiation": 55},
    late=tuple(5 + (i * 7) % 26 for i in range(20)),
    deals_without_contact=30,
    deals_without_organization=20,
    activities=2000,
    follow_ups_overdue=20,
    follow_ups_coming_up=30,
    follow_ups_later=25,
    follow_ups_done=40,
)

PROFILES = {"default": DEFAULT, "large": LARGE}


def _stamp(day: date, hour: int, minute: int) -> str:
    """A local date and time on this computer, as a UTC timestamp."""
    return utc_timestamp(datetime.combine(day, time(hour, minute)).astimezone(UTC))


def _months_back(today: date, months: int) -> tuple[int, int]:
    year, month = today.year, today.month - months
    while month <= 0:
        year, month = year - 1, month + 12
    return year, month


def build_sample_data(today: date, profile: Profile = DEFAULT) -> dict[str, list[dict[str, Any]]]:
    """Every sample row, with ids, ready to insert. Pure: the same inputs give the same rows."""
    rng = random.Random(RANDOM_SEED)
    yesterday = today - timedelta(days=1)

    # Organizations
    org_rows: list[dict[str, Any]] = []
    if profile.organizations <= len(ORGANIZATIONS):
        named = ORGANIZATIONS[: profile.organizations]
    else:
        named = list(ORGANIZATIONS)
        seen = {name for name, _ in named}
        while len(named) < profile.organizations:
            industry = INDUSTRIES[len(named) % len(INDUSTRIES)]
            name = f"{rng.choice(_ORG_PREFIXES)} {rng.choice(_ORG_SUFFIXES[industry])}"
            if name not in seen:
                seen.add(name)
                named.append((name, industry))
    for index, (name, industry) in enumerate(named, start=1):
        created = _stamp(today - timedelta(days=400 - index % 300), 9, 0)
        slug = "".join(ch for ch in name.lower() if ch.isalnum())
        org_rows.append(
            {
                "id": index,
                "name": name,
                "website": f"{slug}.example",
                "industry": industry,
                "notes": rng.choice(_NOTE_LINES),
                "created_at": created,
                "updated_at": created,
            }
        )

    # Contacts
    statuses = [status for status, count in profile.contacts.items() for _ in range(count)]
    rng.shuffle(statuses)
    contact_rows: list[dict[str, Any]] = []
    used_names: set[str] = set()
    for index, status in enumerate(statuses, start=1):
        while True:
            name = f"{rng.choice(_FIRST_NAMES)} {rng.choice(_LAST_NAMES)}"
            if name not in used_names or len(used_names) > len(_FIRST_NAMES) * len(_LAST_NAMES) // 2:
                break
        used_names.add(name)
        has_org = index > profile.contacts_without_organization
        org = org_rows[(index - 1) % len(org_rows)] if has_org else None
        first, last = name.lower().split(" ", 1)
        domain = org["website"] if org else "mail.example"
        created = _stamp(today - timedelta(days=380 - index % 360), 10, 15)
        contact_rows.append(
            {
                "id": index,
                "name": name,
                "email": f"{first}.{last.replace(' ', '')}@{domain}",
                "phone": f"+1 555 01{index % 100:02d} {rng.randint(1000, 9999)}",
                "job_title": rng.choice(_JOB_TITLES),
                "organization_id": org["id"] if org else None,
                "status": status,
                "created_at": created,
                "updated_at": created,
            }
        )
    by_status: dict[str, list[dict]] = {s: [c for c in contact_rows if c["status"] == s] for s in profile.contacts}
    contacts_by_org: dict[int, list[dict]] = {}
    for contact in contact_rows:
        if contact["organization_id"] is not None:
            contacts_by_org.setdefault(contact["organization_id"], []).append(contact)

    # Deals: (stage, close_date) for each, then the links.
    plans: list[tuple[str, date]] = []
    for months_ago, count in zip(range(11, -1, -1), profile.won_per_month, strict=True):
        year, month = _months_back(today, months_ago)
        last_day = calendar.monthrange(year, month)[1]
        if months_ago == 0:
            last_day = max(1, today.day - 1) if today.day > 1 else 1
        for _ in range(count):
            plans.append(("won", date(year, month, rng.randint(1, last_day))))
    for _ in range(profile.lost):
        plans.append(("lost", today - timedelta(days=rng.randint(10, 330))))
    late_left = list(profile.late)
    late_stages = ["qualified", "proposal", "proposal", "negotiation"]
    open_plans: list[tuple[str, date]] = []
    for stage, count in profile.open_deals.items():
        for _ in range(count):
            open_plans.append((stage, today + timedelta(days=rng.randint(3, 150))))
    # Make some open deals late: a close date 5 to 30 days ago.
    for i, days in enumerate(late_left):
        stage = late_stages[i % len(late_stages)]
        candidates = [j for j, (s, d) in enumerate(open_plans) if s == stage and d >= today]
        j = candidates[i // len(late_stages) % len(candidates)]
        open_plans[j] = (stage, today - timedelta(days=days))
    plans += open_plans

    deal_rows: list[dict[str, Any]] = []
    no_contact = set(rng.sample(range(len(plans)), profile.deals_without_contact))
    no_org = set(rng.sample(sorted(set(range(len(plans))) - no_contact), profile.deals_without_organization))
    hand_set = set(rng.sample(range(len(plans)), max(2, len(plans) // 25)))
    used_deal_names: set[str] = set()
    for index, (stage, close_date) in enumerate(plans):
        deal_id = index + 1
        org = None if index in no_org else org_rows[rng.randrange(len(org_rows))]
        contact = None
        if index not in no_contact:
            if stage == "won":
                pool = [c for c in contacts_by_org.get(org["id"], []) if c["status"] == "customer"] if org else []
                pool = pool or by_status.get("customer", [])
            else:
                pool = contacts_by_org.get(org["id"], []) if org else []
                pool = pool or contact_rows
            contact = rng.choice(pool)
            if stage == "won" and contact["status"] != "customer":
                contact["status"] = "customer"  # R14: a won deal's main contact is a customer
        topic = rng.choice(_DEAL_TOPICS)
        base = org["name"].split(" ")[0] if org else (contact["name"].split(" ")[1] if contact else "Direct")
        name = f"{base} {topic}"
        if name in used_deal_names:
            name = f"{name} {deal_id}"
        used_deal_names.add(name)
        value_cents = rng.randint(6, 120) * 500 * 100  # $3,000 to $60,000, in $500 steps
        probability = rules.usual_probability(stage)
        if index in hand_set and rules.is_open(stage):
            probability = max(5, min(95, probability + rng.choice([-10, -5, 5, 10, 15])))
        created_day = min(close_date, today) - timedelta(days=rng.randint(20, 120))
        created = _stamp(created_day, 11, 0)
        deal_rows.append(
            {
                "id": deal_id,
                "name": name[0].upper() + name[1:],
                "organization_id": org["id"] if org else None,
                "contact_id": contact["id"] if contact else None,
                "stage": stage,
                "value_cents": value_cents,
                "probability": probability,
                "close_date": close_date,
                "position": 0,  # set below
                "created_at": created,
                "updated_at": created,
                "_created_day": created_day,
            }
        )

    # Places on the board: open columns soonest close date first; Won and Lost newest first.
    for stage in rules.STAGE_ORDER:
        column = [deal for deal in deal_rows if deal["stage"] == stage]
        column.sort(key=lambda deal: (deal["close_date"], deal["id"]), reverse=not rules.is_open(stage))
        for position, deal in enumerate(column):
            deal["position"] = position

    # Stage changes: the path each deal took from New to its stage.
    change_rows: list[dict[str, Any]] = []
    for deal in deal_rows:
        created_day = deal.pop("_created_day")
        target = deal["stage"]
        if target == "new":
            continue
        if target == "won":
            path = ["new", "qualified", "proposal", "negotiation", "won"]
            if rng.random() < 0.3:
                path.remove(rng.choice(["qualified", "proposal"]))
        elif target == "lost":
            last_open = rng.choice(["new", "qualified", "proposal", "negotiation"])
            path = list(rules.OPEN_STAGES[: rules.OPEN_STAGES.index(last_open) + 1]) + ["lost"]
        else:
            path = list(rules.OPEN_STAGES[: rules.OPEN_STAGES.index(target) + 1])
        if len(path) < 2:
            continue
        if target in ("won", "lost"):
            end_day = deal["close_date"] if deal["close_date"] < today else yesterday
        else:
            end_day = yesterday - timedelta(days=rng.randint(1, 30))
        end_day = max(end_day, created_day + timedelta(days=len(path)))
        end_day = min(end_day, yesterday)
        span = max((end_day - created_day).days, len(path))
        steps = len(path) - 1
        for step in range(steps):
            day = created_day + timedelta(days=span * (step + 1) // steps)
            day = min(day, end_day)
            change_rows.append(
                {
                    "deal_id": deal["id"],
                    "from_stage": path[step],
                    "to_stage": path[step + 1],
                    "changed_at": _stamp(day, 9 + step * 2, 10 + step * 7),
                }
            )
    change_rows.sort(key=lambda row: (row["changed_at"], row["deal_id"]))
    for index, row in enumerate(change_rows, start=1):
        row["id"] = index

    # Activities: about 6 in 10 on contacts, the rest on deals.
    activity_rows: list[dict[str, Any]] = []
    org_names = {org["id"]: org["name"] for org in org_rows}
    follow_up_plan = (
        ["overdue"] * profile.follow_ups_overdue
        + ["coming_up"] * profile.follow_ups_coming_up
        + ["later"] * profile.follow_ups_later
        + ["done"] * profile.follow_ups_done
    )
    follow_up_slots = dict(zip(rng.sample(range(profile.activities), len(follow_up_plan)), follow_up_plan, strict=True))
    coming_up_days = iter([0, 1, 2, 3, 5, 7] * (profile.follow_ups_coming_up // 6 + 1))
    overdue_days = iter([1, 2, 4, 6] * (profile.follow_ups_overdue // 4 + 1))
    for index in range(profile.activities):
        kind = ("call", "email", "note")[index % 3]
        on_contact = rng.random() < 0.6
        if on_contact:
            contact = rng.choice(contact_rows)
            record = {"contact_id": contact["id"], "deal_id": None}
            who = contact["name"].split(" ")[0]
            org_name = org_names.get(contact["organization_id"], "the customer")
        else:
            deal = rng.choice(deal_rows)
            record = {"contact_id": None, "deal_id": deal["id"]}
            deal_contact = contact_rows[deal["contact_id"] - 1] if deal["contact_id"] else None
            who = deal_contact["name"].split(" ")[0] if deal_contact else "the buyer"
            org_name = org_names.get(deal["organization_id"], "the customer")
        days_ago = rng.randint(1, 120)
        occurred = _stamp(today - timedelta(days=days_ago), rng.randint(8, 17), rng.choice([0, 10, 20, 30, 40, 50]))
        description = rng.choice(_ACTIVITY_TEXT[kind])
        follow_up_date = None
        is_done = False
        slot = follow_up_slots.get(index)
        if slot is not None:
            description = rng.choice(_FOLLOW_UP_TEXT).format(name=who, org=org_name)
            if slot == "overdue":
                follow_up_date = today - timedelta(days=next(overdue_days))
            elif slot == "coming_up":
                follow_up_date = today + timedelta(days=next(coming_up_days))
            elif slot == "later":
                follow_up_date = today + timedelta(days=rng.randint(9, 40))
            else:
                follow_up_date = today - timedelta(days=rng.randint(1, 20))
                is_done = True
            # Logged a few days before the follow-up was due, and never later than yesterday.
            logged = min(follow_up_date, yesterday) - timedelta(days=rng.randint(1, 10))
            occurred = _stamp(logged, rng.randint(8, 17), rng.choice([0, 15, 30, 45]))
        activity_rows.append(
            {
                "type": kind,
                **record,
                "description": description,
                "occurred_at": occurred,
                "follow_up_date": follow_up_date,
                "is_done": is_done,
                "created_at": occurred,
                "updated_at": occurred,
            }
        )
    activity_rows.sort(key=lambda row: row["occurred_at"])
    for index, row in enumerate(activity_rows, start=1):
        row["id"] = index

    return {
        "organizations": org_rows,
        "contacts": contact_rows,
        "deals": deal_rows,
        "stage_changes": change_rows,
        "activities": activity_rows,
    }


_TABLES = {
    "organizations": organizations,
    "contacts": contacts,
    "deals": deals,
    "stage_changes": stage_changes,
    "activities": activities,
}


def _insert_sample_data(conn, today: date, profile: Profile) -> None:
    data = build_sample_data(today, profile)
    for name, table in _TABLES.items():
        rows = data[name]
        for start in range(0, len(rows), 500):
            conn.execute(insert(table), rows[start : start + 500])


def load_sample_data_once(engine: Engine, today: date, profile: Profile = DEFAULT) -> bool:
    """Load the sample data if it has never been loaded into this database (R3, R18).

    The flag goes in first, in the same transaction, so a second app starting on the same file
    at the same moment waits, then finds the flag and loads nothing. Returns True if it loaded.
    """
    with engine.connect() as conn:
        flag = conn.execute(select(app_state.c.value).where(app_state.c.key == SAMPLE_DATA_FLAG)).first()
    if flag is not None:
        return False
    try:
        with write_transaction(engine) as conn:
            conn.execute(insert(app_state).values(key=SAMPLE_DATA_FLAG, value=today.isoformat()))
            _insert_sample_data(conn, today, profile)
    except IntegrityError:
        return False  # another app loaded it first
    return True


def reset(engine: Engine, today: date, profile: Profile = DEFAULT) -> None:
    """Replace all data with the sample data, in one transaction (R19)."""
    create_tables(engine)
    with write_transaction(engine) as conn:
        for table in (activities, stage_changes, deals, contacts, organizations, app_state):
            conn.execute(delete(table))
        conn.execute(insert(app_state).values(key=SAMPLE_DATA_FLAG, value=today.isoformat()))
        _insert_sample_data(conn, today, profile)


def main(argv: list[str] | None = None, *, stdin=None, stdout=None) -> int:
    stdin = stdin or sys.stdin
    stdout = stdout or sys.stdout
    parser = argparse.ArgumentParser(prog="npm run seed --", description="Reset the data to the sample data.")
    parser.add_argument("--yes", action="store_true", help="skip the confirmation question")
    parser.add_argument("--profile", choices=sorted(PROFILES), default="default", help="the size of the sample data")
    args = parser.parse_args(argv)
    path = database_path()
    if not args.yes:
        stdout.write(f"This replaces all data in {path} with the sample data.\nType yes to continue: ")
        stdout.flush()
        answer = stdin.readline().strip().lower()
        if answer not in ("y", "yes"):
            stdout.write("Reset cancelled. Nothing changed.\n")
            return 1
    engine = make_engine(path)
    try:
        reset(engine, date.today(), PROFILES[args.profile])
    finally:
        engine.dispose()
    profile = PROFILES[args.profile]
    deals_count = sum(profile.won_per_month) + profile.lost + sum(profile.open_deals.values())
    stdout.write(
        f"Reset done: {profile.organizations} organizations, {sum(profile.contacts.values())} contacts "
        f"and {deals_count} deals in {path}.\n"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
