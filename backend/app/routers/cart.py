from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import AppError
from app.db.session import get_db
from app.models import CartItem, Favorite, Product, ProductVariant, User
from app.routers.products import serialize_product
from app.schemas import (
    CartItemIn,
    CartItemOut,
    CartItemUpdate,
    CartMergeRequest,
    CartOut,
    ProductOut,
)
from app.services.auth_service import get_current_user

router = APIRouter(tags=["cart & favorites"])


async def _build_cart(db: AsyncSession, user_id: int) -> CartOut:
    res = await db.execute(
        select(CartItem)
        .options(
            selectinload(CartItem.product).selectinload(Product.images),
            selectinload(CartItem.variant),
        )
        .where(CartItem.user_id == user_id)
        .order_by(CartItem.id)
    )
    items_out: list[CartItemOut] = []
    subtotal = 0
    total_qty = 0
    for row in res.scalars().all():
        p = row.product
        v = row.variant
        if not p or p.is_deleted or not v:
            continue
        line_total = v.price * row.quantity
        subtotal += line_total
        total_qty += row.quantity
        items_out.append(
            CartItemOut(
                id=row.id,
                product_id=p.id,
                variant_id=v.id,
                quantity=row.quantity,
                title=p.name,
                slug=p.slug,
                brand=p.brand,
                product_type=p.product_type,
                variant_label=v.label,
                unit_price=v.price,
                old_price=v.old_price,
                stock=v.stock,
                line_total=line_total,
                image_url=p.images[0].url if p.images else None,
            )
        )
    return CartOut(items=items_out, total_quantity=total_qty, subtotal=subtotal)


@router.get("/cart", response_model=CartOut)
async def get_cart(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await _build_cart(db, user.id)


@router.post("/cart", response_model=CartOut, status_code=201)
async def add_to_cart(
    payload: CartItemIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    variant = await db.get(ProductVariant, payload.variant_id)
    if not variant or variant.product_id != payload.product_id or not variant.is_active:
        raise AppError("VARIANT_NOT_FOUND", "Product variant not found", 404)
    if variant.stock < payload.quantity:
        raise AppError("OUT_OF_STOCK", "Requested quantity exceeds stock", 409, {"available": variant.stock})

    res = await db.execute(
        select(CartItem).where(
            CartItem.user_id == user.id, CartItem.variant_id == payload.variant_id
        )
    )
    existing = res.scalar_one_or_none()
    if existing:
        new_qty = min(existing.quantity + payload.quantity, variant.stock)
        existing.quantity = new_qty
    else:
        db.add(
            CartItem(
                user_id=user.id,
                product_id=payload.product_id,
                variant_id=payload.variant_id,
                quantity=payload.quantity,
            )
        )
    await db.commit()
    return await _build_cart(db, user.id)


@router.post("/cart/merge", response_model=CartOut)
async def merge_guest_cart(
    payload: CartMergeRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    for item in payload.items:
        variant = await db.get(ProductVariant, item.variant_id)
        if not variant or variant.product_id != item.product_id or variant.stock <= 0:
            continue
        res = await db.execute(
            select(CartItem).where(
                CartItem.user_id == user.id, CartItem.variant_id == item.variant_id
            )
        )
        existing = res.scalar_one_or_none()
        if existing:
            existing.quantity = min(existing.quantity + item.quantity, variant.stock)
        else:
            db.add(
                CartItem(
                    user_id=user.id,
                    product_id=item.product_id,
                    variant_id=item.variant_id,
                    quantity=min(item.quantity, variant.stock),
                )
            )
    await db.commit()
    return await _build_cart(db, user.id)


@router.patch("/cart/{item_id}", response_model=CartOut)
async def update_cart_item(
    item_id: int,
    payload: CartItemUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(CartItem)
        .options(selectinload(CartItem.variant))
        .where(CartItem.id == item_id, CartItem.user_id == user.id)
    )
    item = res.scalar_one_or_none()
    if not item:
        raise AppError("CART_ITEM_NOT_FOUND", "Cart item not found", 404)
    if item.variant.stock < payload.quantity:
        raise AppError("OUT_OF_STOCK", "Requested quantity exceeds stock", 409, {"available": item.variant.stock})
    item.quantity = payload.quantity
    await db.commit()
    return await _build_cart(db, user.id)


@router.delete("/cart/{item_id}", response_model=CartOut)
async def remove_cart_item(
    item_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(CartItem).where(CartItem.id == item_id, CartItem.user_id == user.id)
    )
    item = res.scalar_one_or_none()
    if not item:
        raise AppError("CART_ITEM_NOT_FOUND", "Cart item not found", 404)
    await db.delete(item)
    await db.commit()
    return await _build_cart(db, user.id)


@router.delete("/cart", status_code=204)
async def clear_cart(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(CartItem).where(CartItem.user_id == user.id))
    for row in res.scalars().all():
        await db.delete(row)
    await db.commit()
    return Response(status_code=204)


# ---------- Favorites ----------
@router.get("/favorites", response_model=list[ProductOut])
async def list_favorites(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(Favorite)
        .options(
            selectinload(Favorite.product).selectinload(Product.variants),
            selectinload(Favorite.product).selectinload(Product.images),
            selectinload(Favorite.product).selectinload(Product.category),
        )
        .where(Favorite.user_id == user.id)
        .order_by(Favorite.created_at.desc())
    )
    out = []
    for fav in res.scalars().all():
        if fav.product and not fav.product.is_deleted:
            out.append(serialize_product(fav.product))
    return out


@router.post("/favorites/{product_id}", status_code=201)
async def add_favorite(
    product_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    prod = await db.get(Product, product_id)
    if not prod or prod.is_deleted:
        raise AppError("PRODUCT_NOT_FOUND", "Product not found", 404)
    existing = await db.execute(
        select(Favorite).where(Favorite.user_id == user.id, Favorite.product_id == product_id)
    )
    if not existing.scalar_one_or_none():
        db.add(Favorite(user_id=user.id, product_id=product_id))
        await db.commit()
    return {"product_id": product_id, "favorited": True}


@router.delete("/favorites/{product_id}", status_code=204)
async def remove_favorite(
    product_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Favorite).where(Favorite.user_id == user.id, Favorite.product_id == product_id)
    )
    fav = res.scalar_one_or_none()
    if fav:
        await db.delete(fav)
        await db.commit()
    return Response(status_code=204)
