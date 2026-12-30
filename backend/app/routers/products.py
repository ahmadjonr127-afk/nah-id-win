from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import AppError
from app.db.session import get_db
from app.models import (
    Category,
    Order,
    OrderItem,
    OrderStatus,
    PaymentStatus,
    Product,
    ProductImage,
    ProductVariant,
    Review,
    User,
)
from app.schemas import (
    PaginatedProducts,
    ProductCreate,
    ProductOut,
    ProductUpdate,
    ReviewCreate,
    ReviewOut,
)
from app.services.auth_service import (
    get_current_user,
    get_optional_user,
    normalize_uzbek_text,
    require_staff,
    total_pages,
)

router = APIRouter(prefix="/products", tags=["products"])


def serialize_product(p: Product) -> ProductOut:
    active_variants = [v for v in p.variants if v.is_active] or list(p.variants)
    min_price = min((v.price for v in active_variants), default=0)
    old_prices = [v.old_price for v in active_variants if v.old_price and v.old_price > v.price]
    max_old_price = max(old_prices) if old_prices else None
    total_stock = sum(v.stock for v in active_variants)
    return ProductOut(
        id=p.id,
        category_id=p.category_id,
        category_slug=p.category.slug if p.category else None,
        category_name=p.category.name if p.category else None,
        slug=p.slug,
        name=p.name,
        description=p.description,
        brand=p.brand,
        product_type=p.product_type,
        attributes=p.attributes or {},
        badges=p.badges or [],
        warranty_months=p.warranty_months,
        rating_avg=round(float(p.rating_avg or 0.0), 2),
        reviews_count=p.reviews_count,
        sold_count=p.sold_count,
        is_featured=p.is_featured,
        is_active=p.is_active,
        min_price=min_price,
        max_old_price=max_old_price,
        in_stock=total_stock > 0,
        total_stock=total_stock,
        variants=list(active_variants),
        images=sorted(p.images, key=lambda img: img.position),
        created_at=p.created_at,
    )


def _matches_search(product: Product, raw_query: str) -> bool:
    q = normalize_uzbek_text(raw_query)
    if not q:
        return True
    haystack_parts = [
        product.brand or "",
        product.slug or "",
        str(product.name.get("ru", "")),
        str(product.name.get("uz", "")),
        str(product.name.get("en", "")),
        str(product.description.get("ru", "")),
        str(product.description.get("uz", "")),
        str(product.description.get("en", "")),
        str(product.attributes.get("volume_number", "")),
        str(product.attributes.get("publisher", "")),
        str(product.attributes.get("language", "")),
    ]
    haystack = normalize_uzbek_text(" ".join(haystack_parts))
    return all(token in haystack for token in q.split())


@router.get("", response_model=PaginatedProducts)
async def list_products(
    search: str | None = None,
    category_id: int | None = None,
    category_slug: str | None = None,
    product_type: str | None = None,
    brand: str | None = None,
    min_price: int | None = Query(default=None, ge=0),
    max_price: int | None = Query(default=None, ge=0),
    in_stock: bool | None = None,
    featured: bool | None = None,
    manga_lang: str | None = None,
    include_inactive: bool = False,
    sort_by: str = Query(
        default="popular",
        pattern="^(price_asc|price_desc|newest|popular|volume_asc)$",
    ),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=12, ge=1, le=100),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.images),
            selectinload(Product.category),
        )
        .where(Product.is_deleted.is_(False))
    )
    is_staff = bool(user and user.role in ("admin", "manager"))
    if not (include_inactive and is_staff):
        stmt = stmt.where(Product.is_active.is_(True))

    if product_type:
        stmt = stmt.where(Product.product_type == product_type)
    if brand:
        brands = [b.strip().lower() for b in brand.split(",") if b.strip()]
        if brands:
            stmt = stmt.where(func.lower(Product.brand).in_(brands))
    if featured is not None:
        stmt = stmt.where(Product.is_featured.is_(featured))

    # Resolve category hierarchy (including child categories when parent selected)
    cat_ids: set[int] | None = None
    if category_id is not None or category_slug:
        cats_res = await db.execute(select(Category))
        all_cats = list(cats_res.scalars().all())
        target_id = category_id
        if target_id is None and category_slug:
            match = next((c for c in all_cats if c.slug == category_slug), None)
            target_id = match.id if match else -1
        if target_id == -1:
            return PaginatedProducts(items=[], total=0, page=page, size=size, pages=1)
        cat_ids = {target_id}
        for c in all_cats:
            if c.parent_id == target_id:
                cat_ids.add(c.id)
        stmt = stmt.where(Product.category_id.in_(cat_ids))

    res = await db.execute(stmt)
    products = list(res.scalars().all())

    # Apply multi-language normalized search (supports Uzbek apostrophe variants) & variant-level filters
    filtered: list[ProductOut] = []
    for p in products:
        if search and not _matches_search(p, search):
            continue
        if manga_lang and str(p.attributes.get("language", "")).upper() != manga_lang.upper():
            continue
        ser = serialize_product(p)
        if min_price is not None and ser.min_price < min_price:
            continue
        if max_price is not None and ser.min_price > max_price:
            continue
        if in_stock is True and not ser.in_stock:
            continue
        if in_stock is False and ser.in_stock:
            continue
        filtered.append(ser)

    if sort_by == "price_asc":
        filtered.sort(key=lambda x: x.min_price)
    elif sort_by == "price_desc":
        filtered.sort(key=lambda x: x.min_price, reverse=True)
    elif sort_by == "newest":
        filtered.sort(key=lambda x: x.created_at, reverse=True)
    elif sort_by == "volume_asc":
        filtered.sort(key=lambda x: int(x.attributes.get("volume_number", 999)))
    else:  # popular
        filtered.sort(key=lambda x: (x.is_featured, x.sold_count, x.rating_avg), reverse=True)

    total = len(filtered)
    start = (page - 1) * size
    page_items = filtered[start : start + size]
    return PaginatedProducts(
        items=page_items,
        total=total,
        page=page,
        size=size,
        pages=total_pages(total, size),
    )


@router.get("/brands", response_model=list[str])
async def list_brands(
    product_type: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Product.brand).where(Product.is_deleted.is_(False), Product.is_active.is_(True))
    if product_type:
        stmt = stmt.where(Product.product_type == product_type)
    res = await db.execute(stmt.distinct().order_by(Product.brand))
    return [row[0] for row in res.all()]


@router.get("/suggestions")
async def search_suggestions(
    q: str = Query(min_length=1, max_length=100),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Product)
        .options(selectinload(Product.variants), selectinload(Product.images))
        .where(Product.is_deleted.is_(False), Product.is_active.is_(True))
    )
    matches = []
    for p in res.scalars().all():
        if _matches_search(p, q):
            ser = serialize_product(p)
            matches.append(
                {
                    "id": ser.id,
                    "slug": ser.slug,
                    "name": ser.name,
                    "brand": ser.brand,
                    "product_type": ser.product_type,
                    "min_price": ser.min_price,
                    "image_url": ser.images[0].url if ser.images else None,
                }
            )
            if len(matches) >= 8:
                break
    return {"items": matches}


@router.get("/{product_id}", response_model=ProductOut)
async def get_product(product_id: int, db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.images),
            selectinload(Product.category),
        )
        .where(Product.id == product_id, Product.is_deleted.is_(False))
    )
    product = res.scalar_one_or_none()
    if not product:
        raise AppError("PRODUCT_NOT_FOUND", "Product not found", 404)
    return serialize_product(product)


@router.post("", response_model=ProductOut, status_code=201)
async def create_product(
    payload: ProductCreate,
    _staff=Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    cat = await db.get(Category, payload.category_id)
    if not cat:
        raise AppError("CATEGORY_NOT_FOUND", "Category does not exist", 404)
    dup = await db.execute(select(Product).where(Product.slug == payload.slug))
    if dup.scalar_one_or_none():
        raise AppError("SLUG_EXISTS", "Product slug already exists", 409)

    skus = [v.sku for v in payload.variants]
    existing_sku = await db.execute(select(ProductVariant).where(ProductVariant.sku.in_(skus)))
    if existing_sku.scalar_one_or_none():
        raise AppError("SKU_EXISTS", "One or more SKUs already exist", 409)

    product = Product(
        category_id=payload.category_id,
        slug=payload.slug,
        name=payload.name.model_dump(),
        description=payload.description.model_dump(),
        brand=payload.brand.strip(),
        product_type=payload.product_type,
        attributes=payload.attributes,
        badges=payload.badges,
        warranty_months=payload.warranty_months,
        is_featured=payload.is_featured,
        is_active=payload.is_active,
    )
    db.add(product)
    await db.flush()

    for v in payload.variants:
        db.add(
            ProductVariant(
                product_id=product.id,
                sku=v.sku,
                label=v.label,
                options=v.options,
                price=v.price,
                old_price=v.old_price,
                stock=v.stock,
                is_active=v.is_active,
            )
        )
    for idx, img in enumerate(payload.images):
        db.add(
            ProductImage(
                product_id=product.id,
                url=img.url,
                alt=img.alt or payload.name.ru,
                position=img.position if img.position else idx,
            )
        )
    await db.commit()

    res = await db.execute(
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.images),
            selectinload(Product.category),
        )
        .where(Product.id == product.id)
    )
    return serialize_product(res.scalar_one())


@router.patch("/{product_id}", response_model=ProductOut)
async def update_product(
    product_id: int,
    payload: ProductUpdate,
    _staff=Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.images),
            selectinload(Product.category),
        )
        .where(Product.id == product_id, Product.is_deleted.is_(False))
    )
    product = res.scalar_one_or_none()
    if not product:
        raise AppError("PRODUCT_NOT_FOUND", "Product not found", 404)

    data = payload.model_dump(exclude_unset=True)
    if "category_id" in data:
        cat = await db.get(Category, data["category_id"])
        if not cat:
            raise AppError("CATEGORY_NOT_FOUND", "Category does not exist", 404)

    if "slug" in data and data["slug"] != product.slug:
        dup = await db.execute(select(Product).where(Product.slug == data["slug"]))
        if dup.scalar_one_or_none():
            raise AppError("SLUG_EXISTS", "Product slug already exists", 409)

    variants_data = data.pop("variants", None)
    images_data = data.pop("images", None)

    for k, v in data.items():
        setattr(product, k, v)

    if variants_data is not None:
        # Update existing variants by SKU or add new ones safely (preserve order_item FKs)
        existing_by_sku = {v.sku: v for v in product.variants}
        kept_skus = set()
        for vd in variants_data:
            kept_skus.add(vd["sku"])
            if vd["sku"] in existing_by_sku:
                ev = existing_by_sku[vd["sku"]]
                ev.label = vd["label"]
                ev.options = vd.get("options", {})
                ev.price = vd["price"]
                ev.old_price = vd.get("old_price")
                ev.stock = vd["stock"]
                ev.is_active = vd.get("is_active", True)
            else:
                colliding = await db.execute(
                    select(ProductVariant).where(
                        ProductVariant.sku == vd["sku"],
                        ProductVariant.product_id != product.id,
                    )
                )
                if colliding.scalar_one_or_none():
                    raise AppError("SKU_EXISTS", f"SKU '{vd['sku']}' already exists", 409)
                db.add(
                    ProductVariant(
                        product_id=product.id,
                        sku=vd["sku"],
                        label=vd["label"],
                        options=vd.get("options", {}),
                        price=vd["price"],
                        old_price=vd.get("old_price"),
                        stock=vd["stock"],
                        is_active=vd.get("is_active", True),
                    )
                )
        for sku, ev in existing_by_sku.items():
            if sku not in kept_skus:
                ev.is_active = False

    if images_data is not None:
        for old_img in list(product.images):
            await db.delete(old_img)
        await db.flush()
        for idx, img in enumerate(images_data):
            db.add(
                ProductImage(
                    product_id=product.id,
                    url=img["url"],
                    alt=img.get("alt") or product.name.get("ru", ""),
                    position=img.get("position", idx),
                )
            )

    await db.commit()
    res = await db.execute(
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.images),
            selectinload(Product.category),
        )
        .where(Product.id == product.id)
    )
    return serialize_product(res.scalar_one())


@router.delete("/{product_id}", status_code=204)
async def delete_product(
    product_id: int,
    _staff=Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    product = await db.get(Product, product_id)
    if not product or product.is_deleted:
        raise AppError("PRODUCT_NOT_FOUND", "Product not found", 404)
    # Soft delete to preserve order history
    product.is_deleted = True
    product.is_active = False
    await db.commit()
    return Response(status_code=204)


# ---------- Reviews ----------
@router.get("/{product_id}/reviews", response_model=list[ReviewOut])
async def list_reviews(
    product_id: int,
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Review)
        .options(selectinload(Review.user))
        .where(Review.product_id == product_id, Review.is_visible.is_(True))
        .order_by(Review.created_at.desc())
    )
    return [
        ReviewOut(
            id=r.id,
            user_id=r.user_id,
            user_name=r.user.full_name if r.user else "Покупатель",
            product_id=r.product_id,
            rating=r.rating,
            comment=r.comment,
            is_visible=r.is_visible,
            created_at=r.created_at,
        )
        for r in res.scalars().all()
    ]


@router.get("/{product_id}/review-eligibility")
async def review_eligibility(
    product_id: int,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    if not user:
        return {"can_review": False, "reason": "not_authenticated", "completed_orders_count": 0}

    dup = await db.execute(
        select(Review.id).where(Review.user_id == user.id, Review.product_id == product_id)
    )
    if dup.scalar_one_or_none():
        return {"can_review": False, "reason": "already_reviewed", "completed_orders_count": 1}

    purchased = await db.execute(
        select(func.count(OrderItem.id))
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            Order.user_id == user.id,
            Order.status == OrderStatus.COMPLETED.value,
            Order.payment_status != PaymentStatus.REFUNDED.value,
            OrderItem.product_id == product_id,
        )
    )
    cnt = int(purchased.scalar_one() or 0)
    if cnt == 0:
        return {"can_review": False, "reason": "not_purchased", "completed_orders_count": 0}
    return {"can_review": True, "reason": "eligible", "completed_orders_count": cnt}


@router.post("/{product_id}/reviews", response_model=ReviewOut, status_code=201)
async def create_review(
    product_id: int,
    payload: ReviewCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    product = await db.get(Product, product_id)
    if not product or product.is_deleted:
        raise AppError("PRODUCT_NOT_FOUND", "Product not found", 404)

    # Only verified buyers (completed, non-refunded order containing this product) can leave a review
    purchased = await db.execute(
        select(func.count(OrderItem.id))
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            Order.user_id == user.id,
            Order.status == OrderStatus.COMPLETED.value,
            Order.payment_status != PaymentStatus.REFUNDED.value,
            OrderItem.product_id == product_id,
        )
    )
    if purchased.scalar_one() == 0:
        raise AppError(
            "REVIEW_NOT_ALLOWED",
            "Only customers who have purchased and received this product can leave a review",
            403,
        )

    dup = await db.execute(
        select(Review).where(Review.user_id == user.id, Review.product_id == product_id)
    )
    if dup.scalar_one_or_none():
        raise AppError("REVIEW_EXISTS", "You have already reviewed this product", 409)

    review = Review(
        user_id=user.id,
        product_id=product_id,
        rating=payload.rating,
        comment=payload.comment.strip(),
        is_visible=True,
    )
    db.add(review)
    await db.flush()

    stats = await db.execute(
        select(func.avg(Review.rating), func.count(Review.id)).where(
            Review.product_id == product_id, Review.is_visible.is_(True)
        )
    )
    avg_val, cnt_val = stats.one()
    product.rating_avg = float(avg_val or 0.0)
    product.reviews_count = int(cnt_val or 0)
    await db.commit()
    await db.refresh(review)

    return ReviewOut(
        id=review.id,
        user_id=review.user_id,
        user_name=user.full_name,
        product_id=review.product_id,
        rating=review.rating,
        comment=review.comment,
        is_visible=review.is_visible,
        created_at=review.created_at,
    )
