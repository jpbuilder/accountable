"""Every CRM endpoint (spec 4.5). Thin: read the request, call a domain module, return the result."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, FastAPI, Path, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import Engine

from app.crm import activities, dashboard, pipeline, records
from app.crm.records import FieldError, NotFound
from app.crm.schemas import (
    MAX_ID,
    Activity,
    ActivityCreate,
    ActivityUpdate,
    ContactCreate,
    ContactDetail,
    ContactImpact,
    ContactRow,
    ContactUpdate,
    Dashboard,
    DealCreate,
    DealDetail,
    DealImpact,
    DealRow,
    DealUpdate,
    Order,
    OrganizationCreate,
    OrganizationDetail,
    OrganizationImpact,
    OrganizationRow,
    OrganizationUpdate,
    Pipeline,
    PipelineMove,
    StageName,
    StatusName,
    TimelineEntry,
)

router = APIRouter(prefix="/api")


def get_today() -> date:
    """Today's date on this computer. Tests replace it through app.dependency_overrides (4.10)."""
    return date.today()


def get_engine(request: Request) -> Engine:
    return request.app.state.engine


EngineDep = Annotated[Engine, Depends(get_engine)]
TodayDep = Annotated[date, Depends(get_today)]
# A record id in the address. A number larger than any id SQLite can store gets a 422, not a 500.
PathId = Annotated[int, Path(le=MAX_ID)]


# Organizations

OrganizationSort = Literal["name", "industry", "website", "contacts", "deals"]


@router.get("/organizations", response_model=list[OrganizationRow])
def list_organizations(
    engine: EngineDep, q: str = "", sort: OrganizationSort = "name", order: Order = "asc"
):
    return records.list_organizations(engine, q=q, sort=sort, order=order)


@router.post("/organizations", response_model=OrganizationDetail, status_code=201)
def create_organization(body: OrganizationCreate, engine: EngineDep, today: TodayDep):
    organization_id = records.create_organization(engine, body)
    return records.get_organization(engine, organization_id, today)


@router.get("/organizations/{organization_id}", response_model=OrganizationDetail)
def get_organization(organization_id: PathId, engine: EngineDep, today: TodayDep):
    return records.get_organization(engine, organization_id, today)


@router.patch("/organizations/{organization_id}", response_model=OrganizationDetail)
def update_organization(
    organization_id: PathId, body: OrganizationUpdate, engine: EngineDep, today: TodayDep
):
    records.update_organization(engine, organization_id, body)
    return records.get_organization(engine, organization_id, today)


@router.delete("/organizations/{organization_id}", status_code=204)
def delete_organization(organization_id: PathId, engine: EngineDep):
    records.delete_organization(engine, organization_id)
    return Response(status_code=204)


@router.get("/organizations/{organization_id}/delete-impact", response_model=OrganizationImpact)
def organization_delete_impact(organization_id: PathId, engine: EngineDep):
    return records.organization_delete_impact(engine, organization_id)


# Contacts

ContactSort = Literal["name", "organization", "job_title", "email", "phone", "status"]


@router.get("/contacts", response_model=list[ContactRow])
def list_contacts(
    engine: EngineDep,
    q: str = "",
    status: Literal["all"] | StatusName = "all",
    sort: ContactSort = "name",
    order: Order = "asc",
):
    return records.list_contacts(engine, q=q, status=status, sort=sort, order=order)


@router.post("/contacts", response_model=ContactDetail, status_code=201)
def create_contact(body: ContactCreate, engine: EngineDep, today: TodayDep):
    contact_id = records.create_contact(engine, body)
    return records.get_contact(engine, contact_id, today)


@router.get("/contacts/{contact_id}", response_model=ContactDetail)
def get_contact(contact_id: PathId, engine: EngineDep, today: TodayDep):
    return records.get_contact(engine, contact_id, today)


@router.patch("/contacts/{contact_id}", response_model=ContactDetail)
def update_contact(contact_id: PathId, body: ContactUpdate, engine: EngineDep, today: TodayDep):
    records.update_contact(engine, contact_id, body)
    return records.get_contact(engine, contact_id, today)


@router.delete("/contacts/{contact_id}", status_code=204)
def delete_contact(contact_id: PathId, engine: EngineDep):
    records.delete_contact(engine, contact_id)
    return Response(status_code=204)


@router.get("/contacts/{contact_id}/delete-impact", response_model=ContactImpact)
def contact_delete_impact(contact_id: PathId, engine: EngineDep):
    return records.contact_delete_impact(engine, contact_id)


@router.get("/contacts/{contact_id}/timeline", response_model=list[TimelineEntry])
def contact_timeline(contact_id: PathId, engine: EngineDep):
    return activities.contact_timeline(engine, contact_id)


# Deals

DealSort = Literal[
    "name",
    "organization",
    "contact",
    "stage",
    "value",
    "probability",
    "expected_revenue",
    "close_date",
]


@router.get("/deals", response_model=list[DealRow])
def list_deals(
    engine: EngineDep,
    today: TodayDep,
    q: str = "",
    stage: Literal["all"] | StageName = "all",
    sort: DealSort = "close_date",
    order: Order = "asc",
):
    return records.list_deals(engine, today, q=q, stage=stage, sort=sort, order=order)


@router.post("/deals", response_model=DealDetail, status_code=201)
def create_deal(body: DealCreate, engine: EngineDep, today: TodayDep):
    deal_id = records.create_deal(engine, body, today)
    return records.get_deal(engine, deal_id, today)


@router.get("/deals/{deal_id}", response_model=DealDetail)
def get_deal(deal_id: PathId, engine: EngineDep, today: TodayDep):
    return records.get_deal(engine, deal_id, today)


@router.patch("/deals/{deal_id}", response_model=DealDetail)
def update_deal(deal_id: PathId, body: DealUpdate, engine: EngineDep, today: TodayDep):
    records.update_deal(engine, deal_id, body, today)
    return records.get_deal(engine, deal_id, today)


@router.delete("/deals/{deal_id}", status_code=204)
def delete_deal(deal_id: PathId, engine: EngineDep):
    records.delete_deal(engine, deal_id)
    return Response(status_code=204)


@router.get("/deals/{deal_id}/delete-impact", response_model=DealImpact)
def deal_delete_impact(deal_id: PathId, engine: EngineDep):
    return records.deal_delete_impact(engine, deal_id)


@router.get("/deals/{deal_id}/timeline", response_model=list[TimelineEntry])
def deal_timeline(deal_id: PathId, engine: EngineDep):
    return activities.deal_timeline(engine, deal_id)


# Activities


@router.post("/activities", response_model=Activity, status_code=201)
def create_activity(body: ActivityCreate, engine: EngineDep):
    return activities.create_activity(engine, body)


@router.patch("/activities/{activity_id}", response_model=Activity)
def update_activity(activity_id: PathId, body: ActivityUpdate, engine: EngineDep):
    return activities.update_activity(engine, activity_id, body)


@router.delete("/activities/{activity_id}", status_code=204)
def delete_activity(activity_id: PathId, engine: EngineDep):
    activities.delete_activity(engine, activity_id)
    return Response(status_code=204)


# Pipeline and dashboard


@router.get("/pipeline", response_model=Pipeline)
def get_pipeline(engine: EngineDep, today: TodayDep):
    return pipeline.get_board(engine, today)


@router.post("/pipeline/move", response_model=Pipeline)
def move_card(body: PipelineMove, engine: EngineDep, today: TodayDep):
    pipeline.move_deal(engine, body, today)
    return pipeline.get_board(engine, today)


@router.get("/dashboard", response_model=Dashboard)
def get_dashboard(engine: EngineDep, today: TodayDep):
    return dashboard.get_dashboard(engine, today)


# Errors (4.5): 404 with a detail; 422 with each problem and its field name.


def _field_name(location: tuple | list) -> str:
    parts = [str(part) for part in location if part not in ("body", "query", "path")]
    names = [part for part in parts if not part.isdigit()]
    return names[0] if names else "body"


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(NotFound)
    async def not_found(_request: Request, error: NotFound):
        return JSONResponse(status_code=404, content={"detail": str(error)})

    @app.exception_handler(FieldError)
    async def field_error(_request: Request, error: FieldError):
        return JSONResponse(
            status_code=422,
            content={
                "detail": "Some values are not valid.",
                "errors": [{"field": error.field, "message": error.message}],
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, error: RequestValidationError):
        problems = []
        for item in error.errors():
            field = _field_name(item.get("loc", ()))
            message = item.get("msg", "This value is not valid.")
            if item.get("type") == "missing":
                message = "Enter a name." if field == "name" else "This field is required."
            elif item.get("type") == "extra_forbidden":
                message = "This field is not recognised."
            elif item.get("type") in ("literal_error", "enum"):
                message = "Choose one of the listed values."
            elif item.get("type", "").startswith("datetime"):
                # Checked before "date", which datetime errors also start with.
                message = "Enter a real date and time."
            elif item.get("type", "").startswith("date"):
                message = "Enter a real date, such as 2026-11-23."
            elif field.endswith("_id") and item.get("type") in (
                "greater_than_equal",
                "less_than_equal",
            ):
                message = "This record does not exist."
            elif item.get("type", "").startswith("int") or item.get("type") == "bool_type":
                message = (
                    "Enter a whole number." if item.get("type", "").startswith("int") else message
                )
            problems.append({"field": field, "message": message})
        return JSONResponse(
            status_code=422, content={"detail": "Some values are not valid.", "errors": problems}
        )
