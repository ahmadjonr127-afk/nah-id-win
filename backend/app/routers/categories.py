from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError
from app.db.session import get_db
from app.models import Category, Product
from app.schemas import CategoryCreate, CategoryOut, CategoryUpdate
from app.services.auth_service import require_admin

router = APIRouter(prefix="/categories", tags=["categories"])


def _build_tree(categories: list[Category]) -> list[CategoryOut]:
    by_id: dict[int, CategoryOut] = {}
    for c in categories:
        by_id[c.id] = CategoryOut(
            id=c.id,
            parent_id=c.parent_id,
            slug=c.slug,
            name=c.name,
            type=c.type,
            icon=c.icon,
            sort_order=c.sort_order,
            is_active=c.is_active,
            children=[],
        )
    roots: list[CategoryOut] = []
    for c in categories:
        node = by_id[c.id]
        if c.parent_id and c.parent_id in by_id:
            by_id[c.parent_id].children.append(node)
        else:
            roots.append(node)
    return roots


@router.get("", response_model=list[CategoryOut])
async def list_categories(
    include_inactive: bool = False,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Category).order_by(Category.sort_order, Category.id)
    if not include_inactive:
        stmt = stmt.where(Category.is_active.is_(True))
    res = await db.execute(stmt)
    return _build_tree(list(res.scalars().all()))


@router.post("", response_model=CategoryOut, status_code=201)
async def create_category(
    payload: CategoryCreate,
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    dup = await db.execute(select(Category).where(Category.slug == payload.slug))
    if dup.scalar_one_or_none():
        raise AppError("CATEGORY_EXISTS", "Category slug already exists", 409)
    if payload.parent_id is not None:
        parent = await db.get(Category, payload.parent_id)
        if not parent:
            raise AppError("PARENT_NOT_FOUND", "Parent category not found", 404)
    cat = Category(
        parent_id=payload.parent_id,
        slug=payload.slug,
        name=payload.name.model_dump(),
        type=payload.type,
        icon=payload.icon,
        sort_order=payload.sort_order,
        is_active=payload.is_active,
    )
    db.add(cat)
    await db.commit()
    await db.refresh(cat)
    return CategoryOut(
        id=cat.id,
        parent_id=cat.parent_id,
        slug=cat.slug,
        name=cat.name,
        type=cat.type,
        icon=cat.icon,
        sort_order=cat.sort_order,
        is_active=cat.is_active,
        children=[],
    )


@router.patch("/{category_id}", response_model=CategoryOut)
async def update_category(
    category_id: int,
    payload: CategoryUpdate,
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    cat = await db.get(Category, category_id)
    if not cat:
        raise AppError("CATEGORY_NOT_FOUND", "Category not found", 404)
    data = payload.model_dump(exclude_unset=True)
    if "parent_id" in data and data["parent_id"] == category_id:
        raise AppError("INVALID_PARENT", "Category cannot be its own parent", 400)
    if "slug" in data and data["slug"] != cat.slug:
        dup = await db.execute(select(Category).where(Category.slug == data["slug"]))
        if dup.scalar_one_or_none():
            raise AppError("CATEGORY_EXISTS", "Category slug already exists", 409)
    for k, v in data.items():
        setattr(cat, k, v)
    await db.commit()
    await db.refresh(cat)
    return CategoryOut(
        id=cat.id,
        parent_id=cat.parent_id,
        slug=cat.slug,
        name=cat.name,
        type=cat.type,
        icon=cat.icon,
        sort_order=cat.sort_order,
        is_active=cat.is_active,
        children=[],
    )


@router.delete("/{category_id}", status_code=204)
async def delete_category(
    category_id: int,
    _admin=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    cat = await db.get(Category, category_id)
    if not cat:
        raise AppError("CATEGORY_NOT_FOUND", "Category not found", 404)
    prod_count = (
        await db.execute(
            select(func.count(Product.id)).where(
                Product.category_id == category_id, Product.is_deleted.is_(False)
            )
        )
    ).scalar_one()
    child_count = (
        await db.execute(select(func.count(Category.id)).where(Category.parent_id == category_id))
    ).scalar_one()
    if prod_count > 0 or child_count > 0:
        raise AppError(
            "CATEGORY_NOT_EMPTY",
            "Cannot delete category with products or subcategories",
            409,
            {"products": prod_count, "subcategories": child_count},
        )
    await db.delete(cat)
    await db.commit()
    return Response(status_code=204)
